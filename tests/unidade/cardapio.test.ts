import { describe, expect, it } from 'vitest'
import {
  filtrarModelos,
  filtrarVersoes,
  proximo,
  totalDoPacote,
  valorDaParcela,
} from '../../src/lib/cardapio'

const modelos = [
  {
    nome: 'Fiat Toro',
    versoes: [
      { descricao: 'TORO VOLCANO 1.3T FLEX', codigo_montadora: '2262S02' },
      { descricao: 'TORO ENDURANCE', codigo_montadora: '' },
    ],
  },
  {
    nome: 'Fiat Pulse',
    versoes: [{ descricao: 'PULSE DRIVE 1.3 AT', codigo_montadora: '363A1J0' }],
  },
]

describe('cardápio (web)', () => {
  it('busca por modelo, versão ou código da montadora', () => {
    expect(filtrarModelos(modelos, 'volcano').map((m) => m.nome)).toEqual(['Fiat Toro'])
    expect(filtrarModelos(modelos, '363a1j0').map((m) => m.nome)).toEqual(['Fiat Pulse'])
    expect(filtrarVersoes(modelos[0].versoes, 'endurance')).toHaveLength(1)
  })

  it('total com preço atual ou salvo, parcela e setas', () => {
    expect(
      totalDoPacote(
        [
          { codigo: 1, valor: 100 },
          { codigo: 2, valor: 50 },
        ],
        { '1': 120 },
      ),
    ).toEqual({
      total: 170,
      desatualizados: 1,
    })
    expect(valorDaParcela(1000, 6)).toBe(166.67)
    expect(valorDaParcela(1000, 0)).toBeNull()
    expect(proximo(0, 3, -1)).toBe(2)
  })
})
