/**
 * Canais de envio da empresa (Integração > E-mail, SMS e WhatsApp): só o administrador da
 * loja configura, e senha/token nunca voltam para a tela.
 */
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, entrar } from '../apoio/cliente'

let lojaA = ''
let lojaB = ''
let admin = ''

const rota = (empresa: string, extra = '') => `/backend/v1/canais/${empresa}${extra}`

beforeAll(async () => {
  lojaA = inject('lojaA')
  lojaB = inject('lojaB')
  admin = await entrar('admin.a')
})

// Os outros arquivos de teste usam a mesma Loja A: o canal volta a ficar desligado.
afterAll(async () => {
  await chamar(rota(lojaA), {
    token: admin,
    corpo: { email_ativo: false, sms_ativo: false, whatsapp_ativo: false },
  })
})

describe('acesso', () => {
  it('consultor não lê nem grava a configuração', async () => {
    const consultor = await entrar('consultor.a')
    expect((await chamar(rota(lojaA), { token: consultor })).status).toBe(403)
    const r = await chamar(rota(lojaA), { token: consultor, corpo: { email_ativo: false } })
    expect(r.status).toBe(403)
  })

  it('administrador de uma loja não mexe na de outra', async () => {
    expect((await chamar(rota(lojaB), { token: admin })).status).toBe(403)
  })

  it('a coleção é fechada: nem o administrador lê direto pela API', async () => {
    const r = await chamar('/api/collections/canais_envio/records', { token: admin })
    expect(r.status).toBe(403)
  })
})

describe('configuração', () => {
  it('grava e devolve sem a senha: só se ela está definida', async () => {
    const r = await chamar(rota(lojaA), {
      token: admin,
      corpo: {
        email_ativo: true,
        smtp_host: 'smtp.loja-a.dev',
        smtp_porta: 587,
        smtp_usuario: 'oficina@loja-a.dev',
        smtp_senha: 'segredo-smtp',
        remetente_nome: 'Oficina Loja A',
      },
    })
    expect(r.status).toBe(200)
    expect(r.dados.canais).toMatchObject({
      email_ativo: true,
      smtp_host: 'smtp.loja-a.dev',
      smtp_senha_definido: true,
      origem: { email: 'empresa' },
    })
    expect(JSON.stringify(r.dados)).not.toContain('segredo-smtp')
    const lido = await chamar(rota(lojaA), { token: admin })
    expect(JSON.stringify(lido.dados)).not.toContain('segredo-smtp')
  })

  it('senha em branco mantém a atual; limpar apaga', async () => {
    const mantem = await chamar(rota(lojaA), { token: admin, corpo: { smtp_host: 'smtp2.loja-a.dev' } })
    expect(mantem.dados.canais).toMatchObject({ smtp_host: 'smtp2.loja-a.dev', smtp_senha_definido: true })
    const limpa = await chamar(rota(lojaA), { token: admin, corpo: { limpar_smtp_senha: true } })
    expect(limpa.dados.canais.smtp_senha_definido).toBe(false)
  })

  it('canal ativo sem o mínimo é recusado', async () => {
    const sms = await chamar(rota(lojaA), {
      token: admin,
      corpo: { sms_ativo: true, sms_api_url: 'http://sms.inseguro.dev' },
    })
    expect(sms.status).toBe(400)
    expect(sms.dados.mensagem).toMatch(/https/)
    const whats = await chamar(rota(lojaA), {
      token: admin,
      corpo: { whatsapp_ativo: true, whatsapp_phone_number_id: '123' },
    })
    expect(whats.status).toBe(400)
    expect(whats.dados.mensagem).toMatch(/token do WhatsApp/)
  })

  it('teste de WhatsApp sem configuração explica o que falta', async () => {
    const r = await chamar(rota(lojaA, '/testar'), {
      token: admin,
      corpo: { canal: 'whatsapp', destino: '(16) 99101-2787' },
    })
    expect(r.dados.success).toBe(false)
    expect(r.dados.mensagem).toMatch(/WhatsApp da empresa não está configurado/)
  })

  it('teste com destino inválido é recusado antes de enviar', async () => {
    const r = await chamar(rota(lojaA, '/testar'), {
      token: admin,
      corpo: { canal: 'email', destino: 'sem-arroba' },
    })
    expect(r.status).toBe(400)
  })
})
