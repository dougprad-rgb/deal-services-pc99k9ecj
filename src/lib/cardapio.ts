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
 * foi salvo. `desatualizados` = kits que ficaram com o preço salvo.
 */
export function totalDoPacote(itens: Item[], precos: Record<string, number>) {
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
