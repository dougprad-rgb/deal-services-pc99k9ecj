/**
 * Página pública de aprovação (/o/:id?token=): sem login, só com o token do link. O servidor
 * confere o token, mostra só aquela O.S. e calcula o valor aprovado.
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, entrar } from '../apoio/cliente'

let osId = ''
let token = ''
const ids: string[] = []

beforeAll(async () => {
  const consultor = await entrar('consultor.a')
  const lojaA = inject('lojaA')
  const os = await chamar('/backend/v1/app/checklist', {
    token: consultor,
    corpo: {
      id_local: 'apr-os',
      empresa_id: lojaA,
      placa: 'APR1A23',
      marca: 'CHEVROLET',
      modelo: 'ONIX',
      cliente_nome: 'Maria Aparecida Souza',
      cliente_telefone: '16991234567',
    },
  })
  osId = os.dados.os_id
  for (const [tipo, id, valor, qtd] of [
    ['servico', 'apr-s1', 100, 1],
    ['servico', 'apr-s2', 50, 2],
    ['peca', 'apr-p1', 30.25, 2],
  ] as const) {
    const r = await chamar('/backend/v1/app/oficina', {
      token: consultor,
      corpo: { empresa_id: lojaA, os_id: osId, op: 'item', tipo, id_local: id, descricao: id, valor, quantidade: qtd },
    })
    ids.push(r.dados.id)
  }
  const rec = await chamar(`/api/collections/ordens_servico/records/${osId}`, { token: consultor })
  token = rec.dados.token_aprovacao
})

describe('GET /backend/v1/aprovacao/{id}', () => {
  it('token errado não mostra nada', async () => {
    const r = await chamar(`/backend/v1/aprovacao/${osId}?token=${'x'.repeat(32)}`)
    expect(r.status).toBe(404)
    expect(r.dados.ordem).toBeUndefined()
  })

  it('com o token do link mostra a O.S., itens e só o primeiro nome do cliente', async () => {
    const r = await chamar(`/backend/v1/aprovacao/${osId}?token=${token}`)
    expect(r.status).toBe(200)
    expect(r.dados.ordem).toMatchObject({ id: osId, valor_total: 260.5 })
    expect(r.dados.ordem.expand.cliente_id.nome).toBe('Maria')
    expect(r.dados.ordem.expand.cliente_id.telefone).not.toContain('91234')
    expect(r.dados.servicos).toHaveLength(2)
    expect(r.dados.pecas).toHaveLength(1)
    expect(r.dados.ordem.token_aprovacao).toBeUndefined()
  })
})

describe('POST /backend/v1/aprovacao/{id}', () => {
  it('token errado não registra decisão', async () => {
    const r = await chamar(`/backend/v1/aprovacao/${osId}`, {
      corpo: { token: 'y'.repeat(32), aprovados: ids },
    })
    expect(r.status).toBe(404)
  })

  it('aprovação parcial: o servidor calcula o valor (ignora valor enviado)', async () => {
    const r = await chamar(`/backend/v1/aprovacao/${osId}`, {
      corpo: { token, aprovados: [ids[0], ids[2]], valor_aprovado: 999999, motivo: 'Sem a segunda' },
    })
    expect(r.status).toBe(200)
    expect(r.dados).toEqual({ status: 'parcialmente_aprovado', valor_aprovado: 160.5 })
  })

  it('decisão registrada não muda mais', async () => {
    const r = await chamar(`/backend/v1/aprovacao/${osId}`, { corpo: { token, aprovados: ids } })
    expect(r.status).toBe(409)
  })
})
