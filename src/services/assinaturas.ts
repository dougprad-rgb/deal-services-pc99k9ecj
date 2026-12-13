import pb from '@/lib/pocketbase/client'
import type { RecordModel } from 'pocketbase'

export type StatusAssinatura = 'pendente' | 'assinado' | 'recusado' | 'cancelado' | 'expirado'

/** Item do orçamento oferecido ao cliente na assinatura (S = serviço, P = peça). */
export interface ItemAssinatura {
  tipo: 'S' | 'P'
  chave: number
  referencia: string
  descricao: string
  quantidade: number
  valor: number
  /** Serviço da peça (para agrupar na página). */
  servico?: number
}

export interface DecisaoAssinatura {
  tipo: 'S' | 'P'
  chave: number
  autorizado: boolean
}

export interface Assinatura extends RecordModel {
  tipo: 'orcamento' | 'os'
  modo: string
  referencia: string
  agendamento_codigo: string
  token: string
  status: Exclude<StatusAssinatura, 'expirado'>
  documento_hash: string
  decisoes: DecisaoAssinatura[] | null
  signatario_nome: string
  signatario_documento: string
  assinado_em: string
  expira_em: string
  motivo_recusa: string
  ip: string
  /** Assinatura gravada na O.S./orçamento do Dealernet (webservice). */
  dealernet_assinatura_em: string
  dealernet_assinatura_msg: string
  /** PDF assinado nos documentos digitalizados do Dealernet (ImagemDocumento). */
  dealernet_documento_codigo: string
  dealernet_documento_em: string
  dealernet_documento_msg: string
}

/** Documento como o cliente vê pela página pública. */
export interface AssinaturaPublica {
  status: StatusAssinatura | 'inexistente'
  tipo: string
  referencia: string
  loja: string
  documento_html: string
  documento_hash: string
  itens: ItemAssinatura[]
  decisoes: DecisaoAssinatura[]
  signatario_nome: string
  signatario_documento_final: string
  expira_em: string
  assinado_em: string
  aceite_texto: string
  modo: string
}

export const linkDeAssinatura = (token: string) => `${window.location.origin}/assinar/${token}`

export const assinaturaService = {
  /** Cria o pedido de assinatura do orçamento (substitui o pendente anterior). */
  criar(dados: {
    empresa_id: string
    tipo: 'orcamento' | 'os'
    /** remoto = link para o cliente; presencial = assinado no aparelho da loja. */
    modo: 'remoto' | 'presencial'
    referencia: string
    agendamento_codigo?: number
    documento_html: string
    itens: ItemAssinatura[]
    validade_dias?: number
    signatario: { nome: string; documento?: string; email?: string; telefone?: string }
  }) {
    return pb.send<{
      id: string
      token: string
      status: string
      expira_em: string
      /** Senha do link: "os 6 primeiros dígitos do seu CPF ou CNPJ" (ou do celular). */
      senha_dica: string
    }>('/backend/v1/assinaturas', { method: 'POST', body: dados })
  },

  /** Baixa o PDF do documento assinado (com a página de certificado). */
  async baixarPdf(id: string) {
    const r = await pb.send<{ nome: string; pdf: string }>(`/backend/v1/assinaturas/${id}/pdf`, {
      method: 'GET',
    })
    const bytes = Uint8Array.from(atob(r.pdf), (c) => c.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
    const a = document.createElement('a')
    a.href = url
    a.download = r.nome
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  },

  cancelar(id: string) {
    return pb.send('/backend/v1/assinaturas/cancelar', { method: 'POST', body: { id } })
  },

  /** Pedidos de assinatura dos orçamentos de um agendamento (mais recente primeiro). */
  async doAgendamento(empresaId: string, agendamentoCodigo: number): Promise<Assinatura[]> {
    return await pb.collection('assinaturas').getFullList<Assinatura>({
      filter: pb.filter('empresa_id = {:e} && agendamento_codigo = {:a}', {
        e: empresaId,
        a: String(agendamentoCodigo),
      }),
      sort: '-created',
      fields:
        'id,tipo,modo,referencia,agendamento_codigo,token,status,documento_hash,decisoes,signatario_nome,signatario_documento,assinado_em,expira_em,motivo_recusa,ip,created,dealernet_assinatura_em,dealernet_assinatura_msg,dealernet_documento_codigo,dealernet_documento_em,dealernet_documento_msg',
    })
  },

  // ---------------------------------------------------------------- página pública
  /** senha: 6 primeiros dígitos do CPF/CNPJ do cliente (ou 4 últimos do celular). */
  publica(token: string, senha = '') {
    return pb.send<AssinaturaPublica>(`/backend/v1/assinatura-publica/${token}`, {
      method: 'GET',
      query: senha ? { senha } : {},
    })
  },

  assinar(
    token: string,
    dados: {
      nome: string
      documento: string
      imagem: string
      aceite: boolean
      decisoes: DecisaoAssinatura[]
      senha?: string
    },
  ) {
    return pb.send<{ status: string; assinado_em: string }>(
      `/backend/v1/assinatura-publica/${token}/assinar`,
      { method: 'POST', body: dados },
    )
  },

  recusar(token: string, motivo: string, senha = '') {
    return pb.send<{ status: string }>(`/backend/v1/assinatura-publica/${token}/recusar`, {
      method: 'POST',
      body: { motivo, senha },
    })
  },
}
