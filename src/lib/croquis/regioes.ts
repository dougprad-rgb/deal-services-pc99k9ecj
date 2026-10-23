import type { RegiaoVista } from '@/types'

/** Retângulo que contém todas as peças da vista, ou nada se a vista não tem peças. */
export function caixaDasRegioes(
  regioes: RegiaoVista[] | undefined,
): [number, number, number, number] | undefined {
  const pontos = (regioes || []).flatMap((r) => r.poligono || [])
  if (pontos.length < 3) return undefined
  const xs = pontos.map((p) => p[0])
  const ys = pontos.map((p) => p[1])
  const caixa: [number, number, number, number] = [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ]
  if (caixa[2] - caixa[0] < 5 || caixa[3] - caixa[1] < 5) return undefined
  return caixa.map((v) => Number(v.toFixed(2))) as [number, number, number, number]
}

/** Ray casting sobre o polígono em percentual. Mesma conta que o servidor faria. */
export function regiaoEm(
  regioes: RegiaoVista[] | undefined,
  x: number,
  y: number,
): RegiaoVista | null {
  for (const regiao of regioes || []) {
    const p = regiao.poligono
    if (!p || p.length < 3) continue

    let dentro = false
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, yi] = p[i]
      const [xj, yj] = p[j]
      if (yi > y !== yj > y) {
        const xNaAresta = xi + ((y - yi) * (xj - xi)) / (yj - yi)
        if (x < xNaAresta) dentro = !dentro
      }
    }
    if (dentro) return regiao
  }
  return null
}
