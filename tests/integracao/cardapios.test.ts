/**
 * Cardápios (Cadastro › Cardápios, POST /backend/v1/cardapio): vários modelos com os mesmos
 * pacotes e preço por modelo. Modelo num cardápio usa os pacotes dele no Catálogo; fora de
 * cardápio, os pacotes do próprio modelo.
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, entrar } from '../apoio/cliente'

let lojaA = ''
const tokens: Record<string, string> = {}
const cardapio = (usuario: string, acao: string, dados: Record<string, unknown> = {}) =>
  chamar('/backend/v1/cardapio', {
    token: tokens[usuario],
    corpo: { acao, empresa_id: lojaA, ...dados },
  })

let modelos: { chave: string; versoes: { codigo: number }[] }[] = []
let id = ''

beforeAll(async () => {
  lojaA = inject('lojaA')
  for (const u of ['admin.a', 'consultor.a']) tokens[u] = await entrar(u)
  const r = await cardapio('consultor.a', 'modelos', { todos: true })
  expect(r.dados.success, JSON.stringify(r.dados)).toBe(true)
  modelos = r.dados.modelos
  expect(modelos.length).toBeGreaterThanOrEqual(2)
})

const kit = (codigo: number) => ({ codigo, descricao: `KIT ${codigo}`, valor: 100 })

describe('cadastro de cardápios', () => {
  it('só o gestor cadastra e vê o cadastro', async () => {
    expect((await cardapio('consultor.a', 'cardapios')).status).toBe(403)
    const r = await cardapio('consultor.a', 'cardapio_salvar', { nome: 'X' })
    expect(r.status).toBe(403)
  })

  it('cria com modelos, pacotes e preço por modelo', async () => {
    const [a, b] = modelos
    const r = await cardapio('admin.a', 'cardapio_salvar', {
      nome: 'Linha leve',
      modelos: [{ chave: a.chave, versoes: [a.versoes[0].codigo] }, { chave: b.chave }],
      pacotes: [
        { nome: 'Pacote 1', tipo_os: 2, itens: [kit(1)], preco: 400 },
        { nome: 'Checkup', tipo_os: 2, itens: [kit(2)] },
      ],
    })
    expect(r.dados.success, JSON.stringify(r.dados)).toBe(true)
    id = r.dados.cardapio.id
    const chave1 = r.dados.cardapio.pacotes[0].chave
    expect(chave1).toBeTruthy()
    const p = await cardapio('admin.a', 'cardapio_salvar', {
      id,
      precos: { [b.chave]: { [chave1]: 450 } },
    })
    expect(p.dados.cardapio.precos).toEqual({ [b.chave]: { [chave1]: 450 } })
    // Os outros campos ficaram como estavam.
    expect(p.dados.cardapio.modelos).toHaveLength(2)

    const lista = await cardapio('admin.a', 'cardapios')
    expect(lista.dados.cardapios.map((c: { nome: string }) => c.nome)).toContain('Linha leve')
  })

  it('o Catálogo mostra os pacotes do cardápio com o preço do modelo', async () => {
    const [a, b] = modelos
    const pa = await cardapio('consultor.a', 'pacotes', { modelo_chave: a.chave })
    expect(pa.dados.pacotes.map((x: any) => [x.nome, x.preco])).toEqual([
      ['Pacote 1', 400],
      ['Checkup', 0],
    ])
    expect(pa.dados.pacotes[0].cardapio.nome).toBe('Linha leve')
    const pb = await cardapio('consultor.a', 'pacotes', { modelo_chave: b.chave })
    expect(pb.dados.pacotes[0].preco).toBe(450)
    // Versão fora das escolhidas do modelo A: sem os pacotes do cardápio.
    const outra = a.versoes.find((v) => v !== a.versoes[0])
    if (outra) {
      const fora = await cardapio('consultor.a', 'pacotes', {
        modelo_chave: a.chave,
        versao_codigo: outra.codigo,
      })
      expect(fora.dados.pacotes.some((x: any) => x.cardapio)).toBe(false)
    }
    const m = await cardapio('consultor.a', 'modelos', { todos: true })
    const doA = m.dados.modelos.find((x: any) => x.chave === a.chave)
    expect(doA.cardapio.nome).toBe('Linha leve')
    expect(doA.pacotes).toBe(2)
  })

  it('o mesmo modelo não entra em dois cardápios', async () => {
    const r = await cardapio('admin.a', 'cardapio_salvar', {
      nome: 'Outro',
      modelos: [{ chave: modelos[0].chave }],
    })
    expect(r.status).toBe(400)
    expect(r.dados.mensagem).toMatch(/já está no cardápio "Linha leve"/)
  })

  it('revisões com itens da montadora por modelo (qualquer marca) chegam ao Catálogo', async () => {
    const [a, b] = modelos
    const r = await cardapio('admin.a', 'cardapio_salvar', {
      id,
      revisoes: [{ nome: 'Manutenção' }, { chave: 'r10', nome: '10.000 km ou 12 meses' }],
      fabrica: { '*': { r10: [kit(500)] }, [b.chave]: { r10: [kit(501)] } },
      pacotes: [
        { nome: 'Recomendado', tipo_os: 2, itens: [kit(1), kit(2)], cor: 'ciano', parcelas: 6 },
        { nome: 'Fábrica', tipo_os: 2, itens: [] },
      ],
    })
    expect(r.dados.success, JSON.stringify(r.dados)).toBe(true)
    expect(r.dados.cardapio.revisoes.map((x: any) => x.nome)).toEqual([
      'Manutenção',
      '10.000 km ou 12 meses',
    ])
    const pa = await cardapio('consultor.a', 'pacotes', { modelo_chave: a.chave })
    expect(pa.dados.pacotes.map((x: any) => [x.nome, x.itens.length, x.cor, x.parcelas])).toEqual([
      ['Recomendado', 2, 'ciano', 6],
      ['Fábrica', 0, '', 0],
    ])
    expect(
      pa.dados.revisoes.map((x: any) => [x.nome, x.fabrica.map((k: any) => k.codigo)]),
    ).toEqual([
      ['Manutenção', []],
      ['10.000 km ou 12 meses', [500]],
    ])
    // O modelo B tem lista própria na revisão de 10.000 km.
    const pb = await cardapio('consultor.a', 'pacotes', { modelo_chave: b.chave })
    expect(pb.dados.revisoes[1].fabrica.map((k: any) => k.codigo)).toEqual([501])
  })

  it('excluído, o modelo volta aos pacotes dele', async () => {
    expect((await cardapio('admin.a', 'cardapio_excluir', { id })).dados.success).toBe(true)
    const pa = await cardapio('consultor.a', 'pacotes', { modelo_chave: modelos[0].chave })
    expect(pa.dados.pacotes.some((x: any) => x.cardapio)).toBe(false)
  })
})
