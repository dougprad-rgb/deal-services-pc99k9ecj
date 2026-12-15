import type { RecordModel } from 'pocketbase'

export interface Empresa extends RecordModel {
  nome: string
  slug: string
  logo?: string
  telefone_whatsapp?: string
  dominio?: string
  /** Código que identifica esta loja no Dealernet. */
  codigo_dms?: string
  /** Marca (montadora) da loja, ex.: FIAT. Padrão do checklist quando o veículo não traz. */
  marca?: string
  /** Em quantas vezes sem juros a loja divide (modo cliente do orçamento); 0 = não mostra. */
  parcelas_sem_juros?: number
  /**
   * ParametroEmpresaOfc_ModeloChecklist, cru como vem do DMS.
   * Na base da Milazzo assume NULL, '007', 'FCA' e 'JEP' — já é por montadora.
   * Somente leitura na aplicação: quem configura é o DMS.
   */
  modelo_checklist_dms?: string
  /** ParametroEmpresaOfc_ModeloVistoria. Lido, mas nessa base não diferencia nada. */
  modelo_vistoria_dms?: string
  /** Modelos de documento no Dealernet (lidos dos parâmetros da oficina ou digitados). */
  modelo_os_dms?: string
  modelo_orcamento_dms?: string
  modelo_requisicao_dms?: string
  modelo_sincronizado_em?: string
}

