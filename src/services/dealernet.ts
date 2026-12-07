import pb from '@/lib/pocketbase/client'
import { traduzirMensagemDealernet } from '@/lib/mensagensDealernet'

/** Agendamento como vem do Dealernet Workflow (AGENDAMENTOCONSULTAR). */
export interface AgendamentoWF {
  codigo: number
  data: string
  placa: string
  /** CON = confirmado; AGE = agendado, ainda sem confirmação; CAN = cancelado. */
  status: string
  tipo: string
  observacao: string
  km: number
  /** KM do checklist de entrada (ou da abertura da O.S.); a agenda costuma vir com 0. */
  km_checklist?: number
  cliente_codigo: number
  cliente_nome: string
  prospect_codigo: number
  veiculo_codigo: number
  veiculo_descricao: string
  modelo_codigo: number
  consultor_codigo: number
  consultor_nome: string
  cliente_aguarda: boolean
  cadastro_ok?: boolean
  /** Registro deste agendamento no sistema (coleção agendamentos). */
  local_id?: string
  /** Número da O.S. já aberta no Dealernet a partir deste agendamento. */
  os_dealernet?: string
  /** Número da O.S. no Dealernet (os_dealernet é a chave interna). */
  os_numero?: number
  /** Todos os Tipos de O.S. encerrados no Dealernet: atendimento só para consulta. */
  os_finalizada?: boolean
  /** Nota emitida no Dealernet (número/série), quando finalizada. */
  os_nota?: string
  /** O.S. local do checklist de entrada (feito na Recepção). */
  checklist_os_id?: string
  /** Itens do checklist sem verificação; -1 = checklist ainda não feito. */
  checklist_pendentes?: number
  checklist_ok?: boolean
  /** Vistoria (walkaround) já gravada no Dealernet para a O.S. deste agendamento. */
  vistoria_dealernet?: string
  /** Resultado da última tentativa de envio da vistoria. */
  vistoria_mensagem?: string
  /** Primeiro orçamento do agendamento (o que vira a O.S.). */
  orcamento_dealernet?: string
  /** Todos os orçamentos do agendamento: o primeiro e os complementares. */
  orcamentos?: OrcamentoAgendamento[]
  /** Quando o Dealernet enviou o orçamento por e-mail ao cliente. */
  orcamento_enviado_em?: string
  orcamento_mensagem?: string
  tmos: Array<{
    codigo: number
    referencia: string
    descricao: string
    tempo: number
    valor: number
    tipo_os: number
    tipo_os_sigla?: string
    quantidade?: number
    kit_codigo?: number
    /** Peças já previstas no agendamento (FastService). */
    pecas?: Array<{
      codigo: number
      referencia: string
      descricao: string
      quantidade: number
      valor: number
    }>
  }>
}

export interface ClienteWF {
  codigo: number
  nome: string
  tipo_pessoa: string
  documento: string
  email: string
  data_nascimento: string
  contatos: Array<{ ddd: string; fone: string; tipo: string }>
  enderecos: Array<{
    logradouro: string
    numero: string
    complemento: string
    cep: string
    bairro: string
    municipio: string
    uf: string
  }>
  veiculos: Array<{
    codigo: number
    placa: string
    marca: string
    modelo_codigo: number
    modelo: string
    ano_modelo: number
    chassi: string
    cor: string
    km: number
  }>
}

export interface KitWF {
  codigo: number
  descricao: string
  valor: number
  valor_somado: number
  preco_fechado: boolean
  tmos: Array<{
    codigo: number
    referencia: string
    descricao: string
    quantidade: number
    tempo: number
    valor: number
    pecas: Array<{
      codigo: number
      referencia: string
      descricao: string
      quantidade: number
      valor: number
    }>
  }>
}

/** Kit do De/Para que contém o TMO do atendimento. */
export interface KitDoTmo {
  kit_codigo: number
  descricao: string
  marca: string
  modelo: string
  ano_inicial: number
  ano_final: number
  km: number
  /** Referências do atendimento que estão no kit. */
  tmos_coincidentes: string[]
  tmos_do_kit: string[]
}

