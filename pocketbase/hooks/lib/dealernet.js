/**
 * lib/dealernet.js
 *
 * Cliente SOAP do webservice de oficina do Dealernet Workflow (aws_oficina.aspx, GeneXus).
 * Carregado com require() dentro de cada handler — o PocketBase isola o escopo dos hooks,
 * então nada aqui pode depender de variável global de outro arquivo.
 *
 * O GeneXus lê os SDTs na ordem do WSDL: os campos precisam ir na mesma sequência do schema.
 */

function xmlEscape(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function xmlUnescape(v) {
  return String(v)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&amp;/g, '&')
}

/** Monta elementos a partir de pares [nome, valor]; valor undefined/null é omitido. */
function campos(pares) {
  let out = ''
  for (let i = 0; i < pares.length; i++) {
    const v = pares[i][1]
    if (v === undefined || v === null) continue
    // Valor já montado como XML (sub-estrutura) vem marcado com { xml: '...' }
    if (typeof v === 'object' && v.xml !== undefined) {
      out += '<deal:' + pares[i][0] + '>' + v.xml + '</deal:' + pares[i][0] + '>'
    } else {
      out += '<deal:' + pares[i][0] + '>' + xmlEscape(v) + '</deal:' + pares[i][0] + '>'
    }
  }
  return out
}

/**
 * Parser mínimo: devolve { nome, filhos: [], texto }. Ignora atributos e prefixos de namespace.
 * Varredura por indexOf, sem regex: o motor de regex do JSVM não se comportou como o do Node
 * com grupos alternados, e aqui não vale a pena depender disso.
 */
function parseXml(xml) {
  const raiz = { nome: '#raiz', filhos: [], texto: '' }
  const pilha = [raiz]
  const s = String(xml || '')
  let i = 0
  while (i < s.length) {
    const lt = s.indexOf('<', i)
    const topo = pilha[pilha.length - 1]
    const texto = (lt < 0 ? s.slice(i) : s.slice(i, lt)).trim()
    if (texto) topo.texto += xmlUnescape(texto)
    if (lt < 0) break

    const gt = s.indexOf('>', lt)
    if (gt < 0) break
    const tag = s.slice(lt + 1, gt)
    i = gt + 1

    const c = tag.charAt(0)
    if (c === '?' || c === '!') continue
    if (c === '/') {
      if (pilha.length > 1) pilha.pop()
      continue
    }

    let fim = 0
    while (fim < tag.length && ' \t\r\n/'.indexOf(tag.charAt(fim)) < 0) fim++
    let nome = tag.slice(0, fim)
    const p = nome.indexOf(':')
    if (p >= 0) nome = nome.slice(p + 1)

    const no = { nome: nome, filhos: [], texto: '' }
    topo.filhos.push(no)
    if (tag.charAt(tag.length - 1) !== '/') pilha.push(no)
  }
  return raiz
}

/** Primeiro descendente com esse nome (busca em profundidade). */
function achar(no, nome) {
  if (!no) return null
  for (let i = 0; i < no.filhos.length; i++) {
    if (no.filhos[i].nome === nome) return no.filhos[i]
    const fundo = achar(no.filhos[i], nome)
    if (fundo) return fundo
  }
  return null
}

function filho(no, nome) {
  if (!no) return null
  for (let i = 0; i < no.filhos.length; i++) {
    if (no.filhos[i].nome === nome) return no.filhos[i]
  }
  return null
}

function filhos(no, nome) {
  const out = []
  if (!no) return out
  for (let i = 0; i < no.filhos.length; i++) {
    if (no.filhos[i].nome === nome) out.push(no.filhos[i])
  }
  return out
}

function txt(no, nome) {
  const f = filho(no, nome)
  return f ? f.texto : ''
}

function num(no, nome) {
  const n = parseFloat(txt(no, nome))
  return isNaN(n) ? 0 : n
}

function bool(no, nome) {
  return txt(no, nome) === 'true'
}

/**
 * Código da empresa no DMS: vem só do cadastro da empresa ("Código no DMS"). A integração é
 * uma para todas as lojas, então o código antigo guardado nela seria o de outra loja.
 */
function codigoEmpresaDms(empresaId) {
  try {
    return ($app.findRecordById('empresas', empresaId).getString('codigo_dms') || '').trim()
  } catch (_) {
    return ''
  }
}

