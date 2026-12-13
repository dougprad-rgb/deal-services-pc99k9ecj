/** Chamadas ao PocketBase do ambiente de teste, como o web e o app fazem. */
import { inject } from 'vitest'
import { SENHA } from './ambiente'

export const PB = () => inject('pbUrl')

export type Resposta = { status: number; dados: Record<string, any> }

export async function chamar(
  caminho: string,
  opcoes: { token?: string; corpo?: unknown; metodo?: string } = {},
): Promise<Resposta> {
  const r = await fetch(PB() + caminho, {
    method: opcoes.metodo ?? (opcoes.corpo ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      ...(opcoes.token ? { Authorization: opcoes.token } : {}),
    },
    body: opcoes.corpo ? JSON.stringify(opcoes.corpo) : undefined,
  })
  const texto = await r.text()
  let dados: Record<string, any> = {}
  try {
    dados = JSON.parse(texto)
  } catch {
    dados = { texto }
  }
  return { status: r.status, dados }
}

const tokens: Record<string, string> = {}

/** Token do usuário de teste (admin.a, consultor.a, tecnico.a, consultor.b). */
export async function entrar(usuario: string) {
  if (tokens[usuario]) return tokens[usuario]
  const r = await chamar('/api/collections/users/auth-with-password', {
    corpo: { identity: `${usuario}@teste.dev`, password: SENHA },
  })
  if (r.status !== 200) throw new Error(`login ${usuario}: ${JSON.stringify(r.dados)}`)
  tokens[usuario] = r.dados.token
  return r.dados.token as string
}

/** Ação da rota do Dealernet (POST /backend/v1/dealernet/atendimento). */
export const dealernet = (token: string, acao: string, dados: Record<string, unknown>) =>
  chamar('/backend/v1/dealernet/atendimento', { token, corpo: { acao, ...dados } })

/** Controle do Dealernet simulado. */
export const falso = {
  reiniciar: () => fetch(inject('falsoUrl') + '/__falso/reiniciar', { method: 'POST' }),
  chamadas: async (): Promise<{ operacao: string; corpo: string; caminho: string }[]> =>
    (await fetch(inject('falsoUrl') + '/__falso/chamadas')).json(),
  resposta: (operacao: string, xml: string) =>
    fetch(inject('falsoUrl') + '/__falso/resposta', {
      method: 'POST',
      body: JSON.stringify({ operacao, xml }),
    }),
}
