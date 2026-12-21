/**
 * assinaturas.pb.js
 *
 * Assinatura digital de documentos do atendimento: orçamento e ordem de serviço.
 * modo 'remoto': link enviado ao cliente; 'presencial': assinado no tablet/celular da loja
 * (a página é a mesma; o consultor a abre no aparelho e entrega ao cliente).
 *
 *   POST /backend/v1/assinaturas                      (equipe) cria o pedido e devolve o token
 *   POST /backend/v1/assinaturas/cancelar             (equipe) cancela um pedido pendente
 *   GET  /backend/v1/assinatura-publica/{token}       (cliente) documento a assinar
 *   POST /backend/v1/assinatura-publica/{token}/assinar   (cliente) assina
 *   POST /backend/v1/assinatura-publica/{token}/recusar   (cliente) recusa
 *
 * Senha do link (lib/senha_link.js): 6 primeiros dígitos do CPF/CNPJ do signatário ou, sem
 * documento, 4 últimos do celular. A equipe logada (assinatura presencial) não precisa dela.
 *
 * Provedor 'interno' = assinatura eletrônica simples (Lei 14.063/2020, art. 4º, I): o
 * documento apresentado é guardado com o hash SHA-256; a assinatura guarda nome, CPF/CNPJ,
 * a imagem desenhada, o texto do aceite, data/hora, IP e navegador. O pedido aceita outros
 * provedores (campo provedor / provedor_id) para quando houver integração com um deles.
 */

