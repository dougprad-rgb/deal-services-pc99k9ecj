/**
 * Integração com o Dealernet (simulado): leitura da agenda e do cliente, conferência do
 * celular antes do WhatsApp/SMS e garantia de que consultas não disparam gravações.
 */
import { beforeAll, beforeEach, describe, expect, inject, it } from 'vitest'
import { dealernet, entrar, falso } from '../apoio/cliente'

const GRAVACOES = ['ORCAMENTO', 'ORDEMSERVICO', 'VISTORIA', 'OFICINAEMAIL', 'OFICINASMS', 'AGENDAMENTO']

let lojaA = ''
let token = ''

beforeAll(async () => {
  lojaA = inject('lojaA')
  token = await entrar('consultor.a')
})
beforeEach(async () => {
  await falso.reiniciar()
})

describe('agenda do dia', () => {
  it('traz confirmados e agendados, sem os cancelados, com nome do cliente e consultor', async () => {
    const r = await dealernet(token, 'agendamentos', { empresa_id: lojaA, data: '2026-10-28' })
    expect(r.dados.success).toBe(true)
    expect(r.dados.total_no_dia).toBe(3)
    const lista = r.dados.agendamentos as { codigo: number; status: string; cliente_nome: string; consultor_nome: string }[]
    expect(lista.map((a) => a.codigo)).toEqual([9001, 9002])
    expect(lista[0]).toMatchObject({ cliente_nome: 'CLIENTE CELULAR OK', consultor_nome: 'CONSULTOR TESTE' })
  })

  it('serviços do agendamento com Tipo de O.S. e peças (FastService)', async () => {
    const r = await dealernet(token, 'agendamentos', { empresa_id: lojaA, data: '2026-10-28' })
    const a = (r.dados.agendamentos as { codigo: number; tmos: Record<string, unknown>[] }[])[0]
    expect(a.codigo).toBe(9001)
    expect(a.tmos).toEqual([
      expect.objectContaining({
        referencia: 'REV10',
        tipo_os: 70,
        tipo_os_sigla: 'V1',
        tempo: 1.5,
        pecas: [
          {
            codigo: 608465,
            referencia: '52141158',
            descricao: 'RADIADOR OLEO C',
            quantidade: 2,
            valor: 4219.86,
          },
        ],
      }),
    ])
    // Uma consulta só para o dia inteiro.
    const chamadas = (await falso.chamadas()).filter((c) => c.operacao === 'AGENDAMENTOCONSULTA')
    expect(chamadas).toHaveLength(1)
  })

  it('FastService fora do ar: a agenda vem com os serviços do aws_oficina', async () => {
    await falso.resposta('AGENDAMENTOCONSULTA', 'isto não é xml')
    const r = await dealernet(token, 'agendamentos', { empresa_id: lojaA, data: '2026-10-28' })
    expect(r.dados.success).toBe(true)
    const a = (r.dados.agendamentos as { tmos: Record<string, unknown>[] }[])[0]
    expect(a.tmos).toEqual([expect.objectContaining({ referencia: 'REV10' })])
    expect(a.tmos[0].pecas).toBeUndefined()
  })

  it('agenda completa (app): traz também o que mudou de situação, como o cancelado', async () => {
    const r = await dealernet(token, 'agendamentos', {
      empresa_id: lojaA,
      data: '2026-10-28',
      incluir_todos: true,
    })
    const lista = r.dados.agendamentos as { codigo: number; status: string }[]
    expect(lista.map((a) => [a.codigo, a.status])).toEqual([
      [9001, 'CON'],
      [9002, 'AGE'],
      [9003, 'CAN'],
    ])
  })

  it('consultar a agenda não grava nada no Dealernet', async () => {
    await dealernet(token, 'agendamentos', { empresa_id: lojaA, data: '2026-10-28' })
    const ops = (await falso.chamadas()).map((c) => c.operacao)
    expect(ops.filter((o) => GRAVACOES.includes(o))).toEqual([])
  })

  it('a empresa enviada ao Dealernet é o "Código no DMS" da loja', async () => {
    await dealernet(token, 'agendamentos', { empresa_id: lojaA, data: '2026-10-28' })
    const [agenda] = await falso.chamadas()
    expect(agenda.corpo).toContain('<deal:Empresa>3</deal:Empresa>')
  })

  it('Dealernet fora do ar vira mensagem, não erro 500', async () => {
    await falso.resposta('AGENDAMENTOCONSULTAR', '<html><title>Erro</title>')
    const r = await dealernet(token, 'agendamentos', { empresa_id: lojaA, data: '2026-10-29' })
    expect(r.status).toBe(200)
  })
})

