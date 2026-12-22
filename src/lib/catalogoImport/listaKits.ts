/**
 * Importação de kits por LISTA ESTRUTURADA (modelo fixo do sistema).
 *
 * Diferente da leitura automática (extrator heurístico), aqui o arquivo segue o modelo que o
 * sistema fornece para download: uma linha por item, agrupada pelo nome do kit. A leitura é
 * determinística — cada coluna tem um significado —, então o cadastro em massa é previsível.
 *
 * Colunas (a ordem não importa; o cabeçalho é reconhecido por nome, sem acento nem caixa):
 *   Kit · Categoria · Modelos · Tipo · Item · Codigo · Nivel · Quantidade · Preco
 */
import type { AbaPlanilha } from './excelParser'
import { normalizarTexto } from './extrator'
import type { CategoriaKit } from './types'
import type { ModeloKit } from '@/types'
import { NIVEIS_KIT, type NivelKit } from '@/lib/niveisKit'

export interface ItemLista {
  tipo: 'peca' | 'servico'
  nome: string
  codigo?: string
  nivel: NivelKit
  quantidade: number
  preco: number
}

export interface KitLista {
  nome: string
  categoria: CategoriaKit
  modelos: ModeloKit[]
  itens: ItemLista[]
}

export interface ResultadoLista {
  kits: KitLista[]
  /** Linhas com problema (sem kit, tipo inválido, preço inválido...). */
  erros: string[]
}

/** Cabeçalho do modelo, na ordem em que é gerado para download. */
export const COLUNAS_MODELO = [
  'Kit',
  'Categoria',
  'Modelos',
  'Tipo',
  'Item',
  'Codigo',
  'Nivel',
  'Quantidade',
  'Preco',
] as const

const CATEGORIAS: CategoriaKit[] = [
  'revisao',
  'freios',
  'suspensao',
  'motor',
  'preventiva',
  'outros',
]

/** Nome da coluna (sem acento/espaço/caixa) → chave canônica. */
const ALIAS_COLUNA: Record<string, string> = {
  kit: 'kit',
  nomedokit: 'kit',
  pacote: 'kit',
  categoria: 'categoria',
  modelo: 'modelos',
  modelos: 'modelos',
  veiculo: 'modelos',
  veiculos: 'modelos',
  tipo: 'tipo',
  item: 'item',
  descricao: 'item',
  nome: 'item',
  codigo: 'codigo',
  ref: 'codigo',
  referencia: 'codigo',
  nivel: 'nivel',
  pacotenivel: 'nivel',
  quantidade: 'quantidade',
  qtd: 'quantidade',
  qtde: 'quantidade',
  preco: 'preco',
  valor: 'preco',
  precounitario: 'preco',
  valorunitario: 'preco',
}

function chaveCabecalho(c: string): string {
  return normalizarTexto(c).replace(/\s+/g, '')
}

