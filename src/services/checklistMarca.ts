import pb from '@/lib/pocketbase/client'
import type { RecordModel } from 'pocketbase'
import { normalizar } from '@/services/dePara'

/** Itens do walkaround do Dealernet que valem para uma marca (códigos ItemAvaliaUsado). */
export interface ChecklistMarca extends RecordModel {
  marca: string
  itens: number[]
  ativo: boolean
}

/** Chave da marca: sem acento e em maiúsculas ("Volkswagen" -> "VOLKSWAGEN"). */
export const chaveDaMarca = (marca: string) => normalizar(marca)

export const checklistMarcaService = {
  async listar(): Promise<ChecklistMarca[]> {
    return await pb.collection('checklist_marcas').getFullList<ChecklistMarca>({ sort: 'marca' })
  },

  /** Configuração ativa da marca, ou null (sem ela, o checklist traz todos os itens). */
  async daMarca(marca: string): Promise<ChecklistMarca | null> {
    const chave = chaveDaMarca(marca)
    if (!chave) return null
    try {
      const r = await pb
        .collection('checklist_marcas')
        .getFirstListItem<ChecklistMarca>(pb.filter('marca = {:marca}', { marca: chave }))
      return r.ativo && Array.isArray(r.itens) && r.itens.length ? r : null
    } catch {
      return null
    }
  },

  async salvar(id: string | undefined, marca: string, itens: number[], ativo: boolean) {
    const dados = { marca: chaveDaMarca(marca), itens, ativo }
    if (id) return await pb.collection('checklist_marcas').update<ChecklistMarca>(id, dados)
    return await pb.collection('checklist_marcas').create<ChecklistMarca>(dados)
  },

  async excluir(id: string) {
    await pb.collection('checklist_marcas').delete(id)
  },
}