/**
 * Integração com o Dealernet: uma só para todas as lojas (endereço, usuário e senha do
 * webservice). O que muda por loja é só o "Código no DMS", do cadastro da empresa.
 * Havendo mais de um registro (de antes desta regra), vale o atualizado por último.
 */
function configDaIntegracao() {
  const lista = $app.findRecordsByFilter('integracoes_config', "id != ''", '-updated', 1, 0)
  if (!lista || lista.length === 0) {
    throw new Error(
      'Integração com o Dealernet não configurada: preencha a tela Integração Dealernet.',
    )
  }
  return lista[0]
}

/** Lê a configuração da integração para a loja. Lança Error com mensagem pronta pra tela. */
function carregarConfig(empresaId) {
  const config = configDaIntegracao()

  const url = (config.getString('url_base_api') || '').trim().split('?')[0]
  const usuario = (config.getString('usuario_api') || '').trim()
  const senha = config.getString('senha_api') || ''

  if (!/\.aspx/i.test(url) || !usuario || !senha) {
    throw new Error(
      'Webservice do Dealernet Workflow não configurado: informe a URL (aws_oficina.aspx), o usuário e a senha na tela de Integração.',
    )
  }

  const empresaWf = parseInt(codigoEmpresaDms(empresaId), 10)
  if (!empresaWf) {
    throw new Error(
      'Código da empresa no DMS não informado: preencha "Código no DMS" em Cadastro > Empresas.',
    )
  }

  let eventos = {}
  try {
    eventos = JSON.parse(config.getString('eventos_habilitados') || '{}') || {}
  } catch (_) {}

  return {
    url: url,
    usuario: usuario,
    senha: senha,
    empresaWf: empresaWf,
    tipoOsPadrao: config.getInt('tipo_os_padrao') || 0,
    // aws_faturamento (faturar, cancelar e reabrir a O.S.): desligado até ser testado no HML.
    wsFaturamento: !!eventos.ws_faturamento,
  }
}

function credenciais(cfg) {
  return campos([
    ['Usuario', cfg.usuario],
    ['Senha', cfg.senha],
  ])
}

/**
 * Consultas que mudam pouco ficam em memória por alguns minutos (segundos de validade por
 * operação). O Dealernet leva de 0,3 a 3 s por chamada e a tela repete as mesmas consultas
 * a cada clique; sem isso, a agenda do dia refaz dezenas de chamadas iguais.
 * Agenda do dia e abertura de O.S. nunca passam por aqui.
 */
const VALIDADE_CACHE = {
  GETDADOSCLIENTE: 600,
  USUARIOGET: 86400,
  TMOCONSULTA: 86400,
  TMOVALOR: 600,
  PRODUTOVALOR: 300,
  PRODUTOESTOQUE: 120,
  OFICINAKIT: 300,
  ITEMAVALIACAOGET: 3600,
  // Cadastro de lojas e tipos de O.S. mudam raramente.
  EMPRESAGET: 86400,
  TIPOOS: 86400,
  // FastService: TMO e kit com preço do Tipo de O.S.; peça com estoque.
  TMO: 600,
  KIT: 300,
  PRODUTO: 120,
  // O.S. do Dealernet: tabelas de apoio mudam pouco; a O.S. em si é sempre lida de novo.
  USUARIOS: 86400,
  AGENDAMENTOOCUPACAOPRODUTIVO: 600,
  MOTIVOPARADA: 86400,
  CONDICAOPAGAMENTO: 86400,
}
const CACHE_MAXIMO = 1500

function cacheLer(chave) {
  try {
    const bruto = $app.store().get(chave)
    if (!bruto) return null
    const item = JSON.parse(bruto)
    return item.expira > Date.now() ? item.raw : null
  } catch (_) {
    return null
  }
}

function cacheGravar(chave, raw, segundos) {
  try {
    const store = $app.store()
    store.set(chave, JSON.stringify({ expira: Date.now() + segundos * 1000, raw: raw }))

    // Lista das nossas chaves, pra limitar o tamanho sem tocar no resto do store do app.
    let chaves = []
    try {
      chaves = JSON.parse(store.get('wf:chaves') || '[]')
    } catch (_) {}
    if (chaves.indexOf(chave) < 0) chaves.push(chave)
    while (chaves.length > CACHE_MAXIMO) store.remove(chaves.shift())
    store.set('wf:chaves', JSON.stringify(chaves))
  } catch (_) {}
}

