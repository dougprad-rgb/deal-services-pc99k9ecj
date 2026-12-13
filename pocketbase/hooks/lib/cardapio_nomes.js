/**
 * lib/cardapio_nomes.js
 *
 * Regras locais (sem serviço externo nem IA paga) do cardápio por modelo:
 *  - agrupa as versões do Dealernet (ModeloVeiculo) no modelo comercial, pela família do
 *    Dealernet ou, quando a família não serve ("A CLASSIFICAR", "USADOS"), pela descrição e
 *    pelo prefixo do código da montadora (ModeloVeiculo_ModeloMarca);
 *  - monta o nome pesquisável ("Fiat Toro") para buscar a foto no Wikimedia Commons;
 *  - ordena pelo cadastro mais recente (maior código do modelo no Dealernet);
 *  - escolhe, entre as fotos encontradas, a que mais parece o carro inteiro por fora.
 */

const sem = (t) =>
  String(t || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()

/** Famílias que não dizem qual é o carro. */
const FAMILIA_INVALIDA =
  /CLASSIFICAR|USAD|SEMI.?NOV|DIVERSOS|OUTRAS|OUTROS|GENERIC|GERAL|DEMONSTRA|TESTE|CADASTRO AUTOM|^\W*$/

/** Marcas que aparecem como "MARCA/MODELO" na descrição ou como nome de família. */
const MARCAS = [
  'ALFA ROMEO',
  'AUDI',
  'BMW',
  'BYD',
  'CHERY',
  'CHEVROLET',
  'CHRYSLER',
  'CITROEN',
  'DODGE',
  'FIAT',
  'FORD',
  'GM',
  'GWM',
  'GREAT WALL',
  'HONDA',
  'HYUNDAI',
  'JAC',
  'JEEP',
  'KIA',
  'LAND ROVER',
  'MERCEDES-BENZ',
  'MERCEDES',
  'MITSUBISHI',
  'NISSAN',
  'PEUGEOT',
  'RAM',
  'RENAULT',
  'TOYOTA',
  'VOLKSWAGEN',
  'VW',
  'VOLVO',
]

/**
 * Modelos de outra marca que o Dealernet às vezes cadastra na marca da loja (ex.: Jeep e
 * RAM na FIAT, pelo grupo Stellantis). A chave é a marca verdadeira.
 */
const MODELOS_DE_MARCA = {
  JEEP: ['RENEGADE', 'COMPASS', 'COMMANDER', 'AVENGER', 'WRANGLER', 'CHEROKEE', 'GLADIATOR'],
  RAM: ['RAMPAGE', 'RAM'],
  PEUGEOT: ['208', '2008', '3008', '5008', 'PARTNER', 'EXPERT', 'BOXER'],
  CITROEN: ['C3', 'C4', 'AIRCROSS', 'JUMPY', 'JUMPER', 'BERLINGO', 'BASALT'],
  CHRYSLER: ['300C', 'TOWN'],
  DODGE: ['JOURNEY', 'DURANGO'],
}

/** Cadastro de um chassi específico, não de um modelo. */
const eChassi = (descricao) => /^CHASSI\b/.test(sem(descricao))

/** Segunda palavra que faz parte do nome do modelo (SONG PRO, DOLPHIN MINI, PULSE ABARTH...). */
const COMPLEMENTOS = new Set(['PRO', 'PLUS', 'MINI', 'MAX', 'WEEKEND', 'ABARTH'])
const PREFIXO_MODELO = new Set(['GRAND'])
/** "NOVA STRADA" é a Strada: o "novo" não muda o modelo. */
const NOVO = new Set(['NOVA', 'NOVO', 'NEW', 'AUT', 'I'])

/** Palavras que nunca são nome de modelo (motor, câmbio, códigos, versões). */
const RUIDO =
  /^(EX\d+|\d+[.,]\d*[A-Z]*|0\d+|\d+V|\d+P|\d+CV|FLEX|FX|MT\d?|AT\d?|CVT|TURBO|T\d+|4X[24]|4WD|AWD|CD|CS|CE|CL|FIRE|MPI|ALCOOL|GASOLINA|DIESEL|FURGAO|PICK|PICK-UP|CAMINHAO|CAM|MEC|CABINE|COR-?[A-Z]*|TODOS|TODAS)$/

function titulo(t) {
  return sem(t)
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map((p) => (/\d/.test(p) || (p.length <= 4 && !/[aeiou]/.test(p)) ? p.toUpperCase() : p))
    .map((p) => (p === p.toUpperCase() ? p : p[0].toUpperCase() + p.slice(1)))
    .join(' ')
}

/** "FIAT TORO (226)" -> "TORO"; "PALIO / SIENA (178)" -> "PALIO"; "FIAT/ARGO" -> "ARGO". */
function limparFamilia(familia, marca) {
  let f = sem(familia)
    .replace(/\(.*?\)/g, ' ')
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean)
  const m = sem(marca)
  // "FIAT/ARGO": a primeira parte é a marca.
  if (f.length > 1 && m && f[0] === m) f = f.slice(1)
  let nome = (f[0] || '').trim()
  if (m && nome.indexOf(m + ' ') === 0) nome = nome.slice(m.length + 1)
  if (m && nome === m) nome = ''
  return nome.replace(/\s+/g, ' ').trim()
}

