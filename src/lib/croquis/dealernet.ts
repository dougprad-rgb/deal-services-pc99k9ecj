/**
 * Desenho padrão de vistoria do Dealernet (ImagemVistoria 1, VEICULO.JPG, 481x357) e a
 * conversão das nossas marcas para ele. Mesma regra do hook dealernet_atendimento
 * (posicaoNoDesenhoDealernet), que monta o Vistoria_JSON enviado ao Dealernet.
 *
 * Frente sempre para a esquerda:
 *   lateral direita  em cima, de ponta-cabeça   x 63-418  y 17-135
 *   teto             no meio                    x 77-414  y 118-248
 *   lateral esquerda embaixo                    x 63-418  y 228-349
 *   frente           à esquerda, deitada        x 29-77   (teto do carro para a direita)
 *   traseira         à direita, deitada         x 414-472 (teto do carro para a esquerda)
 */
import type { AvariaMarcada } from '@/types'

export const DESENHO_DEALERNET = {
  url: '/croquis/dealernet_veiculo.jpg',
  largura: 481,
  altura: 357,
}

/** Legenda atual da vistoria no Dealernet (id gravado no Vistoria_JSON). */
export const LEGENDA_DEALERNET: Record<number, { nome: string; cor: string; letra: string }> = {
  1: { nome: 'Risco', cor: '#c026d3', letra: 'R' },
  2: { nome: 'Amassado', cor: '#b45309', letra: 'A' },
  3: { nome: 'Descascado', cor: '#b91c1c', letra: 'D' },
  4: { nome: 'Trinca', cor: '#7e22ce', letra: 'T' },
  5: { nome: 'Corrosão', cor: '#65a30d', letra: 'C' },
}

const TIPO_MARCA: Record<string, number> = {
  risco: 1,
  amassado: 2,
  descascado: 3,
  trinca: 4,
  quebrado: 4,
  oxidacao: 5,
  corrosao: 5,
}

export function tipoNoDealernet(tipo: string): number | null {
  const chave = tipo.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  return TIPO_MARCA[chave] ?? null
}

/**
 * Vista do nosso croqui que corresponde ao ponto (em pixels) do desenho do Dealernet, com
 * a posição normalizada (u da frente/esquerda da imagem, v de cima) dentro dela.
 */
export function vistaNoDesenhoDealernet(
  x: number,
  y: number,
): { vista: string; u: number; v: number } {
  const lim = (n: number) => Math.max(0, Math.min(1, n))
  if (x < 77 && y > 108 && y < 255)
    return { vista: 'FRENTE', u: lim((y - 115) / 137), v: lim((77 - x) / 48) }
  if (x > 414 && y > 105 && y < 255)
    return { vista: 'TRASEIRA', u: lim((252 - y) / 144), v: lim((x - 414) / 58) }
  if (y < 125) return { vista: 'LATERAL_DIR', u: lim(1 - (x - 63) / 355), v: lim((135 - y) / 118) }
  if (y > 238) return { vista: 'LATERAL_ESQ', u: lim((x - 63) / 355), v: lim((y - 228) / 121) }
  return { vista: 'TETO', u: lim((x - 77) / 337), v: lim((y - 118) / 130) }
}

/** Ponto (em pixels do desenho do Dealernet) correspondente à marca, ou null. */
export function posicaoNoDesenhoDealernet(m: AvariaMarcada): [number, number] | null {
  if (m.dealernet) return m.dealernet
  const caixa = m.caixa ?? [0, 0, 100, 100]
  const lim = (v: number) => Math.max(0, Math.min(1, v))
  const u = lim((m.x - caixa[0]) / (caixa[2] - caixa[0] || 100))
  const v = lim((m.y - caixa[1]) / (caixa[3] - caixa[1] || 100))
  switch (m.vista) {
    case 'LATERAL_ESQ':
      return [63 + u * 355, 228 + v * 121]
    case 'LATERAL_DIR':
      return [63 + (1 - u) * 355, 135 - v * 118]
    case 'TETO':
      return [77 + u * 337, 118 + v * 130]
    case 'FRENTE':
      return [77 - v * 48, 115 + u * 137]
    case 'TRASEIRA':
      return [414 + v * 58, 252 - u * 144]
    default:
      return null
  }
}
