/**
 * Cardápio por modelo: busca, total do pacote e parcela. A mesma regra do app
 * (dealsys-mobile: src/lib/cardapio.ts).
 */

type Versao = { descricao: string; codigo_montadora: string }
type Modelo = { nome: string; versoes: Versao[] }
type Item = { codigo: number; valor: number }

const sem = (t: string) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()

/**
 * Modelos que batem com a busca: pelo nome do modelo ou por qualquer versão (descrição ou
 * código da montadora). Mantém a ordem (cadastro mais recente primeiro).
 */
export function filtrarModelos<M extends Modelo>(modelos: M[], termo: string): M[] {
  const termos = sem(termo).split(/\s+/).filter(Boolean)
  if (!termos.length) return modelos
  return modelos.filter((m) => {
    const textos = [m.nome, ...m.versoes.map((v) => `${v.descricao} ${v.codigo_montadora}`)].map(
      sem,
    )
    return textos.some((t) => termos.every((p) => t.includes(p)))
  })
}

/** Versões que batem com a busca (todas, se a busca for pelo nome do modelo). */
export function filtrarVersoes<V extends Versao>(versoes: V[], termo: string): V[] {
  const termos = sem(termo).split(/\s+/).filter(Boolean)
  if (!termos.length) return versoes
  return versoes.filter((v) => {
    const t = sem(`${v.descricao} ${v.codigo_montadora}`)
    return termos.every((p) => t.includes(p))
  })
}

/**
 * Total do pacote: preço atual do Dealernet de cada kit; sem ele, o preço de quando o pacote
 * foi salvo. `desatualizados` = kits que ficaram com o preço salvo. Com `fixo` (preço do
 * pacote no cardápio), o total é ele.
 */
export function totalDoPacote(itens: Item[], precos: Record<string, number>, fixo = 0) {
  if (fixo > 0) return { total: Math.round(fixo * 100) / 100, desatualizados: 0 }
  let total = 0
  let desatualizados = 0
  for (const i of itens) {
    const atual = precos[String(i.codigo)]
    if (typeof atual === 'number' && atual > 0) total += atual
    else {
      total += i.valor || 0
      desatualizados++
    }
  }
  return { total: Math.round(total * 100) / 100, desatualizados }
}

/** Próximo pacote (setas ‹ ›), dando a volta. */
export function proximo(indice: number, total: number, passo: 1 | -1) {
  if (total <= 0) return 0
  return (indice + passo + total) % total
}

/** Valor da parcela sem juros (null quando a loja não parcela ou não há total). */
export function valorDaParcela(total: number, parcelas: number) {
  if (!(parcelas > 1) || !(total > 0)) return null
  return Math.ceil((total / parcelas) * 100) / 100
}

// ------------------------------------------------------------------ oferta por revisão
// Vale para qualquer marca: cada revisão tem os itens da montadora (variam por modelo e entram
// em todos os níveis); cada nível soma os seus extras. Nível sem extras = "Fábrica".

type KitOferta = { codigo: number; descricao: string; valor: number }
type NivelOferta = { itens: KitOferta[]; preco?: number }

export interface LinhaOferta {
  codigo: number
  descricao: string
  /** Preço atual do Dealernet ou, sem ele, o de quando foi salvo. */
  valor: number
  /** Item da montadora: obrigatório, em todos os níveis, não sai. */
  fabrica: boolean
  /** Está em cada nível (na ordem dos níveis)? */
  em: boolean[]
}

export interface TotalNivel {
  total: number
  /** Itens sem preço atual do Dealernet (ficou o preço salvo). */
  desatualizados: number
  /** O nível tem preço fechado para os extras (a lixeira não muda o total dele). */
  fechado: boolean
}

/**
 * Linhas da oferta (itens da montadora primeiro, depois os extras na ordem em que aparecem nos
 * níveis) e o total de cada nível: montadora + (preço fechado do nível ou soma dos extras
 * dele). `removidos` = extras que o consultor tirou (lixeira): saem das linhas e dos totais.
 */
export function montarOferta(
  fabrica: KitOferta[],
  niveis: NivelOferta[],
  precos: Record<string, number>,
  removidos: number[] = [],
) {
  let desatFab = 0
  const preco = (k: KitOferta, conta: () => void) => {
    const atual = precos[String(k.codigo)]
    if (typeof atual === 'number' && atual > 0) return atual
    conta()
    return k.valor || 0
  }
  const linhas: LinhaOferta[] = []
  const vistos = new Set<number>()
  for (const k of fabrica) {
    if (vistos.has(k.codigo)) continue
    vistos.add(k.codigo)
    linhas.push({
      codigo: k.codigo,
      descricao: k.descricao,
      valor: preco(k, () => desatFab++),
      fabrica: true,
      em: niveis.map(() => true),
    })
  }
  const somaFab = linhas.reduce((n, l) => n + l.valor, 0)
  for (const n of niveis)
    for (const k of n.itens) {
      if (vistos.has(k.codigo) || removidos.includes(k.codigo)) continue
      vistos.add(k.codigo)
      linhas.push({
        codigo: k.codigo,
        descricao: k.descricao,
        valor: preco(k, () => {}),
        fabrica: false,
        em: niveis.map((x) => x.itens.some((i) => i.codigo === k.codigo)),
      })
    }
  const daFabrica = new Set(fabrica.map((k) => k.codigo))
  const totais: TotalNivel[] = niveis.map((n) => {
    if ((n.preco || 0) > 0)
      return {
        total: Math.round((somaFab + (n.preco || 0)) * 100) / 100,
        desatualizados: desatFab,
        fechado: true,
      }
    let desat = desatFab
    let extras = 0
    for (const k of n.itens) {
      if (daFabrica.has(k.codigo) || removidos.includes(k.codigo)) continue
      extras += preco(k, () => desat++)
    }
    return {
      total: Math.round((somaFab + extras) * 100) / 100,
      desatualizados: desat,
      fechado: false,
    }
  })
  return { linhas, totais }
}

/**
 * Plano de revisões para o cardápio de qualquer marca: "10.000 km ou 12 meses",
 * "20.000 km ou 24 meses"… com o intervalo da montadora (km e meses) e os serviços fixos
 * antes (ex.: Manutenção, Funilaria, Diagnóstico, Garantia).
 */
export function planoDeRevisoes(p: {
  km: number
  meses: number
  quantidade: number
  servicos?: string[]
}) {
  const fmt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const revisoes: string[] = []
  const qtd = Math.min(30, Math.max(0, Math.floor(p.quantidade || 0)))
  for (let i = 1; i <= qtd; i++) {
    const partes = [
      p.km > 0 ? `${fmt(p.km * i)} km` : '',
      p.meses > 0 ? `${p.meses * i} meses` : '',
    ]
    const nome = partes.filter(Boolean).join(' ou ')
    if (nome) revisoes.push(nome)
  }
  return [...(p.servicos || []).map((s) => s.trim()).filter(Boolean), ...revisoes].slice(0, 30)
}

/** Km da revisão pelo nome ("20.000 km ou 24 meses" -> 20000); serviço sem km: null. */
export function kmDaRevisao(nome: string) {
  const m = /(\d{1,3}(?:\.\d{3})+|\d+)\s*KM\b/i.exec(nome || '')
  return m ? Number(m[1].replace(/\./g, '')) : null
}
