/**
 * Tamanho do texto escolhido pela pessoa (lib pura + aplicação na página). O sistema usa
 * medidas em rem: mudar o tamanho da raiz aumenta texto, botões e espaços juntos, sem
 * quebrar o layout. Padrão um pouco maior que o do navegador (17px), para leitura confortável.
 */
export type TamanhoTexto = 'normal' | 'grande' | 'maior'

export const TAMANHOS: { id: TamanhoTexto; rotulo: string; px: number }[] = [
  { id: 'normal', rotulo: 'Normal', px: 17 },
  { id: 'grande', rotulo: 'Grande', px: 19 },
  { id: 'maior', rotulo: 'Muito grande', px: 21 },
]

const CHAVE = 'dealsys:tamanho-texto'

export const tamanhoValido = (v: string | null): TamanhoTexto =>
  v === 'grande' || v === 'maior' ? v : 'normal'

/** O próximo tamanho (o botão do cabeçalho passa por eles em ordem). */
export const proximoTamanho = (t: TamanhoTexto): TamanhoTexto =>
  TAMANHOS[(TAMANHOS.findIndex((x) => x.id === t) + 1) % TAMANHOS.length].id

export function lerTamanho(): TamanhoTexto {
  try {
    return tamanhoValido(localStorage.getItem(CHAVE))
  } catch {
    return 'normal'
  }
}

export function aplicarTamanho(t: TamanhoTexto) {
  const px = TAMANHOS.find((x) => x.id === t)?.px ?? 17
  document.documentElement.style.fontSize = `${px}px`
  try {
    localStorage.setItem(CHAVE, t)
  } catch {
    /* sem armazenamento: vale até fechar a página */
  }
}
