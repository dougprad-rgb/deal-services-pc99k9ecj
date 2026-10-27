/**
 * Integração com o Dealernet (simulado): leitura da agenda e do cliente, conferência do
 * celular antes do WhatsApp/SMS e garantia de que consultas não disparam gravações.
 */
import { beforeAll, beforeEach, describe, expect, inject, it } from 'vitest'
import { dealernet, entrar, falso } from '../apoio/cliente'

const GRAVACOES = ['ORCAMENTO', 'ORDEMSERVICO', 'VISTORIA', 'OFICINAEMAIL', 'OFICINASMS', 'AGENDAMENTO']

let lojaA = ''
let token = ''

beforeAll(async () => {
  lojaA = inject('lojaA')
  token = await entrar('consultor.a')
})
beforeEach(async () => {
  await falso.reiniciar()
})

describe('agenda do dia', () => {
  it('traz confirmados e agendados, sem os cancelados, com nome do cliente e consultor', async () => {
    const r = await dealernet(token, 'agendamentos', { empresa_id: lojaA, data: '2026-10-28' })
    expect(r.dados.success).toBe(true)
    expect(r.dados.total_no_dia).toBe(3)
    const lista = r.dados.agendamentos as { codigo: number; status: string; cliente_nome: string; consultor_nome: string }[]
    expect(lista.map((a) => a.codigo)).toEqual([9001, 9002])
    expect(lista[0]).toMatchObject({ cliente_nome: 'CLIENTE CELULAR OK', consultor_nome: 'CONSULTOR TESTE' })
  })

  it('agenda completa (app): traz também o que mudou de situação, como o cancelado', async () => {
    const r = await dealernet(token, 'agendamentos', {
      empresa_id: lojaA,
      data: '2026-10-28',
      incluir_todos: true,
    })
    const lista = r.dados.agendamentos as { codigo: number; status: string }[]
    expect(lista.map((a) => [a.codigo, a.status])).toEqual([
      [9001, 'CON'],
      [9002, 'AGE'],
      [9003, 'CAN'],
    ])
  })

  it('consultar a agenda não grava nada no Dealernet', async () => {
    await dealernet(token, 'agendamentos', { empresa_id: lojaA, data: '2026-10-28' })
    const ops = (await falso.chamadas()).map((c) => c.operacao)
    expect(ops.filter((o) => GRAVACOES.includes(o))).toEqual([])
  })

  it('a empresa enviada ao Dealernet é o "Código no DMS" da loja', async () => {
    await dealernet(token, 'agendamentos', { empresa_id: lojaA, data: '2026-10-28' })
    const [agenda] = await falso.chamadas()
    expect(agenda.corpo).toContain('<deal:Empresa>3</deal:Empresa>')
  })

  it('Dealernet fora do ar vira mensagem, não erro 500', async () => {
    await falso.resposta('AGENDAMENTOCONSULTAR', '<html><title>Erro</title>')
    const r = await dealernet(token, 'agendamentos', { empresa_id: lojaA, data: '2026-10-29' })
    expect(r.status).toBe(200)
  })
})

describe('celular do cliente para WhatsApp/SMS', () => {
  it('celular válido no cadastro: situação ok, com 55 e DDD', async () => {
    const r = await dealernet(token, 'telefone_cliente', { empresa_id: lojaA, cliente_codigo: 100 })
    expect(r.dados).toMatchObject({ success: true, situacao: 'ok', telefone: '5516991012787' })
  })

  it('celular antigo (8 dígitos) ganha o 9', async () => {
    const r = await dealernet(token, 'telefone_cliente', { empresa_id: lojaA, cliente_codigo: 200 })
    expect(r.dados).toMatchObject({ situacao: 'ok', telefone: '5534999887766' })
  })

  it('sem celular no cadastro: telefone desatualizado', async () => {
    const r = await dealernet(token, 'telefone_cliente', { empresa_id: lojaA, cliente_codigo: 300 })
    expect(r.dados.situacao).not.toBe('ok')
    expect(r.dados.mensagem).toMatch(/desatualizado/i)
  })

  it('confere o cadastro atual a cada envio (sem a cópia em memória)', async () => {
    await dealernet(token, 'telefone_cliente', { empresa_id: lojaA, cliente_codigo: 100 })
    await dealernet(token, 'telefone_cliente', { empresa_id: lojaA, cliente_codigo: 100 })
    const leituras = (await falso.chamadas()).filter((c) => c.operacao === 'GETDADOSCLIENTE')
    expect(leituras).toHaveLength(2)
  })

  it('envio por WhatsApp com celular inválido é recusado antes de enviar', async () => {
    const r = await dealernet(token, 'enviar_orcamento', {
      empresa_id: lojaA,
      agendamento_codigo: 9001,
      orcamento_codigo: '555',
      cliente_codigo: 100,
      canal: 'whatsapp',
      telefone: '(16) 1234',
    })
    expect(r.dados).toMatchObject({ success: false })
    expect(r.dados.mensagem).toMatch(/inválido/i)
  })

  it('cliente sem celular e nenhum número digitado: pede o número, não envia', async () => {
    const r = await dealernet(token, 'enviar_orcamento', {
      empresa_id: lojaA,
      agendamento_codigo: 9003,
      orcamento_codigo: '556',
      cliente_codigo: 300,
      canal: 'sms',
    })
    expect(r.dados).toMatchObject({ success: false, telefone_desatualizado: true })
    const ops = (await falso.chamadas()).map((c) => c.operacao)
    expect(ops).not.toContain('OFICINASMS')
  })
})

describe('tipos de O.S. da loja (Dealernet)', () => {
  it('lista só os ativos da loja, pelo nome, com os de Cliente primeiro', async () => {
    const r = await dealernet(token, 'tipos_os', { empresa_id: lojaA })
    expect(r.dados.success).toBe(true)
    expect(r.dados.tipos.map((t: { codigo: number }) => t.codigo)).toEqual([2, 5, 16])
    expect(r.dados.tipos[0]).toEqual({ codigo: 2, descricao: 'AC - ACESSORIOS CLIENTE', classificacao: 'Cliente' })
  })

  it('a loja é procurada pelo "Código no DMS" e a consulta não grava nada', async () => {
    // forcar: sem a cópia de 1 dia em memória (a consulta anterior já guardou).
    await dealernet(token, 'tipos_os', { empresa_id: lojaA, forcar: true })
    const chamadas = await falso.chamadas()
    const empresa = chamadas.find((c) => c.operacao === 'EMPRESAGET')
    expect(empresa?.corpo).toContain('<deal:Empresain>3</deal:Empresain>')
    expect(chamadas.map((c) => c.operacao).filter((o) => GRAVACOES.includes(o))).toEqual([])
  })
})

it('tipos de O.S. ficam 1 dia em memória: a segunda consulta não vai ao Dealernet', async () => {
  await falso.reiniciar()
  await dealernet(token, 'tipos_os', { empresa_id: lojaA })
  expect((await falso.chamadas()).filter((c) => c.operacao === 'TIPOOS')).toHaveLength(0)
})
