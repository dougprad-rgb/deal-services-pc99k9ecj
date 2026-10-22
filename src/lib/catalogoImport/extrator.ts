import type { UnidadePeca } from '@/types'
import type { CategoriaKit, ItemExtraido, KitDetectado, ResultadoExtracao } from './types'
import type { PlanilhaLinhas } from './excelParser'

/**
 * Motor de extração heurístico (baseado em regras, não em machine learning).
 * Reconhece layouts comuns de tabelas de peças/serviços/kits enviadas por montadoras
 * em Excel ou PDF. Não acerta 100% dos formatos — arquivos muito fora do padrão podem
 * cair em "itensIgnorados" e precisar de cadastro manual.
 */

export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}

/** Converte "R$ 1.234,56", "1234,56" ou "1234.56" em número. Retorna null se não parecer preço. */
export function normalizarPreco(raw: string): number | null {
  if (!raw) return null
  let limpo = raw.replace(/r\$/i, '').replace(/\s/g, '').trim()
  if (!limpo || !/\d/.test(limpo)) return null

  const temVirgula = limpo.includes(',')
  const temPonto = limpo.includes('.')

  if (temVirgula && temPonto) {
    limpo = limpo.replace(/\./g, '').replace(',', '.')
  } else if (temVirgula) {
    limpo = limpo.replace(',', '.')
  }

  const valor = parseFloat(limpo)
  if (Number.isNaN(valor) || valor < 0 || valor > 10_000_000) return null
  return Math.round(valor * 100) / 100
}

const PALAVRAS_SERVICO = [
  'mao de obra',
  'm.o.',
  'servico',
  'hora',
  'instalacao',
  'montagem',
  'revisao',
  'alinhamento',
  'balanceamento',
  'diagnostico',
  'troca de oleo',
  'inspecao',
]

export function classificarTipo(nome: string, temCodigo: boolean): 'peca' | 'servico' {
  const n = normalizarTexto(nome)
  if (PALAVRAS_SERVICO.some((p) => n.includes(p))) return 'servico'
  if (temCodigo) return 'peca'
  return 'peca'
}

const CATEGORIAS_KIT: { chaves: string[]; categoria: CategoriaKit }[] = [
  { chaves: ['revisao', 'preventiv'], categoria: 'preventiva' },
  { chaves: ['freio', 'pastilha', 'disco'], categoria: 'freios' },
  { chaves: ['suspensao', 'amortecedor', 'mola'], categoria: 'suspensao' },
  { chaves: ['motor', 'correia', 'oleo'], categoria: 'motor' },
]

export function inferirCategoriaKit(textoReferencia: string): CategoriaKit {
  const n = normalizarTexto(textoReferencia)
  for (const grupo of CATEGORIAS_KIT) {
    if (grupo.chaves.some((c) => n.includes(c))) return grupo.categoria
  }
  return 'outros'
}

const UNIDADES: { chaves: string[]; unidade: UnidadePeca }[] = [
  { chaves: ['litro', 'lt'], unidade: 'litro' },
  { chaves: ['jogo', 'jg'], unidade: 'jg' },
  { chaves: ['kit'], unidade: 'kit' },
  { chaves: ['par'], unidade: 'par' },
  { chaves: ['metro', 'mt'], unidade: 'metro' },
]

