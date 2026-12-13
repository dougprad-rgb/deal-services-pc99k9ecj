/**
 * lib/cardapio_grupos.js — regras dos cardápios (Cadastro › Cardápios). Lib pura.
 *
 * normalizar(dados, atual, ctx) → { erro } | { cardapio }
 *   Limpa o que vem da tela. Campos ausentes mantêm o valor atual. ctx:
 *   { modelos: { chave: [códigos das versões] }, ocupados: { chave: 'nome do outro cardápio' },
 *     novaChave: () => string }
 * paraModelo(cardapio, modeloChave, versaoCodigo) → pacotes do cardápio para o modelo (com o
 *   preço do modelo) ou null se o cardápio não atende o modelo/versão.
 * revisoesParaModelo(cardapio, modeloChave) → abas do cardápio (Manutenção, 10.000 km…) com os
 *   itens da montadora daquele modelo (ou os de "todos os modelos").
 *
 * Montagem (vale para qualquer marca): cada revisão tem itens da montadora, que variam por
 * modelo e entram em todos os níveis; cada nível (pacote) soma os seus kits extras. Um nível
 * sem extras é o "Fábrica" (só o da montadora).
 */
const MAX_PACOTES = 10
const MAX_KITS = 30
const MAX_REVISOES = 30
const TODOS = '*'
const CORES = ['ciano', 'verde', 'amarelo', 'laranja', 'roxo', 'cinza']

const texto = (v, max) =>
  String(v === null || v === undefined ? '' : v)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
const inteiro = (v) => parseInt(v, 10) || 0
const dinheiro = (v) => {
  const n = typeof v === 'string' ? Number(v.replace(/\./g, '').replace(',', '.')) : Number(v)
  return n > 0 ? Math.round(n * 100) / 100 : 0
}

const kits = (lista) =>
  (Array.isArray(lista) ? lista : [])
    .map((k) => ({
      tipo: 'kit',
      codigo: inteiro(k && k.codigo),
      descricao: texto(k && k.descricao, 200),
      valor: dinheiro(k && k.valor),
    }))
    .filter((k, j, l) => k.codigo > 0 && l.findIndex((x) => x.codigo === k.codigo) === j)

