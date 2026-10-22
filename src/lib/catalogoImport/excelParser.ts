import * as XLSX from 'xlsx'

/** Uma planilha como matriz de linhas x colunas, células já convertidas pra string. */
export type PlanilhaLinhas = string[][]

export interface AbaPlanilha {
  nomeAba: string
  linhas: PlanilhaLinhas
}

/**
 * Lê todas as abas de um arquivo .xlsx/.xls e devolve cada uma como matriz de strings
 * (célula vazia -> ''), pra alimentar o motor heurístico em extrator.ts.
 */
export async function parseExcel(file: File): Promise<AbaPlanilha[]> {
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array' })

  return workbook.SheetNames.map((nomeAba) => {
    const sheet = workbook.Sheets[nomeAba]
    const linhas: unknown[][] = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false,
    })
    return {
      nomeAba,
      linhas: linhas.map((linha) => linha.map((celula) => String(celula ?? '').trim())),
    }
  })
}