/** Escapa caracteres especiais de regex num token literal. */
function escapeRegex(token: string): string {
  return token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function inferirUnidade(textoReferencia: string): UnidadePeca {
  const n = normalizarTexto(textoReferencia)
  for (const grupo of UNIDADES) {
    // \b garante que "lt"/"mt" não deem falso positivo em palavras como "filtro"/"martelo".
    if (grupo.chaves.some((c) => new RegExp('\\b' + escapeRegex(c) + '\\b').test(n))) {
      return grupo.unidade
    }
  }
  return 'un'
}

function nomeArquivoParaTitulo(nomeArquivo: string): string {
  const semExtensao = nomeArquivo.replace(/\.[^.]+$/, '')
  const comEspacos = semExtensao.replace(/[_-]+/g, ' ').trim()
  return comEspacos.length > 0 ? comEspacos : 'Kit Importado'
}

function mesclarItensDuplicados(itens: ItemExtraido[]): ItemExtraido[] {
  const mapa = new Map<string, ItemExtraido>()
  for (const item of itens) {
    const chave = `${item.tipo}:${normalizarTexto(item.nome)}`
    const existente = mapa.get(chave)
    if (existente) {
      existente.quantidade += item.quantidade
    } else {
      mapa.set(chave, { ...item })
    }
  }
  return Array.from(mapa.values())
}

// ===================== EXTRAÇÃO A PARTIR DE PLANILHAS (EXCEL) =====================

const COLUNAS_CODIGO = ['codigo', 'cod', 'sku', 'referencia', 'ref']
const COLUNAS_NOME = ['descricao', 'nome', 'produto', 'servico', 'item', 'peca']
const COLUNAS_PRECO = ['preco', 'valor', 'vlr', 'valor unitario', 'valor unit']
const COLUNAS_QTD = ['qtd', 'quantidade', 'qde']
const COLUNAS_GRUPO = ['kit', 'grupo', 'pacote', 'conjunto', 'categoria']
const COLUNAS_UNIDADE = ['unidade', 'un', 'und']
const COLUNAS_FABRICANTE = ['fabricante', 'marca']

function encontrarColuna(headerNormalizado: string[], candidatos: string[]): number {
  for (let i = 0; i < headerNormalizado.length; i++) {
    if (candidatos.some((c) => headerNormalizado[i] === c || headerNormalizado[i].includes(c))) {
      return i
    }
  }
  return -1
}

function detectarLinhaCabecalho(linhas: PlanilhaLinhas): number {
  const limite = Math.min(linhas.length, 10)
  let melhorIndice = -1
  let melhorScore = 0

  for (let i = 0; i < limite; i++) {
    const normalizada = linhas[i].map(normalizarTexto)
    let score = 0
    if (encontrarColuna(normalizada, COLUNAS_NOME) >= 0) score++
    if (encontrarColuna(normalizada, COLUNAS_PRECO) >= 0) score++
    if (encontrarColuna(normalizada, COLUNAS_CODIGO) >= 0) score++
    if (encontrarColuna(normalizada, COLUNAS_QTD) >= 0) score++
    if (score > melhorScore) {
      melhorScore = score
      melhorIndice = i
    }
  }

  return melhorScore >= 2 ? melhorIndice : -1
}

export function extrairDePlanilhas(
  sheets: { nomeAba: string; linhas: PlanilhaLinhas }[],
  nomeArquivo: string,
): ResultadoExtracao {
  const kits: KitDetectado[] = []
  const itensIgnorados: string[] = []

  for (const { nomeAba, linhas } of sheets) {
    if (linhas.length === 0) continue

    const indiceHeader = detectarLinhaCabecalho(linhas)
    if (indiceHeader === -1) {
      itensIgnorados.push(`Aba "${nomeAba}": cabeçalho de colunas não reconhecido.`)
      continue
    }

    const header = linhas[indiceHeader].map(normalizarTexto)
    const colCodigo = encontrarColuna(header, COLUNAS_CODIGO)
    const colNome = encontrarColuna(header, COLUNAS_NOME)
    const colPreco = encontrarColuna(header, COLUNAS_PRECO)
    const colQtd = encontrarColuna(header, COLUNAS_QTD)
    const colGrupo = encontrarColuna(header, COLUNAS_GRUPO)
    const colUnidade = encontrarColuna(header, COLUNAS_UNIDADE)
    const colFabricante = encontrarColuna(header, COLUNAS_FABRICANTE)

    if (colNome === -1 || colPreco === -1) {
      itensIgnorados.push(`Aba "${nomeAba}": não encontrei colunas de nome e preço.`)
      continue
    }

    const porGrupo = new Map<string, ItemExtraido[]>()

    for (let i = indiceHeader + 1; i < linhas.length; i++) {
      const linha = linhas[i]
      const nome = (linha[colNome] || '').trim()
      if (!nome) continue

      const preco = normalizarPreco(linha[colPreco] || '')
      if (preco === null || preco <= 0) {
        itensIgnorados.push(`Aba "${nomeAba}", linha ${i + 1}: preço inválido para "${nome}".`)
        continue
      }

      const codigo = colCodigo >= 0 ? (linha[colCodigo] || '').trim() : ''
      const quantidade = colQtd >= 0 ? parseInt(linha[colQtd], 10) || 1 : 1
      const fabricante = colFabricante >= 0 ? (linha[colFabricante] || '').trim() : ''
      const grupo = colGrupo >= 0 ? (linha[colGrupo] || '').trim() : ''

      const item: ItemExtraido = {
        tipo: classificarTipo(nome, !!codigo),
        nome,
        codigo: codigo || undefined,
        preco,
        quantidade,
        unidade: colUnidade >= 0 ? inferirUnidade(linha[colUnidade] || '') : inferirUnidade(nome),
        fabricante: fabricante || undefined,
      }

      const chaveGrupo = grupo || '__default__'
      if (!porGrupo.has(chaveGrupo)) porGrupo.set(chaveGrupo, [])
      porGrupo.get(chaveGrupo)!.push(item)
    }

    if (porGrupo.size === 0) continue

    // Se a coluna de grupo tiver mais de um valor distinto, cada valor vira um kit.
    // Senão, a aba inteira (nome da aba) vira um único kit.
    const temMultiplosGrupos = porGrupo.size > 1 || !porGrupo.has('__default__')
    for (const [grupo, itens] of porGrupo) {
      const nomeKit =
        temMultiplosGrupos && grupo !== '__default__'
          ? grupo
          : nomeAba.trim() || nomeArquivoParaTitulo(nomeArquivo)
      kits.push({
        nome: nomeKit,
        categoria: inferirCategoriaKit(nomeKit),
        itens: mesclarItensDuplicados(itens),
      })
    }
  }

  return { kits, itensIgnorados }
}

// ===================== EXTRAÇÃO A PARTIR DE TEXTO (PDF) =====================

// Ex.: "FLT123  Filtro de Óleo .... R$ 45,90  x2" ou "Alinhamento e Balanceamento  120,00"
const REGEX_ITEM =
  /^(?:([A-Z0-9][A-Z0-9.\-/]{2,14})\s+)?(.{3,90}?)\s*[.\s]{1,}\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+\.\d{2})\s*(?:[xX]\s*(\d+))?\s*$/

