/**
 * integracao_parametros.js
 *
 * Endpoint POST /backend/v1/integracao/parametros
 * Lê do Dealernet Workflow o modelo de checklist que a empresa já tem
 * configurado (ParametroEmpresaOfc_ModeloChecklist) e grava na própria empresa.
 *
 * LIMITE DO AMBIENTE, importante: hooks do PocketBase falam HTTP, não SQL Server.
 * O parâmetro vive na tabela ParametroEmpresaOfc do banco do WF, então só chega
 * aqui se a API do Workflow expuser esse endpoint — ou se um serviço intermediário
 * (o DealsysHub, que já lê o banco do WF) publicar a rota. Enquanto isso não
 * existir, a resposta diz exatamente o que faltou, em vez de inventar um valor.
 *
 * Nunca escrevemos no DMS por aqui. Esta rota é leitura de parâmetro, só.
 */
routerAdd(
  'POST',
  '/backend/v1/integracao/parametros',
  (e) => {
    const body = e.requestInfo().body || {}
    let empresaId = body.empresa_id || ''

    if (!empresaId && e.auth) {
      empresaId = e.auth.getString('empresa_id') || ''
    }

    const acesso = require(`${__hooks}/lib/acesso.js`)
    if (empresaId && !acesso.temAcesso(e.auth, empresaId)) {
      return e.json(403, { success: false, mensagem: 'Você não tem acesso a esta empresa.' })
    }
    // Grava parâmetros do DMS no cadastro da empresa: só o administrador dela.
    if (empresaId && !acesso.pode(e.auth, empresaId, 'usuarios')) {
      return acesso.semPermissao(e, 'usuarios')
    }
    if (!empresaId) {
      return e.json(400, { success: false, mensagem: 'Parâmetro empresa_id é obrigatório.' })
    }

    // ------------------------------------------------------------- 1. empresa
    let empresa
    try {
      empresa = e.app.findRecordById('empresas', empresaId)
    } catch (_) {
      return e.json(404, { success: false, mensagem: 'Empresa não encontrada.' })
    }

    // -------------------------------------------- 2. configuração de integração
    let config
    try {
      config = require(`${__hooks}/lib/dealernet.js`).configDaIntegracao()
    } catch (_) {
      return e.json(400, {
        success: false,
        mensagem: 'Esta loja não tem integração Dealernet configurada.',
      })
    }

    const urlBase = (config.getString('url_base_api') || '').trim().replace(/\/+$/, '')
    const apiKey = (config.getString('api_key') || '').trim()
    const codigoEmpresa = require(`${__hooks}/lib/dealernet.js`).codigoEmpresaDms(empresaId, config)

    if (!urlBase || !apiKey) {
      return e.json(400, {
        success: false,
        mensagem: 'URL base ou credencial da API do Dealernet não configurada.',
      })
    }

    if (!codigoEmpresa) {
      return e.json(400, {
        success: false,
        mensagem: 'Informe o código da empresa no DMS no cadastro da loja.',
      })
    }

    // --------------------------------------------------------- 3. consulta
    const url = urlBase + '/parametros/oficina?empresa=' + encodeURIComponent(codigoEmpresa)

    let httpStatus = 0
    let modeloChecklist = null
    let modeloVistoria = null
    let erro = ''

    try {
      const res = $http.send({
        url: url,
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer ' + apiKey,
          'X-API-Key': apiKey,
          'X-Concessionaria': codigoEmpresa,
        },
        timeout: 20,
      })

      httpStatus = res.statusCode

      if (httpStatus >= 200 && httpStatus < 300) {
        const dados = res.json || {}

        // Aceita as duas grafias: a do WF e a camelCase de um gateway próprio.
        modeloChecklist =
          dados.ParametroEmpresaOfc_ModeloChecklist ??
          dados.modelo_checklist ??
          dados.modeloChecklist ??
          null

        modeloVistoria =
          dados.ParametroEmpresaOfc_ModeloVistoria ??
          dados.modelo_vistoria ??
          dados.modeloVistoria ??
          null
      } else {
        erro = 'O Dealernet respondeu ' + httpStatus + ' ao consultar os parâmetros.'
      }
    } catch (err) {
      erro = 'Falha ao falar com o Dealernet: ' + err
    }

    const limpar = (v) => {
      if (v === null || v === undefined) return ''
      const t = String(v).trim()
      return t === 'NULL' ? '' : t
    }

    modeloChecklist = limpar(modeloChecklist)
    modeloVistoria = limpar(modeloVistoria)

    // ------------------------------------------------------------- 4. registro
    const log = new Record(e.app.findCollectionByNameOrId('integracoes_logs'))
    log.set('empresa_id', empresaId)
    log.set('direcao', 'recebimento')
    log.set('entidade', 'parametros_oficina')
    log.set('registro_id', empresaId)
    log.set('status', erro ? 'erro' : 'sucesso')
    log.set(
      'mensagem',
      erro || 'checklist="' + modeloChecklist + '", vistoria="' + modeloVistoria + '"',
    )
    log.set('payload_recebido', {
      modelo_checklist: modeloChecklist,
      modelo_vistoria: modeloVistoria,
      http_status: httpStatus,
    })

    try {
      e.app.save(log)
    } catch (_) {
      /* log é melhor-esforço: não derruba a leitura */
    }

    if (erro) {
      return e.json(502, { success: false, mensagem: erro, http_status: httpStatus })
    }

    // Grava na empresa. Modelo vazio é resposta legítima: há empresa sem
    // parâmetro configurado no WF, e ela cai no layout padrão.
    empresa.set('modelo_checklist_dms', modeloChecklist)
    empresa.set('modelo_vistoria_dms', modeloVistoria)
    empresa.set('modelo_sincronizado_em', new Date().toISOString())
    e.app.save(empresa)

    return e.json(200, {
      success: true,
      modelo_checklist: modeloChecklist,
      modelo_vistoria: modeloVistoria,
      mensagem: modeloChecklist
        ? 'Parâmetros lidos do Dealernet.'
        : 'O Dealernet respondeu, mas esta empresa não tem modelo de checklist configurado.',
    })
  },
  $apis.requireAuth(),
)