routerAdd(
  'POST',
  '/backend/v1/assinaturas',
  (e) => {
    const body = e.requestInfo().body || {}
    const empresaId = String(body.empresa_id || '')
    const tipo = body.tipo === 'os' ? 'os' : 'orcamento'
    const modo = body.modo === 'presencial' ? 'presencial' : 'remoto'
    const referencia = String(body.referencia || '').trim()
    let html = String(body.documento_html || '')
    let conteudoHash = ''
    const acesso = require(`${__hooks}/lib/acesso.js`)
    if (!acesso.temAcesso(e.auth, empresaId)) {
      return e.json(403, { mensagem: 'Você não tem acesso a esta empresa.' })
    }
    if (!acesso.pode(e.auth, empresaId, 'atendimento')) return acesso.semPermissao(e, 'atendimento')
    const semLic = require(`${__hooks}/lib/licenca.js`).exigirLicenca(e, empresaId)
    if (semLic) return semLic

    // Assinatura da O.S.: o checklist de entrada do agendamento vai junto (as condições do
    // veículo na chegada, com as avarias), montado aqui do checklist gravado.
    let checklistOsId = ''
    if (tipo === 'os' && body.agendamento_codigo && html) {
      try {
        const ag = $app.findFirstRecordByFilter(
          'agendamentos',
          'empresa_id = {:empresa} && codigo_externo = {:codigo}',
          { empresa: empresaId, codigo: String(body.agendamento_codigo) },
        )
        const ck = $app.findRecordsByFilter(
          'ordens_servico',
          'agendamento_id = {:ag}',
          '-created',
          1,
          0,
          { ag: ag.id },
        )[0]
        const itensCk = ck ? JSON.parse(ck.getString('itens_checklist') || '[]') || [] : []
        if (itensCk.length) {
          const doc = require(`${__hooks}/lib/checklist_documento.js`)
          html = doc.juntar(html, itensCk)
          conteudoHash = doc.hash(ck)
          checklistOsId = ck.id
        }
      } catch (_) {}
    }
    if (!empresaId || !referencia || !html) {
      return e.json(400, { mensagem: 'Empresa, documento e conteúdo são obrigatórios.' })
    }
    if (html.length > 1900000) return e.json(400, { mensagem: 'Documento grande demais.' })

    // O.S. finalizada no Dealernet: o atendimento é só consulta, sem novo pedido de assinatura.
    // Na assinatura da O.S. a referência é a chave dela; na do orçamento, vem do agendamento.
    let chaveOs = tipo === 'os' ? parseInt(referencia, 10) || 0 : 0
    if (!chaveOs && body.agendamento_codigo) {
      try {
        chaveOs =
          parseInt(
            $app
              .findFirstRecordByFilter(
                'agendamentos',
                'empresa_id = {:empresa} && codigo_externo = {:codigo}',
                { empresa: empresaId, codigo: String(body.agendamento_codigo) },
              )
              .getString('os_dealernet'),
            10,
          ) || 0
      } catch (_) {}
    }
    if (chaveOs) {
      let cfg = null
      try {
        cfg = require(`${__hooks}/lib/dealernet.js`).carregarConfig(empresaId)
      } catch (_) {}
      const fim = cfg ? require(`${__hooks}/lib/fastservice.js`).osFinalizada(cfg, chaveOs) : null
      if (fim && fim.finalizada) return e.json(409, { mensagem: fim.mensagem })
    }

    // Um pedido pendente por documento: o novo substitui o anterior.
    try {
      const antigos = $app.findRecordsByFilter(
        'assinaturas',
        "empresa_id = {:empresa} && tipo = {:tipo} && referencia = {:ref} && status = 'pendente'",
        '',
        50,
        0,
        { empresa: empresaId, tipo: tipo, ref: referencia },
      )
      for (const a of antigos) {
        a.set('status', 'cancelado')
        $app.save(a)
      }
    } catch (_) {}

    // Presencial: o link só precisa valer enquanto o cliente está na loja.
    const dias =
      modo === 'presencial' ? 1 : Math.max(1, Math.min(60, parseInt(body.validade_dias, 10) || 7))
    const signatario = body.signatario || {}
    const senhaLink = require(`${__hooks}/lib/senha_link.js`)
    const esperada = senhaLink.senhaEsperada(signatario.documento, signatario.telefone)
    if (modo === 'remoto' && !esperada) {
      return e.json(400, {
        mensagem:
          'Para enviar o link, o cliente precisa ter CPF/CNPJ ou celular no cadastro (eles formam a senha do link).',
      })
    }
    const rec = new Record($app.findCollectionByNameOrId('assinaturas'))
    rec.set('empresa_id', empresaId)
    rec.set('tipo', tipo)
    rec.set('modo', modo)
    rec.set('referencia', referencia)
    rec.set('agendamento_codigo', String(body.agendamento_codigo || ''))
    rec.set('token', $security.randomString(40))
    rec.set('status', 'pendente')
    rec.set('provedor', 'interno')
    rec.set('documento_html', html)
    rec.set('documento_hash', $security.sha256(html))
    if (conteudoHash) rec.set('conteudo_hash', conteudoHash)
    if (checklistOsId) rec.set('checklist_os_id', checklistOsId)
    rec.set('itens', Array.isArray(body.itens) ? body.itens : [])
    rec.set('signatario_nome', String(signatario.nome || '').slice(0, 200))
    rec.set('signatario_documento', String(signatario.documento || '').replace(/\D/g, ''))
    rec.set('signatario_email', String(signatario.email || '').slice(0, 200))
    rec.set('signatario_telefone', String(signatario.telefone || '').replace(/\D/g, ''))
    rec.set('expira_em', new Date(Date.now() + dias * 86400000).toISOString())
    rec.set('criado_por', e.auth ? e.auth.getString('email') || e.auth.id : '')
    $app.save(rec)

    return e.json(200, {
      id: rec.id,
      token: rec.getString('token'),
      status: 'pendente',
      tipo: tipo,
      modo: modo,
      expira_em: rec.getString('expira_em'),
      documento_hash: rec.getString('documento_hash'),
      senha_tipo: esperada ? esperada.tipo : '',
      senha_dica: esperada ? senhaLink.dica(esperada.tipo) : '',
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/assinaturas/cancelar',
  (e) => {
    const body = e.requestInfo().body || {}
    let rec
    try {
      rec = $app.findRecordById('assinaturas', String(body.id || ''))
    } catch (_) {
      return e.json(404, { mensagem: 'Pedido de assinatura não encontrado.' })
    }
    const acesso = require(`${__hooks}/lib/acesso.js`)
    if (!acesso.temAcesso(e.auth, rec.getString('empresa_id'))) {
      return e.json(403, { mensagem: 'Você não tem acesso a esta empresa.' })
    }
    if (!acesso.pode(e.auth, rec.getString('empresa_id'), 'atendimento')) {
      return acesso.semPermissao(e, 'atendimento')
    }
    if (rec.getString('status') !== 'pendente') {
      return e.json(400, { mensagem: 'Só pedidos pendentes podem ser cancelados.' })
    }
    rec.set('status', 'cancelado')
    $app.save(rec)
    return e.json(200, { status: 'cancelado' })
  },
  $apis.requireAuth(),
)

routerAdd('GET', '/backend/v1/assinatura-publica/{token}', (e) => {
  const { pedidoDoToken, textoAceite } = require(`${__hooks}/lib/assinaturas.js`)
  const p = pedidoDoToken(e.request.pathValue('token'))
  if (!p.rec) return e.json(404, { status: 'inexistente', mensagem: 'Link inválido.' })
  const senhaLink = require(`${__hooks}/lib/senha_link.js`)
  const recusa = senhaLink.conferir(
    e,
    p.rec,
    senhaLink.senhaEsperada(
      p.rec.getString('signatario_documento'),
      p.rec.getString('signatario_telefone'),
    ),
  )
  if (recusa) return e.json(recusa.status, recusa.corpo)
  const rec = p.rec
  let loja = ''
  try {
    loja = $app.findRecordById('empresas', rec.getString('empresa_id')).getString('nome')
  } catch (_) {}
  let itens = []
  let decisoes = []
  try {
    itens = JSON.parse(rec.getString('itens') || '[]') || []
    decisoes = JSON.parse(rec.getString('decisoes') || '[]') || []
  } catch (_) {}
  // Checklist de entrada que vai junto da O.S., em dados, para o app mostrar sem HTML.
  let checklist = null
  if (rec.getString('checklist_os_id')) {
    try {
      const os = $app.findRecordById('ordens_servico', rec.getString('checklist_os_id'))
      checklist = require(`${__hooks}/lib/checklist_documento.js`).resumo(
        JSON.parse(os.getString('itens_checklist') || '[]') || [],
      )
    } catch (_) {}
  }
  return e.json(200, {
    status: p.status,
    tipo: rec.getString('tipo'),
    checklist: checklist,
    referencia: rec.getString('referencia'),
    loja: loja,
    documento_html: rec.getString('documento_html'),
    documento_hash: rec.getString('documento_hash'),
    itens: itens,
    decisoes: decisoes,
    signatario_nome: rec.getString('signatario_nome'),
    // CPF parcialmente oculto: o cliente confirma, não precisa ver inteiro.
    signatario_documento_final: rec.getString('signatario_documento').slice(-4),
    expira_em: rec.getString('expira_em'),
    assinado_em: rec.getString('assinado_em'),
    modo: rec.getString('modo') || 'remoto',
    aceite_texto: textoAceite(rec.getString('tipo')),
  })
})

routerAdd('POST', '/backend/v1/assinatura-publica/{token}/assinar', (e) => {
  const { pedidoDoToken, documentoValido, textoAceite } = require(`${__hooks}/lib/assinaturas.js`)
  const p = pedidoDoToken(e.request.pathValue('token'))
  if (!p.rec) return e.json(404, { mensagem: 'Link inválido.' })
  const senhaLink = require(`${__hooks}/lib/senha_link.js`)
  const recusa = senhaLink.conferir(
    e,
    p.rec,
    senhaLink.senhaEsperada(
      p.rec.getString('signatario_documento'),
      p.rec.getString('signatario_telefone'),
    ),
  )
  if (recusa) return e.json(recusa.status, recusa.corpo)
  if (p.status !== 'pendente') {
    return e.json(400, {
      mensagem:
        p.status === 'expirado'
          ? 'Este link expirou. Peça um novo à loja.'
          : 'Este documento não está mais disponível para assinatura.',
    })
  }
  const body = e.requestInfo().body || {}
  const nome = String(body.nome || '').trim()
  const documento = String(body.documento || '').replace(/\D/g, '')
  const imagem = String(body.imagem || '')
  if (nome.length < 5 || nome.indexOf(' ') < 0) {
    return e.json(400, { mensagem: 'Informe o nome completo.' })
  }
  if (!documentoValido(documento)) return e.json(400, { mensagem: 'CPF ou CNPJ inválido.' })
  if (imagem.indexOf('data:image/png;base64,') !== 0 || imagem.length < 2000) {
    return e.json(400, { mensagem: 'Desenhe a assinatura.' })
  }
  if (imagem.length > 590000)
    return e.json(400, { mensagem: 'Imagem da assinatura grande demais.' })
  if (body.aceite !== true) return e.json(400, { mensagem: 'É preciso aceitar o termo.' })

  // Só valem decisões sobre itens que estavam no documento.
  const rec = p.rec
  let itens = []
  try {
    itens = JSON.parse(rec.getString('itens') || '[]') || []
  } catch (_) {}
  const decisoes = (body.decisoes || [])
    .filter((d) => itens.some((i) => i.tipo === d.tipo && String(i.chave) === String(d.chave)))
    .map((d) => ({ tipo: d.tipo, chave: d.chave, autorizado: !!d.autorizado }))
  if (
    rec.getString('tipo') === 'orcamento' &&
    itens.length &&
    !decisoes.some((d) => d.autorizado)
  ) {
    return e.json(400, {
      mensagem: 'Marque ao menos um item como autorizado, ou recuse o orçamento.',
    })
  }

  const ref = rec.getString('signatario_documento')
  rec.set('status', 'assinado')
  rec.set('signatario_nome', nome.slice(0, 200))
  // Documento informado pelo cliente prevalece (o cadastro pode estar desatualizado), mas
  // fica registrado se divergia do esperado.
  rec.set('signatario_documento', documento)
  rec.set('decisoes', decisoes)
  rec.set('assinatura_imagem', imagem)
  rec.set(
    'aceite_texto',
    textoAceite(rec.getString('tipo')) +
      (ref && ref !== documento ? ' [documento no cadastro: ' + ref + ']' : ''),
  )
  rec.set('assinado_em', new Date().toISOString())
  rec.set('ip', e.realIP())
  rec.set('navegador', String(e.request.header.get('User-Agent') || '').slice(0, 1000))
  $app.save(rec)
  // Orçamento aprovado (principal ou complementar): avisa quem fez o orçamento.
  require(`${__hooks}/lib/notificacoes.js`).orcamentoDealernetAssinado(rec)
  return e.json(200, { status: 'assinado', assinado_em: rec.getString('assinado_em') })
})

routerAdd('POST', '/backend/v1/assinatura-publica/{token}/recusar', (e) => {
  const { pedidoDoToken } = require(`${__hooks}/lib/assinaturas.js`)
  const p = pedidoDoToken(e.request.pathValue('token'))
  if (!p.rec) return e.json(404, { mensagem: 'Link inválido.' })
  const senhaLink = require(`${__hooks}/lib/senha_link.js`)
  const recusa = senhaLink.conferir(
    e,
    p.rec,
    senhaLink.senhaEsperada(
      p.rec.getString('signatario_documento'),
      p.rec.getString('signatario_telefone'),
    ),
  )
  if (recusa) return e.json(recusa.status, recusa.corpo)
  if (p.status !== 'pendente') {
    return e.json(400, { mensagem: 'Este documento não está mais disponível.' })
  }
  const body = e.requestInfo().body || {}
  const rec = p.rec
  rec.set('status', 'recusado')
  rec.set('motivo_recusa', String(body.motivo || '').slice(0, 1000))
  rec.set('assinado_em', new Date().toISOString())
  rec.set('ip', e.realIP())
  rec.set('navegador', String(e.request.header.get('User-Agent') || '').slice(0, 1000))
  $app.save(rec)
  return e.json(200, { status: 'recusado' })
})

/**
 * GET /backend/v1/assinaturas/{id}/pdf (equipe) — PDF do documento assinado, com a página
 * de certificado (quem, quando, IP, hash), gerado pelo serviço interno.
 */
routerAdd(
  'GET',
  '/backend/v1/assinaturas/{id}/pdf',
  (e) => {
    let ass
    try {
      ass = $app.findRecordById('assinaturas', e.request.pathValue('id'))
    } catch (_) {
      return e.json(404, { mensagem: 'Assinatura não encontrada.' })
    }
    if (!require(`${__hooks}/lib/acesso.js`).temAcesso(e.auth, ass.getString('empresa_id'))) {
      return e.json(403, { mensagem: 'Você não tem acesso a esta empresa.' })
    }
    if (ass.getString('status') !== 'assinado') {
      return e.json(400, { mensagem: 'O documento ainda não foi assinado.' })
    }
    let loja = ''
    try {
      loja = $app.findRecordById('empresas', ass.getString('empresa_id')).getString('nome')
    } catch (_) {}
    let itens = []
    let decisoes = []
    try {
      itens = JSON.parse(ass.getString('itens') || '[]') || []
      decisoes = JSON.parse(ass.getString('decisoes') || '[]') || []
    } catch (_) {}
    const visao = ($os.getenv('VISAO_URL') || 'http://visao:8000').replace(/\/+$/, '')
    let r
    try {
      r = $http.send({
        url: visao + '/documentos/pdf',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documento_html: ass.getString('documento_html'),
          assinatura: {
            tipo: ass.getString('tipo'),
            referencia: ass.getString('referencia'),
            loja: loja,
            signatario_nome: ass.getString('signatario_nome'),
            signatario_documento: ass.getString('signatario_documento'),
            assinado_em: ass.getString('assinado_em'),
            ip: ass.getString('ip'),
            navegador: ass.getString('navegador'),
            modo: ass.getString('modo') || 'remoto',
            documento_hash: ass.getString('documento_hash'),
            aceite_texto: ass.getString('aceite_texto'),
            assinatura_imagem: ass.getString('assinatura_imagem'),
            decisoes: decisoes,
            itens: itens,
          },
        }),
        timeout: 60,
      })
    } catch (_) {
      return e.json(503, {
        mensagem:
          'O gerador de PDF está desligado neste servidor. O documento assinado continua válido.',
      })
    }
    if (r.statusCode !== 200 || !r.json || !r.json.pdf) {
      return e.json(502, { mensagem: 'Não foi possível gerar o PDF.' })
    }
    return e.json(200, {
      nome:
        (ass.getString('tipo') === 'os' ? 'OS_' : 'Orcamento_') +
        ass.getString('referencia') +
        '_assinado.pdf',
      pdf: r.json.pdf,
    })
  },
  $apis.requireAuth(),
)