/** Converte "R$ 1.234,56", "1.234,56", "1234.56" ou "38" em número. NaN se não der. */
function parseNumero(v: string): number {
  if (!v) return NaN
  let s = v.replace(/[^\d.,-]/g, '').trim()
  if (!s) return NaN
  if (s.includes(',') && s.includes('.')) {
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (s.includes(',')) {
    s = s.replace(',', '.')
  }
  return Number(s)
}

function parseTipo(v: string): 'peca' | 'servico' | null {
  const n = normalizarTexto(v)
  if (n.startsWith('serv')) return 'servico'
  if (n.startsWith('pec') || n.startsWith('prod')) return 'peca'
  return null
}

function parseNivel(v: string): NivelKit {
  const n = chaveCabecalho(v)
  const exato = NIVEIS_KIT.find((x) => x === n)
  if (exato) return exato
  if (n.startsWith('fab')) return 'fabrica'
  if (n.startsWith('bas')) return 'basico'
  if (n.startsWith('int')) return 'intermediario'
  if (n.startsWith('rec')) return 'recomendado'
  return 'fabrica'
}

function parseCategoria(v: string): CategoriaKit {
  const n = chaveCabecalho(v) as CategoriaKit
  return CATEGORIAS.includes(n) ? n : 'outros'
}

function parseModelos(v: string): ModeloKit[] {
  if (!v || !v.trim()) return []
  return v
    .split(/[;,/]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((nome) => ({ tipo: 'modelo', modelo_nome: nome }) as ModeloKit)
}

/**
 * Lê as abas da planilha/CSV no modelo do sistema e devolve os kits prontos para gravar, mais a
 * lista de linhas com problema. Agrupa itens pelo nome do kit (sem acento/caixa).
 */
export function parseListaKits(abas: AbaPlanilha[]): ResultadoLista {
  const erros: string[] = []
  const kitsMap = new Map<string, KitLista>()
  const ordem: string[] = []

  for (const aba of abas) {
    const linhas = aba.linhas
    let headerIdx = -1
    let mapaCol: Record<string, number> = {}

    for (let i = 0; i < linhas.length; i++) {
      const m: Record<string, number> = {}
      linhas[i].forEach((c, idx) => {
        const chave = ALIAS_COLUNA[chaveCabecalho(c)]
        if (chave && !(chave in m)) m[chave] = idx
      })
      if ('kit' in m && 'item' in m && 'preco' in m) {
        headerIdx = i
        mapaCol = m
        break
      }
    }
    if (headerIdx === -1) continue

    for (let i = headerIdx + 1; i < linhas.length; i++) {
      const cols = linhas[i]
      const cel = (k: string) => (mapaCol[k] != null ? (cols[mapaCol[k]] ?? '').trim() : '')

      const kitNome = cel('kit')
      const itemNome = cel('item')
      const precoRaw = cel('preco')
      if (!kitNome && !itemNome && !precoRaw && !cel('tipo')) continue // linha em branco

      const nLinha = i + 1
      if (!kitNome) {
        erros.push(`Linha ${nLinha}: sem o nome do kit.`)
        continue
      }
      if (!itemNome) {
        erros.push(`Linha ${nLinha}: kit "${kitNome}" sem a descrição do item.`)
        continue
      }
      const tipo = parseTipo(cel('tipo'))
      if (!tipo) {
        erros.push(`Linha ${nLinha}: tipo inválido em "${itemNome}" (use "peca" ou "servico").`)
        continue
      }
      const preco = parseNumero(precoRaw)
      if (!isFinite(preco) || preco < 0) {
        erros.push(`Linha ${nLinha}: preço inválido em "${itemNome}".`)
        continue
      }
      let quantidade = parseNumero(cel('quantidade'))
      if (!isFinite(quantidade) || quantidade <= 0) quantidade = 1

      const chaveKit = normalizarTexto(kitNome)
      let kit = kitsMap.get(chaveKit)
      if (!kit) {
        kit = {
          nome: kitNome,
          categoria: parseCategoria(cel('categoria')),
          modelos: parseModelos(cel('modelos')),
          itens: [],
        }
        kitsMap.set(chaveKit, kit)
        ordem.push(chaveKit)
      } else {
        // Categoria/modelos podem aparecer só na primeira linha do kit; completa se faltou.
        if (kit.categoria === 'outros') {
          const c = parseCategoria(cel('categoria'))
          if (c !== 'outros') kit.categoria = c
        }
        if (!kit.modelos.length) {
          const m = parseModelos(cel('modelos'))
          if (m.length) kit.modelos = m
        }
      }
      kit.itens.push({
        tipo,
        nome: itemNome,
        codigo: cel('codigo') || undefined,
        nivel: parseNivel(cel('nivel')),
        quantidade,
        preco,
      })
    }
  }

  const kits = ordem.map((k) => kitsMap.get(k)!).filter((k) => k.itens.length > 0)
  return { kits, erros }
}

/** Gera e baixa o modelo (.xlsx) com o cabeçalho e um kit de exemplo preenchido. */
export async function baixarModeloListaKits(): Promise<void> {
  const XLSX = await import('xlsx')
  const exemplo: (string | number)[][] = [
    ['Revisão 10.000 km', 'revisao', 'COROLLA; HILUX', 'servico', 'Troca de óleo e filtro', '', 'fabrica', 1, 120],
    ['Revisão 10.000 km', 'revisao', 'COROLLA; HILUX', 'peca', 'Óleo 5W30', 'OL-5W30', 'fabrica', 4, 38],
    ['Revisão 10.000 km', 'revisao', 'COROLLA; HILUX', 'peca', 'Filtro de óleo', 'FO-123', 'fabrica', 1, 45],
    ['Revisão 10.000 km', 'revisao', 'COROLLA; HILUX', 'peca', 'Filtro de ar', 'FA-200', 'recomendado', 1, 80],
  ]
  const ws = XLSX.utils.aoa_to_sheet([[...COLUNAS_MODELO], ...exemplo])
  ws['!cols'] = COLUNAS_MODELO.map((c) => ({ wch: c === 'Kit' || c === 'Item' ? 26 : 14 }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Kits')
  XLSX.writeFile(wb, 'modelo-importacao-kits.xlsx')
}