export interface PrecoServicoWF {
  referencia: string
  codigo: number
  descricao: string
  tempo: number
  valor_hora: number
  valor: number
  encontrado: boolean
  erro: string
}

export interface PrecoPecaWF {
  referencia: string
  codigo: number
  valor: number
  estoque: number | null
  encontrado: boolean
  erro: string
}

/** Veículo e cliente do atendimento: o preço no Dealernet depende deles e do Tipo de O.S. */
export interface ContextoAtendimento {
  empresa_id: string
  tipo_os: number
  cliente_codigo: number
  veiculo_codigo: number
  modelo_codigo: number
}

interface Resposta {
  success: boolean
  mensagem?: string
}

/** Itens enviados ao Dealernet: só referências, quantidades e tempo; o DMS define os valores. */
export interface DadosAtendimento {
  agendamento_codigo: number
  placa: string
  km: number
  consultor_codigo: number
  observacao: string
  servicos: Array<{
    referencia: string
    /** Código do TMO, quando já conhecido: poupa a busca pela referência no servidor. */
    codigo?: number
    /** Tempo em horas (do kit ou digitado). Sem ele, o servidor usa o padrão do Dealernet. */
    tempo?: number
    quantidade: number
    kit_codigo?: number
    pecas: Array<{ referencia: string; quantidade: number }>
  }>
}

/** Foto(s) e motivo de um item do orçamento complementar, para mostrar ao cliente. */
export interface EvidenciaItem {
  /** Referência do serviço (TMO). */
  referencia: string
  descricao: string
  motivo: string
  /** Referências `pbfile:` das fotos. */
  fotos: string[]
}

/** Orçamento gerado no Dealernet a partir do agendamento. */
export interface OrcamentoAgendamento {
  codigo: string
  /** Gerado depois do primeiro orçamento do atendimento. */
  complementar: boolean
  gerado_em?: string
  /** Quando o orçamento foi enviado por e-mail ao cliente. */
  enviado_em?: string
  sms_em?: string
  whatsapp_em?: string
  mensagem?: string
  /** O.S. que já estava aberta quando o orçamento foi gerado. */
  os_vinculada?: string
  /** O.S. em que os itens autorizados entraram (conversão). */
  os?: string
  convertido_em?: string
  /** Complementar: fotos e motivos de cada item (obrigatório ao gerar). */
  evidencias?: EvidenciaItem[]
}

/** PEN = pendente, AUT = autorizado pelo cliente, CAN = não autorizado. */
export type StatusAutorizacao = 'PEN' | 'AUT' | 'CAN' | string

export interface ServicoOrcamentoWF {
  chave: number
  referencia: string
  descricao: string
  tempo: number
  quantidade: number
  valor: number
  /** Desconto do item em reais (para a quantidade toda). */
  desconto: number
  kit: number
  status: StatusAutorizacao
  pecas: Array<{
    chave: number
    referencia: string
    descricao: string
    quantidade: number
    valor: number
    desconto: number
    status: StatusAutorizacao
  }>
}

/** Cabeçalho do orçamento como está gravado no Dealernet. */
export interface CabecalhoOrcamentoWF {
  numero: number
  data: string
  validade: string
  cliente_codigo: number
  cliente_nome: string
  cliente_documento: string
  cliente_email: string
  placa: string
  modelo: string
  km: number
  observacao: string
  complementar: boolean
}

export interface ItensOrcamentoWF {
  orcamento_codigo: number
  servicos: ServicoOrcamentoWF[]
  cabecalho: CabecalhoOrcamentoWF | null
  contagem: { PEN: number; AUT: number; CAN: number }
  /** Conferência feita depois de gravar (itens que não ficaram como pedido). */
  aviso: string
}

export interface ResultadoEnvioOrcamento {
  success: boolean
  mensagem: string
}

export interface ResultadoVistoria {
  success: boolean
  vistoria: number
  mensagem: string
}

