/**
 * Checklist já respondido como "sim": o consultor só muda o que não está bom. Mesma regra do
 * app (dealsys-mobile: src/lib/checklist.ts).
 */
import type { ChecklistItem, OpcaoChecklist } from '@/types'

const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toUpperCase()

/**
 * Resposta "sim" do grupo do Dealernet: o rótulo SIM/OK (ex.: "SIM (S)"); senão a coluna A,
 * que no Dealernet é a positiva; senão a primeira que não é avaria.
 */
export function respostaPositiva(opcoes?: OpcaoChecklist[]) {
  if (!opcoes?.length) return undefined
  const boas = opcoes.filter((o) => !o.avaria)
  return (
    boas.find((o) => /^(SIM\b|OK$)/.test(semAcento(o.rotulo))) ??
    boas.find((o) => o.codigo === 'A') ??
    boas[0]
  )?.codigo
}

/** Item como vem para o consultor: "sim" (OK), sem descrição, fotos nem marcas. */
export function itemComSim<T extends ChecklistItem>(item: T): T {
  return { ...item, status: 'ok', resposta: respostaPositiva(item.opcoes) }
}

/** Ninguém mexeu no item: continua no "sim" padrão e sem anotações. */
export function itemNoPadrao(item: ChecklistItem) {
  return (
    item.status === 'ok' &&
    (!item.opcoes?.length || item.resposta === respostaPositiva(item.opcoes)) &&
    !item.descricao &&
    !(item.marcacoes || []).length &&
    !(item.fotos || []).length &&
    !(item.videos || []).length
  )
}
