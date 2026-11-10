/**
 * O.S. finalizada no Dealernet (todos os Tipos de O.S. encerrados): o atendimento é só
 * consulta. O servidor recusa o que alteraria o atendimento antes de gravar qualquer coisa no
 * Dealernet, mesmo para quem chama a API direto.
 */
import { beforeAll, beforeEach, describe, expect, inject, it } from 'vitest'
import { chamar, dealernet, entrar, falso } from '../apoio/cliente'

// Só consultas podem ir ao Dealernet quando a O.S. está finalizada.
const CONSULTAS = ['EMPRESAGET', 'ORDEMSERVICOCONSULTA', 'NOTAFISCALOS']

let lojaA = ''
let token = ''

/** Agendamento do Dealsys ligado a uma O.S. do Dealernet (chave). */
const agendamento = async (codigo: string, osChave: string) => {
  const r = await chamar('/api/collections/agendamentos/records', {
    token: inject('superToken'),
    corpo: {
      empresa_id: lojaA,
      codigo_externo: codigo,
      placa: 'FIN0A00',
      data_agendada: '2026-11-09 08:00:00.000Z',
      consultor_nome: 'CONSULTOR TESTE',
      status: 'atendido',
      os_dealernet: osChave,
    },
  })
  expect(r.status).toBe(200)
}

const operacoes = async () => (await falso.chamadas()).map((c) => c.operacao)

beforeAll(async () => {
  lojaA = inject('lojaA')
  token = await entrar('admin.a')
  await agendamento('9555', '557090') // O.S. 105400, tipo encerrado
  await agendamento('9556', '557076') // O.S. 105338, em andamento
})
beforeEach(async () => {
  await falso.reiniciar()
})

describe('O.S. finalizada: atendimento só para consulta', () => {
  it('recusa orçamento, autorização, envio, inclusão na O.S. e vistoria', async () => {
    const acoes: [string, Record<string, unknown>][] = [
      ['orcamento', { cliente_codigo: 100, veiculo_codigo: 1, km: 1000, servicos: [] }],
      ['orcamento_autorizar', { orcamento_codigo: 146780, decisoes: { S1: 'AUT' } }],
      ['enviar_orcamento', { orcamento_codigo: 146780, canal: 'email', email: 'a@b.c' }],
      ['orcamento_incluir_os', { orcamento_codigo: 146781 }],
      ['enviar_vistoria', { veiculo_codigo: 1, placa: 'FIN0A00' }],
    ]
    for (const [acao, dados] of acoes) {
      const r = await dealernet(token, acao, {
        empresa_id: lojaA,
        agendamento_codigo: 9555,
        ...dados,
      })
      expect(r.dados, acao).toMatchObject({ success: false, os_finalizada: true })
      expect(r.dados.mensagem, acao).toContain('O.S. 105400 está finalizada')
    }
    expect((await operacoes()).filter((o) => !CONSULTAS.includes(o))).toEqual([])
  })

  it('recusa novo pedido de assinatura da O.S. e do orçamento', async () => {
    const os = await chamar('/backend/v1/assinaturas', {
      token,
      corpo: {
        empresa_id: lojaA,
        tipo: 'os',
        modo: 'presencial',
        referencia: '557090',
        documento_html: '<p>O.S.</p>',
        signatario: { nome: 'CLIENTE' },
      },
    })
    expect(os.status).toBe(409)
    expect(os.dados.mensagem).toContain('finalizada')

    const orc = await chamar('/backend/v1/assinaturas', {
      token,
      corpo: {
        empresa_id: lojaA,
        tipo: 'orcamento',
        modo: 'presencial',
        referencia: '146780',
        agendamento_codigo: 9555,
        documento_html: '<p>Orçamento</p>',
        signatario: { nome: 'CLIENTE' },
      },
    })
    expect(orc.status).toBe(409)
  })

  it('O.S. ainda aberta segue normal', async () => {
    const r = await dealernet(token, 'enviar_vistoria', {
      empresa_id: lojaA,
      agendamento_codigo: 9556,
      veiculo_codigo: 1,
      placa: 'UDX1B20',
    })
    expect(r.dados.os_finalizada).toBeUndefined()
  })
})
