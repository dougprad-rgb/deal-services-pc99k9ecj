/**
 * A O.S. pode ser aberta sem orçamento (só o checklist é obrigatório). O primeiro orçamento
 * feito depois dela é o principal (sem as regras do complementar), mas vai ligado à O.S. para,
 * autorizado, entrar nela. Complementar só quando já existe orçamento no atendimento.
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, dealernet, entrar, falso } from '../apoio/cliente'

let consultor = ''
const CODIGO = 778001

beforeAll(async () => {
  consultor = await entrar('consultor.a')
  const lojaA = inject('lojaA')
  // Agendamento com a O.S. já aberta no Dealernet e nenhum orçamento.
  const ag = await chamar('/api/collections/agendamentos/records', {
    token: inject('superToken'),
    corpo: {
      empresa_id: lojaA,
      placa: 'SEM1O23',
      data_agendada: '2026-11-18 12:00:00.000Z',
      consultor_nome: 'Consultor',
      status: 'agendado',
      codigo_externo: String(CODIGO),
      os_dealernet: '555001',
    },
  })
  expect(ag.status, JSON.stringify(ag.dados)).toBe(200)
  const ck = await chamar('/backend/v1/app/checklist', {
    token: consultor,
    corpo: {
      id_local: 'sem-orc-ck',
      empresa_id: lojaA,
      agendamento_id: ag.dados.id,
      placa: 'SEM1O23',
      cliente_nome: 'Cliente Sem Orçamento',
      cliente_telefone: '16990002222',
      itens_checklist: [{ categoria: 'Externas', item: 'Pneus', status: 'ok', fotos: [] }],
    },
  })
  expect(ck.dados.success).toBe(true)
})

describe('orçamento depois da O.S. aberta sem orçamento', () => {
  it('o primeiro é o principal: sem foto obrigatória, ligado à O.S. aberta', async () => {
    await falso.reiniciar()
    const r = await dealernet(consultor, 'orcamento', {
      empresa_id: inject('lojaA'),
      agendamento_codigo: CODIGO,
      tipo_os: 2,
      cliente_codigo: 100,
      veiculo_codigo: 200,
      km: 15000,
      prazo_entrega_dias: 1,
      servicos: [{ referencia: 'REV10', quantidade: 1 }],
    })
    const envio = (await falso.chamadas()).find((c) => c.operacao === 'ORCAMENTO')
    expect(envio, JSON.stringify(r.dados)).toBeTruthy()
    expect(envio!.corpo).not.toMatch(/Complementar>/)
    expect(envio!.corpo).toMatch(/OS_Codigo>555001</)
  })

  it('com orçamento já existente, o próximo é complementar (foto obrigatória)', async () => {
    // Orçamento anterior gravado no agendamento.
    const ag = await chamar(
      `/api/collections/agendamentos/records?filter=${encodeURIComponent(`codigo_externo='${CODIGO}'`)}`,
      { token: inject('superToken') },
    )
    const id = ag.dados.items[0].id
    const upd = await chamar(`/api/collections/agendamentos/records/${id}`, {
      token: inject('superToken'),
      metodo: 'PATCH',
      corpo: {
        orcamento_dealernet: '146001',
        orcamentos: [{ codigo: '146001', complementar: false, os_vinculada: '555001' }],
      },
    })
    expect(upd.status, JSON.stringify(upd.dados)).toBe(200)
    const r = await dealernet(consultor, 'orcamento', {
      empresa_id: inject('lojaA'),
      agendamento_codigo: CODIGO,
      tipo_os: 2,
      cliente_codigo: 100,
      veiculo_codigo: 200,
      km: 15000,
      prazo_entrega_dias: 1,
      servicos: [{ referencia: 'REV10', quantidade: 1 }],
    })
    expect(r.dados.success).toBe(false)
    expect(r.dados.mensagem).toMatch(/^Orçamento complementar: anexe ao menos uma foto/)
  })
})
