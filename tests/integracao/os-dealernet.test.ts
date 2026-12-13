/**
 * O.S. do Dealernet no Dealsys (fases 1 a 3): painel (consultas), apontamento do mecânico e
 * encerramento com nota. Tudo contra o Dealernet simulado: consultas não gravam nada, e
 * encerrar/emitir nota é só da gestão.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest'
import { chamar, entrar, falso } from '../apoio/cliente'

const GRAVACOES = [
  'OFICINAMARCACAO',
  'OFICINAENCERRA',
  'NFOFICINA',
  'ORDEMSERVICO',
  'ORCAMENTO',
  'OSFATURAR',
  'OSCANCELA',
  'OSREABRIR',
]

let lojaA = ''
const tokens: Record<string, string> = {}
const os = (quem: string, acao: string, dados: Record<string, unknown> = {}) =>
  chamar('/backend/v1/dealernet/os', {
    token: tokens[quem],
    corpo: { acao, empresa_id: lojaA, ...dados },
  })
const operacoes = async () => (await falso.chamadas()).map((c) => c.operacao)

beforeAll(async () => {
  lojaA = inject('lojaA')
  for (const u of ['admin.a', 'consultor.a', 'tecnico.a', 'consultor.b']) tokens[u] = await entrar(u)
})
beforeEach(async () => {
  await falso.reiniciar()
})

describe('painel das O.S. (consultas)', () => {
  it('lista as O.S. da loja com serviços, peças, situação e total, sem gravar nada', async () => {
    const r = await os('consultor.a', 'listar')
    expect(r.dados.success).toBe(true)
    expect(r.dados.ordens[0]).toMatchObject({
      chave: 557076,
      numero: 105338,
      placa: 'UDX1B20',
      cliente_nome: 'CAMILA DESTRO',
      total: 392.89,
      tipos: [{ sigla: 'V1', situacao: 'Em Andamento', condicao_pagamento: 5 }],
      servicos: [{ chave: 2425325, referencia: '0010C21', autorizacao: 'Autorizada', andamento: 'Aberto' }],
    })
    const consulta = (await falso.chamadas()).find((c) => c.operacao === 'ORDEMSERVICOCONSULTA')
    expect(consulta?.corpo).toContain('<deal:NroDocumento>11222333000181</deal:NroDocumento>')
    expect((await operacoes()).filter((o) => GRAVACOES.includes(o))).toEqual([])
  })

  it('busca por número ou placa sem período envia data inicial (janela de 60 dias)', async () => {
    for (const filtro of [{ numero: '105338' }, { placa: 'udx-1b20' }]) {
      await falso.reiniciar()
      const r = await os('consultor.a', 'listar', filtro)
      expect(r.dados.success, JSON.stringify(filtro)).toBe(true)
      expect(r.dados.ordens.map((o: { numero: number }) => o.numero)).toContain(105338)
      const consulta = (await falso.chamadas()).find((c) => c.operacao === 'ORDEMSERVICOCONSULTA')
      expect(consulta?.corpo).toMatch(/<deal:DataInicial>\d{4}-\d{2}-\d{2}T00:00:00/)
    }
  })

  it('período maior que 31 dias é recusado antes de consultar', async () => {
    const r = await os('consultor.a', 'listar', { de: '2026-01-01', ate: '2026-03-01' })
    expect(r.dados).toMatchObject({ success: false })
    expect(await operacoes()).not.toContain('ORDEMSERVICOCONSULTA')
  })

  it('detalhe traz as notas da O.S.', async () => {
    const r = await os('consultor.a', 'detalhe', { chave: 557076 })
    expect(r.dados.os.numero).toBe(105338)
    expect(r.dados.notas[0]).toMatchObject({ numero: '9001', serie: '1', situacao: 'Autorizada' })
  })

  it('apoio: mecânicos, motivos de parada; condições de pagamento só para a gestão', async () => {
    const consultor = await os('consultor.a', 'apoio')
    expect(consultor.dados.produtivos).toContainEqual(
      expect.objectContaining({ codigo: 77, nome: 'MECANICO TESTE' }),
    )
    expect(consultor.dados.motivos.map((m: { tipo: string }) => m.tipo)).toEqual(['FIM', 'TMP', 'PAR'])
    expect(consultor.dados.condicoes).toEqual([])
    const admin = await os('admin.a', 'apoio')
    expect(admin.dados.condicoes).toEqual([{ codigo: 5, descricao: 'A VISTA', gera_titulo: false }])
  })

  it('mecânicos: só os produtivos liberados para agendamento na loja', async () => {
    const r = await os('consultor.a', 'apoio')
    expect(r.dados.produtivos.map((p: { codigo: number }) => p.codigo)).toEqual([77])
    expect(r.dados.produtivos[0]).toMatchObject({ identificador: 'mecanico' })
    expect(r.dados.aviso).toBe('')
    const ocupacao = (await falso.chamadas()).find(
      (c) => c.operacao === 'AGENDAMENTOOCUPACAOPRODUTIVO',
    )
    // Cache de 10 min: só confere o CNPJ quando a consulta foi feita neste teste.
    if (ocupacao) expect(ocupacao.corpo).toContain('<deal:EmpresaDocumento>')
  })

  it('sem a lista da loja no Dealernet, mostra todos com aviso', async () => {
    await falso.resposta(
      'AGENDAMENTOOCUPACAOPRODUTIVO',
      '<?xml version="1.0" encoding="utf-8"?><SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/"><SOAP-ENV:Body>' +
        '<WS_FastServiceApi.AGENDAMENTOOCUPACAOPRODUTIVOResponse xmlns="DealerNet"><Sdt_fsagendamentoocupacaooutlista/>' +
        '</WS_FastServiceApi.AGENDAMENTOOCUPACAOPRODUTIVOResponse></SOAP-ENV:Body></SOAP-ENV:Envelope>',
    )
    const r = await os('admin.a', 'apoio', { forcar: true })
    expect(r.dados.produtivos.map((p: { codigo: number }) => p.codigo).sort()).toEqual([77, 88])
    expect(r.dados.aviso).toContain('todas as lojas')
  })

  it('usuário de outra loja não vê as O.S.', async () => {
    expect((await os('consultor.b', 'listar')).status).toBe(403)
  })
})

describe('apontamento do mecânico', () => {
  it('o início abre a marcação no Dealernet e, ao finalizar, vai o período completo', async () => {
    const servico = {
      os_chave: 557076,
      os_numero: 105338,
      servico_chave: 2425325,
      servico_descricao: '1A REVISAO',
      produtivo_codigo: 77,
      produtivo_nome: 'MECANICO TESTE',
      produtivo_identificador: 'mecanico',
    }
    const ini = await os('tecnico.a', 'iniciar', servico)
    expect(ini.dados.success).toBe(true)
    const aberto = ini.dados.apontamentos.find((a: { situacao: string }) => a.situacao === 'em_andamento')
    const inicio = (await falso.chamadas()).filter((c) => c.operacao === 'OFICINAMARCACAO')
    expect(inicio).toHaveLength(1)
    expect(inicio[0].corpo).toContain('<deal:OficinaMarcacao_DataInicial>')
    expect(inicio[0].corpo).not.toContain('OficinaMarcacao_DataFinal')
    expect(inicio[0].corpo).toContain('<deal:OficinaMarcacao_MotParadaCod>0</deal:OficinaMarcacao_MotParadaCod>')

    // O mesmo mecânico não pega dois serviços ao mesmo tempo.
    const outro = await os('tecnico.a', 'iniciar', { ...servico, servico_chave: 999 })
    expect(outro.dados.success).toBe(false)

    const fim = await os('tecnico.a', 'parar', {
      apontamento_id: aberto.id,
      motivo_codigo: 2,
      motivo_descricao: 'SERVIÇO FINALIZADO',
      motivo_tipo: 'FIM',
    })
    expect(fim.dados.success).toBe(true)
    expect(fim.dados.apontamentos[0]).toMatchObject({ situacao: 'enviado', motivo_tipo: 'FIM' })
    const marcacao = (await falso.chamadas()).filter((c) => c.operacao === 'OFICINAMARCACAO').at(-1)
    expect(marcacao?.corpo).toContain('<deal:OficinaMarcacao_DataFinal>')
    expect(marcacao?.corpo).toContain('<deal:OficinaServico_Codigo>2425325</deal:OficinaServico_Codigo>')
    expect(marcacao?.corpo).toContain('<deal:Usuario_Codigo>77</deal:Usuario_Codigo>')
    expect(marcacao?.corpo).toContain('<deal:OficinaMarcacao_MotParadaCod>2</deal:OficinaMarcacao_MotParadaCod>')
    expect(marcacao?.corpo).toContain('<deal:Chave>557076</deal:Chave>')
  })

  it('parar sem motivo é recusado', async () => {
    const ini = await os('tecnico.a', 'iniciar', {
      os_chave: 557076,
      servico_chave: 2425325,
      produtivo_codigo: 78,
    })
    const aberto = ini.dados.apontamentos.find((a: { situacao: string }) => a.situacao === 'em_andamento')
    const r = await os('tecnico.a', 'parar', { apontamento_id: aberto.id })
    expect(r.status).toBe(400)
    // Fecha o apontamento para não atrapalhar os outros testes.
    await os('tecnico.a', 'parar', { apontamento_id: aberto.id, motivo_codigo: 1, motivo_tipo: 'TMP' })
  })

  it('mecânico recusado pelo Dealernet não começa, e o motivo volta na hora', async () => {
    await falso.resposta(
      'OFICINAMARCACAO',
      '<?xml version="1.0" encoding="utf-8"?><SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/"><SOAP-ENV:Body>' +
        '<WS_Oficina.OFICINAMARCACAOResponse xmlns="DealerNet"><Sdt_oficina_retorno><Status>0</Status>' +
        '<Mensagem>Identificador do Produtivo FULANO não Encontrado.</Mensagem><Chave>0</Chave></Sdt_oficina_retorno>' +
        '</WS_Oficina.OFICINAMARCACAOResponse></SOAP-ENV:Body></SOAP-ENV:Envelope>',
    )
    const r = await os('tecnico.a', 'iniciar', {
      os_chave: 557076,
      servico_chave: 2425325,
      produtivo_codigo: 79,
      produtivo_nome: 'FULANO',
    })
    expect(r.dados.success).toBe(false)
    expect(r.dados.mensagem).toContain('FULANO')
    expect(r.dados.mensagem).toContain('não Encontrado')
    expect(
      r.dados.apontamentos.filter((a: { produtivo_codigo: number }) => a.produtivo_codigo === 79),
    ).toEqual([])
  })

  it('apontamento com erro pode ser descartado; os outros não', async () => {
    const ini = await os('tecnico.a', 'iniciar', {
      os_chave: 557076,
      servico_chave: 2425325,
      produtivo_codigo: 80,
    })
    const aberto = ini.dados.apontamentos.find(
      (a: { produtivo_codigo: number }) => a.produtivo_codigo === 80,
    )
    expect((await os('tecnico.a', 'descartar', { apontamento_id: aberto.id })).dados.success).toBe(
      false,
    )
    await falso.resposta(
      'OFICINAMARCACAO',
      '<?xml version="1.0" encoding="utf-8"?><SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/"><SOAP-ENV:Body>' +
        '<WS_Oficina.OFICINAMARCACAOResponse xmlns="DealerNet"><Sdt_oficina_retorno><Status>0</Status>' +
        '<Mensagem>Recusado</Mensagem><Chave>0</Chave></Sdt_oficina_retorno>' +
        '</WS_Oficina.OFICINAMARCACAOResponse></SOAP-ENV:Body></SOAP-ENV:Envelope>',
    )
    const parou = await os('tecnico.a', 'parar', {
      apontamento_id: aberto.id,
      motivo_codigo: 2,
      motivo_tipo: 'FIM',
    })
    expect(parou.dados.success).toBe(false)
    const d = await os('tecnico.a', 'descartar', { apontamento_id: aberto.id })
    expect(d.dados.success).toBe(true)
    expect(d.dados.apontamentos.some((a: { id: string }) => a.id === aberto.id)).toBe(false)
  })
})

describe('encerramento e nota (gestão)', () => {
  const dados = { os_chave: 557076, os_numero: 105338, tipo_os: 70, condicao_pagamento: 5 }

  it('consultor e técnico não encerram nem emitem nota', async () => {
    expect((await os('consultor.a', 'encerrar', dados)).status).toBe(403)
    expect((await os('tecnico.a', 'emitir_nota', dados)).status).toBe(403)
    expect((await operacoes()).filter((o) => GRAVACOES.includes(o))).toEqual([])
  })

  it('sem a assinatura da O.S. o Tipo de O.S. não é encerrado', async () => {
    const r = await os('admin.a', 'encerrar', { ...dados, os_chave: 557999 })
    expect(r.dados).toMatchObject({ success: false, assinatura_pendente: true })
    expect(r.dados.mensagem).toContain('assinada pelo cliente')
    expect(await operacoes()).not.toContain('OFICINAENCERRA')
  })

  it('encerra a O.S. assinada no Tipo de O.S. com a condição de pagamento', async () => {
    // Assinatura da O.S. já concluída (referência = chave da O.S.).
    const criada = await chamar('/api/collections/assinaturas/records', {
      token: inject('superToken'),
      corpo: {
        empresa_id: lojaA,
        tipo: 'os',
        referencia: '557076',
        token: 'teste-encerrar-assinada',
        status: 'assinado',
      },
    })
    expect(criada.status).toBe(200)
    const lista = await os('admin.a', 'detalhe', { chave: 557076 })
    expect(lista.dados.os.assinada).toBe(true)
    const r = await os('admin.a', 'encerrar', dados)
    expect(r.dados).toMatchObject({ success: true })
    const enc = (await falso.chamadas()).find((c) => c.operacao === 'OFICINAENCERRA')
    expect(enc?.corpo).toContain('<deal:Tipoos_codigo>70</deal:Tipoos_codigo>')
    expect(enc?.corpo).toContain('<deal:Condicaopagamento_codigo>5</deal:Condicaopagamento_codigo>')
  })

  it('emite a nota: valores, pendências do Dealernet e a nota gerada', async () => {
    const r = await os('admin.a', 'emitir_nota', dados)
    expect(r.dados).toMatchObject({
      success: true,
      valores: { total: 392.89, impostos: 40.1 },
      pendencias: ['Recebimento no caixa pendente.'],
    })
    expect(r.dados.notas[0]).toMatchObject({ numero: '9001' })
    // O cliente da O.S. recebe as notas de serviço e de peças (sem ele o Dealernet recusa).
    const nf = (await falso.chamadas()).find((c) => c.operacao === 'NFOFICINA')
    expect(nf?.corpo).toContain('<deal:OS_PessoaCodSrv>11618</deal:OS_PessoaCodSrv>')
    expect(nf?.corpo).toContain('<deal:OS_PessoaCodPrd>11618</deal:OS_PessoaCodPrd>')
  })

  it('recusa da nota explica o que conferir e traz o texto para o suporte', async () => {
    await falso.resposta(
      'NFOFICINA',
      '<?xml version="1.0" encoding="utf-8"?><SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/"><SOAP-ENV:Body>' +
        '<WS_Oficina.NFOFICINAResponse xmlns="DealerNet"><Sdt_nfoficina><OutPut><Erro>true</Erro>' +
        '<MSG_Retorno>Problemas na Natureza de Operação (0)</MSG_Retorno></OutPut></Sdt_nfoficina>' +
        '<Sdt_oficina_retorno><Status>0</Status><Mensagem>Problemas na Natureza de Operação (0)</Mensagem>' +
        '<Chave>0</Chave></Sdt_oficina_retorno></WS_Oficina.NFOFICINAResponse></SOAP-ENV:Body></SOAP-ENV:Envelope>',
    )
    const r = await os('admin.a', 'emitir_nota', dados)
    expect(r.dados.success).toBe(false)
    expect(r.dados.mensagem).toContain('natureza de operação do Tipo de O.S.')
    expect(r.dados.mensagem).toContain('(Dealernet: Problemas na Natureza de Operação (0))')
    expect(r.dados.suporte).toContain('Loja: Loja A (empresa 3 no Dealernet)')
    expect(r.dados.suporte).toContain('O.S.: 105338 (chave 557076)')
    expect(r.dados.suporte).toContain('Cliente: 11618')
    expect(r.dados.suporte).toContain('Operação do webservice: NFOFICINA')
    expect(r.dados.suporte).toContain('Mensagem do Dealernet: Problemas na Natureza de Operação (0)')
  })

  it('faltando o Tipo de O.S. ou a condição, nada é enviado', async () => {
    const r = await os('admin.a', 'emitir_nota', { os_chave: 557076 })
    expect(r.status).toBe(400)
    expect(await operacoes()).not.toContain('NFOFICINA')
  })
})

describe('faturar, cancelar e reabrir pelo aws_faturamento (gestão)', () => {
  const dados = { os_chave: 557076, os_numero: 105338, tipo_os: 70, condicao_pagamento: 5 }

  /** Liga ou desliga o webservice na configuração da loja A (como na tela de Integração). */
  const webservice = async (ligado: boolean) => {
    const superToken = inject('superToken')
    const cfg = await chamar(
      `/api/collections/integracoes_config/records?filter=${encodeURIComponent(`empresa_id='${lojaA}'`)}`,
      { token: superToken },
    )
    const registro = cfg.dados.items[0]
    await chamar(`/api/collections/integracoes_config/records/${registro.id}`, {
      token: superToken,
      metodo: 'PATCH',
      corpo: {
        eventos_habilitados: { ...(registro.eventos_habilitados || {}), ws_faturamento: ligado },
      },
    })
  }
  afterAll(() => webservice(false))

  it('desligado (padrão): recusa sem ir ao Dealernet e o apoio não mostra os botões', async () => {
    await webservice(false)
    for (const acao of ['faturar', 'cancelar', 'reabrir']) {
      const r = await os('admin.a', acao, dados)
      expect(r.status).toBe(403)
      expect(r.dados.mensagem).toContain('aws_faturamento')
    }
    expect((await os('admin.a', 'apoio')).dados.faturamento_ws).toBe(false)
    expect((await operacoes()).filter((o) => GRAVACOES.includes(o))).toEqual([])
  })

  it('ligado: consultor e técnico continuam sem permissão', async () => {
    await webservice(true)
    expect((await os('consultor.a', 'faturar', dados)).status).toBe(403)
    expect((await os('tecnico.a', 'cancelar', dados)).status).toBe(403)
    expect((await os('consultor.a', 'apoio')).dados.faturamento_ws).toBe(false)
    expect((await operacoes()).filter((o) => GRAVACOES.includes(o))).toEqual([])
  })

  it('ligado: fatura pelo OSFATURAR do aws_faturamento com O.S., Tipo de O.S. e condição', async () => {
    await webservice(true)
    expect((await os('admin.a', 'apoio')).dados.faturamento_ws).toBe(true)
    const r = await os('admin.a', 'faturar', dados)
    expect(r.dados).toMatchObject({ success: true, mensagem: 'O.S. faturada' })
    expect(r.dados.notas[0]).toMatchObject({ numero: '9001' })
    const fat = (await falso.chamadas()).find((c) => c.operacao === 'OSFATURAR')
    expect(fat?.caminho).toContain('/aws_faturamento.aspx')
    expect(fat?.corpo).toContain('<deal:WS_Faturamento.OSFATURAR>')
    expect(fat?.corpo).toContain('<deal:Usuario>teste</deal:Usuario>')
    expect(fat?.corpo).toContain('<deal:OS_Codigo>557076</deal:OS_Codigo>')
    expect(fat?.corpo).toContain('<deal:OSTipoOS_TipoOSCod>70</deal:OSTipoOS_TipoOSCod>')
    expect(fat?.corpo).toContain(
      '<deal:OSTipoOS_CondicaoPagamentoCod>5</deal:OSTipoOS_CondicaoPagamentoCod>',
    )
    expect(fat?.corpo).toContain('<deal:OS_PessoaCod>11618</deal:OS_PessoaCod>')
  })

  it('ligado: cancela e reabre a O.S. no Tipo de O.S.', async () => {
    await webservice(true)
    expect((await os('admin.a', 'cancelar', dados)).dados).toMatchObject({
      success: true,
      mensagem: 'O.S. cancelada',
    })
    expect((await os('admin.a', 'reabrir', dados)).dados).toMatchObject({
      success: true,
      mensagem: 'O.S. reaberta',
    })
    const chamadas = await falso.chamadas()
    for (const op of ['OSCANCELA', 'OSREABRIR']) {
      const c = chamadas.find((x) => x.operacao === op)
      expect(c?.caminho).toContain('/aws_faturamento.aspx')
      expect(c?.corpo).toContain('<deal:Chave>557076</deal:Chave>')
      expect(c?.corpo).toContain('<deal:Tipoos_codigo>70</deal:Tipoos_codigo>')
    }
  })

  it('recusa do Dealernet chega como erro, com a mensagem dele', async () => {
    await webservice(true)
    await falso.resposta(
      'OSCANCELA',
      '<?xml version="1.0" encoding="utf-8"?><SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/"><SOAP-ENV:Body>' +
        '<WS_Faturamento.OSCANCELAResponse xmlns="DealerNet"><Sdt_oficina_retorno><Status>0</Status>' +
        '<Mensagem>O.S. possui nota fiscal emitida</Mensagem><Chave>0</Chave></Sdt_oficina_retorno>' +
        '</WS_Faturamento.OSCANCELAResponse></SOAP-ENV:Body></SOAP-ENV:Envelope>',
    )
    const r = await os('admin.a', 'cancelar', dados)
    expect(r.dados).toMatchObject({ success: false })
    expect(r.dados.mensagem).toContain('nota fiscal emitida')
  })
})
