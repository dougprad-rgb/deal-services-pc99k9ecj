/** Importação de kits por lista estruturada (src/lib/catalogoImport/listaKits.ts). */
import { describe, expect, it } from 'vitest'
import { parseListaKits } from '../../src/lib/catalogoImport/listaKits'
import type { AbaPlanilha } from '../../src/lib/catalogoImport/excelParser'

const CABECALHO = ['Kit', 'Categoria', 'Modelos', 'Tipo', 'Item', 'Codigo', 'Nivel', 'Quantidade', 'Preco']

function aba(linhas: string[][]): AbaPlanilha[] {
  return [{ nomeAba: 'Kits', linhas }]
}

describe('parseListaKits', () => {
  it('agrupa itens pelo nome do kit e lê nível, modelos e preço BR', () => {
    const { kits, erros } = parseListaKits(
      aba([
        CABECALHO,
        ['Revisão 10.000 km', 'revisao', 'COROLLA; HILUX', 'servico', 'Troca de óleo', '', 'fabrica', '1', 'R$ 120,00'],
        ['Revisão 10.000 km', 'revisao', '', 'peca', 'Óleo 5W30', 'OL-1', 'fabrica', '4', '38,50'],
        ['Revisão 10.000 km', '', '', 'peca', 'Filtro de ar', 'FA-2', 'recomendado', '1', '80'],
      ]),
    )

    expect(erros).toHaveLength(0)
    expect(kits).toHaveLength(1)
    const kit = kits[0]
    expect(kit.nome).toBe('Revisão 10.000 km')
    expect(kit.categoria).toBe('revisao')
    expect(kit.modelos.map((m) => m.modelo_nome)).toEqual(['COROLLA', 'HILUX'])
    expect(kit.itens).toHaveLength(3)
    expect(kit.itens[0]).toMatchObject({ tipo: 'servico', nome: 'Troca de óleo', preco: 120 })
    expect(kit.itens[1]).toMatchObject({ tipo: 'peca', preco: 38.5, quantidade: 4 })
    expect(kit.itens[2].nivel).toBe('recomendado')
  })

  it('ignora linhas inválidas sem derrubar as válidas', () => {
    const { kits, erros } = parseListaKits(
      aba([
        CABECALHO,
        ['Kit A', 'outros', '', 'peca', 'Peça boa', '', 'fabrica', '1', '10'],
        ['Kit A', '', '', 'bobagem', 'Tipo errado', '', '', '1', '20'],
        ['', '', '', 'peca', 'Sem kit', '', '', '1', '5'],
        ['Kit A', '', '', 'peca', 'Preço ruim', '', '', '1', 'abc'],
      ]),
    )

    expect(kits).toHaveLength(1)
    expect(kits[0].itens).toHaveLength(1)
    expect(erros).toHaveLength(3)
  })

  it('devolve vazio quando não acha as colunas do modelo', () => {
    const { kits } = parseListaKits(aba([['qualquer', 'coisa'], ['sem', 'cabecalho']]))
    expect(kits).toHaveLength(0)
  })

  it('quantidade ausente ou zero vira 1', () => {
    const { kits } = parseListaKits(
      aba([CABECALHO, ['Kit', 'outros', '', 'servico', 'Serviço', '', '', '', '100']]),
    )
    expect(kits[0].itens[0].quantidade).toBe(1)
  })
})
