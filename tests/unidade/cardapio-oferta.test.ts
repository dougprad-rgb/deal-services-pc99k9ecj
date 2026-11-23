/**
 * Oferta por revisão (src/lib/cardapio.ts; a mesma regra no app): itens da montadora em todos
 * os níveis, extras por nível, lixeira, preço fechado e o plano de revisões de qualquer marca.
 */
import { describe, expect, it } from 'vitest'
import { kmDaRevisao, montarOferta, planoDeRevisoes } from '../../src/lib/cardapio'

const k = (codigo: number, valor: number) => ({ codigo, descricao: `Kit ${codigo}`, valor })
const fabrica = [k(1, 399), k(2, 239.08)]
const recomendado = { itens: [k(10, 150), k(11, 220), k(12, 47)] }
const intermediario = { itens: [k(10, 150), k(11, 220)] }
const basico = { itens: [k(10, 150)] }
const somenteFabrica = { itens: [] }

describe('montarOferta', () => {
  it('montadora primeiro, em todos os níveis; extras com ✓/✗ por nível; totais', () => {
    const o = montarOferta(fabrica, [recomendado, intermediario, basico, somenteFabrica], {})
    expect(
      o.linhas.map((l) => [l.codigo, l.fabrica, l.em.map((x) => (x ? '✓' : '✗')).join('')]),
    ).toEqual([
      [1, true, '✓✓✓✓'],
      [2, true, '✓✓✓✓'],
      [10, false, '✓✓✓✗'],
      [11, false, '✓✓✗✗'],
      [12, false, '✓✗✗✗'],
    ])
    expect(o.totais.map((t) => t.total)).toEqual([1055.08, 1008.08, 788.08, 638.08])
    expect(o.totais[0].desatualizados).toBe(5)
  })

  it('usa o preço atual do Dealernet quando há', () => {
    const o = montarOferta(fabrica, [basico], { '1': 420, '10': 160 })
    expect(o.linhas.map((l) => l.valor)).toEqual([420, 239.08, 160])
    expect(o.totais[0]).toEqual({ total: 819.08, desatualizados: 1, fechado: false })
  })

  it('lixeira tira o extra das linhas e dos totais; montadora não sai', () => {
    const o = montarOferta(fabrica, [recomendado, basico], {}, [11, 1])
    expect(o.linhas.map((l) => l.codigo)).toEqual([1, 2, 10, 12])
    expect(o.totais.map((t) => t.total)).toEqual([835.08, 788.08])
  })

  it('preço fechado: montadora + o preço do nível, a lixeira não muda', () => {
    const o = montarOferta(fabrica, [{ ...recomendado, preco: 300 }], {}, [10])
    expect(o.totais[0]).toEqual({ total: 938.08, desatualizados: 2, fechado: true })
  })

  it('sem revisão (sem montadora): só os extras, como antes', () => {
    expect(montarOferta([], [basico], {}).totais[0].total).toBe(150)
  })
})

describe('planoDeRevisoes e kmDaRevisao', () => {
  it('monta o plano com o intervalo de cada montadora', () => {
    expect(
      planoDeRevisoes({ km: 10000, meses: 12, quantidade: 3, servicos: ['Manutenção', ' '] }),
    ).toEqual([
      'Manutenção',
      '10.000 km ou 12 meses',
      '20.000 km ou 24 meses',
      '30.000 km ou 36 meses',
    ])
    expect(planoDeRevisoes({ km: 20000, meses: 0, quantidade: 2 })).toEqual([
      '20.000 km',
      '40.000 km',
    ])
    expect(planoDeRevisoes({ km: 5000, meses: 6, quantidade: 99 })).toHaveLength(30)
  })

  it('lê o km do nome da revisão', () => {
    expect(kmDaRevisao('20.000 km ou 24 meses')).toBe(20000)
    expect(kmDaRevisao('Revisão 5000 KM')).toBe(5000)
    expect(kmDaRevisao('Funilaria')).toBeNull()
  })
})
