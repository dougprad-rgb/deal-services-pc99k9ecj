import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

/** Trecho de texto de uma linha do PDF, com o início e o fim na horizontal. */
export interface CelulaPdf {
  texto: string
  x0: number
  x1: number
}

/**
 * Extrai o texto de um PDF, página por página, tentando preservar quebras de linha
 * a partir da posição vertical (Y) de cada fragmento de texto — PDFs não guardam
 * "linhas", só fragmentos posicionados, então sem isso tudo viraria uma string só.
 * Fragmentos separados por um vão largo (colunas de tabela) viram células separadas.
 */
export async function parsePdfCelulas(file: File): Promise<CelulaPdf[][]> {
  const buffer = await file.arrayBuffer()
  const doc = await pdfjsLib.getDocument({ data: buffer }).promise
  const linhas: CelulaPdf[][] = []

  for (let pagina = 1; pagina <= doc.numPages; pagina++) {
    const page = await doc.getPage(pagina)
    const conteudo = await page.getTextContent()

    let linhaAtual: CelulaPdf[] = []
    let ultimoY: number | null = null
    const fechar = () => {
      const limpa = linhaAtual
        .map((c) => ({ ...c, texto: c.texto.replace(/\s+/g, ' ').trim() }))
        .filter((c) => c.texto)
      if (limpa.length) linhas.push(limpa)
      linhaAtual = []
    }

    for (const item of conteudo.items) {
      if (!('str' in item)) continue
      const x = item.transform[4]
      const y = item.transform[5]
      const altura = Math.abs(item.transform[3]) || 10
      if (ultimoY !== null && Math.abs(y - ultimoY) > 2) fechar()
      ultimoY = y
      if (!item.str.trim()) continue
      const anterior = linhaAtual[linhaAtual.length - 1]
      // Espaço entre palavras fica abaixo de ~0,5 da altura da letra; mais que isso é coluna.
      if (anterior && x - anterior.x1 < altura * 0.8) {
        anterior.texto += (x - anterior.x1 > 0.5 ? ' ' : '') + item.str
        anterior.x1 = x + item.width
      } else {
        linhaAtual.push({ texto: item.str, x0: x, x1: x + item.width })
      }
    }
    fechar()
  }

  return linhas
}

export async function parsePdf(file: File): Promise<string[]> {
  return (await parsePdfCelulas(file)).map((l) => l.map((c) => c.texto).join(' '))
}

/** Páginas do PDF como imagem (para OCR de PDF escaneado). */
export async function renderizarPaginas(
  file: File,
  maxPaginas: number,
): Promise<HTMLCanvasElement[]> {
  const buffer = await file.arrayBuffer()
  const doc = await pdfjsLib.getDocument({ data: buffer }).promise
  const paginas: HTMLCanvasElement[] = []
  for (let n = 1; n <= Math.min(doc.numPages, maxPaginas); n++) {
    const page = await doc.getPage(n)
    const viewport = page.getViewport({ scale: 2 })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvas, viewport }).promise
    paginas.push(canvas)
  }
  return paginas
}
