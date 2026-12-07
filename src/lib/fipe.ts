/**
 * Veículo na tabela FIPE (Brasil API) para cadastrar no ERP: uma só busca por marca ou
 * modelo ("parati", "vw parati", "king gs"), a marca no nome do ERP e o modelo do ERP com a
 * mesma descrição da FIPE. A mesma regra no app (dealsys-mobile: src/lib/fipe.ts).
 */
export type OpcaoFipe = { codigo: string; nome: string }
export type VeiculoFipe = { marca: OpcaoFipe; modelo: OpcaoFipe }

export const semAcento = (t: string) =>
  (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()

/** Marcas mais vendidas (nomes da FIPE): os modelos delas entram na busca sem escolher a marca. */
export const MARCAS_COMUNS = [
  'FIAT',
  'VW - VOLKSWAGEN',
  'GM - CHEVROLET',
  'FORD',
  'TOYOTA',
  'HONDA',
  'HYUNDAI',
  'RENAULT',
  'NISSAN',
  'JEEP',
  'PEUGEOT',
  'CITROEN',
  'MITSUBISHI',
  'KIA MOTORS',
  'BYD',
  'CAOA CHERY',
]

/** Nome da marca no ERP: o que vem depois do traço ("VW - VolksWagen" -> "VOLKSWAGEN"). */
export function marcaNoErp(nomeFipe: string) {
  const n = semAcento(nomeFipe)
  return n.includes(' - ') ? n.split(' - ').slice(1).join(' - ') : n
}

/** Marcas comuns presentes na lista (a da loja primeiro). */
export function marcasComuns(marcas: OpcaoFipe[], marcaLoja = '') {
  const loja = semAcento(marcaLoja)
  const nomes = loja ? [loja, ...MARCAS_COMUNS] : MARCAS_COMUNS
  const out: OpcaoFipe[] = []
  for (const n of nomes) {
    const m = marcas.find((x) => semAcento(x.nome) === n || marcaNoErp(x.nome) === n)
    if (m && !out.includes(m)) out.push(m)
  }
  return out
}

/**
 * Busca "marca ou modelo": marcas cujo nome contém o termo e modelos (das marcas já
 * carregadas) que têm todas as palavras do termo no "marca + modelo". Modelos mais curtos
 * (mais próximos do termo) primeiro.
 */
export function buscarNaFipe(
  termo: string,
  marcas: OpcaoFipe[],
  modelosPorMarca: Record<string, OpcaoFipe[]>,
  limite = 30,
) {
  const t = semAcento(termo)
  if (t.length < 2) return { marcas: [] as OpcaoFipe[], modelos: [] as VeiculoFipe[] }
  const palavras = t.split(' ')
  const achadasMarcas = marcas.filter((m) => semAcento(m.nome).includes(t)).slice(0, 8)
  const modelos: VeiculoFipe[] = []
  for (const marca of marcas) {
    const lista = modelosPorMarca[marca.codigo]
    if (!lista) continue
    const nomeMarca = semAcento(marca.nome)
    for (const modelo of lista) {
      const texto = `${nomeMarca} ${semAcento(modelo.nome)}`
      if (palavras.every((p) => texto.includes(p))) modelos.push({ marca, modelo })
    }
  }
  modelos.sort((a, b) => a.modelo.nome.length - b.modelo.nome.length)
  return { marcas: achadasMarcas, modelos: modelos.slice(0, limite) }
}

/** Código do modelo do ERP com a mesma descrição do modelo da FIPE (0 se não houver). */
export function modeloErpIgual(
  modeloFipe: string,
  modelosErp: { codigo: number; descricao: string }[],
) {
  const alvo = semAcento(modeloFipe).replace(/\s+/g, '')
  return modelosErp.find((m) => semAcento(m.descricao).replace(/\s+/g, '') === alvo)?.codigo || 0
}

/** Primeira palavra do modelo da FIPE ("Parati 1.6 Mi" -> "PARATI"), para buscar no ERP. */
export const termoDoModelo = (modelo: string) => semAcento(modelo).split(/[^A-Z0-9]+/)[0] || ''

/**
 * Modelos do ERP do mais parecido com o da FIPE para o menos parecido: descrição igual
 * primeiro, depois os que têm mais palavras do modelo da FIPE (empate: o mais curto).
 */
export function ordenarPorSemelhanca<T extends { descricao: string }>(
  modeloFipe: string,
  lista: T[],
) {
  const alvo = semAcento(modeloFipe)
  const palavras = alvo.split(' ').filter(Boolean)
  const nota = (d: string) => {
    const t = semAcento(d)
    if (t.replace(/\s+/g, '') === alvo.replace(/\s+/g, '')) return 1000
    return palavras.filter((p) => t.split(' ').includes(p)).length
  }
  return lista
    .map((x) => ({ x, n: nota(x.descricao) }))
    .sort((a, b) => b.n - a.n || a.x.descricao.length - b.x.descricao.length)
    .map((y) => y.x)
}
