/** Níveis do kit (src/lib/niveisKit.ts; a mesma regra no app). */
import { describe, expect, it } from 'vitest'
import { entraNoNivel, ordenarPorNivel, totaisDoKit } from '../../src/lib/niveisKit'

const i = (nome: string, preco: number, nivel?: string, quantidade = 1) => ({
  nome,
  preco,
  nivel,
  quantidade,
})
const itens = [
  i('Lavagem', 150, 'basico'),
  i('Revisão 20.000 km', 399, 'fabrica'),
  i('Protetor de bateria', 47, 'recomendado'),
  i('Óleo', 30, 'fabrica', 4),
  i('Anti-chio', 89.7, 'intermediario'),
]

describe('níveis do kit', () => {
  it('cada nível entra nele e nos de cima; sem nível = fábrica', () => {
    expect(entraNoNivel(i('x', 1, 'fabrica'), 'basico')).toBe(true)
    expect(entraNoNivel(i('x', 1, 'basico'), 'fabrica')).toBe(false)
    expect(entraNoNivel(i('x', 1, 'intermediario'), 'recomendado')).toBe(true)
    expect(entraNoNivel(i('x', 1, 'recomendado'), 'intermediario')).toBe(false)
    expect(entraNoNivel(i('x', 1), 'fabrica')).toBe(true)
  })

  it('fábrica nas primeiras posições, mantendo a ordem dentro do nível', () => {
    expect(ordenarPorNivel(itens).map((x) => x.nome)).toEqual([
      'Revisão 20.000 km',
      'Óleo',
      'Lavagem',
      'Anti-chio',
      'Protetor de bateria',
    ])
  })

  it('total de cada nível, com quantidade e desconto', () => {
    expect(totaisDoKit(itens)).toEqual({
      fabrica: 519,
      basico: 669,
      intermediario: 758.7,
      recomendado: 805.7,
    })
    expect(totaisDoKit(itens, 10).recomendado).toBe(725.13)
  })
})

describe('nível pela origem da peça (Tipo de Produto do Dealernet)', () => {
  it('original vai para Fábrica; não original sai da Fábrica para Básico; sem saber, fica', async () => {
    const { nivelPelaOrigem } = await import('../../src/lib/niveisKit')
    expect(nivelPelaOrigem(true, 'recomendado')).toBe('fabrica')
    expect(nivelPelaOrigem(false, 'fabrica')).toBe('basico')
    expect(nivelPelaOrigem(false, 'intermediario')).toBe('intermediario')
    expect(nivelPelaOrigem(null, 'fabrica')).toBe('fabrica')
  })
})

describe('itens de um nível do kit', () => {
  it('o Recomendado leva tudo; o Básico, só fábrica e básico', async () => {
    const { itensDoNivel, NIVEL_PRINCIPAL } = await import('../../src/lib/niveisKit')
    expect(NIVEL_PRINCIPAL).toBe('recomendado')
    expect(itensDoNivel(itens, 'recomendado')).toHaveLength(5)
    expect(itensDoNivel(itens, 'basico').map((i: { nome: string }) => i.nome)).toEqual([
      'Lavagem',
      'Revisão 20.000 km',
      'Óleo',
    ])
    expect(itensDoNivel(itens, 'fabrica').map((i: { nome: string }) => i.nome)).toEqual([
      'Revisão 20.000 km',
      'Óleo',
    ])
  })
})
