import pb from '@/lib/pocketbase/client'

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
  tmos: Array<{
    codigo: number
    referencia: string
    descricao: string
    tempo: number
    valor: number
    tipo_os: number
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

async function chamar<T extends Resposta>(acao: string, body: Record<string, unknown>): Promise<T> {
  return await pb.send<T>('/backend/v1/dealernet/atendimento', {
    method: 'POST',
    body: { acao, ...body },
  })
}

export const dealernetService = {
  /**
   * Agendamentos do dia (AAAA-MM-DD) na empresa ativa. É o modo rápido: o nome do cliente
   * só vem se já estiver em memória no servidor; o resto a tela busca com conferirCliente.
   */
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
  conferirCliente(empresaId: string, clienteCodigo: number) {
    return chamar<Resposta & { cliente: ClienteWF; pendencias: string[]; cadastro_ok: boolean }>(
      'cliente',
      { empresa_id: empresaId, cliente_codigo: clienteCodigo },
    )
  },

  consultarKit(ctx: ContextoAtendimento, kitCodigo: number) {
    return chamar<Resposta & { kit: KitWF; aviso: string; incluivel: boolean }>('kit', {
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
  abrirOS(
    ctx: ContextoAtendimento,
    dados: {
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
    },
  ) {
    return chamar<Resposta & { os_codigo: number }>('abrir_os', { ...ctx, ...dados })
  },
}
