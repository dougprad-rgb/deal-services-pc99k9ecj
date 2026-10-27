/**
 * Envio do orçamento da O.S. por WhatsApp (Oficina/Orçamentos). Sem as variáveis da Meta o
 * servidor devolve o link wa.me — regressão do erro em que a rota falhava sempre ($secrets).
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, entrar } from '../apoio/cliente'

let token = ''
let osId = ''

beforeAll(async () => {
  token = await entrar('consultor.a')
  const r = await chamar('/backend/v1/app/checklist', {
    token,
    corpo: {
      id_local: 'wa-os',
      empresa_id: inject('lojaA'),
      placa: 'WAP1A23',
      cliente_nome: 'Cliente Zap',
      cliente_telefone: '(34) 9988-7766',
    },
  })
  osId = r.dados.os_id
})

describe('POST /backend/v1/whatsapp/send', () => {
  it('sem a API da Meta devolve o link wa.me com o celular completo (9º dígito)', async () => {
    const r = await chamar('/backend/v1/whatsapp/send', { token, corpo: { ordemId: osId } })
    expect(r.status).toBe(200)
    expect(r.dados.metaEnviado).toBe(false)
    expect(r.dados.waMeLink).toMatch(/^https:\/\/wa\.me\/5534999887766\?text=/)
  })

  it('a O.S. passa a aguardar aprovação', async () => {
    const os = await chamar(`/api/collections/ordens_servico/records/${osId}`, { token })
    expect(os.dados.status).toBe('aguardando_aprovacao')
  })

  it('usuário de outra loja não envia a O.S. (403)', async () => {
    const outro = await entrar('consultor.b')
    const r = await chamar('/backend/v1/whatsapp/send', { token: outro, corpo: { ordemId: osId } })
    expect(r.status).toBe(403)
  })
})
