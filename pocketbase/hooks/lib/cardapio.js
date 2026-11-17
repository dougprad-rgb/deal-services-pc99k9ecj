/**
 * lib/cardapio.js
 *
 * Fontes do cardápio por modelo:
 *  - versões do Dealernet pelo FastService (MODELOVEICULO), da marca da loja;
 *  - foto do modelo no Wikimedia Commons (licença livre para uso comercial, com crédito do
 *    autor). Só consultas: nada é gravado no Dealernet nem no Commons.
 */
const wf = require(`${__hooks}/lib/dealernet.js`)
const nomes = require(`${__hooks}/lib/cardapio_nomes.js`)

const COMMONS = 'https://commons.wikimedia.org/w/api.php'
// O Commons pede um User-Agent que identifique o sistema.
const AGENTE = 'DealsysServices/1.0 (https://dealservices.dealsys.com.br)'

/** Versões (ModeloVeiculo) da marca no Dealernet, já com a família. */
function versoesDoDealernet(cfg, marca, descricao) {
  const res = wf.chamar(
    cfg,
    'MODELOVEICULO',
    wf.credenciais(cfg) +
      wf.campos([
        [
          'Sdt_fsmodeloveiculoin',
          {
            xml: wf.campos([
              ['ModeloVeiculo_Codigo', 0],
              ['ModeloVeiculo_Descricao', String(descricao || '')],
              ['Marca_Descricao', String(marca || '').trim()],
              ['ModeloMontadora_Codigo', ''],
            ]),
          },
        ],
      ]),
    'fastservice',
  )
  if (!res.ok) return { ok: false, erro: res.erro, versoes: [] }
  const itens = wf.filhos(wf.achar(res.raiz, 'Sdt_fsmodeloveiculoout'), 'SDT_FSModeloVeiculoOut')
  const versoes = itens
    .filter((v) => wf.num(v, 'ModeloVeiculo_Codigo'))
    .map((v) => ({
      codigo: wf.num(v, 'ModeloVeiculo_Codigo'),
      descricao: wf.txt(v, 'ModeloVeiculo_Descricao').trim(),
      codigo_montadora: wf.txt(v, 'ModeloMontadora_Codigo').trim(),
      familia_codigo: wf.num(v, 'FamiliaModelo_Codigo'),
      familia: wf.txt(v, 'FamiliaModelo_Descricao').trim(),
      marca: wf.txt(v, 'Marca_Descricao').trim(),
    }))
  const mensagem = itens.length && !versoes.length ? wf.txt(itens[0], 'Mensagem') : ''
  return { ok: true, erro: mensagem, versoes: versoes }
}

/** O MODELOVEICULO devolve no máximo 50 versões por consulta (e não em ordem alfabética). */
const LIMITE_WS = 50
/**
 * Caracteres que vêm depois de um começo de descrição. O filtro do Dealernet é o LIKE do SQL
 * Server ("começa com"), que aceita listas entre colchetes: [ABC]. O "-" vai no fim da lista
 * (no meio seria faixa).
 */
const CARACTERES = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZÁÀÂÃÉÊÍÓÔÕÚÇ .,/()+&-'.split('')

