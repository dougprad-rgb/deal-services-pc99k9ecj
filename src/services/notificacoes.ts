import pb from '@/lib/pocketbase/client'
import type { Notificacao } from '@/lib/notificacoes'

/** Notificações do usuário logado na loja (coleção notificacoes; cada um vê só as suas). */
export const notificacoesService = {
  async listar(empresaId: string, limite = 30) {
    const r = await pb.collection('notificacoes').getList<Notificacao>(1, limite, {
      filter: pb.filter('empresa_id = {:e}', { e: empresaId }),
      sort: '-created',
    })
    return r.items
  },

  async marcarLidas(ids: string[]) {
    if (!ids.length) return
    await pb.send('/backend/v1/notificacoes/lidas', { method: 'POST', body: { ids } })
  },

  async marcarTodas(empresaId: string) {
    await pb.send('/backend/v1/notificacoes/lidas', {
      method: 'POST',
      body: { empresa_id: empresaId, todas: true },
    })
  },

  /** Avisa as notificações novas da loja em tempo real; devolve a função que desliga. */
  async acompanhar(empresaId: string, aoChegar: (n: Notificacao) => void) {
    return pb.collection('notificacoes').subscribe<Notificacao>('*', (e) => {
      if (e.action === 'create' && e.record.empresa_id === empresaId) aoChegar(e.record)
    })
  },
}
