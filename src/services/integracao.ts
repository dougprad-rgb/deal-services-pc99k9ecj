import pb from '@/lib/pocketbase/client'
import type {
  IntegracaoConfig,
  IntegracaoFilaItem,
  IntegracaoLogItem,
  EventosIntegracao,
  DirecaoIntegracao,
} from '@/types'

export interface SalvarConfigInput {
  empresa_id: string
  provedor?: string
  ativo: boolean
  url_base_api: string
  api_key: string
  usuario_api: string
  senha_api: string
  tipo_os_padrao: number
  codigo_concessionaria: string
  direcao: DirecaoIntegracao
  eventos_habilitados: EventosIntegracao
}

export interface WorkerProcessarResposta {
  processados: number
  enviados: number
  erros: number
  mensagem?: string
  resultados?: Array<{
    id: string
    status: string
    erro?: string
  }>
}

export interface TestarConexaoResposta {
  success: boolean
  status: number
  mensagem: string
  resposta?: unknown
  detalhes?: string
}

export const integracaoService = {
  /**
   * Configuração da integração com o Dealernet: uma só para todas as lojas. O que muda por
   * loja é o "Código no DMS", do cadastro da empresa.
   */
  async obterConfig(): Promise<IntegracaoConfig | null> {
    try {
      const records = await pb.collection('integracoes_config').getList<IntegracaoConfig>(1, 1, {
        sort: '-updated',
      })
      return records.items[0] || null
    } catch (err) {
      console.error('Erro ao buscar configuração de integração:', err)
      return null
    }
  },

  /**
   * Cria ou atualiza a configuração única da integração. Na criação, fica registrada a loja
   * de quem configurou; na atualização, a loja original não muda.
   */
  async salvarConfig(configId: string | null, dados: SalvarConfigInput): Promise<IntegracaoConfig> {
    const payload = {
      provedor: dados.provedor || 'dealernet_workflow',
      ativo: dados.ativo,
      url_base_api: dados.url_base_api,
      api_key: dados.api_key,
      usuario_api: dados.usuario_api,
      senha_api: dados.senha_api,
      tipo_os_padrao: dados.tipo_os_padrao,
      direcao: dados.direcao,
      eventos_habilitados: dados.eventos_habilitados,
    }

    if (configId) {
      return await pb.collection('integracoes_config').update<IntegracaoConfig>(configId, payload)
    }

    const existente = await this.obterConfig()
    if (existente) {
      return await pb
        .collection('integracoes_config')
        .update<IntegracaoConfig>(existente.id, payload)
    }

    return await pb
      .collection('integracoes_config')
      .create<IntegracaoConfig>({ ...payload, empresa_id: dados.empresa_id })
  },

  /**
   * Testar conexão com o Dealernet Workflow
   */
  async testarConexao(dados: {
    empresa_id?: string
    url_base_api: string
    api_key: string
    usuario_api?: string
    senha_api?: string
    codigo_concessionaria?: string
  }): Promise<TestarConexaoResposta> {
    return await pb.send<TestarConexaoResposta>('/backend/v1/integracao/enviar', {
      method: 'POST',
      body: {
        teste: true,
        empresa_id: dados.empresa_id,
        url_base_api: dados.url_base_api,
        api_key: dados.api_key,
        usuario_api: dados.usuario_api,
        senha_api: dados.senha_api,
        codigo_concessionaria: dados.codigo_concessionaria,
      },
    })
  },

  /**
   * Listar itens da fila de sincronização da empresa
   */
  async listarFila(
    empresaId: string,
    statusFiltro?: string,
    page = 1,
    perPage = 30,
  ): Promise<{ items: IntegracaoFilaItem[]; totalItems: number }> {
    let filter = `empresa_id = "${empresaId}"`
    if (statusFiltro && statusFiltro !== 'todos') {
      filter += ` && status = "${statusFiltro}"`
    }

    const res = await pb.collection('integracoes_fila').getList<IntegracaoFilaItem>(page, perPage, {
      filter,
      sort: '-created',
    })

    return { items: res.items, totalItems: res.totalItems }
  },

  /**
   * Processar fila agora via endpoint backend
   */
  async processarFila(empresaId: string, itemId?: string): Promise<WorkerProcessarResposta> {
    return await pb.send<WorkerProcessarResposta>('/backend/v1/integracao/enviar', {
      method: 'POST',
      body: {
        empresa_id: empresaId,
        item_id: itemId,
      },
    })
  },

  /**
   * Limpar itens já enviados da fila para manter a fila limpa
   */
  async limparEnviados(empresaId: string): Promise<number> {
    const res = await pb.collection('integracoes_fila').getFullList<IntegracaoFilaItem>({
      filter: `empresa_id = "${empresaId}" && status = "enviado"`,
    })

    let removidos = 0
    for (const item of res) {
      try {
        await pb.collection('integracoes_fila').delete(item.id)
        removidos++
      } catch {
        /* intentionally ignored */
      }
    }

    return removidos
  },

  /**
   * Listar logs recentes de integração
   */
  async listarLogs(
    empresaId: string,
    page = 1,
    perPage = 30,
  ): Promise<{ items: IntegracaoLogItem[]; totalItems: number }> {
    const res = await pb.collection('integracoes_logs').getList<IntegracaoLogItem>(page, perPage, {
      filter: `empresa_id = "${empresaId}"`,
      sort: '-created',
    })

    return { items: res.items, totalItems: res.totalItems }
  },
}
