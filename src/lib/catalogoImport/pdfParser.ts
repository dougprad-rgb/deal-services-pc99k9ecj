import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

/**
 * Extrai o texto de um PDF, página por página, tentando preservar quebras de linha
 * a partir da posição vertical (Y) de cada fragmento de texto — PDFs não guardam
 * "linhas", só fragmentos posicionados, então sem isso tudo viraria uma string só.
 */
export async function parsePdf(file: File): Promise<string[]> {
  const buffer = await file.arrayBuffer()
  const doc = await pdfjsLib.getDocument({ data: buffer }).promise

  const linhas: string[] = []

  for (let pagina = 1; pagina <= doc.numPages; pagina++) {
    const page = await doc.getPage(pagina)
    const conteudo = await page.getTextContent()

    let linhaAtual: string[] = []
    let ultimoY: number | null = null

    for (const item of conteudo.items) {
      if (!('str' in item)) continue
      const y = item.transform[5]
      if (ultimoY !== null && Math.abs(y - ultimoY) > 2) {
        linhas.push(linhaAtual.join(' ').replace(/\s+/g, ' ').trim())
        linhaAtual = []
      }
      if (item.str.trim()) linhaAtual.push(item.str)
      ultimoY = y
    }
    if (linhaAtual.length > 0) {
      linhas.push(linhaAtual.join(' ').replace(/\s+/g, ' ').trim())
    }
  }

  return linhas.filter((linha) => linha.length > 0)
}
