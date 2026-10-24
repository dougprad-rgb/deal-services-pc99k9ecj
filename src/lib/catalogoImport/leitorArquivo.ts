import type { AbaPlanilha } from './excelParser'
import type { CelulaPdf } from './pdfParser'

/**
 * Lê qualquer arquivo enviado na importação de kits e devolve o conteúdo como tabelas
 * (planilhas, tabelas do Word, CSV...) e/ou linhas de texto (PDF, Word, texto, OCR de imagem).
 * O tipo é reconhecido pelo conteúdo, não só pela extensão — arquivo renomeado também serve.
 */
export interface ConteudoArquivo {
  abas: AbaPlanilha[]
  linhas: string[]
  /** Como o arquivo foi lido, para a mensagem da tela. */
  formato: string
}

type Progresso = (etapa: string) => void

const MAX_PAGINAS_OCR = 15

function comeca(bytes: Uint8Array, ...assinatura: number[]) {
  return assinatura.every((b, i) => bytes[i] === b)
}

function ascii(bytes: Uint8Array, inicio: number, fim: number) {
  return String.fromCharCode(...bytes.slice(inicio, fim))
}

function extensao(nome: string) {
  const partes = nome.toLowerCase().split('.')
  return partes.length > 1 ? partes[partes.length - 1] : ''
}

function limparLinhas(linhas: string[]) {
  return linhas.map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length > 0)
}

function temDados(abas: AbaPlanilha[]) {
  return abas.some((a) => a.linhas.some((l) => l.some((c) => c.trim())))
}

/** Tabelas viram também texto ("célula célula ... preço") para o extrator de texto. */
function abasComoLinhas(abas: AbaPlanilha[]) {
  return limparLinhas(abas.flatMap((a) => a.linhas.map((l) => l.filter(Boolean).join(' '))))
}

// ---------------------------------------------------------------- planilhas (SheetJS)

async function lerPlanilha(dados: Uint8Array | string): Promise<AbaPlanilha[]> {
  const XLSX = await import('xlsx')
  const wb =
    typeof dados === 'string'
      ? XLSX.read(dados, { type: 'string' })
      : XLSX.read(dados, { type: 'array' })
  return wb.SheetNames.map((nomeAba) => {
    const linhas: unknown[][] = XLSX.utils.sheet_to_json(wb.Sheets[nomeAba], {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false,
    })
    return {
      nomeAba,
      linhas: linhas.map((linha) => linha.map((c) => String(c ?? '').trim())),
    }
  })
}

// ---------------------------------------------------------------- texto

function decodificar(bytes: Uint8Array): string {
  if (comeca(bytes, 0xff, 0xfe)) return new TextDecoder('utf-16le').decode(bytes.slice(2))
  if (comeca(bytes, 0xfe, 0xff)) return new TextDecoder('utf-16be').decode(bytes.slice(2))
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '')
  } catch {
    // Planilhas e textos exportados no Windows costumam vir em Windows-1252.
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Proporção de caracteres de controle: acima de ~10% é arquivo binário. */
function pareceBinario(texto: string) {
  const amostra = texto.slice(0, 4000)
  if (!amostra) return false
  // eslint-disable-next-line no-control-regex -- detectar binário é justamente contar controles
  const controle = amostra.match(/[\x00-\x08\x0E-\x1F]/g)?.length ?? 0
  return controle / amostra.length > 0.1
}

/** Trechos legíveis de um binário desconhecido (ex.: .doc antigo). */
function textoDeBinario(bytes: Uint8Array): string[] {
  const latin = new TextDecoder('windows-1252').decode(bytes)
  const utf16 = new TextDecoder('utf-16le').decode(bytes)
  const trechos = (t: string) =>
    t
      .match(/[\p{L}\p{N}\p{P}\p{Zs}$]{4,}/gu)
      ?.map((s) => s.trim())
      .filter((s) => s.length >= 4) ?? []
  const a = trechos(latin)
  const b = trechos(utf16)
  return limparLinhas(b.join('').length > a.join('').length ? b : a)
}

function separarCsv(linha: string, sep: string): string[] {
  const out: string[] = []
  let atual = ''
  let aspas = false
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i]
    if (c === '"') {
      if (aspas && linha[i + 1] === '"') {
        atual += '"'
        i++
      } else aspas = !aspas
    } else if (c === sep && !aspas) {
      out.push(atual.trim())
      atual = ''
    } else atual += c
  }
  out.push(atual.trim())
  return out
}