function normalizar(dados, atual, ctx) {
  const d = dados || {}
  const a = atual || {
    nome: '',
    ativo: true,
    modelos: [],
    pacotes: [],
    precos: {},
    revisoes: [],
    fabrica: {},
  }
  const out = {
    nome: d.nome === undefined ? a.nome : texto(d.nome, 80),
    ativo: d.ativo === undefined ? a.ativo !== false : !!d.ativo,
    modelos: a.modelos || [],
    pacotes: a.pacotes || [],
    precos: a.precos || {},
    revisoes: a.revisoes || [],
    fabrica: a.fabrica || {},
  }
  if (!out.nome) return { erro: 'Informe o nome do cardápio.' }

  if (d.modelos !== undefined) {
    const vistos = {}
    const lista = []
    for (const m of Array.isArray(d.modelos) ? d.modelos : []) {
      const chave = String((m && m.chave) || '')
      if (!chave || vistos[chave]) continue
      vistos[chave] = true
      const validas = ctx.modelos[chave]
      if (!validas) return { erro: 'Modelo não encontrado: ' + chave + '.' }
      if (ctx.ocupados[chave]) {
        return {
          erro: 'O modelo ' + chave + ' já está no cardápio "' + ctx.ocupados[chave] + '".',
        }
      }
      const versoes = (Array.isArray(m.versoes) ? m.versoes : [])
        .map(inteiro)
        .filter((v, i, l) => v > 0 && validas.indexOf(v) >= 0 && l.indexOf(v) === i)
      lista.push({ chave: chave, versoes: versoes })
    }
    out.modelos = lista
  }

  if (d.pacotes !== undefined) {
    const lista = Array.isArray(d.pacotes) ? d.pacotes : []
    if (lista.length > MAX_PACOTES)
      return { erro: 'Um cardápio pode ter até ' + MAX_PACOTES + ' pacotes.' }
    const pacotes = []
    for (let i = 0; i < lista.length; i++) {
      const p = lista[i] || {}
      const nome = texto(p.nome, 40)
      if (!nome) return { erro: 'Informe o nome de cada pacote.' }
      const itens = kits(p.itens)
      if (itens.length > MAX_KITS)
        return { erro: 'O pacote ' + nome + ' pode ter até ' + MAX_KITS + ' kits.' }
      pacotes.push({
        chave: texto(p.chave, 20) || ctx.novaChave(),
        nome: nome,
        ordem: p.ordem === undefined ? i + 1 : inteiro(p.ordem),
        tipo_os: inteiro(p.tipo_os),
        descricao: texto(p.descricao, 300),
        itens: itens,
        preco: dinheiro(p.preco),
        cor: CORES.indexOf(p.cor) >= 0 ? p.cor : '',
        parcelas: Math.min(24, Math.max(0, inteiro(p.parcelas))),
      })
    }
    out.pacotes = pacotes
  }

  // Abas: serviços (Manutenção, Funilaria…) e revisões por km/tempo, com o nome que a loja usa.
  if (d.revisoes !== undefined) {
    const lista = Array.isArray(d.revisoes) ? d.revisoes : []
    if (lista.length > MAX_REVISOES)
      return { erro: 'Um cardápio pode ter até ' + MAX_REVISOES + ' revisões ou serviços.' }
    const revisoes = []
    for (let i = 0; i < lista.length; i++) {
      const r = lista[i] || {}
      const nome = texto(r.nome, 60)
      if (!nome) return { erro: 'Informe o nome de cada revisão ou serviço.' }
      if (revisoes.some((x) => x.nome.toUpperCase() === nome.toUpperCase()))
        return { erro: 'A revisão "' + nome + '" está repetida.' }
      revisoes.push({
        chave: texto(r.chave, 20) || ctx.novaChave(),
        nome: nome,
        ordem: r.ordem === undefined ? i + 1 : inteiro(r.ordem),
      })
    }
    out.revisoes = revisoes
  }

  // Itens da montadora: { modelo | '*': { revisão: [kits] } }, só de modelos e revisões que
  // existem no cardápio.
  const origemFab = d.fabrica !== undefined ? d.fabrica || {} : out.fabrica
  const fabrica = {}
  const chavesModelo = [TODOS].concat(out.modelos.map((m) => m.chave))
  for (const mk of chavesModelo) {
    const linha = origemFab[mk] || {}
    for (const r of out.revisoes) {
      const lista = kits(linha[r.chave])
      if (lista.length > MAX_KITS)
        return {
          erro: 'A revisão ' + r.nome + ' pode ter até ' + MAX_KITS + ' itens da montadora.',
        }
      if (lista.length) {
        fabrica[mk] = fabrica[mk] || {}
        fabrica[mk][r.chave] = lista
      }
    }
  }
  out.fabrica = fabrica

  // Preço por modelo: só dos modelos e pacotes que existem; vazio/zero = preço do pacote.
  const origem = d.precos !== undefined ? d.precos || {} : out.precos
  const precos = {}
  out.modelos.forEach((m) => {
    const linha = origem[m.chave] || {}
    out.pacotes.forEach((p) => {
      const v = dinheiro(linha[p.chave])
      if (v) {
        precos[m.chave] = precos[m.chave] || {}
        precos[m.chave][p.chave] = v
      }
    })
  })
  out.precos = precos
  return { cardapio: out }
}

function paraModelo(cardapio, modeloChave, versaoCodigo) {
  if (!cardapio || cardapio.ativo === false) return null
  const m = (cardapio.modelos || []).filter((x) => x.chave === modeloChave)[0]
  if (!m) return null
  const versao = inteiro(versaoCodigo)
  if (versao && m.versoes.length && m.versoes.indexOf(versao) < 0) return null
  const linha = (cardapio.precos || {})[modeloChave] || {}
  return (cardapio.pacotes || [])
    .slice()
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome))
    .map((p) => ({
      id: cardapio.id + ':' + p.chave,
      modelo_chave: modeloChave,
      nome: p.nome,
      ordem: p.ordem,
      tipo_os: p.tipo_os,
      descricao: p.descricao,
      itens: p.itens,
      preco: linha[p.chave] || p.preco || 0,
      cor: p.cor || '',
      parcelas: p.parcelas || 0,
      versoes: m.versoes,
      cardapio: { id: cardapio.id, nome: cardapio.nome },
    }))
}

function revisoesParaModelo(cardapio, modeloChave) {
  const fab = (cardapio && cardapio.fabrica) || {}
  const doModelo = fab[modeloChave] || {}
  const deTodos = fab[TODOS] || {}
  return ((cardapio && cardapio.revisoes) || [])
    .slice()
    .sort((a, b) => a.ordem - b.ordem)
    .map((r) => ({
      chave: r.chave,
      nome: r.nome,
      ordem: r.ordem,
      // O do modelo vale no lugar do de "todos os modelos".
      fabrica: doModelo[r.chave] || deTodos[r.chave] || [],
    }))
}

module.exports = {
  normalizar: normalizar,
  paraModelo: paraModelo,
  revisoesParaModelo: revisoesParaModelo,
  MAX_PACOTES: MAX_PACOTES,
  CORES: CORES,
}
