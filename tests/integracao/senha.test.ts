/**
 * "Esqueci a senha" (app e web): e-mail em português com o link para a página do sistema. O
 * limite de pedidos por IP está em limitador.test.ts (o limitador só fica ligado lá).
 */
import { describe, expect, inject, it } from 'vitest'
import { chamar } from '../apoio/cliente'

const pedir = (email: string) =>
  chamar('/api/collections/users/request-password-reset', { corpo: { email } })

describe('esqueci a senha', () => {
  it('o e-mail leva para /redefinir-senha/{TOKEN} do sistema, em português, e vale 30 min', async () => {
    const r = await chamar('/api/collections/users', { token: inject('superToken') })
    expect(r.status).toBe(200)
    const users = r.dados as Record<string, any>
    expect(users?.resetPasswordTemplate.subject).toMatch(/Redefinição de senha/)
    expect(users?.resetPasswordTemplate.body).toContain('{APP_URL}/redefinir-senha/{TOKEN}')
    expect(users?.passwordResetToken.duration).toBe(1800)
  })

  it('responde igual para e-mail com e sem conta (não revela quem tem acesso)', async () => {
    const comConta = await pedir('consultor.a@teste.dev')
    const semConta = await pedir('ninguem@teste.dev')
    expect(comConta.status).toBe(204)
    expect(semConta.status).toBe(204)
  })
})
