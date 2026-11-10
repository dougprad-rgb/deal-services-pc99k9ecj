/** Quadro da Oficina unido às O.S. do Dealernet (src/lib/oficinaUnida.ts). */
import { describe, expect, it } from 'vitest'
import { situacaoNoDealernet, unirOficina, type OSDoDealernet } from '../../src/lib/oficinaUnida'

const local = (dados: Record<string, string> = {}) => ({
  id: 'loc1',
  status: 'rascunho',
  placa: 'TED-0E44',
  data_entrada: '2026-11-09 21:00:00',
  os_dealernet: '',
  ...dados,
})

const dealernet = (dados: Partial<OSDoDealernet> = {}): OSDoDealernet => ({
  chave: 557080,
  numero: 105341,
  data: '2026-11-09T21:26:00',
  placa: 'TED0E44',
  tipos: [{ sigla: 'V1', situacao: 'Em Andamento' }],
  servicos: [{ andamento: 'Aberto' }],
  ...dados,
})

describe('Oficina unida ao Dealernet', () => {
  it('O.S. ligada vira um card só', () => {
    const cards = unirOficina([local({ os_dealernet: '557080' })], [dealernet()])
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({ id: 'loc1', coluna: 'em_andamento' })
    expect(cards[0].dealernet?.numero).toBe(105341)
  })

  it('tipo encerrado ou nota emitida vai para Concluído', () => {
    const d = dealernet({
      tipos: [{ sigla: 'V1', situacao: 'Encerrado', encerrada_em: '2026-11-09' }],
      notas: [{ numero: '3527', serie: '0010', situacao: 'EMITIDA' }],
    })
    const [c] = unirOficina([local({ os_dealernet: '557080' })], [d])
    expect(c.coluna).toBe('concluido')
    expect(situacaoNoDealernet(d)).toBe('Nota fiscal emitida: NF 3527/0010')
  })

  it('aguardando peças marcado no Dealsys continua enquanto aberta no Dealernet', () => {
    const [c] = unirOficina(
      [local({ os_dealernet: '105341', status: 'aguardando_pecas' })],
      [dealernet()],
    )
    expect(c.coluna).toBe('aguardando_pecas')
  })

  it('sem vínculo gravado une pela placa; O.S. só do Dealernet entra também', () => {
    const cards = unirOficina(
      [local()],
      [dealernet(), dealernet({ chave: 1, numero: 2, placa: 'ABC1D23' })],
    )
    expect(cards).toHaveLength(2)
    expect(cards.find((c) => c.id === 'loc1')?.dealernet?.chave).toBe(557080)
    expect(cards.find((c) => c.id === 'dealernet-1')?.local).toBeUndefined()
  })

  it('sem O.S. do Dealernet, fica o quadro do Dealsys', () => {
    const [c] = unirOficina([local({ status: 'pronto_para_orcamento' })], [])
    expect(c.coluna).toBe('pronto_para_orcamento')
    expect(c.dealernet).toBeUndefined()
  })
})