describe('celular do cliente para WhatsApp/SMS', () => {
  it('celular válido no cadastro: situação ok, com 55 e DDD', async () => {
    const r = await dealernet(token, 'telefone_cliente', { empresa_id: lojaA, cliente_codigo: 100 })
    expect(r.dados).toMatchObject({ success: true, situacao: 'ok', telefone: '5516991012787' })
  })

  it('celular antigo (8 dígitos) ganha o 9', async () => {
    const r = await dealernet(token, 'telefone_cliente', { empresa_id: lojaA, cliente_codigo: 200 })
    expect(r.dados).toMatchObject({ situacao: 'ok', telefone: '5534999887766' })
  })

  it('sem celular no cadastro: telefone desatualizado', async () => {
    const r = await dealernet(token, 'telefone_cliente', { empresa_id: lojaA, cliente_codigo: 300 })
    expect(r.dados.situacao).not.toBe('ok')
    expect(r.dados.mensagem).toMatch(/desatualizado/i)
  })

  it('confere o cadastro atual a cada envio (sem a cópia em memória)', async () => {
    await dealernet(token, 'telefone_cliente', { empresa_id: lojaA, cliente_codigo: 100 })
    await dealernet(token, 'telefone_cliente', { empresa_id: lojaA, cliente_codigo: 100 })
    const leituras = (await falso.chamadas()).filter((c) => c.operacao === 'GETDADOSCLIENTE')
    expect(leituras).toHaveLength(2)
  })

  it('envio por WhatsApp com celular inválido é recusado antes de enviar', async () => {
    const r = await dealernet(token, 'enviar_orcamento', {
      empresa_id: lojaA,
      agendamento_codigo: 9001,
      orcamento_codigo: '555',
      cliente_codigo: 100,
      canal: 'whatsapp',
      telefone: '(16) 1234',
    })
    expect(r.dados).toMatchObject({ success: false })
    expect(r.dados.mensagem).toMatch(/inválido/i)
  })

  it('cliente sem celular e nenhum número digitado: pede o número, não envia', async () => {
    const r = await dealernet(token, 'enviar_orcamento', {
      empresa_id: lojaA,
      agendamento_codigo: 9003,
      orcamento_codigo: '556',
      cliente_codigo: 300,
      canal: 'sms',
    })
    expect(r.dados).toMatchObject({ success: false, telefone_desatualizado: true })
    const ops = (await falso.chamadas()).map((c) => c.operacao)
    expect(ops).not.toContain('OFICINASMS')
  })
})

describe('tipos de O.S. da loja (Dealernet)', () => {
  it('lista só os ativos da loja, pelo nome, com os de Cliente primeiro', async () => {
    const r = await dealernet(token, 'tipos_os', { empresa_id: lojaA })
    expect(r.dados.success).toBe(true)
    expect(r.dados.tipos.map((t: { codigo: number }) => t.codigo)).toEqual([2, 5, 16])
    expect(r.dados.tipos[0]).toEqual({ codigo: 2, descricao: 'AC - ACESSORIOS CLIENTE', classificacao: 'Cliente' })
  })

  it('a loja é procurada pelo "Código no DMS" e a consulta não grava nada', async () => {
    // forcar: sem a cópia de 1 dia em memória (a consulta anterior já guardou).
    await dealernet(token, 'tipos_os', { empresa_id: lojaA, forcar: true })
    const chamadas = await falso.chamadas()
    const empresa = chamadas.find((c) => c.operacao === 'EMPRESAGET')
    expect(empresa?.corpo).toContain('<deal:Empresain>3</deal:Empresain>')
    expect(chamadas.map((c) => c.operacao).filter((o) => GRAVACOES.includes(o))).toEqual([])
  })
})

it('tipos de O.S. ficam 1 dia em memória: a segunda consulta não vai ao Dealernet', async () => {
  await falso.reiniciar()
  await dealernet(token, 'tipos_os', { empresa_id: lojaA })
  expect((await falso.chamadas()).filter((c) => c.operacao === 'TIPOOS')).toHaveLength(0)
})

