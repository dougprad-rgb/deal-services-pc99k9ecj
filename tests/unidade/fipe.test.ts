/** Busca do veículo na FIPE para cadastrar no ERP (src/lib/fipe.ts; a mesma regra no app). */
import { describe, expect, it } from 'vitest'
import {
  buscarNaFipe,
  marcaNoErp,
  marcasComuns,
  modeloErpIgual,
  ordenarPorSemelhanca,
  termoDoModelo,
} from '../../src/lib/fipe'

const marcas = [
  { codigo: '21', nome: 'Fiat' },
  { codigo: '59', nome: 'VW - VolksWagen' },
  { codigo: '23', nome: 'GM - Chevrolet' },
  { codigo: '238', nome: 'BYD' },
  { codigo: '1', nome: 'Acura' },
]
const modelos = {
  '59': [
    { codigo: '1', nome: 'Parati 1.6 Mi Plus Total Flex  8V 4p' },
    { codigo: '2', nome: 'Parati COMFORTLINE 1.6 Mi Tot.Flex 8V 4p' },
    { codigo: '3', nome: 'Gol 1.0' },
  ],
  '21': [{ codigo: '9', nome: 'Strada Freedom 1.3' }],
}

describe('FIPE', () => {
  it('marca no nome do ERP', () => {
    expect(marcaNoErp('VW - VolksWagen')).toBe('VOLKSWAGEN')
    expect(marcaNoErp('GM - Chevrolet')).toBe('CHEVROLET')
    expect(marcaNoErp('Citroën')).toBe('CITROEN')
  })

  it('marcas comuns, a da loja primeiro', () => {
    expect(marcasComuns(marcas, 'byd').map((m) => m.nome)).toEqual([
      'BYD',
      'Fiat',
      'VW - VolksWagen',
      'GM - Chevrolet',
    ])
  })

  it('busca por modelo sem escolher a marca, ou por marca + modelo', () => {
    const r = buscarNaFipe('parati comfortline', marcas, modelos)
    expect(r.modelos.map((x) => [x.marca.nome, x.modelo.codigo])).toEqual([
      ['VW - VolksWagen', '2'],
    ])
    expect(buscarNaFipe('vw parati', marcas, modelos).modelos).toHaveLength(2)
    expect(buscarNaFipe('volks', marcas, modelos).marcas.map((m) => m.nome)).toEqual([
      'VW - VolksWagen',
    ])
    expect(buscarNaFipe('p', marcas, modelos)).toEqual({ marcas: [], modelos: [] })
  })

  it('modelo do ERP com a mesma descrição da FIPE', () => {
    const erp = [
      { codigo: 10, descricao: 'PARATI 1.6 MI PLUS TOTAL FLEX 8V 4P' },
      { codigo: 11, descricao: 'PARATI COMFORTLINE 1.6 MI TOT.FLEX 8V 4P' },
    ]
    expect(modeloErpIgual('Parati COMFORTLINE 1.6 Mi Tot.Flex 8V 4p', erp)).toBe(11)
    expect(modeloErpIgual('Parati 1.6 Mi Plus Total Flex  8V 4p', erp)).toBe(10)
    expect(modeloErpIgual('Gol', erp)).toBe(0)
    expect(termoDoModelo('Parati 1.6 Mi')).toBe('PARATI')
  })
})

describe('ordem dos modelos do ERP', () => {
  it('o igual ao da FIPE primeiro, depois os mais parecidos', () => {
    const erp = [
      { codigo: 1, descricao: 'PARATI 1.0 MI FUN/ SUNSET 16V 4P' },
      { codigo: 2, descricao: 'PARATI 1.6 MI/ 1.6 MI CITY' },
      { codigo: 3, descricao: 'PARATI COMFORTLINE 1.6 MI TOT.FLEX 8V 4P' },
      { codigo: 4, descricao: 'PARATI COMFORTLINE 1.8 MI TOT.FLEX 8V 4P' },
    ]
    expect(
      ordenarPorSemelhanca('Parati COMFORTLINE 1.6 Mi Tot.Flex 8V 4p', erp).map((m) => m.codigo),
    ).toEqual([3, 4, 2, 1])
  })
})