/** Modelo a partir da descrição da versão ("JEEP/AVENGER ALTIT HYB" -> "AVENGER"). */
function modeloDaDescricao(descricao, marca) {
  let d = sem(descricao)
  const m = sem(marca)
  if (d.indexOf('/') > 0) d = d.slice(d.indexOf('/') + 1)
  const palavras = d
    .replace(/[^A-Z0-9 -]/g, ' ')
    .split(' ')
    .map((p) => p.replace(/-\d+$/, ''))
    .filter((p) => p && p !== '-' && !RUIDO.test(p) && p !== m && !NOVO.has(p))
  if (!palavras.length) return ''
  let nome = palavras[0]
  if (PREFIXO_MODELO.has(nome) && palavras[1]) nome += ' ' + palavras[1]
  else if (palavras[1] && COMPLEMENTOS.has(palavras[1])) nome += ' ' + palavras[1]
  return nome
}

/**
 * Modelo comercial de uma versão do Dealernet.
 * Devolve { chave, nome, busca } ou null (cadastro de chassi, sem nome aproveitável).
 *  - chave: agrupa as versões pelo nome do modelo ("n:TORO")
 *  - nome:  para a tela ("Fiat Toro")
 *  - busca: para o Wikimedia Commons ("Fiat Toro")
 */
function modeloComercial(versao, marca) {
  if (eChassi(versao.descricao) || FAMILIA_INVALIDA.test(sem(versao.descricao))) return null
  const familiaOk = versao.familia && !FAMILIA_INVALIDA.test(sem(versao.familia))
  let base = familiaOk ? modeloDaDescricao(limparFamilia(versao.familia, marca), marca) : ''
  if (!base) base = modeloDaDescricao(versao.descricao, marca)
  if (!base) return null
  // Pelo nome: famílias diferentes com o mesmo nome (ex.: duas "DUCATO") viram um modelo.
  const chave = 'n:' + sem(base)
  const nomeMarca = titulo(marca)
  const nome = (nomeMarca ? nomeMarca + ' ' : '') + titulo(base)
  return { chave: chave, nome: nome.trim(), busca: nome.trim() }
}

/**
 * A versão é da marca da loja? Fora: marca do Dealernet diferente, descrição "OUTRA/MODELO"
 * ("JEEP/AVENGER"; "I/" é importado e fica) e modelo conhecido de outra marca.
 */
function daMarca(versao, marca) {
  const m = sem(marca)
  if (!m) return true
  if (versao.marca && sem(versao.marca) !== m) return false
  const d = sem(versao.descricao)
  const barra = d.indexOf('/')
  if (barra > 0) {
    const antes = d
      .slice(0, barra)
      .replace(/^EX\d+ /, '')
      .trim()
    if (antes !== m && MARCAS.indexOf(antes) >= 0) return false
  }
  const familia = sem(versao.familia)
    .replace(/\(.*?\)/g, ' ')
    .trim()
  if (familia !== m && MARCAS.indexOf(familia) >= 0) return false
  const palavras = modeloDaDescricao(versao.descricao, marca).split(' ')
  return !Object.keys(MODELOS_DE_MARCA).some(
    (outra) => outra !== m && palavras.some((p) => MODELOS_DE_MARCA[outra].indexOf(p) >= 0),
  )
}

/** Junta as versões por modelo comercial (só as da marca da loja). */
function agrupar(versoes, marca) {
  const grupos = {}
  const ordem = []
  versoes.forEach((v) => {
    if (!daMarca(v, marca)) return
    const m = modeloComercial(v, marca)
    if (!m) return
    if (!grupos[m.chave]) {
      grupos[m.chave] = {
        chave: m.chave,
        nome: m.nome,
        busca: m.busca,
        versoes: [],
      }
      ordem.push(m.chave)
    }
    grupos[m.chave].versoes.push({
      codigo: v.codigo,
      descricao: String(v.descricao || '').trim(),
      codigo_montadora: String(v.codigo_montadora || '').trim(),
      // Família do ERP (FamiliaModelo): usada no cadastro de kit para o modelo do veículo.
      familia: String(v.familia || '').trim(),
      familia_codigo: v.familia_codigo || 0,
    })
  })
  // Cadastro mais recente primeiro: o código do modelo no Dealernet cresce com a data de
  // cadastro (o webservice não traz a data), então maior código = cadastrado depois.
  const lista = ordem.map((c) => grupos[c])
  lista.forEach((g) => {
    g.versoes.sort((a, b) => b.codigo - a.codigo)
    g.mais_recente = g.versoes[0].codigo
  })
  return lista.sort((a, b) => b.mais_recente - a.mais_recente || a.nome.localeCompare(b.nome))
}