describe('TMO, peças e kits pelo FastService', () => {
  const ctx = () => ({ empresa_id: lojaA, tipo_os: 2, cliente_codigo: 100, veiculo_codigo: 1000 })
  const operacoes = async () => (await falso.chamadas()).map((c) => c.operacao)

  it('preço do TMO: tempo x valor da hora, todos numa chamada, sem o aws_oficina', async () => {
    const r = await dealernet(token, 'precos', {
      ...ctx(),
      forcar: true,
      tmos: [{ referencia: 'REV10' }, { referencia: 'ALIN01' }],
      pecas: [],
    })
    expect(r.dados.servicos).toMatchObject([
      { referencia: 'REV10', codigo: 501, tempo: 1.5, valor_hora: 200, valor: 300, encontrado: true },
      { referencia: 'ALIN01', tempo: 0.5, valor: 100 },
    ])
    const ops = await operacoes()
    expect(ops.filter((o) => o === 'TMO')).toHaveLength(1)
    expect(ops).not.toContain('TMOVALOR')
    expect(ops).not.toContain('TMOCONSULTA')
    // A placa do veículo vai junto (o FastService filtra pela marca dele).
    const tmo = (await falso.chamadas()).find((c) => c.operacao === 'TMO')
    expect(tmo?.corpo).toContain('<deal:Veiculo_PlacaChassi>ABC1D10</deal:Veiculo_PlacaChassi>')
    expect(tmo?.corpo).toContain('<deal:TipoOS_Sigla>AC</deal:TipoOS_Sigla>')
  })

  it('TMO fora do FastService volta ao aws_oficina (TMOCONSULTA)', async () => {
    await dealernet(token, 'precos', { ...ctx(), forcar: true, tmos: [{ referencia: 'XYZ9' }], pecas: [] })
    expect(await operacoes()).toContain('TMOCONSULTA')
  })

  it('peça só com a referência ganha preço do "Tipo de preço" do Tipo de O.S. e estoque', async () => {
    const cliente = await dealernet(token, 'precos', {
      ...ctx(),
      forcar: true,
      tmos: [],
      pecas: [{ referencia: 'FO-100' }],
    })
    expect(cliente.dados.pecas[0]).toMatchObject({ codigo: 700, valor: 50, estoque: 7, encontrado: true })
    const garantia = await dealernet(token, 'precos', {
      ...ctx(),
      tipo_os: 5,
      forcar: true,
      tmos: [],
      pecas: [{ referencia: 'FO-100' }],
    })
    expect(garantia.dados.pecas[0].valor).toBe(40.12)
    const departamento = await dealernet(token, 'precos', {
      ...ctx(),
      tipo_os: 16,
      forcar: true,
      tmos: [],
      pecas: [{ referencia: 'FO-100' }],
    })
    expect(departamento.dados.pecas[0].valor).toBe(30)
  })

  it('Tipo de O.S. não associado à marca: a peça mostra a recusa do Dealernet', async () => {
    await falso.resposta(
      'PRODUTOVALOR',
      '<SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/"><SOAP-ENV:Body>' +
        '<WS_Oficina.PRODUTOVALORResponse xmlns="DealerNet"><Valorpreco>0</Valorpreco><Sdt_oficina_retorno><Status>0</Status>' +
        '<Mensagem>Tipo de OS não Associado à Marca da Empresa Informada</Mensagem></Sdt_oficina_retorno>' +
        '</WS_Oficina.PRODUTOVALORResponse></SOAP-ENV:Body></SOAP-ENV:Envelope>',
    )
    const r = await dealernet(token, 'precos', { ...ctx(), forcar: true, tmos: [], pecas: [{ referencia: 'FO-100' }] })
    expect(r.dados.pecas[0]).toMatchObject({ valor: 0, encontrado: false })
    expect(r.dados.pecas[0].erro).toMatch(/não Associado/)
  })

  it('kit sem preço fechado declarado, mas com soma diferente: a diferença vai para o serviço', async () => {
    const r = await dealernet(token, 'kit', { ...ctx(), kit_codigo: 246 })
    expect(r.dados).toMatchObject({ success: true, fonte: 'fastservice', incluivel: true })
    expect(r.dados.kit).toMatchObject({ codigo: 246, valor: 85, valor_somado: 85, preco_fechado: true })
    expect(r.dados.kit.tmos[0]).toMatchObject({ referencia: 'MU511S', valor: 76.1 })
    expect(r.dados.kit.tmos[0].pecas[0]).toMatchObject({ referencia: 'MU511', quantidade: 1, valor: 8.9 })
    const preco = await dealernet(token, 'kits_precos', { ...ctx(), codigos: [246] })
    expect(preco.dados.precos).toEqual({ 246: 85 })
  })

  it('kits da loja (ERP): todos de uma vez, com serviços e preço, em ordem alfabética', async () => {
    const r = await dealernet(token, 'kits_loja', { ...ctx() })
    expect(r.dados).toMatchObject({ success: true, limitado: false })
    expect(r.dados.kits.map((k: { codigo: number }) => k.codigo)).toEqual([301, 300])
    expect(r.dados.kits[1]).toMatchObject({
      descricao: 'REVISAO 10.000 KM ONIX',
      valor: 300,
      grupo: 'REVISÃO',
      tmos: [{ referencia: 'REV10', tempo: 1.5, valor: 300 }],
    })
    const kit = (await falso.chamadas()).find((c) => c.operacao === 'KIT')
    expect(kit?.corpo).toContain('<deal:Kit_Descricao>%%%%</deal:Kit_Descricao>')
    expect(kit?.corpo).toContain('<deal:TipoOS_Sigla>AC</deal:TipoOS_Sigla>')
  })

  it('kits da loja com termo: só os que o contêm', async () => {
    const r = await dealernet(token, 'kits_loja', { ...ctx(), termo: 'LIMPEZA' })
    expect(r.dados.kits.map((k: { codigo: number }) => k.codigo)).toEqual([301])
  })

  it('kits da loja com termo curto: pede ao menos 4 letras, sem consultar o Dealernet', async () => {
    const r = await dealernet(token, 'kits_loja', { ...ctx(), termo: 'kit' })
    expect(r.dados).toMatchObject({ success: false, kits: [] })
    expect(r.dados.mensagem).toMatch(/4 letras/)
    expect((await falso.chamadas()).map((c) => c.operacao)).not.toContain('KIT')
  })

  it('busca de TMO e de peça pelo FastService', async () => {
    const tmos = await dealernet(token, 'buscar_tmo', { empresa_id: lojaA, termo: 'revisao' })
    expect(tmos.dados).toMatchObject({ fonte: 'fastservice', tmos: [{ codigo: 501, referencia: 'REV10' }] })
    const pecas = await dealernet(token, 'buscar_peca', { empresa_id: lojaA, termo: 'filtro' })
    expect(pecas.dados).toMatchObject({ fonte: 'fastservice', pecas: [{ codigo: 700, estoque: 7 }] })
  })

  it('consultas de TMO, peça e kit não gravam nada no Dealernet', async () => {
    await dealernet(token, 'precos', {
      ...ctx(),
      forcar: true,
      tmos: [{ referencia: 'REV10' }],
      pecas: [{ referencia: 'FO-100' }],
    })
    await dealernet(token, 'kit', { ...ctx(), kit_codigo: 246 })
    expect((await operacoes()).filter((o) => GRAVACOES.includes(o))).toEqual([])
  })
})

