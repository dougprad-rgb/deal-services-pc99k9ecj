import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { quando, rotaDaNotificacao } from '../../src/lib/notificacoes'

// Lib do servidor (CommonJS do PocketBase): só as funções puras.
const src = readFileSync('pocketbase/hooks/lib/notificacoes.js', 'utf8')
const mod = { exports: {} as Record<string, any> }
new Function('module', 'exports', src)(mod, mod.exports)
const { moeda, textoOrcamentoAprovado } = mod.exports

describe('texto do aviso de orçamento aprovado', () => {
  it('moeda em reais', () => {
    expect(moeda(1234.5)).toBe('R$ 1.234,50')
    expect(moeda(0)).toBe('R$ 0,00')
    expect(moeda(1000000)).toBe('R$ 1.000.000,00')
  })

  it('aprovação total e parcial, principal e complementar', () => {
    expect(
      textoOrcamentoAprovado({
        complementar: false,
        numero: '10',
        cliente: 'Ana',
        placa: 'ABC1D23',
        aprovados: 2,
        total: 2,
        valor: 300,
      }),
    ).toEqual({
      titulo: 'Orçamento aprovado',
      mensagem: 'Ana (ABC1D23) aprovou o orçamento 10: R$ 300,00.',
    })
    expect(
      textoOrcamentoAprovado({
        complementar: true,
        numero: '11',
        cliente: '',
        placa: '',
        aprovados: 1,
        total: 3,
        valor: 0,
      }),
    ).toEqual({
      titulo: 'Orçamento complementar aprovado em parte',
      mensagem: 'O cliente aprovou o orçamento complementar 11: 1 de 3 itens.',
    })
  })
})

describe('notificação no sistema web', () => {
  it('orçamento do Dealernet abre o atendimento no dia; o do Dealsys, Orçamentos', () => {
    expect(
      rotaDaNotificacao({
        dados: { origem: 'dealernet', agendamento_codigo: '77', dia: '2026-11-18' },
      }),
    ).toBe('/agendamentos?data=2026-11-18&codigo=77')
    expect(rotaDaNotificacao({ dados: { origem: 'dealsys', os_id: 'x' } })).toBe('/orcamentos')
    expect(rotaDaNotificacao({ dados: null })).toBe('/orcamentos')
  })

  it('hora relativa', () => {
    const agora = new Date('2026-11-18T12:00:00Z')
    expect(quando('2026-11-18 11:59:40.000Z', agora)).toBe('agora')
    expect(quando('2026-11-18 11:55:00.000Z', agora)).toBe('há 5 min')
    expect(quando('2026-11-18 09:00:00.000Z', agora)).toBe('há 3 h')
    expect(quando('2026-11-17 06:00:00.000Z', agora)).toBe('ontem')
    expect(quando('xx', agora)).toBe('')
  })
})
