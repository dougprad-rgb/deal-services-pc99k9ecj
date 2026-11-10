/**
 * lib/fastservice.js — O.S. do Dealernet pelo aws_fastserviceapi (consultas) e pelo aws_oficina
 * (apontamento, encerramento e nota). Usado por hooks/dealernet_os.pb.js.
 *
 * Identificação: "chave" é o código interno da O.S. (o que o aws_oficina usa) e "numero" é o
 * número que a loja vê; cada serviço tem a própria chave (a do apontamento).
 */
const wf = require(`${__hooks}/lib/dealernet.js`)

/** CNPJ da loja (EMPRESAGET, 1 dia em memória). → { documento, erro } */
function documentoDaLoja(cfg) {
  const emp = wf.chamar(
    cfg,
    'EMPRESAGET',
    wf.credenciais(cfg) +
      wf.campos([
        ['Empresain', cfg.empresaWf],
        ['Empresadocumentoin', ''],
      ]),
  )
  const no = emp.ok ? wf.achar(emp.raiz, 'Empresa_DocIdentificador') : null
  const documento = no ? no.texto.trim() : ''
  return {
    documento: documento,
    erro: documento
      ? ''
      : emp.erro || 'Loja não encontrada no Dealernet (confira o "Código no DMS").',
  }
}

const data = (v) => {
  const t = String(v || '').trim()
  return t && t.indexOf('0001') !== 0 ? t : ''
}

/** O.S. do FastService (SDT_FSOrdemServicoOut) no formato das telas. */
function montarOS(o) {
  const tipos = wf.filhos(wf.filho(o, 'TipoOS'), 'TipoOSItem').map((t) => ({
    tipo: wf.num(t, 'TipoOS'),
    sigla: wf.txt(t, 'TipoOSSigla').trim(),
    classificacao: wf.txt(t, 'TipoOSClassificacao').trim(),
    consultor: wf.txt(t, 'Consultor').trim(),
    situacao: wf.txt(t, 'StatusAndamento').trim(),
    encerrada_em: data(wf.txt(t, 'DataEncerramento')),
    condicao_pagamento: wf.num(t, 'CondicaoPagamento'),
  }))
  let total = 0
  const servicos = wf.filhos(wf.filho(o, 'Servicos'), 'Servico').map((s) => {
    const pecas = wf.filhos(wf.filho(s, 'Produtos'), 'Produto').map((p) => ({
      chave: wf.num(p, 'Chave'),
      referencia: wf.txt(p, 'ProdutoReferencia').trim(),
      descricao: wf.txt(p, 'Descricao').trim(),
      quantidade: wf.num(p, 'Quantidade'),
      valor: wf.num(p, 'ValorUnitario'),
      desconto: wf.num(p, 'Desconto'),
      autorizacao: wf.txt(p, 'StatusAutorizacao').trim(),
    }))
    const sv = {
      chave: wf.num(s, 'Chave'),
      tipo_sigla: wf.txt(s, 'TipoOSSigla').trim(),
      referencia: wf.txt(s, 'TMOReferencia').trim(),
      descricao: wf.txt(s, 'Descricao').trim(),
      tempo: wf.num(s, 'Tempo'),
      quantidade: wf.num(s, 'Quantidade') || 1,
      valor: wf.num(s, 'ValorUnitario'),
      desconto: wf.num(s, 'Desconto'),
      produtivo_documento: wf.txt(s, 'ProdutivoDocumento').trim(),
      autorizacao: wf.txt(s, 'StatusAutorizacao').trim(),
      andamento: wf.txt(s, 'StatusAndamento').trim(),
      execucao: wf.txt(s, 'StatusExecucao').trim(),
      cobrar: wf.txt(s, 'Cobrar') === 'true',
      pecas: pecas,
      marcacoes: wf.filhos(wf.filho(s, 'Marcacoes'), 'Marcacao').map((m) => ({
        chave: wf.num(m, 'Chave'),
        produtivo_documento: wf.txt(m, 'UsuarioDocumentoProdutivo').trim(),
        inicio: data(wf.txt(m, 'DataInicial')),
        fim: data(wf.txt(m, 'DataFinal')),
        motivo: wf.num(m, 'MotivoParada'),
        observacao: wf.txt(m, 'Observacao').trim(),
      })),
    }
    if (sv.cobrar && sv.autorizacao !== 'Não Autorizada') {
      total += sv.valor * sv.quantidade - sv.desconto
      pecas.forEach((p) => (total += p.valor * p.quantidade - p.desconto))
    }
    return sv
  })
  return {
    chave: wf.num(o, 'Chave'),
    numero: wf.num(o, 'NumeroOS'),
    data: data(wf.txt(o, 'Data')),
    prometida: data(wf.txt(o, 'DataPrometida')),
    placa: wf.txt(o, 'VeiculoPlaca').trim(),
    chassi: wf.txt(o, 'VeiculoChassi').trim(),
    modelo: wf.txt(o, 'ModeloVeiculo').trim(),
    km: wf.num(o, 'VeiculoKM'),
    cliente_nome: wf.txt(o, 'ClienteNome').trim(),
    cliente_documento: wf.txt(o, 'ClienteDocumento').trim(),
    observacao: wf.txt(o, 'Observacao').trim(),
    tipos: tipos,
    servicos: servicos,
    total: Math.round(total * 100) / 100,
  }
}