/** Separador de colunas que aparece em quantidade constante nas linhas, se houver. */
function separadorDe(linhas: string[]): string | null {
  const amostra = linhas.slice(0, 30)
  let melhor: string | null = null
  let melhorLinhas = 0
  for (const sep of ['\t', ';', '|', ',']) {
    const contagens = amostra.map((l) => separarCsv(l, sep).length)
    const comColunas = contagens.filter((n) => n >= 3).length
    if (comColunas >= Math.max(2, amostra.length * 0.5) && comColunas > melhorLinhas) {
      melhor = sep
      melhorLinhas = comColunas
    }
  }
  return melhor
}

function rtfParaTexto(rtf: string): string {
  return rtf
    .replace(/\\row\b/g, '\n')
    .replace(/\\cell\b/g, '\t')
    .replace(/\\par[d]?\b/g, '\n')
    .replace(/\\line\b/g, '\n')
    .replace(/\\'([0-9a-f]{2})/gi, (_, h) =>
      new TextDecoder('windows-1252').decode(new Uint8Array([parseInt(h, 16)])),
    )
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode((Number(n) + 65536) % 65536))
    .replace(/\{\\\*[^{}]*\}/g, '')
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, '')
}

function jsonParaAba(dado: unknown): AbaPlanilha | null {
  const lista = Array.isArray(dado)
    ? dado
    : dado && typeof dado === 'object'
      ? Object.values(dado).find(Array.isArray)
      : null
  if (!lista || lista.length === 0) return null
  const objetos = lista.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
  if (objetos.length === 0) return null
  const colunas = [...new Set(objetos.flatMap((o) => Object.keys(o)))]
  return {
    nomeAba: 'JSON',
    linhas: [colunas, ...objetos.map((o) => colunas.map((c) => String(o[c] ?? '')))],
  }
}