/** Texto literal num padrão LIKE ("%", "_" e "[" viram literais). */
const literal = (t) => t.replace(/[%_[]/g, (c) => '[' + c + ']')

/** Lista entre colchetes, com o "-" no fim. */
const lista = (cs) => {
  const semHifen = cs.filter((c) => c !== '-')
  return '[' + semHifen.join('') + (cs.length !== semHifen.length ? '-' : '') + ']'
}

/** Maior começo comum dos textos (em maiúsculas, como o LIKE compara). */
function comecoComum(textos) {
  if (!textos.length) return ''
  let comum = textos[0].toUpperCase()
  textos.forEach((t) => {
    const u = t.toUpperCase()
    let i = 0
    while (i < comum.length && i < u.length && comum[i] === u[i]) i++
    comum = comum.slice(0, i)
  })
  return comum
}

/**
 * Todas as versões da marca. Cada consulta pede "começo + um caractere de uma lista"; se
 * voltar cheia (50), a lista é dividida ao meio. Com um caractere só, salta para o começo
 * comum das 50 que vieram (ex.: "PALIO WEEKEND ADVENTURE 1.8") e, para não perder nada, pede
 * em cada letra saltada o que segue com outro caractere ("[^x]"). Um pedido à parte pega o
 * que tem caractere fora da lista. Não depende da ordem da resposta. Para em `limiteMs`
 * (completa = false: o que faltar fica para a próxima vez).
 */
function todasAsVersoes(cfg, marca, limiteMs) {
  const inicio = Date.now()
  const porCodigo = {}
  const todos = lista(CARACTERES).slice(1, -1)
  const fila = [
    { prefixo: '', cs: CARACTERES },
    { prefixo: '', fora: true },
  ]
  let consultas = 0
  let completa = true
  while (fila.length) {
    if (Date.now() - inicio > (limiteMs || 60000)) {
      completa = false
      break
    }
    const no = fila.shift()
    const resto = no.fora
      ? '[^' + todos + ']'
      : no.exceto
        ? '[^' + literal(no.exceto).replace(/^\[(.)\]$/, '$1') + ']'
        : lista(no.cs)
    // Uso moderado do Dealernet: uma consulta por vez, com uma pausa curta entre elas.
    if (consultas) sleep(50)
    const r = versoesDoDealernet(cfg, marca, literal(no.prefixo) + resto)
    consultas++
    if (!r.ok) {
      // Falha no meio: aproveita o que veio (o cron completa depois).
      if (!Object.keys(porCodigo).length) {
        return { ok: false, erro: r.erro, versoes: [], consultas: consultas }
      }
      completa = false
      break
    }
    r.versoes.forEach((v) => (porCodigo[v.codigo] = v))
    if (r.versoes.length < LIMITE_WS) continue
    if (no.fora) {
      completa = false
    } else if (no.exceto) {
      // "Qualquer um menos x" cheio: vira a lista sem o x mais o pedido de fora da lista.
      fila.unshift({ prefixo: no.prefixo, fora: true })
      fila.unshift({ prefixo: no.prefixo, cs: CARACTERES.filter((c) => c !== no.exceto) })
    } else if (no.cs.length > 1) {
      const meio = Math.ceil(no.cs.length / 2)
      fila.unshift({ prefixo: no.prefixo, cs: no.cs.slice(meio) })
      fila.unshift({ prefixo: no.prefixo, cs: no.cs.slice(0, meio) })
    } else {
      const base = no.prefixo + no.cs[0]
      let comum = comecoComum(r.versoes.map((v) => v.descricao))
      if (comum.indexOf(base.toUpperCase()) !== 0) comum = base
      comum = comum.slice(0, 60)
      if (comum.length >= 60) {
        completa = false
        continue
      }
      fila.unshift({ prefixo: comum, fora: true })
      fila.unshift({ prefixo: comum, cs: CARACTERES })
      for (let k = base.length; k < comum.length; k++) {
        fila.unshift({ prefixo: comum.slice(0, k), exceto: comum[k] })
      }
    }
  }
  const versoes = Object.keys(porCodigo).map((k) => porCodigo[k])
  return { ok: true, erro: '', versoes: versoes, consultas: consultas, completa: completa }
}

/** Modelos comerciais da marca (versões agrupadas). */
function modelosDoDealernet(cfg, marca, limiteMs) {
  const r = todasAsVersoes(cfg, marca, limiteMs)
  if (!r.ok) return { ok: false, erro: r.erro, modelos: [], total_versoes: 0 }
  return {
    ok: true,
    erro: r.erro,
    modelos: nomes.agrupar(r.versoes, marca),
    total_versoes: r.versoes.length,
    consultas: r.consultas,
    completa: r.completa,
  }
}

/** Fotos candidatas no Commons para o modelo, da mais provável para a menos. */
function fotosNoCommons(busca, limite) {
  const params = {
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: busca + ' filetype:bitmap',
    gsrlimit: '30',
    prop: 'imageinfo',
    iiprop: 'url|size|extmetadata',
    iiurlwidth: '960',
    iiextmetadatafilter: 'LicenseShortName|Artist|Credit',
  }
  const qs = Object.keys(params)
    .map((k) => k + '=' + encodeURIComponent(params[k]))
    .join('&')
  let res
  try {
    res = $http.send({
      url: COMMONS + '?' + qs,
      method: 'GET',
      headers: { 'User-Agent': AGENTE, Accept: 'application/json' },
      timeout: 15,
    })
  } catch (err) {
    return {
      ok: false,
      erro: 'Wikimedia Commons fora do ar: ' + (err.message || err),
      fotos: [],
    }
  }
  if (res.statusCode !== 200) {
    return {
      ok: false,
      erro: 'Wikimedia Commons respondeu ' + res.statusCode,
      fotos: [],
    }
  }
  let dados = res.json
  if (!dados) {
    try {
      dados = JSON.parse(res.raw || '')
    } catch (_) {
      return {
        ok: false,
        erro: 'Resposta inválida do Wikimedia Commons.',
        fotos: [],
      }
    }
  }
  const paginas = (dados.query && dados.query.pages) || {}
  const candidatos = Object.keys(paginas)
    .map((k) => paginas[k])
    .filter((p) => p.imageinfo && p.imageinfo[0])
    .map((p) => {
      const i = p.imageinfo[0]
      const meta = i.extmetadata || {}
      const valor = (n) => (meta[n] && meta[n].value) || ''
      return {
        titulo: String(p.title || '').replace(/^File:/, ''),
        url: i.thumburl || i.url,
        largura: i.width || 0,
        altura: i.height || 0,
        licenca: nomes.textoSimples(valor('LicenseShortName')),
        autor: nomes.textoSimples(valor('Artist')) || nomes.textoSimples(valor('Credit')),
        pagina: i.descriptionurl || '',
      }
    })
  return {
    ok: true,
    erro: '',
    fotos: nomes.ordenarFotos(candidatos, busca).slice(0, limite || 6),
  }
}

/**
 * Traz do Dealernet e grava os modelos da loja (mantém nome editado, foto e pacotes).
 * Modelo que sumiu do Dealernet sai, a não ser que tenha pacote; só com a varredura completa.
 */
function sincronizarLoja(empresaId, marca, limiteMs) {
  let cfg
  try {
    cfg = wf.carregarConfig(empresaId)
  } catch (err) {
    return { ok: false, erro: err.message || String(err) }
  }
  cfg.forcar = true
  cfg.timeout = 20
  // Uma varredura por loja de cada vez (a tela e o cron não disputam o Dealernet).
  const trava = 'cardapio:sincronizando:' + empresaId
  const desde = Number($app.store().get(trava) || 0)
  if (desde && Date.now() - desde < 10 * 60000) {
    return {
      ok: false,
      erro: 'A lista de modelos já está sendo atualizada. Tente em alguns minutos.',
    }
  }
  $app.store().set(trava, String(Date.now()))
  try {
    const r = modelosDoDealernet(cfg, marca, limiteMs)
    const gravado = gravarModelos(empresaId, marca, r)
    // Varredura completa: anota o maior código de hoje (o corte de 2 anos se calcula sozinho).
    if (gravado.ok && r.completa) {
      try {
        const maior = r.modelos.reduce((m, g) => Math.max(m, g.mais_recente || 0), 0)
        const empresa = $app.findRecordById('empresas', empresaId)
        let marcos = []
        try {
          marcos = JSON.parse(empresa.getString('cardapio_marcos') || '[]') || []
        } catch (_) {}
        empresa.set('cardapio_marcos', nomes.novoMarco(marcos, new Date().toISOString(), maior))
        $app.save(empresa)
      } catch (_) {}
    }
    return gravado
  } finally {
    $app.store().remove(trava)
  }
}

function gravarModelos(empresaId, marca, r) {
  if (!r.ok) return { ok: false, erro: r.erro }
  if (!r.modelos.length) {
    return {
      ok: false,
      erro: r.erro || 'Nenhum modelo da marca ' + marca + ' no Dealernet.',
    }
  }
  const existentes = {}
  $app
    .findRecordsByFilter('cardapio_modelos', 'empresa_id = {:e}', '', 5000, 0, {
      e: empresaId,
    })
    .forEach((m) => (existentes[m.getString('chave')] = m))
  const comPacote = {}
  $app
    .findRecordsByFilter('cardapio_pacotes', 'empresa_id = {:e}', '', 5000, 0, {
      e: empresaId,
    })
    .forEach((p) => (comPacote[p.getString('modelo_chave')] = true))
  const col = $app.findCollectionByNameOrId('cardapio_modelos')
  $app.runInTransaction((tx) => {
    r.modelos.forEach((mod) => {
      let rec = existentes[mod.chave]
      if (!rec) {
        rec = new Record(col)
        rec.set('empresa_id', empresaId)
        rec.set('chave', mod.chave)
        rec.set('foto_situacao', 'pendente')
      }
      if (!rec.getBool('nome_manual')) {
        rec.set('nome', mod.nome)
        rec.set('busca', mod.busca)
      }
      // Varredura parcial: soma às versões já gravadas (o que não veio pode só não ter sido lido).
      let versoes = mod.versoes
      if (!r.completa && rec.id) {
        const porCodigo = {}
        let antigas = []
        try {
          antigas = JSON.parse(rec.getString('versoes') || '[]') || []
        } catch (_) {}
        antigas.concat(mod.versoes).forEach((v) => (porCodigo[v.codigo] = v))
        versoes = Object.keys(porCodigo)
          .map((k) => porCodigo[k])
          .sort((a, b) => b.codigo - a.codigo)
      }
      rec.set('versoes', versoes)
      tx.save(rec)
      delete existentes[mod.chave]
    })
    if (!r.completa) return
    Object.keys(existentes).forEach((chave) => {
      if (comPacote[chave]) {
        existentes[chave].set('versoes', [])
        tx.save(existentes[chave])
      } else tx.delete(existentes[chave])
    })
  })
  return {
    ok: true,
    total_versoes: r.total_versoes,
    completa: r.completa,
    consultas: r.consultas,
  }
}

/** Lojas com a varredura do Dealernet pela metade (em memória; o cron semanal cobre reinícios). */
const CHAVE_INCOMPLETAS = 'cardapio:incompletas'
function lojasIncompletas() {
  try {
    return JSON.parse($app.store().get(CHAVE_INCOMPLETAS) || '[]')
  } catch (_) {
    return []
  }
}
function marcarIncompleta(empresaId, incompleta) {
  const lista = lojasIncompletas().filter((id) => id !== empresaId)
  if (incompleta) lista.push(empresaId)
  $app.store().set(CHAVE_INCOMPLETAS, JSON.stringify(lista))
}

module.exports = {
  lojasIncompletas: lojasIncompletas,
  marcarIncompleta: marcarIncompleta,
  sincronizarLoja: sincronizarLoja,
  versoesDoDealernet: versoesDoDealernet,
  todasAsVersoes: todasAsVersoes,
  modelosDoDealernet: modelosDoDealernet,
  fotosNoCommons: fotosNoCommons,
}