function pareceTitulo(linha: string): boolean {
  const semEspacos = linha.trim()
  if (semEspacos.length < 3 || semEspacos.length > 90) return false
  // Só rejeita como título se tiver um número com CARA de preço (2 casas decimais,
  // ex.: "45,90"/"45.90") — "10.000" (separador de milhar, comum em "10.000 km") não conta.
  if (/\d+[.,]\d{2}(?!\d)/.test(semEspacos)) return false
  const letras = semEspacos.replace(/[^a-zA-ZÀ-ÿ]/g, '')
  if (letras.length < 3) return false
  const maiusculas = letras.replace(/[^A-ZÀ-Ý]/g, '')
  return maiusculas.length / letras.length > 0.7
}

export function extrairDeTexto(linhas: string[], nomeArquivo: string): ResultadoExtracao {
  const itensIgnorados: string[] = []
  const secoes: { nome: string; itens: ItemExtraido[] }[] = []
  let secaoAtual: { nome: string; itens: ItemExtraido[] } | null = null

  for (const linhaOriginal of linhas) {
    const linha = linhaOriginal.trim()
    if (!linha) continue

    const match = linha.match(REGEX_ITEM)
    if (match) {
      const [, codigo, nomeBruto, precoBruto, qtdBruta] = match
      const preco = normalizarPreco(precoBruto)
      const nome = nomeBruto.replace(/[.\s]+$/, '').trim()
      if (preco !== null && preco > 0 && nome.length >= 3) {
        if (!secaoAtual) {
          secaoAtual = { nome: nomeArquivoParaTitulo(nomeArquivo), itens: [] }
          secoes.push(secaoAtual)
        }
        secaoAtual.itens.push({
          tipo: classificarTipo(nome, !!codigo),
          nome,
          codigo: codigo || undefined,
          preco,
          quantidade: qtdBruta ? parseInt(qtdBruta, 10) || 1 : 1,
          unidade: inferirUnidade(nome),
        })
        continue
      }
    }

    if (pareceTitulo(linha)) {
      secaoAtual = { nome: linha, itens: [] }
      secoes.push(secaoAtual)
      continue
    }

    itensIgnorados.push(linha)
  }

  const kits: KitDetectado[] = secoes
    .filter((s) => s.itens.length > 0)
    .map((s) => ({
      nome: s.nome,
      categoria: inferirCategoriaKit(s.nome),
      itens: mesclarItensDuplicados(s.itens),
    }))

  return { kits, itensIgnorados }
}
