import pb from '@/lib/pocketbase/client'
import { traduzirMensagemDealernet } from '@/lib/mensagensDealernet'

/** O.S. do Dealernet (rota /backend/v1/dealernet/os): painel, apontamento, encerramento e nota. */
export interface ServicoOS {
  chave: number
  tipo_sigla: string
  referencia: string
  descricao: string
  tempo: number
  quantidade: number
  valor: number
  desconto: number
  produtivo_documento: string
  autorizacao: string
  andamento: string
  execucao: string
  cobrar: boolean
  pecas: Array<{
    chave: number
    referencia: string
    descricao: string
    quantidade: number
    valor: number
    desconto: number
    autorizacao: string
  }>
  marcacoes: Array<{
    chave: number
    produtivo_documento: string
    inicio: string
    fim: string
    motivo: number
    observacao: string
  }>
}

export interface TipoDaOS {
  tipo: number
  sigla: string
  classificacao: string
  consultor: string
  situacao: string
  encerrada_em: string
  condicao_pagamento: number
}

export interface OSDealernet {
  chave: number
  numero: number
  data: string
  prometida: string
  placa: string
  chassi: string
  modelo: string
  km: number
  cliente_nome: string
  cliente_documento: string
  observacao: string
  tipos: TipoDaOS[]
  servicos: ServicoOS[]
  total: number
  /** Apontamentos em andamento no Dealsys e quem está executando (só na lista). */
  em_andamento?: number
  mecanicos?: string[]
  /** Assinada pelo cliente no Dealsys: exigida para encerrar o Tipo de O.S. */
  assinada?: boolean
}

export interface NotaDaOS {
  tipo_os: string
  movimento: string
  natureza: string
  numero: string
  serie: string
  emitida_em: string
  valor_servico: number
  valor_produto: number
  valor_desconto: number
  situacao: string
}

export interface Apontamento {
  id: string
  servico_chave: number
  produtivo_codigo: number
  produtivo_nome: string
  inicio: string
  fim: string
  motivo_descricao: string
  motivo_tipo: '' | 'FIM' | 'TMP' | 'PAR'
  situacao: 'em_andamento' | 'enviado' | 'erro'
  mensagem: string
}

export interface Produtivo {
  codigo: number
  nome: string
  identificador: string
  documento: string
}
export interface MotivoParada {
  codigo: number
  descricao: string
  tipo: 'FIM' | 'TMP' | 'PAR'
}
export interface CondicaoPagamento {
  codigo: number
  descricao: string
  gera_titulo: boolean
}

interface Resposta {
  success: boolean
  mensagem?: string
  /** Recusa do Dealernet: texto pronto para o suporte da concessionária. */
  suporte?: string
}

async function chamar<T extends Resposta>(
  acao: string,
  empresaId: string,
  dados: Record<string, unknown> = {},
): Promise<T> {
  try {
    const r = await pb.send<T>('/backend/v1/dealernet/os', {
      method: 'POST',
      body: { acao, empresa_id: empresaId, ...dados },
    })
    if (typeof r.mensagem === 'string') r.mensagem = traduzirMensagemDealernet(r.mensagem)
    return r
  } catch (err) {
    const dados = (err as { response?: Resposta })?.response
    if (dados && typeof dados.mensagem === 'string') return { ...dados, success: false } as T
    throw err
  }
}