export interface Cliente extends RecordModel {
  nome: string
  telefone: string
  email?: string
  /** CPF/CNPJ (só dígitos): os 6 primeiros são a senha dos links enviados ao cliente. */
  documento?: string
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
  | 'parcialmente_aprovado'
  | 'concluido'

export type StatusItemOS = 'pendente' | 'aprovado' | 'recusado'

export type MotivoPerda =
  | 'preco_elevado'
  | 'concorrencia'
  | 'cliente_desistiu'
  | 'sem_prazo'
  | 'divergencia_diagnostico'
  | 'sem_peca_disponivel'
  | 'outro'

export type WhatsAppEnvioStatus = 'pendente' | 'enviado' | 'entregue' | 'lido' | 'falha'

export type CategoriaChecklist = 'Externas' | 'Internas' | 'Mecânicas'

/** Opção de resposta de um grupo do walkaround do Dealernet. */
export interface OpcaoChecklist {
  codigo: string
  rotulo: string
  /** Escolher esta opção marca o item como avaria. */
  avaria: boolean
}

export interface ChecklistItem {
  categoria: CategoriaChecklist
  item: string
  status: 'ok' | 'avaria' | 'nao_verificado'
  descricao?: string
  fotos?: string[]
  /** Vídeos do item (referência `pbfile:` do arquivo protegido). */
  videos?: string[]
  /** Item do checklist de walkaround do Dealernet: grupo, código e opções de resposta do grupo. */
  grupo?: string
  grupo_codigo?: number
  codigo_dealernet?: number
  critico?: boolean
  opcoes?: OpcaoChecklist[]
  /** Código da opção escolhida (A, B, M ou N, como no Dealernet). */
  resposta?: string
  /** Vista de cada foto (mesmo índice de `fotos`); ausente nas fotos antigas = vale para qualquer vista. */
  fotos_vistas?: string[]
  /** Marcas feitas sobre as fotos desta avaria. */
  marcacoes?: AvariaMarcada[]
}

export type SeveridadeAvaria = 'leve' | 'media' | 'grave'

/**
 * Uma avaria apontada sobre a foto do veículo.
 * x e y são PERCENTUAIS da imagem, não pixels: assim a mesma marca vale na
 * silhueta, na foto do celular e na tela do gestor, em qualquer resolução.
 */
export interface AvariaMarcada {
  id: string
  vista: string
  regiao_codigo?: string
  regiao: string
  tipo: string
  severidade: SeveridadeAvaria
  x: number
  y: number
  observacao?: string
  /** Índice da foto do item sobre a qual a marca foi feita; ausente = silhueta. */
  foto_index?: number
  /** Croqui (tipo de carroceria) sobre o qual a marca foi feita, quando não foi na foto. */
  croqui?: string
  /**
   * Retângulo ocupado pelo veículo na superfície marcada [x0, y0, x1, y1], em percentual.
   * Serve para levar a marca ao desenho padrão do Dealernet, que tem outras margens.
   */
  caixa?: [number, number, number, number]
  /** Ponto marcado direto no croqui do Dealernet, em pixels do desenho (481x357). */
  dealernet?: [number, number]
}

/** Região clicável de uma vista: polígono em percentual da imagem. */
export interface RegiaoVista {
  codigo: string
  nome: string
  poligono: Array<[number, number]>
}

export interface VistaChecklist {
  codigo: string
  nome: string
  ordem: number
  foto_obrigatoria: boolean
  regioes: RegiaoVista[]
}

export interface ItemModeloChecklist {
  categoria: CategoriaChecklist
  item: string
  exige_foto?: boolean
}

/** Layout de checklist e de avarias, escolhido pelo parâmetro do DMS. */
export interface ChecklistModelo extends RecordModel {
  codigo: string
  nome: string
  montadora?: string
  itens: ItemModeloChecklist[]
  vistas: VistaChecklist[]
  padrao: boolean
  ativo: boolean
  empresa_id?: string
}

export interface ChecklistDeParaItem extends RecordModel {
  provedor: string
  parametro: 'modelo_checklist' | 'modelo_vistoria'
  valor_dms: string
  modelo_codigo: string
  descricao?: string
  empresa_id?: string
}

export interface ResolucaoModelo {
  modelo: ChecklistModelo | null
  /** Como o modelo foi escolhido — a tela mostra isso ao operador. */
  origem: string
  /** O que faltou cadastrar. Vazio quando a escolha foi limpa. */
  pendencias: string[]
}

export interface OrdemServico extends RecordModel {
  status: OSStatus
  /** Chave da O.S. no Dealernet aberta a partir desta (vínculo gravado na abertura). */
  os_dealernet?: string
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
  consultor_nome?: string
  /** O que o cliente relatou no balcão da recepção. */
  reclamacao_cliente?: string
  agendamento_id?: string
  motivo_perda_consultor?: MotivoPerda
  valor_aprovado?: number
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
  status?: StatusItemOS
}

export interface PecaOS extends RecordModel {
  ordem_id: string
  descricao: string
  quantidade: number
  valor_unitario: number
  status?: StatusItemOS
  empresa_id?: string
}

export type StatusAgendamento = 'agendado' | 'atendido' | 'cancelado'

export interface Agendamento extends RecordModel {
  empresa_id: string
  placa: string
  data_agendada: string
  consultor_nome: string
  consultor_codigo_externo?: string
  cliente_nome?: string
  servico_previsto?: string
  status: StatusAgendamento
  codigo_externo?: string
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
  /** Nível do item no kit (sem nível = fábrica): ver src/lib/niveisKit.ts. */
  nivel?: 'fabrica' | 'basico' | 'intermediario' | 'recomendado'
}

export interface KitItemPeca {
  peca_id?: string
  nome: string
  preco: number
  quantidade: number
  /** Nível do item no kit (sem nível = fábrica): ver src/lib/niveisKit.ts. */
  nivel?: 'fabrica' | 'basico' | 'intermediario' | 'recomendado'
  /** Peça original pelo Tipo de Produto do Dealernet (null = não achada no cadastro). */
  original?: boolean | null
  /** Tipo de Produto no Dealernet (ex.: "PEÇAS ORIGINAIS"). */
  tipo_produto?: string
}

/** Alvo do kit: um modelo específico ou uma família inteira do ERP (só o que o cardápio já traz). */
export interface ModeloKit {
  tipo: 'modelo' | 'familia'
  marca?: string
  familia?: string
  familia_codigo?: number
  /** Só no tipo 'modelo'. */
  modelo_chave?: string
  modelo_nome?: string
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
  /** Modelos/famílias do veículo a que o kit se aplica (vazio = qualquer veículo). */
  modelos?: ModeloKit[]
}

export type TipoDePara = 'tipo_os' | 'kit' | 'servico' | 'peca'

/** Liga um código do Dealernet a um item do sistema. */
export interface DePara extends RecordModel {
  empresa_id: string
  tipo: TipoDePara
  /** Tipo de O.S. e kit: código. Serviço: referência do TMO. Peça: referência. */
  codigo_dealernet: string
  descricao: string
  registro_id?: string
  registro_nome?: string
  marca?: string
  modelo?: string
  ano_inicial?: number
  ano_final?: number
  km?: number
  padrao?: boolean
  /** Kit: 'obrigatorio' (revisão programada) ou 'opcional'; vazio = pela km. */
  kit_tipo?: 'obrigatorio' | 'opcional' | ''
  /** Serviço e kit: vídeo ou foto mostrado ao cliente no orçamento (modo cliente do app). */
  midia_url?: string
  ativo: boolean
}

export type DirecaoIntegracao = 'envio' | 'recebimento' | 'bidirecional'

export interface EventosIntegracao {
  os_criada?: boolean
  os_aprovada?: boolean
  cliente_criado?: boolean
  veiculo_criado?: boolean
  catalogo_kit_sync?: boolean
  catalogo_peca_sync?: boolean
  catalogo_servico_sync?: boolean
  /** Faturar, cancelar e reabrir a O.S. pelo aws_faturamento (desligado até o teste no HML). */
  ws_faturamento?: boolean
}

export interface IntegracaoConfig extends RecordModel {
  empresa_id: string
  provedor: string
  ativo: boolean
  url_base_api: string
  api_key: string
  usuario_api?: string
  senha_api?: string
  /** Código do Tipo de O.S. no Dealernet usado por padrão para preço e abertura. */
  tipo_os_padrao?: number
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
