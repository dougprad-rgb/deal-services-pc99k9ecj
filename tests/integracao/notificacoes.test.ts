/**
 * Notificações: quando o cliente aprova o orçamento (principal ou complementar), quem fez o
 * orçamento é avisado. Cada usuário só vê as próprias notificações.
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, entrar } from '../apoio/cliente'

let consultor = ''
let tecnico = ''
let tecnicoId = ''

const minhas = async (token: string) =>
  (
    await chamar(
      `/api/collections/notificacoes/records?sort=-created&filter=${encodeURIComponent(
        `empresa_id='${inject('lojaA')}'`,
      )}`,
      { token },
    )
  ).dados.items as Array<Record<string, any>>

const IMAGEM = 'data:image/png;base64,' + 'A'.repeat(2400)

beforeAll(async () => {
  consultor = await entrar('consultor.a')
  tecnico = await entrar('tecnico.a')
  const eu = await chamar('/api/collections/users/auth-refresh', { token: tecnico, corpo: {} })
  tecnicoId = eu.dados.record.id
})

describe('O.S. do Dealsys aprovada na página pública', () => {
  it('avisa quem criou a O.S., com o valor aprovado; os outros não veem', async () => {
    const lojaA = inject('lojaA')
    const os = await chamar('/backend/v1/app/checklist', {
      token: consultor,
      corpo: {
        id_local: 'not-os',
        empresa_id: lojaA,
        placa: 'NOT1A23',
        marca: 'FIAT',
        modelo: 'ARGO',
        cliente_nome: 'Joana Prado Lima',
        cliente_telefone: '16990001111',
        cliente_documento: '123.456.789-09',
      },
    })
    const osId = os.dados.os_id
    const ids: string[] = []
    for (const [id, valor] of [
      ['not-s1', 100],
      ['not-s2', 50],
    ] as const) {
      const r = await chamar('/backend/v1/app/oficina', {
        token: consultor,
        corpo: {
          empresa_id: lojaA,
          os_id: osId,
          op: 'item',
          tipo: 'servico',
          id_local: id,
          descricao: id,
          valor,
          quantidade: 1,
        },
      })
      ids.push(r.dados.id)
    }
    const rec = await chamar(`/api/collections/ordens_servico/records/${osId}`, {
      token: consultor,
    })
    expect(rec.dados.criado_por).toBeTruthy()

    const antes = (await minhas(consultor)).length
    const r = await chamar(`/backend/v1/aprovacao/${osId}`, {
      corpo: { token: rec.dados.token_aprovacao, senha: '123456', aprovados: [ids[0]] },
    })
    expect(r.dados.status).toBe('parcialmente_aprovado')

    const lista = await minhas(consultor)
    expect(lista.length).toBe(antes + 1)
    expect(lista[0]).toMatchObject({
      tipo: 'orcamento_aprovado',
      titulo: 'Orçamento aprovado em parte',
      lida_em: '',
    })
    expect(lista[0].mensagem).toBe('Joana (NOT1A23) aprovou o orçamento: 1 de 2 itens, R$ 100,00.')
    expect(lista[0].dados).toMatchObject({ origem: 'dealsys', os_id: osId })

    expect((await minhas(tecnico)).some((n) => n.id === lista[0].id)).toBe(false)
    const outro = await chamar(`/api/collections/notificacoes/records/${lista[0].id}`, {
      token: await entrar('consultor.b'),
    })
    expect(outro.status).toBe(404)
  })

  it('marcar como lida: só as próprias', async () => {
    const [n] = await minhas(consultor)
    const alheia = await chamar('/backend/v1/notificacoes/lidas', {
      token: tecnico,
      corpo: { ids: [n.id] },
    })
    expect(alheia.dados.lidas).toBe(0)
    const ok = await chamar('/backend/v1/notificacoes/lidas', {
      token: consultor,
      corpo: { ids: [n.id] },
    })
    expect(ok.dados.lidas).toBe(1)
    expect((await minhas(consultor))[0].lida_em).toBeTruthy()
  })

  it('a coleção não aceita gravação direta', async () => {
    const r = await chamar('/api/collections/notificacoes/records', {
      token: consultor,
      corpo: { usuario_id: tecnicoId, empresa_id: inject('lojaA'), tipo: 'x', titulo: 'falsa' },
    })
    expect(r.status).toBeGreaterThanOrEqual(400)
  })
})

describe('orçamento do Dealernet assinado pelo cliente', () => {
  const assinar = async (referencia: string, codigo: string, autorizar: string[]) => {
    const criado = await chamar('/backend/v1/assinaturas', {
      token: consultor,
      corpo: {
        empresa_id: inject('lojaA'),
        tipo: 'orcamento',
        modo: 'remoto',
        referencia,
        agendamento_codigo: codigo,
        documento_html: '<html><body>Orçamento ' + referencia + '</body></html>',
        itens: [
          { tipo: 'S', chave: 1, referencia: 'TROCA', descricao: 'Troca de óleo', valor: 250 },
          { tipo: 'S', chave: 2, referencia: 'FILTRO', descricao: 'Filtro', valor: 80.5 },
        ],
        signatario: { nome: 'Carlos Souza', documento: '12345678909' },
      },
    })
    expect(criado.status).toBe(200)
    const r = await chamar(`/backend/v1/assinatura-publica/${criado.dados.token}/assinar`, {
      corpo: {
        senha: '123456',
        nome: 'Carlos Souza',
        documento: '12345678909',
        imagem: IMAGEM,
        aceite: true,
        decisoes: [1, 2].map((c) => ({
          tipo: 'S',
          chave: c,
          autorizado: autorizar.includes(String(c)),
        })),
      },
    })
    expect(r.dados.status).toBe('assinado')
  }

  it('complementar: avisa quem fez o orçamento (não quem pediu a assinatura)', async () => {
    const ag = await chamar('/api/collections/agendamentos/records', {
      token: inject('superToken'),
      corpo: {
        empresa_id: inject('lojaA'),
        placa: 'CMP2B34',
        data_agendada: '2026-11-18 12:00:00.000Z',
        consultor_nome: 'Consultor',
        status: 'agendado',
        codigo_externo: '777001',
        orcamento_dealernet: '9001',
        orcamentos: [
          { codigo: '9001', complementar: false, criado_por: tecnicoId },
          { codigo: '9002', complementar: true, criado_por: tecnicoId },
        ],
      },
    })
    expect(ag.status, JSON.stringify(ag.dados)).toBe(200)
    const antesConsultor = (await minhas(consultor)).length

    await assinar('9002', '777001', ['1', '2'])

    const [n] = await minhas(tecnico)
    expect(n).toMatchObject({ titulo: 'Orçamento complementar aprovado' })
    expect(n.mensagem).toBe('Carlos (CMP2B34) aprovou o orçamento complementar 9002: R$ 330,50.')
    expect(n.dados).toMatchObject({
      origem: 'dealernet',
      orcamento: '9002',
      complementar: true,
      agendamento_codigo: '777001',
      dia: '2026-11-18',
    })
    expect((await minhas(consultor)).length).toBe(antesConsultor)
  })

  it('orçamento antigo, sem autor gravado: avisa quem pediu a assinatura', async () => {
    await assinar('9100', '', ['1'])
    const [n] = await minhas(consultor)
    expect(n.titulo).toBe('Orçamento aprovado em parte')
    expect(n.mensagem).toBe('Carlos aprovou o orçamento 9100: 1 de 2 itens, R$ 250,00.')
  })
})