export const dealernetOsService = {
  listar(
    empresaId: string,
    filtro: { de?: string; ate?: string; placa?: string; numero?: string },
  ) {
    return chamar<Resposta & { ordens: OSDealernet[]; aviso?: string }>('listar', empresaId, filtro)
  },
  detalhe(empresaId: string, chave: number) {
    return chamar<Resposta & { os: OSDealernet; notas: NotaDaOS[]; apontamentos: Apontamento[] }>(
      'detalhe',
      empresaId,
      { chave, forcar: true },
    )
  },
  /** PDF da O.S. no modelo de impressão do Dealernet (o mesmo que a loja imprime lá). */
  impressao(empresaId: string, chave: number) {
    return chamar<Resposta & { nome?: string; pdf?: string }>('impressao', empresaId, { chave })
  },

  /**
   * Abre o PDF da O.S. no modelo do Dealernet numa nova aba. Devolve a mensagem do Dealernet
   * quando não há PDF (ex.: loja não configurada para o modelo de O.S. do webservice).
   */
  async abrirImpressao(empresaId: string, chave: number): Promise<string> {
    // A aba abre já no clique (senão o navegador bloqueia) e recebe o PDF quando chegar.
    const aba = window.open('', '_blank')
    const r = await dealernetOsService.impressao(empresaId, chave)
    if (!r.success || !r.pdf) {
      aba?.close()
      return r.mensagem || 'O Dealernet não devolveu o PDF da O.S.'
    }
    const bytes = Uint8Array.from(atob(r.pdf), (c) => c.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
    if (aba) aba.location.href = url
    else window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    return ''
  },

  apoio(empresaId: string) {
    return chamar<
      Resposta & {
        produtivos: Produtivo[]
        motivos: MotivoParada[]
        condicoes: CondicaoPagamento[]
        faturamento_ws?: boolean
      }
    >('apoio', empresaId)
  },
  iniciar(empresaId: string, os: OSDealernet, servico: ServicoOS, produtivo: Produtivo) {
    return chamar<Resposta & { apontamentos: Apontamento[] }>('iniciar', empresaId, {
      os_chave: os.chave,
      os_numero: os.numero,
      servico_chave: servico.chave,
      servico_descricao: servico.descricao,
      produtivo_codigo: produtivo.codigo,
      produtivo_nome: produtivo.nome,
      produtivo_identificador: produtivo.identificador,
    })
  },
  parar(empresaId: string, apontamentoId: string, motivo: MotivoParada) {
    return chamar<Resposta & { apontamentos: Apontamento[] }>('parar', empresaId, {
      apontamento_id: apontamentoId,
      motivo_codigo: motivo.codigo,
      motivo_descricao: motivo.descricao,
      motivo_tipo: motivo.tipo,
    })
  },
  reenviar(empresaId: string, apontamentoId: string) {
    return chamar<Resposta & { apontamentos: Apontamento[] }>('reenviar', empresaId, {
      apontamento_id: apontamentoId,
    })
  },
  /** Tira um apontamento com erro (ex.: mecânico que o Dealernet não aceita nesta loja). */
  descartar(empresaId: string, apontamentoId: string) {
    return chamar<Resposta & { apontamentos: Apontamento[] }>('descartar', empresaId, {
      apontamento_id: apontamentoId,
    })
  },
  encerrar(empresaId: string, os: OSDealernet, tipoOs: number, condicao: number) {
    return chamar<Resposta>('encerrar', empresaId, {
      os_chave: os.chave,
      os_numero: os.numero,
      tipo_os: tipoOs,
      condicao_pagamento: condicao,
    })
  },
  emitirNota(empresaId: string, os: OSDealernet, tipoOs: number, condicao: number) {
    return chamar<
      Resposta & {
        valores: {
          impostos: number
          total_notas: number
          cliente: number
          seguradora: number
          total: number
        } | null
        pendencias: string[]
        notas: NotaDaOS[]
      }
    >('emitir_nota', empresaId, {
      os_chave: os.chave,
      os_numero: os.numero,
      tipo_os: tipoOs,
      condicao_pagamento: condicao,
    })
  },
  /** aws_faturamento: só com o webservice ligado na Integração Dealernet. */
  faturar(empresaId: string, os: OSDealernet, tipoOs: number, condicao: number) {
    return chamar<Resposta & { notas: NotaDaOS[] }>('faturar', empresaId, {
      os_chave: os.chave,
      os_numero: os.numero,
      tipo_os: tipoOs,
      condicao_pagamento: condicao,
    })
  },
  cancelar(empresaId: string, os: OSDealernet, tipoOs: number, condicao: number) {
    return chamar<Resposta>('cancelar', empresaId, {
      os_chave: os.chave,
      os_numero: os.numero,
      tipo_os: tipoOs,
      condicao_pagamento: condicao,
    })
  },
  reabrir(empresaId: string, os: OSDealernet, tipoOs: number, condicao: number) {
    return chamar<Resposta>('reabrir', empresaId, {
      os_chave: os.chave,
      os_numero: os.numero,
      tipo_os: tipoOs,
      condicao_pagamento: condicao,
    })
  },
}
