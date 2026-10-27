/**
 * Link de assinatura (orçamento e O.S.): senha com os 6 primeiros dígitos do CPF/CNPJ do
 * signatário ou os 4 últimos do celular; assinatura presencial (equipe logada) sem senha.
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, entrar } from '../apoio/cliente'

let consultor = ''

const criar = (modo: 'remoto' | 'presencial', signatario: Record<string, string>, ref: string) =>
  chamar('/backend/v1/assinaturas', {
    token: consultor,
    corpo: {
      empresa_id: inject('lojaA'),
      tipo: 'os',
      modo,
      referencia: ref,
      documento_html: '<html><body>O.S. de teste</body></html>',
      itens: [],
      signatario,
    },
  })

beforeAll(async () => {
  consultor = await entrar('consultor.a')
})

describe('pedido de assinatura', () => {
  it('link remoto com CPF: devolve a dica da senha (nunca a senha)', async () => {
    const r = await criar('remoto', { nome: 'Ana Lima', documento: '123.456.789-09' }, 'A1')
    expect(r.status).toBe(200)
    expect(r.dados.senha_tipo).toBe('documento')
    expect(r.dados.senha_dica).toMatch(/6 primeiros dígitos/)
    expect(JSON.stringify(r.dados)).not.toContain('123456')
  })

  it('link remoto sem CPF/CNPJ nem celular é recusado', async () => {
    const r = await criar('remoto', { nome: 'Sem Dados' }, 'A2')
    expect(r.status).toBe(400)
  })
})

describe('página pública de assinatura', () => {
  it('pede a senha, recusa a errada e abre com a certa', async () => {
    const { dados } = await criar('remoto', { nome: 'Ana Lima', documento: '12345678909' }, 'A3')
    const base = `/backend/v1/assinatura-publica/${dados.token}`
    expect((await chamar(base)).status).toBe(401)
    expect((await chamar(`${base}?senha=654321`)).status).toBe(401)
    const ok = await chamar(`${base}?senha=123456`)
    expect(ok.status).toBe(200)
    expect(ok.dados.documento_html).toContain('O.S. de teste')
  })

  it('assinar e recusar também exigem a senha', async () => {
    const { dados } = await criar('remoto', { nome: 'Ana Lima', telefone: '16999998888' }, 'A4')
    const base = `/backend/v1/assinatura-publica/${dados.token}`
    expect((await chamar(`${base}/recusar`, { corpo: { motivo: 'x' } })).status).toBe(401)
    const r = await chamar(`${base}/recusar`, { corpo: { motivo: 'Não quero', senha: '8888' } })
    expect(r.dados.status).toBe('recusado')
  })

  it('presencial: a equipe logada abre sem senha; sem login, não', async () => {
    const { dados } = await criar('presencial', { nome: 'Ana Lima' }, 'A5')
    const base = `/backend/v1/assinatura-publica/${dados.token}`
    expect((await chamar(base, { token: consultor })).status).toBe(200)
    expect((await chamar(base)).status).toBe(403)
  })
})
