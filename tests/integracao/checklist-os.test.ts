/**
 * Checklist de entrada no Dealernet e na assinatura da O.S.:
 *  - a vistoria (walkaround) gravada na O.S. é reconhecida mesmo quando o Dealernet devolve o
 *    número zerado (o servidor relê pela VISTORIAGET) e o reenvio atualiza a mesma vistoria;
 *  - a assinatura da O.S. leva junto o checklist do agendamento (avarias e itens), no
 *    documento assinado e na página de assinatura.
 */
import { beforeAll, beforeEach, describe, expect, inject, it } from 'vitest'
import { chamar, dealernet, entrar, falso } from '../apoio/cliente'

let consultor = ''
const CODIGO = 779001
const OS = 557999

const vistoriaXml = (operacao: string, codigo: number) =>
  '<?xml version="1.0" encoding="utf-8"?><SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/">' +
  `<SOAP-ENV:Body><WS_Oficina.${operacao}Response xmlns="DealerNet">` +
  `<Sdt_vistoria><Vistoria_Codigo>${codigo}</Vistoria_Codigo><Vistoria_Chave>${OS}</Vistoria_Chave>` +
  '<Vistoria_Origem>OS</Vistoria_Origem></Sdt_vistoria>' +
  '<Sdt_oficina_retorno><Status>1</Status><Mensagem></Mensagem><Chave>0</Chave></Sdt_oficina_retorno>' +
  `</WS_Oficina.${operacao}Response></SOAP-ENV:Body></SOAP-ENV:Envelope>`

beforeAll(async () => {
  consultor = await entrar('consultor.a')
  const lojaA = inject('lojaA')
  const ag = await chamar('/api/collections/agendamentos/records', {
    token: inject('superToken'),
    corpo: {
      empresa_id: lojaA,
      placa: 'CKL1O23',
      data_agendada: '2026-11-18 12:00:00.000Z',
      consultor_nome: 'Consultor',
      status: 'agendado',
      codigo_externo: String(CODIGO),
      os_dealernet: String(OS),
    },
  })
  expect(ag.status, JSON.stringify(ag.dados)).toBe(200)
  const opcoes = [
    { codigo: 'S', rotulo: 'SIM (S)', avaria: false },
    { codigo: 'A', rotulo: 'AVARIADO (A)', avaria: true },
  ]
  const ck = await chamar('/backend/v1/app/checklist', {
    token: consultor,
    corpo: {
      id_local: 'ckl-os-1',
      empresa_id: lojaA,
      agendamento_id: ag.dados.id,
      placa: 'CKL1O23',
      cliente_nome: 'Cliente Checklist',
      cliente_telefone: '16990003333',
      itens_checklist: [
        {
          categoria: 'Externas',
          grupo: 'CARROCERIA',
          item: 'CAPÔ',
          codigo_dealernet: 720,
          grupo_codigo: 2,
          opcoes,
          status: 'avaria',
          resposta: 'A',
          descricao: 'Risco na lateral',
          fotos: [],
          marcacoes: [],
        },
        {
          categoria: 'Internas',
          grupo: 'INTERNO',
          item: 'Bancos',
          codigo_dealernet: 721,
          grupo_codigo: 1,
          opcoes,
          status: 'ok',
          resposta: 'S',
          fotos: [],
          marcacoes: [],
        },
      ],
    },
  })
  expect(ck.dados.success).toBe(true)
})

beforeEach(async () => {
  await falso.reiniciar()
})

describe('vistoria do checklist na O.S. do Dealernet', () => {
  it('número zerado na resposta: relê pela VISTORIAGET e registra a vistoria', async () => {
    await falso.resposta('VISTORIA', vistoriaXml('VISTORIA', 0))
    await falso.resposta('VISTORIAGET', vistoriaXml('VISTORIAGET', 7172))
    const r = await dealernet(consultor, 'enviar_vistoria', {
      empresa_id: inject('lojaA'),
      agendamento_codigo: CODIGO,
    })
    expect(r.dados).toMatchObject({ success: true, vistoria: 7172 })
    expect(r.dados.mensagem).toMatch(/Vistoria 7172 gravada no Dealernet com 2 itens/)
    // O reenvio atualiza a vistoria que já existe na O.S. (não cria outra).
    const envio = (await falso.chamadas()).find((c) => c.operacao === 'VISTORIA')
    expect(envio?.corpo).toMatch(/<deal:Vistoria_Codigo>7172</)
    expect(envio?.corpo).toMatch(/<deal:ItemAvaliaUsadoResposta_Avaliacao>A</)
  })

  it('o Dealernet não tem a vistoria: continua como falha, com a mensagem', async () => {
    await falso.resposta('VISTORIA', vistoriaXml('VISTORIA', 0))
    await falso.resposta('VISTORIAGET', vistoriaXml('VISTORIAGET', 0))
    const r = await dealernet(consultor, 'enviar_vistoria', {
      empresa_id: inject('lojaA'),
      agendamento_codigo: CODIGO,
    })
    expect(r.dados.success).toBe(false)
  })
})

describe('assinatura da O.S. com o checklist de entrada', () => {
  it('o documento assinado e a página trazem as avarias e os itens do checklist', async () => {
    const r = await chamar('/backend/v1/assinaturas', {
      token: consultor,
      corpo: {
        empresa_id: inject('lojaA'),
        tipo: 'os',
        modo: 'presencial',
        referencia: String(OS),
        agendamento_codigo: CODIGO,
        documento_html: '<html><body><h1>O.S. 557999</h1></body></html>',
        itens: [],
        signatario: { nome: 'Cliente Checklist' },
      },
    })
    expect(r.status, JSON.stringify(r.dados)).toBe(200)
    const pub = await chamar(`/backend/v1/assinatura-publica/${r.dados.token}`, {
      token: consultor,
    })
    expect(pub.status).toBe(200)
    expect(pub.dados.documento_html).toContain('<h1>O.S. 557999</h1>')
    expect(pub.dados.documento_html).toContain('data-checklist')
    expect(pub.dados.documento_html).toContain('Risco na lateral')
    expect(pub.dados.checklist.avarias).toEqual([
      expect.objectContaining({
        item: 'CAPÔ',
        resposta: 'AVARIADO (A)',
        descricao: 'Risco na lateral',
      }),
    ])
    expect(pub.dados.checklist.grupos.map((g: { nome: string }) => g.nome)).toEqual([
      'CARROCERIA',
      'INTERNO',
    ])
  })

  it('O.S. sem agendamento (sem checklist): documento como veio', async () => {
    const r = await chamar('/backend/v1/assinaturas', {
      token: consultor,
      corpo: {
        empresa_id: inject('lojaA'),
        tipo: 'os',
        modo: 'presencial',
        referencia: '557998',
        documento_html: '<html><body><h1>Outra</h1></body></html>',
        itens: [],
        signatario: { nome: 'Cliente Checklist' },
      },
    })
    const pub = await chamar(`/backend/v1/assinatura-publica/${r.dados.token}`, {
      token: consultor,
    })
    expect(pub.dados.documento_html).not.toContain('data-checklist')
    expect(pub.dados.checklist).toBeNull()
  })
})
