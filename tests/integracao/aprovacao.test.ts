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
      cliente_documento: '123.456.789-09',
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

  it('sem senha pede os 6 primeiros dígitos do CPF/CNPJ, sem mostrar dados', async () => {
    const r = await chamar(`/backend/v1/aprovacao/${osId}?token=${token}`)
    expect(r.status).toBe(401)
    expect(r.dados).toMatchObject({ exige_senha: true, senha_tipo: 'documento' })
    expect(r.dados.ordem).toBeUndefined()
  })

  it('senha errada não mostra dados e diz quantas tentativas restam', async () => {
    const r = await chamar(`/backend/v1/aprovacao/${osId}?token=${token}&senha=999999`)
    expect(r.status).toBe(401)
    expect(r.dados).toMatchObject({ senha_errada: true, tentativas_restantes: 4 })
  })

  it('com o token do link mostra a O.S., itens e só o primeiro nome do cliente', async () => {
    const r = await chamar(`/backend/v1/aprovacao/${osId}?token=${token}&senha=123456`)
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

  it('decidir sem a senha não registra nada', async () => {
    const r = await chamar(`/backend/v1/aprovacao/${osId}`, { corpo: { token, aprovados: ids } })
    expect(r.status).toBe(401)
  })

  it('aprovação parcial: o servidor calcula o valor (ignora valor enviado)', async () => {
    const r = await chamar(`/backend/v1/aprovacao/${osId}`, {
      corpo: { token, senha: '123456', aprovados: [ids[0], ids[2]], valor_aprovado: 999999, motivo: 'Sem a segunda' },
    })
    expect(r.status).toBe(200)
    expect(r.dados).toEqual({ status: 'parcialmente_aprovado', valor_aprovado: 160.5 })
  })

  it('decisão registrada não muda mais', async () => {
    const r = await chamar(`/backend/v1/aprovacao/${osId}`, {
      corpo: { token, senha: '123456', aprovados: ids },
    })
    expect(r.status).toBe(409)
  })
})

describe('senha do link', () => {
  const novaOs = async (idLocal: string, extra: Record<string, unknown>) => {
    const consultor = await entrar('consultor.a')
    const os = await chamar('/backend/v1/app/checklist', {
      token: consultor,
      corpo: {
        id_local: idLocal,
        empresa_id: inject('lojaA'),
        placa: 'SNH1A23',
        cliente_nome: 'Cliente Senha',
        ...extra,
      },
    })
    const rec = await chamar(`/api/collections/ordens_servico/records/${os.dados.os_id}`, {
      token: consultor,
    })
    return { id: os.dados.os_id as string, token: rec.dados.token_aprovacao as string }
  }

  it('cliente sem CPF/CNPJ: senha são os 4 últimos dígitos do celular', async () => {
    const os = await novaOs('snh-celular', { cliente_telefone: '(16) 98877-6655' })
    const sem = await chamar(`/backend/v1/aprovacao/${os.id}?token=${os.token}`)
    expect(sem.dados.senha_tipo).toBe('celular')
    const com = await chamar(`/backend/v1/aprovacao/${os.id}?token=${os.token}&senha=6655`)
    expect(com.status).toBe(200)
  })

  it('5 senhas erradas bloqueiam o link, mesmo com a senha certa depois', async () => {
    const os = await novaOs('snh-bloqueio', { cliente_telefone: '16977776666', cliente_documento: '11222333000181' })
    for (let i = 0; i < 5; i++) {
      await chamar(`/backend/v1/aprovacao/${os.id}?token=${os.token}&senha=000000`)
    }
    const certa = await chamar(`/backend/v1/aprovacao/${os.id}?token=${os.token}&senha=112223`)
    expect(certa.status).toBe(429)
    expect(certa.dados.bloqueado).toBe(true)
  })

  it('equipe logada da loja abre sem senha', async () => {
    const os = await novaOs('snh-equipe', { cliente_telefone: '16955554444' })
    const r = await chamar(`/backend/v1/aprovacao/${os.id}?token=${os.token}`, {
      token: await entrar('consultor.a'),
    })
    expect(r.status).toBe(200)
  })

  it('usuário de outra loja não pula a senha', async () => {
    const os = await novaOs('snh-outra', { cliente_telefone: '16944443333' })
    const r = await chamar(`/backend/v1/aprovacao/${os.id}?token=${os.token}`, {
      token: await entrar('consultor.b'),
    })
    expect(r.status).toBe(401)
  })
})
