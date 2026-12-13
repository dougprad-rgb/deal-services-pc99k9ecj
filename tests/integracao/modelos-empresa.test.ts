/**
 * Modelos de documento da loja no Dealernet (O.S., checklist, orçamento, requisição):
 * POST /backend/v1/integracao/parametros busca no Dealernet; sem a leitura disponível, a
 * resposta orienta a digitar, e os campos digitados ficam gravados no cadastro.
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, entrar } from '../apoio/cliente'

const ROTA = '/backend/v1/integracao/parametros'
let admin = ''
let consultor = ''
beforeAll(async () => {
  admin = await entrar('admin.a')
  consultor = await entrar('consultor.a')
})

describe('modelos do Dealernet no cadastro da loja', () => {
  it('só o administrador da loja busca', async () => {
    const r = await chamar(ROTA, { token: consultor, corpo: { empresa_id: inject('lojaA') } })
    expect(r.status).toBe(403)
    const outra = await chamar(ROTA, { token: admin, corpo: { empresa_id: inject('lojaB') } })
    expect(outra.status).toBe(403)
  })

  it('sem a leitura do Dealernet no servidor: orienta a digitar', async () => {
    const r = await chamar(ROTA, { token: admin, corpo: { empresa_id: inject('lojaA') } })
    expect(r.status).toBe(200)
    expect(r.dados.success).toBe(false)
    expect(r.dados.mensagem).toMatch(/Digite os modelos/)
  })

  it('os modelos digitados ficam no cadastro', async () => {
    const id = inject('lojaA')
    const campos = {
      modelo_os_dms: '39',
      modelo_checklist_dms: 'FIAT01',
      modelo_orcamento_dms: '7',
      modelo_requisicao_dms: '5',
    }
    const r = await chamar(`/api/collections/empresas/records/${id}`, {
      token: admin,
      metodo: 'PATCH',
      corpo: campos,
    })
    expect(r.status).toBe(200)
    expect(r.dados).toMatchObject(campos)
  })
})