/**
 * O.S. da loja pelo ORDEMSERVICOCONSULTA. filtro: { numero?, placa?, de?, ate? } (datas
 * AAAA-MM-DD). → { ok, erro, lista }
 */
function consultarOS(cfg, documento, filtro) {
  const res = wf.chamar(
    cfg,
    'ORDEMSERVICOCONSULTA',
    wf.credenciais(cfg) +
      wf.campos([
        [
          'Sdt_fsordemservicoconsultain',
          {
            xml: wf.campos([
              ['Chave', parseInt(filtro.chave, 10) || 0],
              ['NumeroOS', parseInt(filtro.numero, 10) || 0],
              ['VeiculoPlaca', filtro.placa || ''],
              ['DataInicial', filtro.de ? filtro.de + 'T00:00:00' : null],
              ['DataFinal', filtro.ate ? filtro.ate + 'T23:59:59' : null],
              ['Status', ''],
              ['TipoOSClassificacao', ''],
              [
                'Documentos',
                {
                  xml: wf.campos([
                    ['DocumentosItem', { xml: wf.campos([['NroDocumento', documento]]) }],
                  ]),
                },
              ],
            ]),
          },
        ],
      ]),
    'fastservice',
  )
  if (!res.ok) return { ok: false, erro: res.erro, lista: [] }
  const itens = wf.filhos(wf.achar(res.raiz, 'Sdt_fsordemservicooutlista'), 'SDT_FSOrdemServicoOut')
  const lista = itens.filter((o) => wf.num(o, 'NumeroOS')).map(montarOS)
  // Sem resultado o Dealernet devolve um item vazio só com a mensagem.
  const mensagem = itens.length ? wf.txt(itens[0], 'Mensagem').trim() : ''
  return { ok: true, erro: lista.length ? '' : mensagem, lista: lista }
}

/** Notas da O.S. (NOTAFISCALOS). → { ok, erro, notas } */
function notasDaOS(cfg, documento, os) {
  const res = wf.chamar(
    cfg,
    'NOTAFISCALOS',
    wf.credenciais(cfg) +
      wf.campos([
        [
          'Sdt_fsnotafiscalosin',
          {
            xml: wf.campos([
              ['EmpresaDocumento', documento],
              ['NumeroOS', parseInt(os.numero, 10) || 0],
              ['CodigoOS', parseInt(os.chave, 10) || 0],
              ['DataIni', null],
              ['DataFim', null],
            ]),
          },
        ],
      ]),
    'fastservice',
  )
  if (!res.ok) return { ok: false, erro: res.erro, notas: [] }
  const notas = []
  let mensagem = ''
  const porOS = wf
    .filhos(wf.achar(res.raiz, 'Sdt_fsnotafiscalosout'), 'SDT_FSNotaFiscalOSOut')
    .map((item) => wf.filho(item, 'OS'))
  porOS.forEach((o) =>
    wf.filhos(wf.filho(o, 'TipoOS'), 'TipoOSItem').forEach((t) => {
      if (!mensagem) mensagem = wf.txt(t, 'Mensagem').trim()
      wf.filhos(wf.filho(t, 'NotaFiscal'), 'Item').forEach((n) =>
        notas.push({
          tipo_os: wf.txt(t, 'TipoOS').trim(),
          movimento: wf.txt(n, 'Movimento').trim(),
          natureza: wf.txt(n, 'Natureza').trim(),
          numero: wf.txt(n, 'NumeroNF').trim(),
          serie: wf.txt(n, 'SerieNF').trim(),
          emitida_em: data(wf.txt(n, 'DataEmissao')),
          valor_servico: wf.num(n, 'ValorServico'),
          valor_produto: wf.num(n, 'ValorProduto'),
          valor_desconto: wf.num(n, 'ValorDesconto'),
          situacao: wf.txt(n, 'StatusNF').trim(),
        }),
      )
    }),
  )
  return { ok: true, erro: notas.length ? '' : mensagem, notas: notas }
}