async function chamar<T extends Resposta>(acao: string, body: Record<string, unknown>): Promise<T> {
  const r = await pb.send<T>('/backend/v1/dealernet/atendimento', {
    method: 'POST',
    body: { acao, ...body },
  })
  // Mensagens do Dealernet em linguagem simples (na resposta e nas partes dela).
  const traduzir = (o: unknown) => {
    const x = o as { mensagem?: string; aviso?: string } | null
    if (!x || typeof x !== 'object') return
    if (typeof x.mensagem === 'string') x.mensagem = traduzirMensagemDealernet(x.mensagem)
    if (typeof x.aviso === 'string') x.aviso = traduzirMensagemDealernet(x.aviso)
  }
  traduzir(r)
  const partes = r as unknown as Record<string, unknown>
  for (const k of ['envio', 'vistoria', 'assinatura', 'documento']) traduzir(partes[k])
  return r
}

export const dealernetService = {
  /**
   * Agendamentos do dia (AAAA-MM-DD) na empresa ativa. É o modo rápido: o nome do cliente
   * só vem se já estiver em memória no servidor; o resto a tela busca com conferirCliente.
   */
  /** Tipos de O.S. ativos da loja, consultados no Dealernet (nome e classificação). */
  tiposOs(empresaId: string) {
    return chamar<
      Resposta & {
        padrao: number
        tipos: { codigo: number; descricao: string; classificacao: string }[]
      }
    >('tipos_os', { empresa_id: empresaId })
  },

  listarAgendamentos(empresaId: string, data: string) {
    return chamar<
      Resposta & {
        agendamentos: AgendamentoWF[]
        total_no_dia: number
        tipo_os_padrao: number
        empresa_wf: number
      }
    >('agendamentos', { empresa_id: empresaId, data, rapido: true })
  },

  /** Cadastro do cliente no Dealernet e o que falta atualizar. */
  /** Reenvia ao Dealernet a vistoria (respostas do walkaround) da O.S. do agendamento. */
  enviarVistoria(
    empresaId: string,
    agendamentoCodigo: number,
    veiculoCodigo: number,
    placa: string,
  ) {
    return chamar<Resposta & ResultadoVistoria>('enviar_vistoria', {
      empresa_id: empresaId,
      agendamento_codigo: agendamentoCodigo,
      veiculo_codigo: veiculoCodigo,
      placa,
    })
  },

  /** Checklist de walkaround configurado no Dealernet (grupos, itens e opções de resposta). */
  checklistWalkaround(empresaId: string, marca: string, km: number) {
    return chamar<
      Resposta & {
        grupos: Array<{
          codigo: number
          nome: string
          ordem: number
          opcoes: Array<{ codigo: string; rotulo: string; avaria: boolean }>
          itens: Array<{ codigo: number; descricao: string; ordem: number; critico: boolean }>
        }>
      }
    >('checklist_walkaround', { empresa_id: empresaId, marca, km })
  },

  conferirCliente(empresaId: string, clienteCodigo: number) {
    return chamar<Resposta & { cliente: ClienteWF; pendencias: string[]; cadastro_ok: boolean }>(
      'cliente',
      { empresa_id: empresaId, cliente_codigo: clienteCodigo },
    )
  },

  /**
   * Kits do De/Para (marca da loja) que contêm algum dos TMOs informados. `pendentes` =
   * kits cuja composição ainda está sendo lida do Dealernet (consultar de novo).
   */
  kitsDoTmo(ctx: ContextoAtendimento, referencias: string[]) {
    return chamar<Resposta & { kits: KitDoTmo[]; pendentes: number }>('kits_do_tmo', {
      ...ctx,
      referencias,
    })
  },

  /** Peças pela descrição ou referência (catálogo de produtos do Dealernet, marca da loja). */
  buscarPeca(empresaId: string, termo: string) {
    return chamar<
      Resposta & {
        pecas: Array<{
          codigo: number
          referencia: string
          descricao: string
          marca: string
          /** Tipo de Produto no Dealernet e se é peça original (null = não se sabe). */
          tipo?: string
          original?: boolean | null
        }>
        catalogo: {
          total: number
          atualizado_em: string | null
          sincronizando: boolean
          erro: string
        }
      }
    >('buscar_peca', { empresa_id: empresaId, termo })
  },

  /**
   * Original ou não, pelo Tipo de Produto do cadastro do Dealernet ("PEÇAS ORIGINAIS" x
   * "PECAS NÃO ORIGINAIS"...). A referência do De/Para da peça vale no lugar da informada.
   * `original` null = não achou a peça (ou o cadastro ainda está sendo baixado).
   */
  qualificarPecas(empresaId: string, pecas: Array<{ peca_id?: string; referencia?: string }>) {
    return chamar<
      Resposta & {
        pecas: Array<{
          peca_id: string
          referencia: string
          encontrada: boolean
          tipo: string
          original: boolean | null
        }>
        catalogo: { total: number; sincronizando: boolean; com_tipo: boolean }
      }
    >('qualificar_pecas', { empresa_id: empresaId, pecas })
  },

  /** Recepção: veículo no ERP pela placa ou chassi, com o proprietário (só leitura). */
  erpVeiculo(empresaId: string, filtro: { placa?: string; chassi?: string }) {
    return chamar<
      Resposta & { encontrado?: boolean; veiculo?: VeiculoErp; cliente?: ClienteErp | null }
    >('erp_veiculo', { empresa_id: empresaId, ...filtro })
  },

  /** Marca no ERP a situação do veículo (U usado, N novo): grava no Dealernet. */
  erpVeiculoSituacao(
    empresaId: string,
    filtro: { placa?: string; chassi?: string },
    situacao: 'N' | 'U',
  ) {
    return chamar<Resposta & { situacao?: 'N' | 'U'; veiculo?: number }>('erp_veiculo_situacao', {
      empresa_id: empresaId,
      ...filtro,
      situacao,
    })
  },

  /** Cliente no ERP pelo CPF/CNPJ (só leitura). */
  erpPessoa(empresaId: string, documento: string) {
    return chamar<Resposta & { encontrado?: boolean; cliente?: ClienteErp | null }>('erp_pessoa', {
      empresa_id: empresaId,
      documento,
    })
  },

  /** Modelos da marca no ERP (para ligar a escolha da FIPE ao modelo do ERP). */
  erpModelos(empresaId: string, marca: string, termo = '') {
    return chamar<Resposta & { modelos: { codigo: number; descricao: string; marca: string }[] }>(
      'erp_modelos',
      { empresa_id: empresaId, marca, termo },
    )
  },

  /** Cores do ERP: as da descrição do modelo e as que batem com o digitado (só externas). */
  erpCores(empresaId: string, termo: string, modeloDescricao = '') {
    type Cor = { codigo: number; descricao: string; tipo: string }
    return chamar<Resposta & { do_modelo: Cor[]; cores: Cor[] }>('erp_cores', {
      empresa_id: empresaId,
      termo,
      modelo_descricao: modeloDescricao,
    })
  },

  /** Anos do modelo na tabela FIPE (FIPE API), do mais novo ao mais antigo. */
  fipeAnos(empresaId: string, marca: string, modelo: string) {
    return chamar<Resposta & { anos: { codigo: string; ano: number; nome: string }[] }>(
      'fipe_anos',
      { empresa_id: empresaId, tipo: 'carros', marca, modelo },
    )
  },

  /** Tabela FIPE (Brasil API): marcas ou modelos de uma marca. */
  fipe(empresaId: string, marca?: string) {
    return chamar<Resposta & { itens: { codigo: string; nome: string }[] }>(
      marca ? 'fipe_modelos' : 'fipe_marcas',
      { empresa_id: empresaId, tipo: 'carros', marca },
    )
  },

  /**
   * Cadastra no ERP o cliente (se o CPF/CNPJ não existir lá) e o veículo. Grava no Dealernet:
   * só pelo clique do consultor.
   */
  erpCadastrarVeiculo(
    empresaId: string,
    dados: {
      cliente: { nome: string; documento: string; telefone?: string; email?: string }
      veiculo: {
        placa?: string
        chassi?: string
        modelo_codigo: number
        ano_fabricacao?: number
        ano_modelo: number
        cor?: string
        km?: number
      }
      /** O ERP recusou a cor para o modelo e o consultor escolheu cadastrar sem ela. */
      sem_cor?: boolean
    },
  ) {
    return chamar<
      Resposta & {
        cliente?: ClienteErp
        cliente_novo?: boolean
        veiculo?: VeiculoErp
        /** 'cor': o ERP não aceita a cor para o modelo. */
        corrigir?: string
        /** Situação gravada no ERP: N novo, U usado (ano anterior ao atual). */
        situacao?: 'N' | 'U'
        /** Cadastrado, mas não foi possível marcar como usado. */
        aviso?: string
      }
    >('erp_cadastrar_veiculo', { empresa_id: empresaId, ...dados })
  },

  /** Cadastro › Serviços: TMOs do ERP com tempo, valor da hora e preço (só leitura). */
  erpServicos(empresaId: string, termo: string, tipoOs = 0) {
    return chamar<Resposta & { itens: ServicoErp[] }>('erp_servicos', {
      empresa_id: empresaId,
      termo,
      tipo_os: tipoOs || undefined,
    })
  },

  /** Cadastro › Peças: peças do ERP com estoque, preços e origem (só leitura). */
  erpPecas(empresaId: string, termo: string) {
    return chamar<Resposta & { itens: PecaErp[] }>('erp_pecas', { empresa_id: empresaId, termo })
  },

  /**
   * Traz o serviço ou a peça do ERP para o catálogo da loja (para usar nos kits), com o preço
   * do ERP, e liga os dois no De/Para. Não grava nada no Dealernet.
   */
  erpTrazer(empresaId: string, tipo: 'servico' | 'peca', referencia: string, tipoOs = 0) {
    return chamar<
      Resposta & { novo: boolean; registro: { id: string; nome: string; preco: number } }
    >('erp_trazer', { empresa_id: empresaId, tipo, referencia, tipo_os: tipoOs || undefined })
  },

  /** TMOs do Dealernet pela descrição ou pela referência (busca por semelhança). */
  buscarTmo(empresaId: string, termo: string) {
    return chamar<
      Resposta & { tmos: Array<{ codigo: number; referencia: string; descricao: string }> }
    >('buscar_tmo', { empresa_id: empresaId, termo })
  },

  /** Preço de vários kits no Tipo de O.S. (`pendentes` = ainda sendo consultados). */
  precosDeKits(ctx: ContextoAtendimento, codigos: number[]) {
    return chamar<Resposta & { precos: Record<string, number>; pendentes: number }>('kits_precos', {
      ...ctx,
      codigos,
    })
  },

  /**
   * Kits cadastrados no Dealernet (ERP), com serviços, peças e preço no Tipo de O.S. Busca pela
   * descrição (ao menos 4 letras; sem termo, a lista padrão); `limitado` = o Dealernet cortou
   * em 110 kits (refinar o termo).
   */
  kitsDaLoja(ctx: ContextoAtendimento, termo: string) {
    return chamar<Resposta & { kits: Array<KitWF & { grupo?: string }>; limitado?: boolean }>(
      'kits_loja',
      { ...ctx, termo },
    )
  },

  consultarKit(ctx: ContextoAtendimento, kitCodigo: number) {
    return chamar<
      Resposta & {
        kit: KitWF
        aviso: string
        incluivel: boolean
        /** Por que o kit não pode entrar (outra marca, peça sem preço na tabela da loja). */
        motivo?: string
      }
    >('kit', {
      ...ctx,
      kit_codigo: kitCodigo,
    })
  },

  /** Preço de TMOs (pela referência) e de peças, direto do Dealernet. */
  consultarPrecos(
    ctx: ContextoAtendimento,
    tmos: Array<{ referencia: string; codigo?: number; quantidade?: number }>,
    pecas: Array<{ referencia: string; codigo?: number; quantidade?: number }>,
    /** Refaz a consulta no Dealernet mesmo que o preço esteja em memória no servidor. */
    forcar = false,
  ) {
    return chamar<Resposta & { servicos: PrecoServicoWF[]; pecas: PrecoPecaWF[] }>('precos', {
      ...ctx,
      tmos,
      pecas,
      forcar,
    })
  },

  /** Abre a O.S. no Dealernet. Envia só referências e quantidades; o DMS define os valores. */
  abrirOS(ctx: ContextoAtendimento, dados: DadosAtendimento) {
    return chamar<
      Resposta & {
        os_codigo: number
        ja_aberta?: boolean
        vistoria?: ResultadoVistoria | null
        /** Conferência da O.S. convertida do orçamento (itens fora do autorizado). */
        aviso?: string
        /** O que o usuário pode corrigir para tentar de novo ('km': KM recusado ou ausente). */
        corrigir?: 'km'
        /** KM enviado (o da tela ou o do checklist de entrada). */
        km?: number
      }
    >('abrir_os', {
      ...ctx,
      ...dados,
    })
  },

  /**
   * Gera o orçamento no Dealernet (mesmos itens da O.S.) e, se pedido, manda o Dealernet
   * enviá-lo por e-mail ao cliente, com o modelo de orçamento da loja.
   */
  gerarOrcamento(
    ctx: ContextoAtendimento,
    dados: DadosAtendimento & {
      validade_dias: number
      /** Prazo de entrega em dias (obrigatório no orçamento do Dealernet). */
      prazo_entrega_dias: number
      enviar_email: boolean
      email?: string
      /** Complementar: fotos (obrigatórias) e motivo de cada serviço. */
      evidencias?: EvidenciaItem[]
    },
  ) {
    return chamar<
      Resposta & {
        orcamento_codigo: number
        complementar: boolean
        orcamentos: OrcamentoAgendamento[]
        validade: string
        email: string
        envio: ResultadoEnvioOrcamento | null
      }
    >('orcamento', { ...ctx, ...dados })
  },

  /** Celular do cliente conferido no cadastro atual do Dealernet (ou o corrigido no Dealsys). */
  telefoneCliente(empresaId: string, clienteCodigo: number) {
    return chamar<
      Resposta & {
        telefone: string
        telefone_dealernet: string
        corrigido: boolean
        situacao: 'ok' | 'sem_celular' | 'invalido'
      }
    >('telefone_cliente', { empresa_id: empresaId, cliente_codigo: clienteCodigo })
  },

  /** Envia ao cliente (e-mail, SMS ou WhatsApp, pelo Dealsys) o orçamento já gerado. */
  enviarOrcamento(
    empresaId: string,
    agendamentoCodigo: number,
    orcamentoCodigo: string,
    clienteCodigo: number,
    envio: {
      canal: 'email' | 'sms' | 'whatsapp'
      email?: string
      telefone?: string
      /** HTML da prévia: usado se o e-mail sair pelo sistema (Dealernet falhou). */
      html?: string
    },
  ) {
    return chamar<
      Resposta &
        ResultadoEnvioOrcamento & {
          /** dealernet | sistema | api | link */
          via: string
          /** WhatsApp sem API: link wa.me com a mensagem pronta. */
          link?: string
          orcamentos: OrcamentoAgendamento[]
        }
    >('enviar_orcamento', {
      empresa_id: empresaId,
      agendamento_codigo: agendamentoCodigo,
      orcamento_codigo: orcamentoCodigo,
      cliente_codigo: clienteCodigo,
      ...envio,
    })
  },

  /** Inclui na O.S. já aberta os itens autorizados de um orçamento complementar. */
  incluirOrcamentoNaOS(
    empresaId: string,
    agendamentoCodigo: number,
    orcamentoCodigo: string,
    km: number,
  ) {
    return chamar<
      Resposta & { os_codigo: number; aviso: string; orcamentos: OrcamentoAgendamento[] }
    >('orcamento_incluir_os', {
      empresa_id: empresaId,
      agendamento_codigo: agendamentoCodigo,
      orcamento_codigo: orcamentoCodigo,
      km,
    })
  },

  /**
   * Leva ao Dealernet o documento assinado: a assinatura na O.S./orçamento (webservice) e o
   * PDF nos documentos digitalizados. `etapa` limita a uma das duas.
   */
  assinaturaDealernet(empresaId: string, assinaturaId: string, etapa?: 'assinatura' | 'documento') {
    type Parte = { success: boolean; mensagem: string; codigo?: string } | null
    return chamar<Resposta & { assinatura: Parte; documento: Parte }>('assinatura_dealernet', {
      empresa_id: empresaId,
      assinatura_id: assinaturaId,
      etapa,
    })
  },

  /** Ordem de serviço do agendamento como está no Dealernet + avarias do checklist. */
  osDocumento(empresaId: string, agendamentoCodigo: number) {
    return chamar<
      Resposta & {
        os_codigo: number
        cabecalho: CabecalhoOrcamentoWF | null
        servicos: ServicoOrcamentoWF[]
        avarias: Array<{ item: string; descricao: string; marcas: string[] }>
        consultor: string
      }
    >('os_documento', { empresa_id: empresaId, agendamento_codigo: agendamentoCodigo })
  },

  /** Itens do orçamento do agendamento, com a situação de autorização no Dealernet. */
  itensOrcamento(empresaId: string, agendamentoCodigo: number, orcamentoCodigo: string) {
    return chamar<Resposta & ItensOrcamentoWF>('orcamento_itens', {
      empresa_id: empresaId,
      agendamento_codigo: agendamentoCodigo,
      orcamento_codigo: orcamentoCodigo,
    })
  },

  /** Grava no orçamento do Dealernet o que o cliente autorizou (serviço S / peça P). */
  autorizarOrcamento(
    empresaId: string,
    agendamentoCodigo: number,
    orcamentoCodigo: string,
    decisoes: Array<{ tipo: 'S' | 'P'; chave: number; autorizado: boolean }>,
  ) {
    return chamar<Resposta & ItensOrcamentoWF>('orcamento_autorizar', {
      empresa_id: empresaId,
      agendamento_codigo: agendamentoCodigo,
      orcamento_codigo: orcamentoCodigo,
      decisoes,
    })
  },
}

