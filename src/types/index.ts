import type { RecordModel } from 'pocketbase'

export interface Empresa extends RecordModel {
  nome: string
  slug: string
  logo?: string
  telefone_whatsapp?: string
  dominio?: string
}

export interface Cliente extends RecordModel {
  nome: string
  telefone: string
  email?: string
  empresa_id: string
}

export interface Veiculo extends RecordModel {
  placa: string
  marca: string
  modelo: string
  ano?: number
  cor?: string
  quilometragem?: number
  cliente_id: string
  empresa_id: string
  expand?: {
    cliente_id?: Cliente
  }
}

export type OSStatus =
  | 'rascunho'
  | 'em_andamento'
  | 'aguardando_pecas'
  | 'pronto_para_orcamento'
  | 'aguardando_aprovacao'
  | 'aprovado'
  | 'recusado'
  | 'concluido'

export type WhatsAppEnvioStatus = 'pendente' | 'enviado' | 'entregue' | 'lido' | 'falha'

export interface ChecklistItem {
  categoria: 'Externas' | 'Internas' | 'Mecânicas'
  item: string
  status: 'ok' | 'avaria' | 'nao_verificado'
  descricao?: string
  fotos?: string[]
}

export interface OrdemServico extends RecordModel {
  status: OSStatus
  veiculo_id: string
  cliente_id: string
  empresa_id: string
  data_entrada: string
  data_saida?: string
  itens_checklist: ChecklistItem[]
  valor_total: number
  token_aprovacao: string
  status_envio_whatsapp: WhatsAppEnvioStatus
  motivo_recusa?: string
  expand?: {
    veiculo_id?: Veiculo
    cliente_id?: Cliente
    empresa_id?: Empresa
  }
}

export interface ServicoOS extends RecordModel {
  ordem_id: string
  descricao: string
  valor: number
  quantidade: number
  empresa_id?: string
}

export interface PecaOS extends RecordModel {
  ordem_id: string
  descricao: string
  quantidade: number
  valor_unitario: number
  empresa_id?: string
}

export interface PlanoManutencao extends RecordModel {
  nome: string
  descricao?: string
  periodicidade?: string
  itens: string[]
  empresa_id: string
}

export interface MidiaOS extends RecordModel {
  ordem_id: string
  tipo: 'foto' | 'video'
  file: string
  legenda?: string
  empresa_id?: string
}

export interface MensagemWhatsApp extends RecordModel {
  ordem_id: string
  tipo: 'enviada' | 'recebida'
  conteudo: string
  status?: string
  data?: string
  empresa_id?: string
}

export type CategoriaServico =
  | 'revisao'
  | 'freios'
  | 'suspensao'
  | 'motor'
  | 'eletrica'
  | 'ar_condicionado'
  | 'estetica'
  | 'outros'

export interface ServicoCatalogo extends RecordModel {
  nome: string
  descricao?: string
  categoria: CategoriaServico
  preco: number
  tempo_estimado_minutos?: number
  ativo: boolean
  empresa_id: string
}

export type UnidadePeca = 'un' | 'litro' | 'jg' | 'kit' | 'par' | 'metro'

export interface PecaCatalogo extends RecordModel {
  nome: string
  codigo?: string
  descricao?: string
  fabricante?: string
  unidade: UnidadePeca
  preco: number
  estoque?: number
  ativo: boolean
  empresa_id: string
}

export interface KitItemServico {
  servico_id?: string
  nome: string
  preco: number
  quantidade: number
}

export interface KitItemPeca {
  peca_id?: string
  nome: string
  preco: number
  quantidade: number
}

export interface KitCatalogo extends RecordModel {
  nome: string
  descricao?: string
  categoria?: string
  itens_servicos: KitItemServico[]
  itens_pecas: KitItemPeca[]
  desconto_percentual?: number
  preco_total: number
  ativo: boolean
  empresa_id: string
}

export type DirecaoIntegracao = 'envio' | 'recebimento' | 'bidirecional'

export interface EventosIntegracao {
  os_criada?: boolean
  os_aprovada?: boolean
  cliente_criado?: boolean
  veiculo_criado?: boolean
}

export interface IntegracaoConfig extends RecordModel {
  empresa_id: string
  provedor: string
  ativo: boolean
  url_base_api: string
  api_key: string
  codigo_concessionaria: string
  direcao: DirecaoIntegracao
  eventos_habilitados: EventosIntegracao
  ultimo_sync?: string
}

export type FilaStatus = 'pendente' | 'enviado' | 'erro'
export type FilaOperacao = 'criar' | 'atualizar'

export interface IntegracaoFilaItem extends RecordModel {
  empresa_id: string
  entidade: string
  registro_id: string
  operacao: FilaOperacao
  payload: Record<string, unknown>
  status: FilaStatus
  tentativas: number
  ultimo_erro?: string
}

export type LogDirecao = 'envio' | 'recebimento'
export type LogStatus = 'sucesso' | 'erro'

export interface IntegracaoLogItem extends RecordModel {
  empresa_id: string
  direcao: LogDirecao
  entidade: string
  registro_id?: string
  status: LogStatus
  mensagem?: string
  payload_enviado?: Record<string, unknown> | null
  payload_recebido?: Record<string, unknown> | null
}