/** Código da versão cadastrada por último (maior código) de uma lista de versões. */
function maisRecente(versoes) {
  return (versoes || []).reduce((m, v) => Math.max(m, v.codigo || 0), 0)
}

// ------------------------------------------------------------------ fotos

/** Licenças do Commons que permitem uso comercial (o Commons não aceita NC nem ND). */
const LICENCA_OK = /^(CC[ -]BY|CC0|PUBLIC DOMAIN|PD|ATTRIBUTION)/

/** Foto que não mostra o carro inteiro por fora. */
const FOTO_RUIM =
  /INTERIOR|DASHBOARD|COCKPIT|CABIN|SEAT|ENGINE|MOTOR|TRUNK|BOOT|LOGO|BADGE|EMBLEM|WHEEL|RIM|DETAIL|HEADLIGHT|TAILLIGHT|LIGHT|CRASH|ACCIDENT|WRECK|BURN|POLICE|POLICIA|ESERCITO|ARMY|MILITAR|BOMBEIRO|FIRE BRIGADE|TAXI|AMBUL|RALLY|RACE|RACING|STOCK CAR|PROTOTYPE|CONCEPT|SKETCH|DRAWING|MINIATURE|TOY|MODEL KIT|DIECAST|MAP|DIAGRAM|PLATE|PLACA|KEY|MANUAL|BROCHURE|AD |ADVERT/

/** Tira HTML do crédito do autor. */
function textoSimples(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Ordena as fotos candidatas (do Commons) pela chance de ser o modelo, por fora e inteiro.
 * candidato: { titulo, url, largura, altura, licenca, autor, pagina }
 */
function ordenarFotos(candidatos, busca, anoAtual) {
  anoAtual = anoAtual || new Date().getFullYear()
  const palavras = sem(busca)
    .split(' ')
    .filter((p) => p.length > 1)
  return (
    candidatos
      .filter((c) => c.url && LICENCA_OK.test(sem(c.licenca)))
      .filter((c) => !FOTO_RUIM.test(' ' + sem(c.titulo).replace(/[_.-]/g, ' ') + ' '))
      .filter((c) => !c.largura || !c.altura || (c.largura >= 640 && c.largura > c.altura))
      .map((c) => {
        const t = ' ' + sem(c.titulo).replace(/[_.()-]/g, ' ') + ' '
        const acertos = palavras.filter((p) => t.indexOf(' ' + p + ' ') >= 0).length
        let pontos = acertos * 10
        if (acertos === palavras.length) pontos += 15
        if (/FRONT|FRENTE|FRONTAL|3 4|THREE QUARTER|LEFT|RIGHT|SIDE/.test(t)) pontos += 4
        // Foto de modelo atual vale mais: quanto mais novo o ano no título, melhor.
        const ano = /\b(19[89]\d|20[0-4]\d)\b/.exec(t)
        if (ano) pontos += Math.max(-6, Math.min(8, Number(ano[1]) - (anoAtual - 8)))
        if (/REAR|TRASEIRA|BACK/.test(t)) pontos -= 3
        return { c: c, pontos: pontos, acertos: acertos }
      })
      // Sem o nome do modelo no título, não é foto do modelo.
      .filter((x) => x.acertos >= Math.min(2, palavras.length) || x.acertos === palavras.length)
      .sort((a, b) => b.pontos - a.pontos)
      .map((x) => x.c)
  )
}

/**
 * Corte de "recente" (2 anos) em código de modelo: o maior código visto numa varredura de
 * 2 anos atrás ou mais (marcos gravados a cada varredura completa); sem histórico, o código
 * inicial configurado na loja; sem nada, 0 (mostra tudo).
 */
function corteRecente(marcos, codigoInicial, hojeIso, anos) {
  const limite = new Date(hojeIso)
  limite.setUTCFullYear(limite.getUTCFullYear() - (anos || 2))
  const antigos = (Array.isArray(marcos) ? marcos : [])
    .filter((m) => m && m.data && m.codigo && new Date(m.data) <= limite)
    .sort((a, b) => String(b.data).localeCompare(String(a.data)))
  if (antigos.length) return antigos[0].codigo
  return codigoInicial > 0 ? codigoInicial : 0
}

/** Acrescenta o marco de hoje (um por dia; guarda os últimos 400). */
function novoMarco(marcos, hojeIso, codigo) {
  const dia = String(hojeIso).slice(0, 10)
  const lista = (Array.isArray(marcos) ? marcos : []).filter((m) => m && m.data !== dia)
  lista.push({ data: dia, codigo: codigo })
  return lista.slice(-400)
}

module.exports = {
  corteRecente: corteRecente,
  novoMarco: novoMarco,
  sem: sem,
  titulo: titulo,
  eChassi: eChassi,
  limparFamilia: limparFamilia,
  modeloDaDescricao: modeloDaDescricao,
  modeloComercial: modeloComercial,
  daMarca: daMarca,
  agrupar: agrupar,
  maisRecente: maisRecente,
  textoSimples: textoSimples,
  ordenarFotos: ordenarFotos,
}
