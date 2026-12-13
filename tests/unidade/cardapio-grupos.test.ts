/**
 * Regras dos cardápios (pocketbase/hooks/lib/cardapio_grupos.js): limpeza do que vem da tela,
 * modelo em um só cardápio, versões atendidas e preço por modelo.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const carregar = (arquivo: string) => {
  const modulo = { exports: {} as Record<string, any> }
  new Function('module', 'exports', readFileSync(arquivo, 'utf8'))(modulo, modulo.exports)
  return modulo.exports
}
const g = carregar('pocketbase/hooks/lib/cardapio_grupos.js')

let n = 0
const ctx = (ocupados: Record<string, string> = {}) => ({
  modelos: { ARGO: [10, 11], CRONOS: [20], TORO: [30] },
  ocupados,
  novaChave: () => `k${++n}`,
})
const kit = (codigo: number, valor = 100) => ({ codigo, descricao: `Kit ${codigo}`, valor })

describe('normalizar', () => {
  it('monta o cardápio com modelos, versões válidas, pacotes e preços', () => {
    const r = g.normalizar(
      {
        nome: '  Linha   leve ',
        modelos: [{ chave: 'ARGO', versoes: [10, 99, 10] }, { chave: 'CRONOS' }, { chave: 'ARGO' }],
        pacotes: [
          { nome: 'Pacote 1', itens: [kit(1), kit(1), kit(0)], preco: '450,90' },
          { chave: 'chk', nome: 'Checkup', itens: [kit(2)] },
        ],
        precos: { ARGO: { k1: 500, chk: 0 }, TORO: { k1: 1 } },
      },
      null,
      ctx(),
    )
    expect(r.erro).toBeUndefined()
    const c = r.cardapio
    expect(c.nome).toBe('Linha leve')
    expect(c.ativo).toBe(true)
    expect(c.modelos).toEqual([
      { chave: 'ARGO', versoes: [10] },
      { chave: 'CRONOS', versoes: [] },
    ])
    expect(c.pacotes.map((p: any) => [p.chave, p.nome, p.ordem, p.itens.length, p.preco])).toEqual([
      ['k1', 'Pacote 1', 1, 1, 450.9],
      ['chk', 'Checkup', 2, 1, 0],
    ])
    // Só modelo e pacote que existem; zero não grava.
    expect(c.precos).toEqual({ ARGO: { k1: 500 } })
  })

  it('campos ausentes mantêm o atual', () => {
    const atual = {
      nome: 'A',
      ativo: false,
      modelos: [{ chave: 'TORO', versoes: [] }],
      pacotes: [
        { chave: 'p', nome: 'P', ordem: 1, tipo_os: 2, descricao: '', itens: [], preco: 0 },
      ],
      precos: { TORO: { p: 80 } },
    }
    const r = g.normalizar({ nome: 'B' }, atual, ctx())
    expect(r.cardapio).toMatchObject({ nome: 'B', ativo: false, precos: { TORO: { p: 80 } } })
    expect(r.cardapio.pacotes).toHaveLength(1)
  })

  it('recusa nome vazio, modelo de outro cardápio, modelo inexistente e excesso', () => {
    expect(g.normalizar({ nome: ' ' }, null, ctx()).erro).toMatch(/nome do cardápio/)
    expect(
      g.normalizar({ nome: 'X', modelos: [{ chave: 'ARGO' }] }, null, ctx({ ARGO: 'Linha leve' }))
        .erro,
    ).toMatch(/já está no cardápio "Linha leve"/)
    expect(g.normalizar({ nome: 'X', modelos: [{ chave: 'UNO' }] }, null, ctx()).erro).toMatch(
      /não encontrado/,
    )
    expect(
      g.normalizar(
        { nome: 'X', pacotes: Array.from({ length: 11 }, () => ({ nome: 'P' })) },
        null,
        ctx(),
      ).erro,
    ).toMatch(/até 10 pacotes/)
    expect(g.normalizar({ nome: 'X', pacotes: [{ nome: '' }] }, null, ctx()).erro).toMatch(
      /nome de cada pacote/,
    )
  })
})

describe('paraModelo', () => {
  const cardapio = {
    id: 'c1',
    nome: 'Linha leve',
    ativo: true,
    modelos: [
      { chave: 'ARGO', versoes: [10] },
      { chave: 'CRONOS', versoes: [] },
    ],
    pacotes: [
      { chave: 'b', nome: 'Pacote 2', ordem: 2, tipo_os: 2, descricao: '', itens: [], preco: 300 },
      { chave: 'a', nome: 'Pacote 1', ordem: 1, tipo_os: 2, descricao: '', itens: [], preco: 200 },
    ],
    precos: { ARGO: { a: 250 } },
  }

  it('pacotes na ordem, com o preço do modelo ou o do pacote', () => {
    const p = g.paraModelo(cardapio, 'ARGO')
    expect(p.map((x: any) => [x.id, x.nome, x.preco])).toEqual([
      ['c1:a', 'Pacote 1', 250],
      ['c1:b', 'Pacote 2', 300],
    ])
    expect(p[0].cardapio).toEqual({ id: 'c1', nome: 'Linha leve' })
  })

  it('só atende as versões escolhidas (vazio = todas); inativo ou fora: null', () => {
    expect(g.paraModelo(cardapio, 'ARGO', 10)).not.toBeNull()
    expect(g.paraModelo(cardapio, 'ARGO', 11)).toBeNull()
    expect(g.paraModelo(cardapio, 'CRONOS', 999)).not.toBeNull()
    expect(g.paraModelo(cardapio, 'TORO')).toBeNull()
    expect(g.paraModelo({ ...cardapio, ativo: false }, 'ARGO')).toBeNull()
  })
})

describe('revisões e itens da montadora (qualquer marca)', () => {
  const base = {
    nome: 'Linha leve',
    modelos: [{ chave: 'ARGO' }, { chave: 'CRONOS' }],
    revisoes: [
      { nome: 'Manutenção' },
      { chave: 'r10', nome: '10.000 km ou 12 meses' },
      { chave: 'r20', nome: ' 20.000 km ou 24 meses ' },
    ],
  }

  it('grava as abas na ordem e os itens da montadora só de modelos e revisões que existem', () => {
    const r = g.normalizar(
      {
        ...base,
        pacotes: [
          { nome: 'Recomendado', itens: [kit(5)], cor: 'ciano', parcelas: 6 },
          { nome: 'Fábrica', itens: [], cor: 'rosa', parcelas: 99 },
        ],
        fabrica: {
          '*': { r10: [kit(100, 399), kit(100)], r20: [kit(200, 599)], xx: [kit(1)] },
          ARGO: { r10: [kit(101, 420)] },
          TORO: { r10: [kit(9)] },
        },
      },
      null,
      ctx(),
    )
    expect(r.erro).toBeUndefined()
    const c = r.cardapio
    expect(c.revisoes.map((x: any) => [x.nome, x.ordem])).toEqual([
      ['Manutenção', 1],
      ['10.000 km ou 12 meses', 2],
      ['20.000 km ou 24 meses', 3],
    ])
    expect(c.fabrica).toEqual({
      '*': {
        r10: [{ tipo: 'kit', codigo: 100, descricao: 'Kit 100', valor: 399 }],
        r20: [{ tipo: 'kit', codigo: 200, descricao: 'Kit 200', valor: 599 }],
      },
      ARGO: { r10: [{ tipo: 'kit', codigo: 101, descricao: 'Kit 101', valor: 420 }] },
    })
    // Nível sem extras é aceito (é o "Fábrica"); cor fora da lista fica vazia; parcelas até 24.
    expect(c.pacotes.map((p: any) => [p.nome, p.itens.length, p.cor, p.parcelas])).toEqual([
      ['Recomendado', 1, 'ciano', 6],
      ['Fábrica', 0, '', 24],
    ])
  })

  it('recusa revisão sem nome ou repetida', () => {
    expect(g.normalizar({ nome: 'X', revisoes: [{ nome: '' }] }, null, ctx()).erro).toMatch(
      /nome de cada revisão/,
    )
    expect(
      g.normalizar(
        { nome: 'X', revisoes: [{ nome: 'Garantia' }, { nome: 'GARANTIA' }] },
        null,
        ctx(),
      ).erro,
    ).toMatch(/repetida/)
  })

  it('tirar a revisão ou o modelo tira os itens da montadora dele', () => {
    const r1 = g.normalizar(
      { ...base, fabrica: { '*': { r10: [kit(1)] }, CRONOS: { r20: [kit(2)] } } },
      null,
      ctx(),
    ).cardapio
    const r2 = g.normalizar({ revisoes: [{ chave: 'r20', nome: 'R20' }] }, r1, ctx()).cardapio
    expect(r2.fabrica).toEqual({ CRONOS: { r20: [expect.objectContaining({ codigo: 2 })] } })
    const r3 = g.normalizar({ modelos: [{ chave: 'ARGO' }] }, r2, ctx()).cardapio
    expect(r3.fabrica).toEqual({})
  })

  it('revisoesParaModelo: o do modelo vale no lugar do de todos', () => {
    const c = g.normalizar(
      {
        ...base,
        fabrica: { '*': { r10: [kit(100)], r20: [kit(200)] }, ARGO: { r10: [kit(101)] } },
      },
      null,
      ctx(),
    ).cardapio
    const argo = g.revisoesParaModelo(c, 'ARGO')
    expect(argo.map((r: any) => [r.nome, r.fabrica.map((k: any) => k.codigo)])).toEqual([
      ['Manutenção', []],
      ['10.000 km ou 12 meses', [101]],
      ['20.000 km ou 24 meses', [200]],
    ])
    expect(g.revisoesParaModelo(c, 'CRONOS')[1].fabrica.map((k: any) => k.codigo)).toEqual([100])
    expect(g.revisoesParaModelo({}, 'ARGO')).toEqual([])
  })
})