/** Mecânicos (perfil PRD do Dealernet), 1 dia em memória. → { ok, erro, lista } */
function produtivos(cfg) {
  const res = wf.chamar(
    cfg,
    'USUARIOS',
    wf.credenciais(cfg) +
      wf.campos([['Sdt_fsusuariosin', { xml: wf.campos([['PerfilAcesso_Tipo', 'PRD']]) }]]),
    'fastservice',
  )
  if (!res.ok) return { ok: false, erro: res.erro, lista: [] }
  const lista = wf
    .filhos(wf.achar(res.raiz, 'Sdt_fsusuariosout'), 'SDT_FSUsuariosOut')
    .filter((u) => wf.num(u, 'Usuario_Codigo'))
    .map((u) => ({
      codigo: wf.num(u, 'Usuario_Codigo'),
      nome: wf.txt(u, 'Usuario_Nome').trim(),
      identificador: wf.txt(u, 'Usuario_Identificador').trim(),
      documento: wf.txt(u, 'Usuario_DocIdentificador').trim(),
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome))
  return { ok: true, erro: '', lista: lista }
}

/** Motivos de parada: FIM (finalizar), TMP (temporária) e PAR (parada). */
function motivosParada(cfg) {
  const lista = []
  let erro = ''
  ;['FIM', 'TMP', 'PAR'].forEach((tipo) => {
    const res = wf.chamar(
      cfg,
      'MOTIVOPARADA',
      wf.credenciais(cfg) +
        wf.campos([
          [
            'Sdt_fsmotivoparadain',
            {
              xml: wf.campos([
                ['Codigo', 0],
                ['Descricao', ''],
                ['Tipo', tipo],
              ]),
            },
          ],
        ]),
      'fastservice',
    )
    if (!res.ok) {
      erro = res.erro
      return
    }
    wf.filhos(wf.achar(res.raiz, 'Sdt_fsmotivoparadaout'), 'SDT_FSMotivoParadaOut')
      .filter((m) => wf.num(m, 'Codigo') && wf.txt(m, 'Ativo') !== 'false')
      .forEach((m) =>
        lista.push({
          codigo: wf.num(m, 'Codigo'),
          descricao: wf.txt(m, 'Descricao').trim(),
          tipo: tipo,
        }),
      )
  })
  return { ok: !erro || lista.length > 0, erro: erro, lista: lista }
}

/** Condições de pagamento da loja (e se geram título). */
function condicoesPagamento(cfg, documento) {
  const res = wf.chamar(
    cfg,
    'CONDICAOPAGAMENTO',
    wf.credenciais(cfg) +
      wf.campos([
        [
          'Sdt_fscondicaopagamentoin',
          {
            xml: wf.campos([
              ['CondicaoPagamento_Descricao', ''],
              ['EmpresaDocumento', documento],
            ]),
          },
        ],
      ]),
    'fastservice',
  )
  if (!res.ok) return { ok: false, erro: res.erro, lista: [] }
  const lista = wf
    .filhos(wf.achar(res.raiz, 'Sdt_fscondicaopagamentoout'), 'SDT_FSCondicaoPagamentoOut')
    .filter((c) => wf.num(c, 'CondicaoPagamento_Codigo'))
    .map((c) => ({
      codigo: wf.num(c, 'CondicaoPagamento_Codigo'),
      descricao: wf.txt(c, 'CondicaoPagamento_Descricao').trim(),
      gera_titulo: wf.txt(c, 'CondicaoPagamento_GeraTitulo') === 'true',
    }))
  return { ok: true, erro: '', lista: lista }
}

/** Cabeçalho Sdt_oficina que identifica a O.S. no aws_oficina (pela chave). */
function sdtDaOS(cfg, chave) {
  return {
    xml:
      wf.credenciais(cfg) +
      wf.campos([
        ['Chave', parseInt(chave, 10) || 0],
        ['Empresa', cfg.empresaWf],
        ['OficinaTipo', 'OS'],
      ]),
  }
}

/** Data e hora no formato do Dealernet (horário de Brasília, sem fuso). */
function dataHora(iso) {
  const d = new Date(iso)
  const br = new Date(d.getTime() - 3 * 3600 * 1000)
  return br.toISOString().slice(0, 19)
}

/**
 * Apontamento de um serviço (OFICINAMARCACAO): o período completo do mecânico, com o motivo
 * da parada (FIM para finalizar). → { ok, erro, retorno }
 */
function apontar(cfg, a) {
  const res = wf.chamar(
    cfg,
    'OFICINAMARCACAO',
    wf.campos([
      ['Sdt_oficina', sdtDaOS(cfg, a.os_chave)],
      [
        'Sdt_oficinamarcacao',
        {
          xml: wf.campos([
            ['OficinaServico_Codigo', parseInt(a.servico_chave, 10) || 0],
            ['OficinaMarcacao_DataInicial', dataHora(a.inicio)],
            ['OficinaMarcacao_DataFinal', dataHora(a.fim)],
            ['OficinaMarcacao_MotParadaCod', parseInt(a.motivo, 10) || 0],
            ['Usuario_Codigo', parseInt(a.produtivo_codigo, 10) || 0],
            ['Usuario_Identificador', a.produtivo_identificador || ''],
            ['HistoricoCodigo', ''],
            ['IsValidar', 'true'],
          ]),
        },
      ],
    ]),
  )
  return resultado(res)
}

/** Encerramento da O.S. num Tipo de O.S. (OFICINAENCERRA). */
function encerrar(cfg, os_chave, tipoOs, condicao) {
  const res = wf.chamar(
    cfg,
    'OFICINAENCERRA',
    wf.campos([
      ['Sdt_oficina', sdtDaOS(cfg, os_chave)],
      ['Tipoos_codigo', parseInt(tipoOs, 10) || 0],
      ['Condicaopagamento_codigo', parseInt(condicao, 10) || 0],
    ]),
  )
  return resultado(res)
}

/**
 * Nota fiscal da O.S. (NFOFICINA). Só o essencial (O.S., Tipo de O.S. e condição de
 * pagamento): o restante (natureza de operação, documento, município) fica com o padrão do
 * Tipo de O.S. no Dealernet. Devolve os valores, as pendências e as notas que ele gerar.
 */
function emitirNota(cfg, os_chave, tipoOs, condicao) {
  const os = parseInt(os_chave, 10) || 0
  const tipo = parseInt(tipoOs, 10) || 0
  const cond = parseInt(condicao, 10) || 0
  const res = wf.chamar(
    cfg,
    'NFOFICINA',
    wf.campos([
      ['Sdt_oficina', sdtDaOS(cfg, os)],
      [
        'Sdt_nfoficina',
        {
          xml: wf.campos([
            [
              'InPut',
              {
                xml: wf.campos([
                  ['OS_Codigo', os],
                  ['OSTipoOS_TipoOSCod', tipo],
                  ['OSTipoOS_CondicaoPagamentoCod', cond],
                  ['AgenteCobrador_Codigo', 0],
                  ['OSTipoOS_CondicaoPagamentoCodSeg', 0],
                  ['AgenteCobrador_CodigoS', 0],
                  ['NotaFiscal_PessoaRegraFiscalCod', 0],
                  [
                    'SDT_NFAux',
                    {
                      xml: wf.campos([
                        ['NotaFiscal_CondicaoPagamentoCod', cond],
                        ['NotaFiscal_CondicaoPagamentoCodServico', cond],
                        ['TipoOS_Codigo', tipo],
                      ]),
                    },
                  ],
                  [
                    'SDT_NFOSTipo',
                    {
                      xml: wf.campos([
                        ['OS_Codigo', os],
                        [
                          'TipoOS',
                          {
                            xml: wf.campos([
                              [
                                'TipoOSItem',
                                {
                                  xml: wf.campos([
                                    ['OSTipoOS_TipoOSCod', tipo],
                                    ['Ativo', 'true'],
                                  ]),
                                },
                              ],
                            ]),
                          },
                        ],
                      ]),
                    },
                  ],
                  ['Pgmname', 'DEALSYS'],
                ]),
              },
            ],
          ]),
        },
      ],
    ]),
  )
  const r = resultado(res)
  const out = res.ok ? wf.achar(res.raiz, 'OutPut') : null
  if (out) {
    const v = wf.filho(out, 'Valores')
    r.valores = v
      ? {
          impostos: wf.num(v, 'NotaFiscal_ValorTotalImpostos'),
          total_notas: wf.num(v, 'NotaFiscal_ValorTotalNotas'),
          cliente: wf.num(v, 'Cliente_Valor'),
          seguradora: wf.num(v, 'Seguradora_Valor'),
          total: wf.num(v, 'TotalGeral'),
        }
      : null
    r.pendencias = []
    if (wf.txt(out, 'IsDescontoPendente') === 'true')
      r.pendencias.push('Desconto pendente de aprovação.')
    if (wf.txt(out, 'isAutorizacaoFinanceiraPendente') === 'true')
      r.pendencias.push('Autorização financeira pendente.')
    if (wf.txt(out, 'isPendenteRecebimentoCaixa') === 'true')
      r.pendencias.push('Recebimento no caixa pendente.')
    const erroNf = wf.txt(out, 'Erro').trim()
    const msg = wf.txt(out, 'MSG_Retorno').trim()
    if (erroNf && erroNf !== 'false') r.erro = r.erro || msg || erroNf
    if (msg && !r.mensagem) r.mensagem = msg
    r.ok = r.ok && !(erroNf && erroNf !== 'false')
  }
  return r
}

/**
 * Faturamento da O.S. pelo aws_faturamento (OSFATURAR): o mesmo pacote que a tela de
 * faturamento do Dealernet monta. Vai só o essencial (O.S., Tipo de O.S. e condição de
 * pagamento); regra fiscal, natureza de operação, documentos e parcelas ficam com o padrão
 * do Tipo de O.S. no Dealernet.
 */
function faturar(cfg, os_chave, tipoOs, condicao) {
  const res = wf.chamar(
    cfg,
    'OSFATURAR',
    wf.credenciais(cfg) +
      wf.campos([
        [
          'Sdt_nfosload',
          {
            xml: wf.campos([
              ['OS_Codigo', parseInt(os_chave, 10) || 0],
              ['OSTipoOS_TipoOSCod', parseInt(tipoOs, 10) || 0],
              ['OSTipoOS_CondicaoPagamentoCod', parseInt(condicao, 10) || 0],
              ['AgenteCobrador_Codigo', 0],
            ]),
          },
        ],
      ]),
    'faturamento',
  )
  return resultado(res)
}

/**
 * Cancelamento (OSCANCELA) ou reabertura (OSREABRIR) da O.S. num Tipo de O.S., pelo
 * aws_faturamento. Mesma entrada do encerramento.
 */
function situacaoPeloFaturamento(cfg, operacao, os_chave, tipoOs, condicao) {
  const res = wf.chamar(
    cfg,
    operacao,
    wf.campos([
      ['Sdt_oficina', sdtDaOS(cfg, os_chave)],
      ['Tipoos_codigo', parseInt(tipoOs, 10) || 0],
      ['Condicaopagamento_codigo', parseInt(condicao, 10) || 0],
    ]),
    'faturamento',
  )
  return resultado(res)
}

function cancelar(cfg, os_chave, tipoOs, condicao) {
  return situacaoPeloFaturamento(cfg, 'OSCANCELA', os_chave, tipoOs, condicao)
}

function reabrir(cfg, os_chave, tipoOs, condicao) {
  return situacaoPeloFaturamento(cfg, 'OSREABRIR', os_chave, tipoOs, condicao)
}

/** Retorno padrão do aws_oficina e do aws_faturamento (Sdt_oficina_retorno: Status 1 = ok). */
function resultado(res) {
  if (!res.ok) return { ok: false, erro: res.erro, mensagem: '' }
  const ret = wf.retorno(res.raiz)
  const ok = ret.status === '1'
  return {
    ok: ok,
    erro: ok ? '' : ret.mensagem || 'O Dealernet recusou a operação.',
    mensagem: ret.mensagem,
  }
}

module.exports = {
  documentoDaLoja: documentoDaLoja,
  montarOS: montarOS,
  consultarOS: consultarOS,
  notasDaOS: notasDaOS,
  produtivos: produtivos,
  motivosParada: motivosParada,
  condicoesPagamento: condicoesPagamento,
  apontar: apontar,
  encerrar: encerrar,
  emitirNota: emitirNota,
  faturar: faturar,
  cancelar: cancelar,
  reabrir: reabrir,
  dataHora: dataHora,
}