async function lerTexto(texto: string, ext: string): Promise<ConteudoArquivo> {
  const inicio = texto.trimStart().slice(0, 200).toLowerCase()

  if (inicio.startsWith('{\\rtf')) {
    const linhasRtf = rtfParaTexto(texto).split(/\r?\n/)
    const sep = separadorDe(linhasRtf.filter((l) => l.trim()))
    const abas = sep
      ? [
          {
            nomeAba: 'Documento',
            linhas: linhasRtf.filter((l) => l.trim()).map((l) => separarCsv(l, sep)),
          },
        ]
      : []
    return {
      abas,
      linhas: limparLinhas(linhasRtf.map((l) => l.replace(/\t/g, ' '))),
      formato: 'RTF',
    }
  }

  if (inicio.startsWith('{') || inicio.startsWith('[')) {
    try {
      const aba = jsonParaAba(JSON.parse(texto))
      if (aba) return { abas: [aba], linhas: abasComoLinhas([aba]), formato: 'JSON' }
    } catch {
      /* não era JSON: segue como texto */
    }
  }

  if (/<table[\s>]/i.test(texto)) {
    const abas = await lerPlanilha(texto)
    if (temDados(abas)) return { abas, linhas: abasComoLinhas(abas), formato: 'HTML' }
  }

  if (inicio.startsWith('<')) {
    // XML/HTML sem tabela: cada elemento de texto vira uma linha.
    const linhasXml = texto
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
      .replace(/<\/(p|div|tr|li|br|row|item|linha)[^>]*>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(td|th|cell)[^>]*>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .split(/\r?\n/)
    return { abas: [], linhas: limparLinhas(linhasXml), formato: ext.toUpperCase() || 'XML' }
  }

  const linhas = texto.split(/\r?\n/)
  const preenchidas = linhas.filter((l) => l.trim())
  const sep = separadorDe(preenchidas)
  const abas = sep
    ? [{ nomeAba: 'Arquivo', linhas: preenchidas.map((l) => separarCsv(l, sep)) }]
    : []
  return {
    abas,
    linhas: limparLinhas(sep ? preenchidas.map((l) => separarCsv(l, sep).join(' ')) : linhas),
    formato: sep ? 'texto com colunas (CSV)' : 'texto',
  }
}

// ---------------------------------------------------------------- Office (zip)

function xml(texto: string) {
  return new DOMParser().parseFromString(texto, 'application/xml')
}

function porNome(raiz: Document | Element, nome: string): Element[] {
  return Array.from(raiz.getElementsByTagName('*')).filter((el) => el.localName === nome)
}

function textoDe(el: Element) {
  return porNome(el, 't')
    .map((t) => t.textContent ?? '')
    .join('')
}

function lerDocx(documento: string): ConteudoArquivo {
  const doc = xml(documento)
  const abas: AbaPlanilha[] = porNome(doc, 'tbl').map((tbl, i) => ({
    nomeAba: `Tabela ${i + 1}`,
    linhas: porNome(tbl, 'tr').map((tr) => porNome(tr, 'tc').map((tc) => textoDe(tc).trim())),
  }))
  const linhas = limparLinhas(porNome(doc, 'p').map(textoDe))
  return { abas, linhas, formato: 'Word' }
}

async function lerZip(bytes: Uint8Array, progresso: Progresso): Promise<ConteudoArquivo | null> {
  const XLSX = await import('xlsx')
  let zip
  try {
    zip = XLSX.CFB.read(bytes, { type: 'array' })
  } catch {
    return null
  }
  // Caminhos internos variam ("word/document.xml", "Root Entry/word/document.xml"...).
  const conteudo = (caminho: string) => {
    const i = zip.FullPaths.findIndex((p) => p === caminho || p.endsWith('/' + caminho))
    const f = i >= 0 ? zip.FileIndex[i] : null
    return f?.content ? new TextDecoder('utf-8').decode(f.content as Uint8Array) : null
  }

  const docx = conteudo('word/document.xml')
  if (docx) {
    progresso('Lendo o documento do Word...')
    return lerDocx(docx)
  }

  const slides = zip.FullPaths.filter((p) => /ppt\/slides\/slide\d+\.xml$/i.test(p)).sort(
    (a, b) => Number(a.match(/(\d+)\.xml$/i)?.[1]) - Number(b.match(/(\d+)\.xml$/i)?.[1]),
  )
  if (slides.length > 0) {
    progresso('Lendo a apresentação...')
    const linhas: string[] = []
    const abas: AbaPlanilha[] = []
    for (const s of slides) {
      const doc = xml(conteudo(s.replace(/^.*?(ppt\/slides\/)/, '$1')) ?? '')
      porNome(doc, 'tbl').forEach((tbl) =>
        abas.push({
          nomeAba: `Tabela ${abas.length + 1}`,
          linhas: porNome(tbl, 'tr').map((tr) => porNome(tr, 'tc').map((tc) => textoDe(tc).trim())),
        }),
      )
      linhas.push(...porNome(doc, 'p').map(textoDe))
    }
    return { abas, linhas: limparLinhas(linhas), formato: 'PowerPoint' }
  }

  return null
}

// ---------------------------------------------------------------- OCR (imagem e PDF digitalizado)

/**
 * Apaga as linhas retas longas (grade de tabela): encostadas no texto, elas fazem o OCR
 * errar o cabeçalho e juntar colunas.
 */
function apagarGrade(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const img = ctx.getImageData(0, 0, w, h)
  const px = img.data
  const escuro = (i: number) => px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11 < 140
  const minimo = Math.max(60, Math.round(Math.min(w, h) * 0.08))
  const apagar: number[] = []
  // horizontais
  for (let y = 0; y < h; y++) {
    let inicio = -1
    for (let x = 0; x <= w; x++) {
      const e = x < w && escuro((y * w + x) * 4)
      if (e && inicio < 0) inicio = x
      if (!e && inicio >= 0) {
        if (x - inicio >= minimo) for (let k = inicio; k < x; k++) apagar.push((y * w + k) * 4)
        inicio = -1
      }
    }
  }
  // verticais
  for (let x = 0; x < w; x++) {
    let inicio = -1
    for (let y = 0; y <= h; y++) {
      const e = y < h && escuro((y * w + x) * 4)
      if (e && inicio < 0) inicio = y
      if (!e && inicio >= 0) {
        if (y - inicio >= minimo) for (let k = inicio; k < y; k++) apagar.push((k * w + x) * 4)
        inicio = -1
      }
    }
  }
  for (const i of apagar) px[i] = px[i + 1] = px[i + 2] = 255
  ctx.putImageData(img, 0, 0)
}

/** Imagem ampliada (texto com ~30 px de altura) e sem a grade da tabela, pronta para o OCR. */
async function prepararImagem(imagem: Blob | HTMLCanvasElement): Promise<HTMLCanvasElement> {
  const fonte = imagem instanceof HTMLCanvasElement ? imagem : await createImageBitmap(imagem)
  const escala = Math.min(3, Math.max(1, 2400 / fonte.width))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(fonte.width * escala)
  canvas.height = Math.round(fonte.height * escala)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(fonte, 0, 0, canvas.width, canvas.height)
  apagarGrade(ctx, canvas.width, canvas.height)
  return canvas
}

const SO_BORDA = /^[|[\]{}()_—–\-=.:;,'"`~!]+$/

/**
 * OCR com a posição de cada palavra: as palavras são agrupadas em linhas pela altura e em
 * células pelo vão entre elas — o mesmo formato da leitura de PDF, para reconhecer colunas.
 */
async function ocr(imagens: Array<Blob | HTMLCanvasElement>, progresso: Progresso) {
  const { createWorker } = await import('tesseract.js')
  progresso('Preparando o reconhecimento de texto (OCR)...')
  const worker = await createWorker('por')
  try {
    const linhas: CelulaPdf[][] = []
    for (let i = 0; i < imagens.length; i++) {
      progresso(
        imagens.length > 1
          ? `Reconhecendo o texto da página ${i + 1} de ${imagens.length}...`
          : 'Reconhecendo o texto da imagem...',
      )
      const { data } = await worker.recognize(
        await prepararImagem(imagens[i]),
        {},
        { blocks: true },
      )
      const palavras = (data.blocks ?? [])
        .flatMap((b) => b.paragraphs)
        .flatMap((p) => p.lines)
        .flatMap((l) => l.words)
        .map((w) => ({ ...w.bbox, texto: w.text.replace(/^[|[\]{}]+|[|[\]{}]+$/g, '').trim() }))
        .filter((w) => w.texto && !SO_BORDA.test(w.texto))
        .sort((a, b) => a.y0 - b.y0)

      // Linhas: palavras cujo centro vertical cai dentro da faixa da linha atual.
      const grupos: (typeof palavras)[] = []
      for (const w of palavras) {
        const meio = (w.y0 + w.y1) / 2
        const g = grupos.find((g) => meio > g[0].y0 && meio < g[0].y1)
        if (g) g.push(w)
        else grupos.push([w])
      }
      for (const g of grupos) {
        g.sort((a, b) => a.x0 - b.x0)
        const altura = g.reduce((s, w) => s + (w.y1 - w.y0), 0) / g.length
        const celulas: CelulaPdf[] = []
        for (const w of g) {
          const ultima = celulas[celulas.length - 1]
          if (ultima && w.x0 - ultima.x1 < altura * 0.9) {
            ultima.texto += ' ' + w.texto
            ultima.x1 = w.x1
          } else celulas.push({ texto: w.texto, x0: w.x0, x1: w.x1 })
        }
        linhas.push(celulas)
      }
    }
    return linhas
  } finally {
    await worker.terminate()
  }
}

/**
 * Linhas (PDF ou OCR) em colunas: a linha com mais células (o cabeçalho, em geral) define
 * as colunas e cada célula vai para a coluna cujo centro está mais perto — assim uma célula
 * vazia (ex.: item sem código) não desloca as demais. Um título de uma célula só antes da
 * tabela vira o nome (o do kit, quando a tabela não tem coluna de kit).
 */
function tabelaPorPosicao(linhas: CelulaPdf[][], nomePadrao: string): AbaPlanilha | null {
  const comColunas = linhas.filter((l) => l.length >= 3)
  if (comColunas.length < 2) return null
  const modelo = comColunas.reduce((a, b) => (b.length > a.length ? b : a))
  const centros = modelo.map((c) => (c.x0 + c.x1) / 2)
  const titulo = linhas
    .slice(0, linhas.indexOf(modelo))
    .reverse()
    .find((l) => l.length === 1 && /\p{L}{3}/u.test(l[0].texto))
  const tabela = linhas.map((linha) => {
    const cels = new Array<string>(centros.length).fill('')
    for (const c of linha) {
      const meio = (c.x0 + c.x1) / 2
      let melhor = 0
      for (let i = 1; i < centros.length; i++) {
        if (Math.abs(centros[i] - meio) < Math.abs(centros[melhor] - meio)) melhor = i
      }
      cels[melhor] = cels[melhor] ? `${cels[melhor]} ${c.texto}` : c.texto
    }
    return cels
  })
  return { nomeAba: titulo ? titulo[0].texto : nomePadrao, linhas: tabela }
}

function conteudoPorPosicao(
  celulas: CelulaPdf[][],
  nome: string,
  formato: string,
): ConteudoArquivo {
  const tabela = tabelaPorPosicao(celulas, nome)
  return {
    abas: tabela ? [tabela] : [],
    linhas: limparLinhas(celulas.map((l) => l.map((c) => c.texto).join(' '))),
    formato,
  }
}

async function lerPdf(file: File, progresso: Progresso): Promise<ConteudoArquivo> {
  progresso('Lendo o PDF...')
  const { parsePdfCelulas, renderizarPaginas } = await import('./pdfParser')
  const celulas = await parsePdfCelulas(file)
  const nome = file.name.replace(/\.[^.]+$/, '')
  if (
    celulas
      .flat()
      .map((c) => c.texto)
      .join('')
      .replace(/\s/g, '').length >= 40
  ) {
    return conteudoPorPosicao(celulas, nome, 'PDF')
  }
  // Sem texto: PDF escaneado/foto. Lê as páginas por OCR.
  const paginas = await renderizarPaginas(file, MAX_PAGINAS_OCR)
  return conteudoPorPosicao(await ocr(paginas, progresso), nome, 'PDF digitalizado (OCR)')
}

function ehImagem(bytes: Uint8Array, file: File) {
  return (
    comeca(bytes, 0xff, 0xd8, 0xff) ||
    comeca(bytes, 0x89, 0x50, 0x4e, 0x47) ||
    ascii(bytes, 0, 4) === 'GIF8' ||
    (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') ||
    ascii(bytes, 0, 2) === 'BM' ||
    comeca(bytes, 0x49, 0x49, 0x2a, 0x00) ||
    comeca(bytes, 0x4d, 0x4d, 0x00, 0x2a) ||
    /^ftyp(heic|heix|mif1|avif)/.test(ascii(bytes, 4, 12)) ||
    file.type.startsWith('image/')
  )
}

// ---------------------------------------------------------------- entrada

export async function lerArquivo(
  file: File,
  progresso: Progresso = () => {},
): Promise<ConteudoArquivo> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const ext = extensao(file.name)
  if (bytes.length === 0) throw new Error('O arquivo está vazio.')

  if (ascii(bytes, 0, 5) === '%PDF-' || ascii(bytes, 0, 1024).includes('%PDF-')) {
    return lerPdf(file, progresso)
  }

  if (ehImagem(bytes, file)) {
    try {
      const nome = file.name.replace(/\.[^.]+$/, '')
      return conteudoPorPosicao(await ocr([file], progresso), nome, 'imagem (OCR)')
    } catch {
      throw new Error(
        'Não consegui abrir esta imagem neste navegador. Envie em JPG ou PNG (foto ou print da tabela).',
      )
    }
  }

  // ZIP: Excel novo, OpenDocument, Numbers, Word ou PowerPoint.
  if (comeca(bytes, 0x50, 0x4b, 0x03, 0x04)) {
    const office = await lerZip(bytes, progresso)
    if (office) return office
    progresso('Lendo a planilha...')
    const abas = await lerPlanilha(bytes)
    return { abas, linhas: abasComoLinhas(abas), formato: 'planilha' }
  }

  // OLE: Excel antigo (.xls) ou Word antigo (.doc).
  if (comeca(bytes, 0xd0, 0xcf, 0x11, 0xe0)) {
    try {
      const abas = await lerPlanilha(bytes)
      if (temDados(abas)) return { abas, linhas: abasComoLinhas(abas), formato: 'planilha' }
    } catch {
      /* não é planilha */
    }
    return { abas: [], linhas: textoDeBinario(bytes), formato: 'documento do Office antigo' }
  }

  const texto = decodificar(bytes)
  if (!pareceBinario(texto)) {
    progresso('Lendo o texto do arquivo...')
    return lerTexto(texto, ext)
  }

  // Outros formatos binários que o SheetJS conhece (dbf, xlsb, wk1...), senão texto legível.
  try {
    const abas = await lerPlanilha(bytes)
    if (temDados(abas)) return { abas, linhas: abasComoLinhas(abas), formato: 'arquivo binário' }
  } catch {
    /* segue */
  }
  return { abas: [], linhas: textoDeBinario(bytes), formato: 'arquivo binário' }
}
