/**
 * Limite de requisições (migração 0038): login de visitante tem teto por minuto; a equipe
 * logada, vários aparelhos pelo mesmo IP, não é barrada no uso normal.
 */
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, entrar } from '../apoio/cliente'

const ligar = (enabled: boolean) =>
  chamar('/api/settings', {
    metodo: 'PATCH',
    token: inject('superToken'),
    corpo: { rateLimits: { enabled } },
  })

let token = ''
beforeAll(async () => {
  token = await entrar('consultor.a') // antes de ligar: o teste de login gasta a cota
  await ligar(true)
})
afterAll(async () => {
  await ligar(false)
})

describe('limite de requisições', () => {
  it('a migração deixa as regras de produção gravadas', async () => {
    const r = await chamar('/api/settings', { token: inject('superToken') })
    const regras = r.dados.rateLimits.rules as { label: string; audience: string; maxRequests: number }[]
    expect(regras).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '*:auth', audience: '@guest', maxRequests: 10 }),
        expect.objectContaining({ label: '*:requestPasswordReset', audience: '@guest', maxRequests: 3 }),
        expect.objectContaining({ label: '/api/', audience: '@auth', maxRequests: 1000 }),
      ]),
    )
  })

  it('esqueci a senha: mais de 3 pedidos por minuto do mesmo IP são barrados', async () => {
    const status: number[] = []
    for (let i = 0; i < 4; i++) {
      const r = await chamar('/api/collections/users/request-password-reset', {
        corpo: { email: `limite${i}@teste.dev` },
      })
      status.push(r.status)
    }
    expect(status.slice(0, 3)).toEqual([204, 204, 204])
    expect(status[3]).toBe(429)
  })

  it('equipe logada: 200 requisições seguidas passam', async () => {
    const respostas = await Promise.all(
      Array.from({ length: 200 }, () =>
        chamar('/api/collections/ordens_servico/records?perPage=1', { token }),
      ),
    )
    expect(respostas.filter((r) => r.status === 429)).toHaveLength(0)
  })

  it('login com senha errada: no máximo 10 tentativas por minuto, depois 429', async () => {
    const tentativas = []
    for (let i = 0; i < 12; i++) {
      tentativas.push(
        await chamar('/api/collections/users/auth-with-password', {
          corpo: { identity: 'consultor.a@teste.dev', password: `errada-${i}` },
        }),
      )
    }
    // Logins de outros arquivos de teste no mesmo minuto também contam: o que importa é que
    // o bloqueio chega até a 11ª tentativa e que, antes dele, a resposta é só "senha errada".
    const codigos = tentativas.map((r) => r.status)
    const bloqueio = codigos.indexOf(429)
    expect(bloqueio).toBeGreaterThan(-1)
    expect(bloqueio).toBeLessThanOrEqual(10)
    expect(codigos.slice(0, bloqueio).every((c) => c === 400)).toBe(true)
    expect(codigos.slice(bloqueio).every((c) => c === 429)).toBe(true)
  })
})
