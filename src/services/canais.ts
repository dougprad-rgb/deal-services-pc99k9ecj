import pb from '@/lib/pocketbase/client'

export type Canal = 'email' | 'sms' | 'whatsapp'

/** Configuração dos canais da empresa como o servidor devolve (sem senha nem token). */
export interface CanaisEnvio {
  email_ativo: boolean
  smtp_host: string
  smtp_porta: number
  smtp_usuario: string
  smtp_tls: boolean
  smtp_auth: 'PLAIN' | 'LOGIN'
  remetente_email: string
  remetente_nome: string
  sms_ativo: boolean
  sms_api_url: string
  whatsapp_ativo: boolean
  whatsapp_phone_number_id: string
  smtp_senha_definido: boolean
  sms_api_token_definido: boolean
  whatsapp_token_definido: boolean
  /** O que vale hoje em cada canal: a configuração da empresa, a do servidor ou nenhuma. */
  origem: Record<Canal, 'empresa' | 'servidor' | ''>
}

/** Para gravar: segredo em branco mantém o atual; limpar_<segredo> apaga. */
export type SalvarCanais = Partial<
  Omit<
    CanaisEnvio,
    'origem' | 'smtp_senha_definido' | 'sms_api_token_definido' | 'whatsapp_token_definido'
  >
> & {
  smtp_senha?: string
  sms_api_token?: string
  whatsapp_token?: string
  limpar_smtp_senha?: boolean
  limpar_sms_api_token?: boolean
  limpar_whatsapp_token?: boolean
}

interface Resposta {
  success: boolean
  mensagem?: string
  canais?: CanaisEnvio
}

const rota = (empresaId: string, extra = '') => `/backend/v1/canais/${empresaId}${extra}`

/** Erros de validação (400) chegam com a mensagem do servidor. */
async function enviar<T extends Resposta>(caminho: string, body?: unknown): Promise<T> {
  try {
    return await pb.send<T>(caminho, body === undefined ? {} : { method: 'POST', body })
  } catch (err) {
    const dados = (err as { response?: Resposta })?.response
    if (dados && typeof dados.mensagem === 'string') return { ...dados, success: false } as T
    throw err
  }
}

export const canaisService = {
  obter(empresaId: string) {
    return enviar<Resposta>(rota(empresaId))
  },

  salvar(empresaId: string, dados: SalvarCanais) {
    return enviar<Resposta>(rota(empresaId), dados)
  },

  /** Envia uma mensagem de teste pelo canal (e-mail ou celular de destino). */
  testar(empresaId: string, canal: Canal, destino: string) {
    return enviar<Resposta & { origem?: string }>(rota(empresaId, '/testar'), { canal, destino })
  },
}
