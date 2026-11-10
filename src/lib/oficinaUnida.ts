/**
 * Quadro da Oficina unido às O.S. do Dealernet: a O.S. do Dealsys ligada a uma do Dealernet
 * (os_dealernet = chave ou número; sem vínculo gravado, a mesma placa aberta depois da entrada)
 * vira um card só, com valores e situação do Dealernet. O.S. abertas direto no Dealernet entram
 * também. Coluna: tipo encerrado ou nota emitida vai para Concluído; aberta lá fica Em andamento
 * (ou Aguardando peças, se marcada no Dealsys). A mesma regra do app (src/lib/oficinaUnida.ts).
 */

/** O que a regra usa da O.S. do Dealernet. */
export type OSDoDealernet = {
  chave: number
  numero: number
  data: string
  placa: string
  tipos: { sigla: string; situacao: string; encerrada_em?: string }[]
  servicos: { andamento: string }[]
  notas?: { numero: string; serie: string; situacao: string }[]
}

/** O que a regra usa da O.S. do Dealsys. */
export type OSDoDealsys = {
  id: string
  status: string
  os_dealernet?: string
  placa: string
  data_entrada: string
}

export type Coluna = 'em_andamento' | 'aguardando_pecas' | 'pronto_para_orcamento' | 'concluido'

const placaLimpa = (p: string) =>
  String(p || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()

const notaValida = (n: { situacao: string }) => !/cancel|deneg|inutiliz/i.test(n.situacao || '')

const servicoEncerrado = (andamento: string) =>
  /^(encerrad|cancelad|conclu|finalizad)/i.test((andamento || '').trim())

/** Concluída no Dealernet: todos os tipos encerrados ou nota válida emitida. */
export const concluidaNoDealernet = (os: OSDoDealernet) =>
  (os.tipos.length > 0 && os.tipos.every((t) => !!t.encerrada_em)) ||
  (os.notas || []).some(notaValida)

/** Situação no Dealernet para o card (nota emitida, ou tipos e serviços em aberto). */
export const situacaoNoDealernet = (os: OSDoDealernet) => {
  const nota = (os.notas || []).find(notaValida)
  if (nota) return `Nota fiscal emitida: NF ${nota.numero}/${nota.serie}`
  const tipos = os.tipos.map((t) => `${t.sigla} ${t.situacao}`).join(' · ')
  const abertos = os.servicos.filter((sv) => !servicoEncerrado(sv.andamento)).length
  return abertos ? `${tipos} · ${abertos} serviço(s) em aberto` : `${tipos} · serviços encerrados`
}

export type CardUnido<L, D> = { id: string; coluna: Coluna; local?: L; dealernet?: D }

export function unirOficina<L extends OSDoDealsys, D extends OSDoDealernet>(
  locais: L[],
  dealernet: D[],
): CardUnido<L, D>[] {
  const colunaLocal = (o: L): Coluna =>
    (o.status === 'rascunho' ? 'em_andamento' : o.status) as Coluna
  const colunaUnida = (d: D, o?: L): Coluna =>
    concluidaNoDealernet(d)
      ? 'concluido'
      : o?.status === 'aguardando_pecas'
        ? 'aguardando_pecas'
        : 'em_andamento'

  const usadas = new Set<number>()
  const cards: CardUnido<L, D>[] = locais.map((o) => {
    const ligada = o.os_dealernet
      ? dealernet.find(
          (d) => String(d.chave) === o.os_dealernet || String(d.numero) === o.os_dealernet,
        )
      : undefined
    if (!ligada) return { id: o.id, coluna: colunaLocal(o), local: o }
    usadas.add(ligada.chave)
    return { id: o.id, coluna: colunaUnida(ligada, o), local: o, dealernet: ligada }
  })
  for (const d of dealernet) {
    if (usadas.has(d.chave)) continue
    const mesma = cards.find(
      (c) =>
        c.local &&
        !c.dealernet &&
        !c.local.os_dealernet &&
        placaLimpa(c.local.placa) === placaLimpa(d.placa) &&
        d.data.slice(0, 10) >= c.local.data_entrada.slice(0, 10),
    )
    if (mesma?.local) {
      mesma.dealernet = d
      mesma.coluna = colunaUnida(d, mesma.local)
      continue
    }
    cards.push({ id: `dealernet-${d.chave}`, coluna: colunaUnida(d), dealernet: d })
  }
  return cards
}
