/**
 * Níveis do kit (Cadastro › Kits), como no balcão: cada item do kit é de um nível e entra nele
 * e nos de cima. Fábrica entra em todos; Básico em Básico, Intermediário e Recomendado;
 * Intermediário em Intermediário e Recomendado; Recomendado só nele. Vale para qualquer marca.
 * A mesma regra no app (dealsys-mobile: src/lib/niveisKit.ts).
 */
export type NivelKit = 'fabrica' | 'basico' | 'intermediario' | 'recomendado'

/** Do mais simples ao mais completo. */
export const NIVEIS_KIT: NivelKit[] = ['fabrica', 'basico', 'intermediario', 'recomendado']

export const ROTULO_NIVEL: Record<NivelKit, string> = {
  fabrica: 'Fábrica',
  basico: 'Básico',
  intermediario: 'Intermediário',
  recomendado: 'Recomendado',
}

/** Ordem das colunas na tela: do mais completo ao só da fábrica. */
export const COLUNAS_KIT: NivelKit[] = ['recomendado', 'intermediario', 'basico', 'fabrica']

/**
 * Teto de itens de um kit são. Acima disso o kit está corrompido: renderizar milhares de linhas
 * trava a tela, então não abrimos — mostramos um aviso para corrigir no Catálogo.
 */
export const LIMITE_ITENS_KIT = 300

/** Itens de serviço + peça de um kit (para barrar kits corrompidos antes de renderizar). */
export const contagemItensKit = (k: {
  itens_servicos?: unknown[] | null
  itens_pecas?: unknown[] | null
}) => (k.itens_servicos?.length || 0) + (k.itens_pecas?.length || 0)

type ItemComNivel = { nivel?: string; preco?: number; quantidade?: number }

/** Item sem nível (kits antigos) é da fábrica: entra em todos e o kit fica como era. */
export const nivelDoItem = (i: ItemComNivel): NivelKit =>
  NIVEIS_KIT.includes(i.nivel as NivelKit) ? (i.nivel as NivelKit) : 'fabrica'

/** O item entra no nível? */
export const entraNoNivel = (i: ItemComNivel, nivel: NivelKit) =>
  NIVEIS_KIT.indexOf(nivelDoItem(i)) <= NIVEIS_KIT.indexOf(nivel)

/** Fábrica nas primeiras posições, depois Básico, Intermediário e Recomendado (estável). */
export function ordenarPorNivel<T extends ItemComNivel>(itens: T[]): T[] {
  return itens
    .map((i, n) => ({ i, n }))
    .sort(
      (a, b) =>
        NIVEIS_KIT.indexOf(nivelDoItem(a.i)) - NIVEIS_KIT.indexOf(nivelDoItem(b.i)) || a.n - b.n,
    )
    .map((x) => x.i)
}

/** Total de cada nível (preço × quantidade dos itens que entram nele, com o desconto do kit). */
export function totaisDoKit(itens: ItemComNivel[], descontoPercentual = 0) {
  const fator = 1 - Math.min(100, Math.max(0, descontoPercentual || 0)) / 100
  const out = {} as Record<NivelKit, number>
  for (const nivel of NIVEIS_KIT) {
    const bruto = itens
      .filter((i) => entraNoNivel(i, nivel))
      .reduce((n, i) => n + (i.preco || 0) * (i.quantidade || 1), 0)
    out[nivel] = Math.max(0, Math.round(bruto * fator * 100) / 100)
  }
  return out
}

/**
 * Nível sugerido para a peça pelo Tipo de Produto do Dealernet: original = Fábrica; não
 * original = Básico; sem saber (null/undefined) = mantém o atual.
 */
export function nivelPelaOrigem(original: boolean | null | undefined, atual: NivelKit): NivelKit {
  if (original === true) return 'fabrica'
  if (original === false) return atual === 'fabrica' ? 'basico' : atual
  return atual
}

/** Itens que entram no nível (para incluir o kit no orçamento ou na O.S. naquele nível). */
export function itensDoNivel<T extends ItemComNivel>(itens: T[], nivel: NivelKit): T[] {
  return itens.filter((i) => entraNoNivel(i, nivel))
}

/** Nível que o kit oferece primeiro: o Recomendado (o mais completo). */
export const NIVEL_PRINCIPAL: NivelKit = 'recomendado'
