import pb from '@/lib/pocketbase/client'
import type { ServicoCatalogo, PecaCatalogo, KitCatalogo } from '@/types'

export const catalogoService = {
  // Serviços
  async listarServicos(empresaId: string, apenasAtivos = false): Promise<ServicoCatalogo[]> {
    let filter = `empresa_id = "${empresaId}"`
    if (apenasAtivos) {
      filter += ' && ativo = true'
    }
    return pb.collection('servicos_catalogo').getFullList<ServicoCatalogo>({
      filter,
      sort: 'nome',
    })
  },

  async criarServico(dados: Partial<ServicoCatalogo>): Promise<ServicoCatalogo> {
    return pb.collection('servicos_catalogo').create<ServicoCatalogo>(dados)
  },

  async atualizarServico(id: string, dados: Partial<ServicoCatalogo>): Promise<ServicoCatalogo> {
    return pb.collection('servicos_catalogo').update<ServicoCatalogo>(id, dados)
  },

  async excluirServico(id: string): Promise<boolean> {
    return pb.collection('servicos_catalogo').delete(id)
  },

  // Peças
  async listarPecas(empresaId: string, apenasAtivos = false): Promise<PecaCatalogo[]> {
    let filter = `empresa_id = "${empresaId}"`
    if (apenasAtivos) {
      filter += ' && ativo = true'
    }
    return pb.collection('pecas_catalogo').getFullList<PecaCatalogo>({
      filter,
      sort: 'nome',
    })
  },

  async criarPeca(dados: Partial<PecaCatalogo>): Promise<PecaCatalogo> {
    return pb.collection('pecas_catalogo').create<PecaCatalogo>(dados)
  },

  async atualizarPeca(id: string, dados: Partial<PecaCatalogo>): Promise<PecaCatalogo> {
    return pb.collection('pecas_catalogo').update<PecaCatalogo>(id, dados)
  },

  async excluirPeca(id: string): Promise<boolean> {
    return pb.collection('pecas_catalogo').delete(id)
  },

  // Kits
  async listarKits(empresaId: string, apenasAtivos = false): Promise<KitCatalogo[]> {
    let filter = `empresa_id = "${empresaId}"`
    if (apenasAtivos) {
      filter += ' && ativo = true'
    }
    return pb.collection('kits_catalogo').getFullList<KitCatalogo>({
      filter,
      sort: 'nome',
    })
  },

  async criarKit(dados: Partial<KitCatalogo>): Promise<KitCatalogo> {
    return pb.collection('kits_catalogo').create<KitCatalogo>(dados)
  },

  async atualizarKit(id: string, dados: Partial<KitCatalogo>): Promise<KitCatalogo> {
    return pb.collection('kits_catalogo').update<KitCatalogo>(id, dados)
  },

  async excluirKit(id: string): Promise<boolean> {
    return pb.collection('kits_catalogo').delete(id)
  },
}
