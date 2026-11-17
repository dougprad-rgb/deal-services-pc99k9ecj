/**
 * Cardápio por modelo (POST /backend/v1/cardapio): modelos da marca da loja vindos do
 * Dealernet (MODELOVEICULO, só consulta), cadastro mais recente primeiro, e pacotes e fotos
 * mantidos pelo gestor. Nada vai ao Wikimedia Commons nestes testes.
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, entrar, falso } from '../apoio/cliente'

let lojaA = ''
const tokens: Record<string, string> = {}

const cardapio = (usuario: string, acao: string, dados: Record<string, unknown> = {}) =>
  chamar('/backend/v1/cardapio', {
    token: tokens[usuario],
    corpo: { acao, empresa_id: lojaA, ...dados },
  })

type Modelo = { chave: string; nome: string; versoes: { codigo: number }[]; pacotes: number }

beforeAll(async () => {
  lojaA = inject('lojaA')
  for (const u of ['admin.a', 'consultor.a', 'consultor.b']) tokens[u] = await entrar(u)
  await falso.reiniciar()
})

describe('modelos do cardápio', () => {
  it('traz só a marca da loja, agrupada, com o cadastro mais recente primeiro', async () => {
    const r = await cardapio('consultor.a', 'modelos')
    expect(r.dados.success).toBe(true)
    expect(r.dados.marca).toBe('CHEVROLET')
    const modelos = r.dados.modelos as Modelo[]
    expect(modelos.map((m) => m.nome)).toEqual(['Chevrolet Tracker', 'Chevrolet Onix'])
    // O Onix tem 60 versões: a varredura abriu o prefixo que voltou cheio (50).
    expect(modelos[1].versoes).toHaveLength(60)
    // As duas famílias do Tracker (uma "Cadastro Automático") viram um modelo só.
    expect(modelos[0].versoes.map((v) => v.codigo)).toEqual([9801, 9800])

    const chamadas = (await falso.chamadas()).map((c: { operacao: string }) => c.operacao)
    expect(chamadas.filter((o: string) => o !== 'MODELOVEICULO')).toEqual([])
    // Varredura econômica: salta o começo comum ("ONIX ") em vez de ir letra a letra.
    expect(chamadas.length).toBeLessThan(30)
  })

  it('depois da primeira vez, a lista vem do Dealsys (sem ir ao Dealernet)', async () => {
    await falso.reiniciar()
    const r = await cardapio('consultor.a', 'modelos')
    expect(r.dados.modelos).toHaveLength(2)
    expect(await falso.chamadas()).toEqual([])
  })

  it('só modelos dos últimos 2 anos (corte em código), com a opção de ver todos', async () => {
    const superToken = inject('superToken')
    const loja = (corpo: Record<string, unknown>) =>
      chamar(`/api/collections/empresas/records/${lojaA}`, {
        token: superToken,
        metodo: 'PATCH',
        corpo,
      })
    expect((await loja({ cardapio_codigo_inicial: 9500 })).status).toBe(200)
    const r = await cardapio('consultor.a', 'modelos')
    expect(r.dados).toMatchObject({ corte: 9500, antigos: 1 })
    expect((r.dados.modelos as Modelo[]).map((m) => m.nome)).toEqual(['Chevrolet Tracker'])
    const todos = await cardapio('consultor.a', 'modelos', { todos: true })
    expect((todos.dados.modelos as Modelo[]).map((m) => m.nome)).toEqual([
      'Chevrolet Tracker',
      'Chevrolet Onix',
    ])
    await loja({ cardapio_codigo_inicial: 0 })
  })

  it('outra loja não acessa', async () => {
    expect((await cardapio('consultor.b', 'modelos')).status).toBe(403)
  })
})

describe('gestão do cardápio', () => {
  it('pacote: só o gestor salva e exclui; todos consultam', async () => {
    const pacote = {
      modelo_chave: 'n:ONIX',
      nome: 'Essencial',
      ordem: 1,
      tipo_os: 70,
      itens: [{ codigo: 501, descricao: 'REVISAO 10.000 KM', valor: 320 }],
    }
    expect((await cardapio('consultor.a', 'pacote_salvar', pacote)).status).toBe(403)
    expect((await cardapio('admin.a', 'pacote_salvar', { ...pacote, nome: '' })).status).toBe(400)
    expect((await cardapio('admin.a', 'pacote_salvar', { ...pacote, itens: [] })).status).toBe(400)

    const salvo = await cardapio('admin.a', 'pacote_salvar', pacote)
    expect(salvo.dados.success).toBe(true)
    const lista = await cardapio('consultor.a', 'pacotes', { modelo_chave: 'n:ONIX' })
    expect(lista.dados.pacotes).toMatchObject([
      { nome: 'Essencial', tipo_os: 70, itens: [{ codigo: 501, valor: 320 }] },
    ])
    const modelos = (await cardapio('consultor.a', 'modelos')).dados.modelos as Modelo[]
    expect(modelos.find((m) => m.chave === 'n:ONIX')?.pacotes).toBe(1)

    const id = salvo.dados.pacote.id
    expect((await cardapio('consultor.a', 'pacote_excluir', { id })).status).toBe(403)
    expect((await cardapio('admin.a', 'pacote_excluir', { id })).dados.success).toBe(true)
  })

  it('foto: só do Wikimedia Commons; "sem foto" também vale', async () => {
    const fora = await cardapio('admin.a', 'foto_definir', {
      modelo_chave: 'n:ONIX',
      foto: { url: 'https://exemplo.com/onix.jpg', pagina: 'https://exemplo.com/onix' },
    })
    expect(fora.status).toBe(400)

    const ok = await cardapio('admin.a', 'foto_definir', {
      modelo_chave: 'n:ONIX',
      foto: {
        url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/x/onix.jpg',
        pagina: 'https://commons.wikimedia.org/wiki/File:Onix.jpg',
        autor: '<b>Fulano</b>',
        licenca: 'CC BY-SA 4.0',
      },
    })
    expect(ok.dados.modelo).toMatchObject({
      foto_situacao: 'confirmada',
      foto: { autor: 'Fulano' },
    })

    const sem = await cardapio('admin.a', 'foto_definir', {
      modelo_chave: 'n:ONIX',
      sem_foto: true,
    })
    expect(sem.dados.modelo).toMatchObject({ foto_situacao: 'sem_foto', foto: null })
  })

  it('modelo oculto some para o consultor e fica para o gestor', async () => {
    await cardapio('admin.a', 'modelo_salvar', { modelo_chave: 'n:TRACKER', oculto: true })
    const doConsultor = (await cardapio('consultor.a', 'modelos')).dados.modelos as Modelo[]
    const doGestor = (await cardapio('admin.a', 'modelos')).dados.modelos as Modelo[]
    expect(doConsultor.map((m) => m.chave)).toEqual(['n:ONIX'])
    expect(doGestor.map((m) => m.chave)).toEqual(['n:TRACKER', 'n:ONIX'])
    await cardapio('admin.a', 'modelo_salvar', { modelo_chave: 'n:TRACKER', oculto: false })
  })

  it('nome editado pelo gestor fica na próxima atualização do Dealernet', async () => {
    await cardapio('admin.a', 'modelo_salvar', {
      modelo_chave: 'n:ONIX',
      nome: 'Chevrolet Onix Plus',
    })
    const r = await cardapio('admin.a', 'modelos', { atualizar: true })
    const onix = (r.dados.modelos as Modelo[]).find((m) => m.chave === 'n:ONIX')
    expect(onix?.nome).toBe('Chevrolet Onix Plus')
    expect(onix?.versoes).toHaveLength(60)
  })
})
