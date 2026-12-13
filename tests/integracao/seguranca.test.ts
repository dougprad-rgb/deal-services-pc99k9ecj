/**
 * Isolamento entre lojas e perfis: um usuário só vê e grava dados das lojas em que tem
 * acesso, e cada perfil só faz o que a tabela de permissões (lib/acesso.js) libera.
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, dealernet, entrar } from '../apoio/cliente'

let lojaA = ''
let lojaB = ''
let osDaLojaA = ''

beforeAll(async () => {
  lojaA = inject('lojaA')
  lojaB = inject('lojaB')
  const token = await entrar('consultor.a')
  const r = await chamar('/backend/v1/app/checklist', {
    token,
    corpo: {
      id_local: 'seg-os-a',
      empresa_id: lojaA,
      placa: 'SEG1A23',
      cliente_nome: 'Cliente Sigiloso',
      cliente_telefone: '16999990000',
      itens_checklist: [],
      fotos_veiculo: [],
    },
  })
  expect(r.status).toBe(200)
  osDaLojaA = r.dados.os_id

  // Uma foto e um serviço na O.S., para as listas abertas terem o que (não) mostrar.
  const foto = new FormData()
  foto.append('ordem_id', osDaLojaA)
  foto.append('empresa_id', lojaA)
  foto.append('tipo', 'foto')
  foto.append('legenda', 'Para-choque')
  foto.append('file', new Blob([Buffer.from('/9j/4AAQSkZJRgABAQ==', 'base64')], { type: 'image/jpeg' }), 'f.jpg')
  const m = await fetch(`${inject('pbUrl')}/api/collections/midias/records`, {
    method: 'POST',
    headers: { Authorization: inject('superToken') },
    body: foto,
  })
  expect(m.status).toBe(200)
  await chamar('/backend/v1/app/oficina', {
    token,
    corpo: { empresa_id: lojaA, os_id: osDaLojaA, op: 'item', tipo: 'servico', id_local: 'seg-it', descricao: 'Revisão', valor: 10, quantidade: 1 },
  })
  await chamar('/backend/v1/app/oficina', {
    token,
    corpo: { empresa_id: lojaA, os_id: osDaLojaA, op: 'item', tipo: 'peca', id_local: 'seg-pc', descricao: 'Filtro', valor: 10, quantidade: 1 },
  })
})

describe('O.S. de uma loja não aparece para outra', () => {
  it('usuário da loja B não lista as O.S. da loja A', async () => {
    const token = await entrar('consultor.b')
    const r = await chamar('/api/collections/ordens_servico/records?perPage=200', { token })
    expect(r.status).toBe(200)
    expect(r.dados.items.map((o: { id: string }) => o.id)).not.toContain(osDaLojaA)
  })

  it('usuário da loja B não abre a O.S. da loja A pelo id', async () => {
    const token = await entrar('consultor.b')
    const r = await chamar(`/api/collections/ordens_servico/records/${osDaLojaA}`, { token })
    expect(r.status).toBe(404)
  })

  it('sem login, "?token=qualquer" não lista as O.S. de todas as lojas', async () => {
    const r = await chamar('/api/collections/ordens_servico/records?perPage=200&token=x')
    const ids = (r.dados.items || []).map((o: { id: string }) => o.id)
    expect(ids).not.toContain(osDaLojaA)
  })

  it('sem login, "?public=1" não abre a O.S. pelo id', async () => {
    const r = await chamar(`/api/collections/ordens_servico/records/${osDaLojaA}?public=1`)
    expect(r.status).toBe(404)
  })

  it('sem login, "?public=1" não expõe o cliente (nome e telefone)', async () => {
    const super_ = inject('superToken')
    const os = await chamar(`/api/collections/ordens_servico/records/${osDaLojaA}`, { token: super_ })
    const r = await chamar(`/api/collections/clientes/records/${os.dados.cliente_id}?public=1`)
    expect(r.status).toBe(404)
  })
})

describe('sem login, nada de outras lojas por "?public=1"', () => {
  it.each(['servicos_os', 'pecas_os', 'midias'])('%s não lista itens sem login', async (colecao) => {
    const r = await chamar(`/api/collections/${colecao}/records?perPage=1&public=1`)
    expect(r.dados.totalItems ?? 0).toBe(0)
  })

  it('a lista aberta de O.S. não entrega o token que permite alterar a O.S. sem login', async () => {
    const lista = await chamar('/api/collections/ordens_servico/records?perPage=200&token=x')
    const os = (lista.dados.items || []).find((o: { id: string }) => o.id === osDaLojaA)
    const alterar = await chamar(`/api/collections/ordens_servico/records/${osDaLojaA}`, {
      metodo: 'PATCH',
      corpo: { status: 'aprovado', valor_aprovado: 1, token: os?.token_aprovacao ?? 'sem-token' },
    })
    expect(alterar.status).not.toBe(200)
  })
})

describe('rotas do servidor conferem a loja', () => {
  it('checklist do app para outra loja é recusado (403)', async () => {
    const token = await entrar('consultor.b')
    const r = await chamar('/backend/v1/app/checklist', {
      token,
      corpo: { id_local: 'seg-intruso', empresa_id: lojaA, placa: 'X', cliente_nome: 'X', cliente_telefone: '1' },
    })
    expect(r.status).toBe(403)
  })

  it('id_local de outra loja não devolve a O.S. dela', async () => {
    const token = await entrar('consultor.b')
    const r = await chamar('/backend/v1/app/checklist', {
      token,
      corpo: {
        id_local: 'seg-os-a',
        empresa_id: lojaB,
        placa: 'SEG9B99',
        cliente_nome: 'Outro',
        cliente_telefone: '16988887777',
      },
    })
    expect(r.dados.os_id).not.toBe(osDaLojaA)
  })

  it('Dealernet da loja A recusado para usuário da loja B (403)', async () => {
    const token = await entrar('consultor.b')
    const r = await dealernet(token, 'agendamentos', { empresa_id: lojaA, data: '2026-10-28' })
    expect(r.status).toBe(403)
  })

  it('sem login a rota do Dealernet não responde dados', async () => {
    const r = await chamar('/backend/v1/dealernet/atendimento', {
      corpo: { acao: 'agendamentos', empresa_id: lojaA },
    })
    expect(r.status).toBeGreaterThanOrEqual(400)
  })
})

describe('perfis', () => {
  it('técnico não envia orçamento ao cliente (só atendimento)', async () => {
    const token = await entrar('tecnico.a')
    const r = await dealernet(token, 'enviar_orcamento', {
      empresa_id: lojaA,
      agendamento_codigo: 9001,
      orcamento_codigo: '1',
      cliente_codigo: 100,
      canal: 'whatsapp',
    })
    expect(r.status).toBe(403)
  })

  it('técnico não abre O.S. no Dealernet', async () => {
    const token = await entrar('tecnico.a')
    const r = await dealernet(token, 'abrir_os', { empresa_id: lojaA, agendamento_codigo: 9001 })
    expect(r.status).toBe(403)
  })

  it('consultor não lê a configuração da integração (usuário e senha do Dealernet)', async () => {
    const token = await entrar('consultor.a')
    const r = await chamar('/api/collections/integracoes_config/records', { token })
    expect(r.dados.items ?? []).toHaveLength(0)
  })

  it('administrador da loja A não vira administrador da loja B', async () => {
    const token = await entrar('admin.a')
    const r = await chamar(`/backend/v1/empresas/${lojaB}/usuarios`, { token })
    expect(r.status).toBe(403)
  })
})

describe('PDF do orçamento: link de uso único', () => {
  it('sem chave não abre', async () => {
    const r = await chamar(`/backend/v1/orcamento/${osDaLojaA}/pdf`)
    expect(r.status).toBe(403)
  })

  it('pedir o link exige login da loja', async () => {
    expect((await chamar(`/backend/v1/orcamento/${osDaLojaA}/pdf-link`, { metodo: 'POST' })).status).toBe(401)
    const outra = await chamar(`/backend/v1/orcamento/${osDaLojaA}/pdf-link`, {
      metodo: 'POST',
      token: await entrar('consultor.b'),
    })
    expect(outra.status).toBe(403)
  })

  it('o link abre uma vez só', async () => {
    const { dados } = await chamar(`/backend/v1/orcamento/${osDaLojaA}/pdf-link`, {
      metodo: 'POST',
      token: await entrar('consultor.a'),
    })
    const primeira = await chamar(dados.url)
    expect(primeira.status).toBe(200)
    expect(primeira.dados.texto).toContain('Cliente Sigiloso')
    expect((await chamar(dados.url)).status).toBe(403)
  })
})

describe('webhook do Dealernet', () => {
  it('chave errada é recusada e não grava nada no banco', async () => {
    const sup = inject('superToken')
    // Só os registros desta chamada: os outros arquivos de teste gravam logs em paralelo.
    const filtro = encodeURIComponent("direcao = 'recebimento' && entidade = 'lixo'")
    const contar = async () =>
      (await chamar(`/api/collections/integracoes_logs/records?perPage=1&filter=${filtro}`, { token: sup })).dados
        .totalItems
    const antes = await contar()
    const r = await chamar('/backend/v1/integracao/receber', {
      corpo: { empresa_id: inject('lojaA'), entidade: 'lixo', dados: { x: 'y'.repeat(1000) } },
    })
    const depois = await contar()
    expect(r.status).toBeGreaterThanOrEqual(401)
    expect(depois).toBe(antes)
  })
})
