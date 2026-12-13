/**
 * integracao_parametros.pb.js
 *
 * POST /backend/v1/integracao/parametros  { empresa_id }
 * Busca no Dealernet os modelos de documento da loja (parâmetros da oficina,
 * ParametroEmpresaOfc_Modelo...): O.S., checklist, vistoria, orçamento e requisição, e grava
 * no cadastro da empresa os que vierem preenchidos (o que não vier continua como está).
 *
 * O webservice do Dealernet não expõe esses parâmetros: a leitura é no banco dele, só SELECT,
 * pelo serviço interno (visao: GET /documentos/dealernet/modelos), que já tem a ligação com o
 * banco. Sem essa ligação, a resposta diz que os modelos podem ser digitados no cadastro.
 * Nunca escrevemos no Dealernet por aqui.
 */
routerAdd(
  'POST',
  '/backend/v1/integracao/parametros',
  (e) => {
    const body = e.requestInfo().body || {}
    const empresaId = String(body.empresa_id || '')
    const acesso = require(`${__hooks}/lib/acesso.js`)
    if (!empresaId) {
      return e.json(400, { success: false, mensagem: 'Parâmetro empresa_id é obrigatório.' })
    }
    if (!acesso.temAcesso(e.auth, empresaId)) {
      return e.json(403, { success: false, mensagem: 'Você não tem acesso a esta empresa.' })
    }
    // Grava no cadastro da empresa: só o administrador dela.
    if (!acesso.pode(e.auth, empresaId, 'usuarios')) return acesso.semPermissao(e, 'usuarios')

    let empresa
    try {
      empresa = $app.findRecordById('empresas', empresaId)
    } catch (_) {
      return e.json(404, { success: false, mensagem: 'Empresa não encontrada.' })
    }
    const codigo = parseInt(empresa.getString('codigo_dms'), 10)
    if (!codigo) {
      return e.json(200, {
        success: false,
        mensagem: 'Informe o "Código no DMS" da loja para buscar os modelos no Dealernet.',
      })
    }

    const visao = ($os.getenv('VISAO_URL') || 'http://visao:8000').replace(/\/+$/, '')
    let colunas = null
    let erro = ''
    try {
      const r = $http.send({
        url: visao + '/documentos/dealernet/modelos?empresa=' + codigo,
        method: 'GET',
        timeout: 40,
      })
      if (r.statusCode === 200 && r.json) colunas = r.json.modelos || {}
      else if (r.statusCode === 412) erro = 'A leitura do Dealernet não está ligada neste servidor.'
      else erro = (r.json && r.json.detail) || 'O Dealernet não respondeu (' + r.statusCode + ').'
    } catch (_) {
      erro = 'O serviço de leitura do Dealernet está desligado neste servidor.'
    }

    const log = new Record($app.findCollectionByNameOrId('integracoes_logs'))
    log.set('empresa_id', empresaId)
    log.set('direcao', 'recebimento')
    log.set('entidade', 'parametros_oficina')
    log.set('registro_id', empresaId)
    log.set('status', erro ? 'erro' : 'sucesso')
    log.set('mensagem', (erro || 'modelos lidos').slice(0, 500))
    log.set('payload_recebido', colunas || {})
    try {
      $app.save(log)
    } catch (_) {}

    if (erro) {
      return e.json(200, {
        success: false,
        mensagem: erro + ' Digite os modelos no cadastro da loja.',
      })
    }

    const m = require(`${__hooks}/lib/modelos_dms.js`).classificar(colunas)
    const campos = {
      os: 'modelo_os_dms',
      checklist: 'modelo_checklist_dms',
      vistoria: 'modelo_vistoria_dms',
      orcamento: 'modelo_orcamento_dms',
      requisicao: 'modelo_requisicao_dms',
    }
    const lidos = Object.keys(campos).filter((k) => m[k])
    lidos.forEach((k) => empresa.set(campos[k], m[k]))
    empresa.set('modelo_sincronizado_em', new Date().toISOString())
    $app.save(empresa)

    return e.json(200, {
      success: true,
      modelos: m,
      mensagem: lidos.length
        ? 'Modelos lidos do Dealernet. Os que não vieram podem ser digitados.'
        : 'O Dealernet não tem modelos configurados para esta loja. Digite-os no cadastro.',
    })
  },
  $apis.requireAuth(),
)