describe('envio do orçamento ao cliente sai pelo sistema, não pelo Dealernet', () => {
  it('e-mail: não chama o OFICINAEMAIL (sem SMTP, avisa para configurar)', async () => {
    const r = await dealernet(token, 'enviar_orcamento', {
      empresa_id: lojaA,
      agendamento_codigo: 9001,
      orcamento_codigo: '555',
      cliente_codigo: 100,
      canal: 'email',
      email: 'cliente100@teste.dev',
      html: '<p>Prévia do orçamento</p>',
    })
    expect(r.dados.success).toBe(false)
    expect(r.dados.mensagem).toMatch(/e-mail da empresa não está configurado/i)
    expect((await falso.chamadas()).map((c) => c.operacao)).not.toContain('OFICINAEMAIL')
  })

  it('SMS: não chama o OFICINASMS (sem provedor, avisa para configurar)', async () => {
    const r = await dealernet(token, 'enviar_orcamento', {
      empresa_id: lojaA,
      agendamento_codigo: 9001,
      orcamento_codigo: '555',
      cliente_codigo: 100,
      canal: 'sms',
    })
    expect(r.dados.success).toBe(false)
    expect(r.dados.mensagem).toMatch(/SMS da empresa não está configurado/i)
    const ops = (await falso.chamadas()).map((c) => c.operacao)
    expect(ops).not.toContain('OFICINASMS')
    // O celular continua conferido no cadastro atual do Dealernet (só leitura).
    expect(ops).toContain('GETDADOSCLIENTE')
  })
})