/**
 * Chama uma operação. Devolve { ok, status, raiz, erro }. Nunca lança.
 * cfg.forcar ignora o que está em memória; cfg.soCache não vai ao Dealernet (devolve
 * ok: false quando não há resposta guardada).
 */
/**
 * Webservices do Workflow usados: aws_oficina (padrão), aws_fastserviceapi (consultas do
 * FastService, ex.: tipos de O.S. por loja) e aws_faturamento (faturar, cancelar e reabrir a
 * O.S.). Mesmo endereço base, usuário e senha.
 */
const SERVICOS = {
  oficina: { classe: 'WS_Oficina', acao: 'AWS_OFICINA', arquivo: '' },
  fastservice: {
    classe: 'WS_FastServiceApi',
    acao: 'AWS_FASTSERVICEAPI',
    arquivo: 'aws_fastserviceapi.aspx',
  },
  faturamento: {
    classe: 'WS_Faturamento',
    acao: 'AWS_FATURAMENTO',
    arquivo: 'aws_faturamento.aspx',
  },
}

function chamar(cfg, operacao, corpo, servico) {
  const ws = SERVICOS[servico || 'oficina']
  const url = ws.arquivo ? cfg.url.replace(/[^/]+\.aspx$/i, ws.arquivo) : cfg.url
  const validade = VALIDADE_CACHE[operacao] || 0
  // A senha não entra na chave.
  const chave = validade
    ? 'wf:' +
      url +
      '|' +
      cfg.usuario +
      '|' +
      operacao +
      '|' +
      corpo.split(credenciais(cfg)).join('')
    : ''
  if (validade && !cfg.forcar) {
    const guardado = cacheLer(chave)
    if (guardado) return { ok: true, status: 200, raiz: parseXml(guardado), erro: '', cache: true }
  }
  if (validade && cfg.soCache) {
    return { ok: false, status: 0, raiz: null, erro: '', semCache: true }
  }

  const envelope =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:deal="DealerNet">' +
    '<soapenv:Body><deal:' +
    ws.classe +
    '.' +
    operacao +
    '>' +
    corpo +
    '</deal:' +
    ws.classe +
    '.' +
    operacao +
    '>' +
    '</soapenv:Body></soapenv:Envelope>'

  try {
    const res = $http.send({
      url: url,
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: '"DealerNetaction/' + ws.acao + '.' + operacao + '"',
      },
      body: envelope,
      // Varreduras longas (cardápio) usam um limite menor por chamada.
      timeout: cfg.timeout || 60,
    })
    const raw = res.raw || ''
    if (res.statusCode < 200 || res.statusCode >= 300) {
      const titulo = /<title>([^<]*)/.exec(raw)
      return {
        ok: false,
        status: res.statusCode,
        raiz: null,
        erro:
          'Dealernet retornou HTTP ' +
          res.statusCode +
          (titulo ? ': ' + xmlUnescape(titulo[1]).trim() : ''),
      }
    }
    // TMO não encontrado não é guardado: ele pode ser cadastrado no DMS em seguida.
    if (validade && (operacao !== 'TMOCONSULTA' || raw.indexOf('<SDT_TMO') >= 0)) {
      cacheGravar(chave, raw, validade)
    }
    return { ok: true, status: res.statusCode, raiz: parseXml(raw), erro: '', raw: raw }
  } catch (err) {
    return { ok: false, status: 0, raiz: null, erro: 'Falha ao contatar o Dealernet: ' + err }
  }
}

/** Sdt_oficina_retorno: Status 1 = ok; a mensagem pode vir preenchida mesmo com sucesso. */
function retorno(raiz) {
  const r = achar(raiz, 'Sdt_oficina_retorno')
  return {
    status: txt(r, 'Status'),
    mensagem: txt(r, 'Mensagem').trim(),
    chave: num(r, 'Chave'),
  }
}

module.exports = {
  configDaIntegracao: configDaIntegracao,
  campos: campos,
  achar: achar,
  filho: filho,
  filhos: filhos,
  txt: txt,
  num: num,
  bool: bool,
  codigoEmpresaDms: codigoEmpresaDms,
  carregarConfig: carregarConfig,
  credenciais: credenciais,
  chamar: chamar,
  retorno: retorno,
}
