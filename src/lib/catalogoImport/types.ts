import type { UnidadePeca } from '@/types'

export type TipoItemExtraido = 'peca' | 'servico'

export interface ItemExtraido {
  tipo: TipoItemExtraido
  nome: string
  codigo?: string
  preco: number
  quantidade: number
  unidade?: UnidadePeca
  fabricante?: string
}

/** Categorias aceitas por kits_catalogo (ver migration 0003). */
export type CategoriaKit = 'revisao' | 'freios' | 'suspensao' | 'motor' | 'preventiva' | 'outros'

export interface KitDetectado {
  nome: string
  categoria: CategoriaKit
  itens: ItemExtraido[]
}

export interface ResultadoExtracao {
  kits: KitDetectado[]
  /** Linhas do arquivo que não bateram com nenhum padrão reconhecido. */
  itensIgnorados: string[]
}