/** Item do catálogo da loja ligado ao item do ERP (De/Para). */
export interface LigadoNoCatalogo {
  id: string
  nome: string
}

export interface ServicoErp {
  codigo: number
  referencia: string
  descricao: string
  /** Horas. */
  tempo: number
  valor_hora: number
  /** Tempo x valor da hora. */
  valor: number
  cobrar: boolean
  catalogo: LigadoNoCatalogo | null
}

export interface PecaErp {
  codigo: number
  referencia: string
  descricao: string
  marca: string
  estoque: number
  publico: number
  sugerido: number
  garantia: number
  reposicao: number
  /** Tipo de Produto no ERP e se é peça original (null = não se sabe). */
  tipo: string
  original: boolean | null
  catalogo: LigadoNoCatalogo | null
}

/** Veículo no ERP (FastService VEICULO). */
export interface VeiculoErp {
  codigo: number
  placa: string
  chassi: string
  marca: string
  familia: string
  modelo: string
  modelo_codigo: number
  ano_codigo: number
  ano_fabricacao: number
  ano_modelo: number
  cor: string
  km: number
  combustivel: string
  cliente_codigo: number
  cliente_nome: string
}

/** Cliente (pessoa) no ERP (FastService PESSOA). */
export interface ClienteErp {
  codigo: number
  nome: string
  tipo?: string
  documento: string
  email: string
  /** DDD + número, só dígitos. */
  telefone: string
  cidade?: string
  uf?: string
}
