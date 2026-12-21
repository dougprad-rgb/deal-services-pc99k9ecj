/**
 * integracao_worker.js
 *
 * Endpoint POST /backend/v1/integracao/enviar
 * Processa itens pendentes da fila (integracoes_fila) ou executa teste de conexão/envio.
 *
 * Envia HTTP POST/PUT para a URL configurada com credencial em header
 * (Authorization: Bearer <token> e X-API-Key: <key>).
 * Quando a URL é o webservice SOAP do Workflow (aws_oficina.aspx), o teste de conexão
 * chama a operação LOGIN com usuário e senha. O envio da fila por SOAP ainda não existe:
 * os itens ficam com erro explícito em vez de serem postados como JSON no .aspx.
 * Tolera URL ou credencial vazia: marca como erro sem quebrar o fluxo principal.
 */
routerAdd(
  'POST',
  '/backend/v1/integracao/enviar',
  (e) => {
    const body = e.requestInfo().body || {}
    const empresaIdParam = body.empresa_id || ''
    const itemFilaId = body.item_id || ''
    const isTeste = !!body.teste

    // Determina a empresa
    let empresaId = empresaIdParam
    if (!empresaId && e.auth) {
      empresaId = e.auth.getString('empresa_id') || ''
    }

    const acesso = require(`${__hooks}/lib/acesso.js`)
    if (empresaId && !acesso.temAcesso(e.auth, empresaId)) {
      return e.json(403, { error: 'Você não tem acesso a esta empresa.' })
    }
    if (empresaId) {
      const semLic = require(`${__hooks}/lib/licenca.js`).exigirLicenca(e, empresaId)
      if (semLic) return semLic
    }
    // Fila, envio e teste de conexão da integração: só administrador.
    if (
      empresaId
        ? !acesso.pode(e.auth, empresaId, 'integracao')
        : !acesso.podeEmAlguma(e.auth, 'integracao')
    ) {
      return e.json(403, { error: 'Só o administrador da empresa mexe na integração.' })
    }
    if (!empresaId && !isTeste) {
      return e.json(400, { error: 'Parâmetro empresa_id é obrigatório' })
    }

    // 1. Caso seja um teste imediato de conexão disparado pelo frontend
    if (isTeste) {
      const urlBase = (body.url_base_api || '').trim()
      const apiKey = (body.api_key || '').trim()
      // No teste, vale o código do cadastro da empresa; o do corpo é só reserva.
      const codConcessionaria = empresaId
        ? require(`${__hooks}/lib/dealernet.js`).codigoEmpresaDms(empresaId, null) ||
          (body.codigo_concessionaria || '').trim()
        : (body.codigo_concessionaria || '').trim()

      if (!urlBase) {
        return e.json(400, {
          success: false,
          error: 'URL Base da API do Dealernet Workflow não informada',
        })
      }

      // Webservice SOAP (GeneXus): valida usuário e senha pela operação LOGIN, que só lê.
      if (/\.aspx/i.test(urlBase)) {
        const usuario = (body.usuario_api || '').trim()
        const senha = body.senha_api || ''

        if (!usuario || !senha) {
          return e.json(400, {
            success: false,
            error: 'Usuário e senha do webservice do Dealernet Workflow não informados',
          })
        }

        const xmlEscape = (v) =>
          String(v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
        const xmlTag = (xml, tag) => {
          const m = new RegExp('<' + tag + '[^>]*>([^<]*)</' + tag + '>').exec(xml || '')
          return m ? m[1] : ''
        }

        const soapUrl = urlBase.split('?')[0]
        const envelope =
          '<?xml version="1.0" encoding="utf-8"?>' +
          '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:deal="DealerNet">' +
          '<soapenv:Body><deal:WS_Oficina.LOGIN>' +
          '<deal:Usuario_identificador>' +
          xmlEscape(usuario) +
          '</deal:Usuario_identificador>' +
          '<deal:Usuariosenha_senha>' +
          xmlEscape(senha) +
          '</deal:Usuariosenha_senha>' +
          '</deal:WS_Oficina.LOGIN></soapenv:Body></soapenv:Envelope>'

        let soapStatus = 0
        let soapErro = ''
        let soapOk = false
        let soapResumo = null

        try {
          const res = $http.send({
            url: soapUrl,
            method: 'POST',
            headers: {
              'Content-Type': 'text/xml; charset=utf-8',
              SOAPAction: '"DealerNetaction/AWS_OFICINA.LOGIN"',
            },
            body: envelope,
            timeout: 30,
          })

          soapStatus = res.statusCode
          const xml = res.raw || ''
          const msgRetorno = xmlTag(xml, 'Msg_retorno')
          soapResumo = {
            msg_retorno: msgRetorno,
            usuario_codigo: xmlTag(xml, 'Usuario_Codigo'),
            usuario_nome: xmlTag(xml, 'Usuario_Nome'),
            empresa_padrao_codigo: xmlTag(xml, 'Usuario_EmpresaCodDefault'),
            empresa_padrao_nome: xmlTag(xml, 'Usuario_EmpresaNomDefault'),
          }

          if (soapStatus >= 200 && soapStatus < 300 && msgRetorno.toLowerCase() === 'ok') {
            soapOk = true
          } else if (msgRetorno) {
            soapErro = msgRetorno
          } else {
            soapErro = 'Dealernet retornou status HTTP ' + soapStatus
          }
        } catch (httpErr) {
          soapErro = 'Falha ao contatar endpoint: ' + httpErr.toString()
        }

        if (empresaId) {
          try {
            const logRec = new Record($app.findCollectionByNameOrId('integracoes_logs'))
            logRec.set('empresa_id', empresaId)
            logRec.set('direcao', 'envio')
            logRec.set('entidade', 'teste_conexao')
            logRec.set('registro_id', 'login')
            logRec.set('status', soapOk ? 'sucesso' : 'erro')
            logRec.set(
              'mensagem',
              soapOk
                ? 'Login no webservice do Dealernet Workflow concluído com sucesso.'
                : 'Falha no teste: ' + soapErro,
            )
            // A senha nunca vai para o log.
            logRec.set('payload_enviado', { operacao: 'LOGIN', url: soapUrl, usuario: usuario })
            logRec.set('payload_recebido', { status: soapStatus, resposta: soapResumo })
            $app.save(logRec)
          } catch (_) {}
        }

        return e.json(200, {
          success: soapOk,
          status: soapStatus,
          resposta: soapResumo,
          mensagem: soapOk
            ? 'Conexão com Dealernet Workflow estabelecida com sucesso! Usuário ' +
              soapResumo.usuario_nome +
              ', empresa padrão ' +
              soapResumo.empresa_padrao_codigo +
              ' - ' +
              soapResumo.empresa_padrao_nome +
              '.'
            : 'Falha no teste de conexão: ' + soapErro,
          detalhes: soapErro,
        })
      }

      if (!apiKey) {
        return e.json(400, {
          success: false,
          error: 'Credencial / API Key do Dealernet Workflow não informada',
        })
      }

      const testPayload = {
        evento: 'teste_conexao',
        origem: 'Dealsys Services',
        timestamp: new Date().toISOString(),
        codigo_concessionaria: codConcessionaria,
        mensagem: 'Ping de homologação da integração Dealernet Workflow',
      }

      let testUrl = urlBase
      if (testUrl.endsWith('/')) {
        testUrl = testUrl.slice(0, -1)
      }
      testUrl = testUrl + '/ping'

      let httpStatus = 0
      let responseBody = null
      let errorMessage = ''
      let sucesso = false

      try {
        const res = $http.send({
          url: testUrl,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: 'Bearer ' + apiKey,
            'X-API-Key': apiKey,
            'X-Concessionaria': codConcessionaria,
          },
          body: JSON.stringify(testPayload),
          timeout: 10,
        })

        httpStatus = res.statusCode
        responseBody = res.json || res.raw
        if (httpStatus >= 200 && httpStatus < 300) {
          sucesso = true
        } else {
          errorMessage = 'Dealernet retornou status HTTP ' + httpStatus
        }
      } catch (httpErr) {
        errorMessage = 'Falha ao contatar endpoint: ' + httpErr.toString()
      }

      // Grava em integracoes_logs se tiver empresaId
      if (empresaId) {
        try {
          const logsCol = $app.findCollectionByNameOrId('integracoes_logs')
          const logRec = new Record(logsCol)
          logRec.set('empresa_id', empresaId)
          logRec.set('direcao', 'envio')
          logRec.set('entidade', 'teste_conexao')
          logRec.set('registro_id', 'ping')
          logRec.set('status', sucesso ? 'sucesso' : 'erro')
          logRec.set(
            'mensagem',
            sucesso
              ? 'Teste de conexão com Dealernet Workflow concluído com sucesso.'
              : 'Falha no teste: ' + errorMessage,
          )
          logRec.set('payload_enviado', testPayload)
          logRec.set('payload_recebido', { status: httpStatus, resposta: responseBody })
          $app.save(logRec)
        } catch (_) {}
      }

      return e.json(200, {
        success: sucesso,
        status: httpStatus,
        resposta: responseBody,
        mensagem: sucesso
          ? 'Conexão com Dealernet Workflow estabelecida com sucesso!'
          : 'Falha no teste de conexão: ' + errorMessage,
        detalhes: errorMessage,
      })
    }

    // 2. Processamento normal de itens da fila
    let config
    try {
      config = require(`${__hooks}/lib/dealernet.js`).configDaIntegracao()
    } catch (_) {
      return e.json(404, {
        error: 'Configuração de integração não encontrada para a empresa',
      })
    }

    const urlBaseApi = (config.getString('url_base_api') || '').trim()
    const apiKey = (config.getString('api_key') || '').trim()
    const codConcessionaria = require(`${__hooks}/lib/dealernet.js`).codigoEmpresaDms(
      empresaId,
      config,
    )
    const ativo = config.getBool('ativo')

    // Carregar itens da fila
    let itens = []
    if (itemFilaId) {
      try {
        const item = $app.findRecordById('integracoes_fila', itemFilaId)
        itens = [item]
      } catch (_) {
        return e.json(404, { error: 'Item de fila não encontrado' })
      }
    } else {
      try {
        itens = $app.findRecordsByFilter(
          'integracoes_fila',
          "empresa_id = {:empresa} && (status = 'pendente' || status = 'erro')",
          'created',
          20,
          0,
          { empresa: empresaId },
        )
      } catch (err) {
        itens = []
      }
    }

    if (!itens || itens.length === 0) {
      return e.json(200, {
        processados: 0,
        enviados: 0,
        erros: 0,
        mensagem: 'Nenhum item pendente na fila',
      })
    }

    const logsCol = $app.findCollectionByNameOrId('integracoes_logs')
    let enviadosCount = 0
    let errosCount = 0
    const resultados = []

    for (let i = 0; i < itens.length; i++) {
      const item = itens[i]
      const tentativas = (item.getInt('tentativas') || 0) + 1
      item.set('tentativas', tentativas)

      // Se a integração não estiver ativa ou faltar credenciais/URL, registrar erro claro
      if (!ativo) {
        const erroMsg = 'Integração com Dealernet Workflow está inativa para esta empresa'
        item.set('status', 'erro')
        item.set('ultimo_erro', erroMsg)
        $app.save(item)

        try {
          const log = new Record(logsCol)
          log.set('empresa_id', empresaId)
          log.set('direcao', 'envio')
          log.set('entidade', item.getString('entidade'))
          log.set('registro_id', item.getString('registro_id'))
          log.set('status', 'erro')
          log.set('mensagem', erroMsg)
          log.set('payload_enviado', JSON.parse(item.getString('payload') || '{}'))
          log.set('payload_recebido', null)
          $app.save(log)
        } catch (_) {}

        errosCount++
        resultados.push({ id: item.id, status: 'erro', erro: erroMsg })
        continue
      }

      if (/\.aspx/i.test(urlBaseApi)) {
        const erroMsg =
          'Envio por SOAP (aws_oficina.aspx) ainda não implementado; nada foi enviado ao Workflow'
        item.set('status', 'erro')
        item.set('ultimo_erro', erroMsg)
        $app.save(item)

        errosCount++
        resultados.push({ id: item.id, status: 'erro', erro: erroMsg })
        continue
      }

      if (!urlBaseApi || !apiKey) {
        const erroMsg = 'Credenciais do Dealernet Workflow não configuradas'
        item.set('status', 'erro')
        item.set('ultimo_erro', erroMsg)
        $app.save(item)

        try {
          const log = new Record(logsCol)
          log.set('empresa_id', empresaId)
          log.set('direcao', 'envio')
          log.set('entidade', item.getString('entidade'))
          log.set('registro_id', item.getString('registro_id'))
          log.set('status', 'erro')
          log.set('mensagem', erroMsg)
          log.set('payload_enviado', JSON.parse(item.getString('payload') || '{}'))
          log.set('payload_recebido', null)
          $app.save(log)
        } catch (_) {}

        errosCount++
        resultados.push({ id: item.id, status: 'erro', erro: erroMsg })
        continue
      }

      // Preparar URL e método de destino conforme entidade
      const entidade = item.getString('entidade')
      const operacao = item.getString('operacao')
      const payload = JSON.parse(item.getString('payload') || '{}')

      let targetEndpoint = '/os'
      if (entidade === 'cliente') targetEndpoint = '/clientes'
      else if (entidade === 'veiculo') targetEndpoint = '/veiculos'
      else if (entidade === 'kit_catalogo') targetEndpoint = '/catalogo/kits'
      else if (entidade === 'peca_catalogo') targetEndpoint = '/catalogo/pecas'
      else if (entidade === 'servico_catalogo') targetEndpoint = '/catalogo/servicos'

      let fullUrl = urlBaseApi
      if (fullUrl.endsWith('/')) {
        fullUrl = fullUrl.slice(0, -1)
      }
      fullUrl = fullUrl + targetEndpoint

      let method = 'POST'
      if (operacao === 'atualizar') {
        method = 'PUT'
        fullUrl = fullUrl + '/' + item.getString('registro_id')
      }

      let sucessoEnvio = false
      let respostaApi = null
      let erroEnvio = ''

      try {
        const res = $http.send({
          url: fullUrl,
          method: method,
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: 'Bearer ' + apiKey,
            'X-API-Key': apiKey,
            'X-Concessionaria': codConcessionaria,
          },
          body: JSON.stringify(payload),
          timeout: 15,
        })

        respostaApi = res.json || res.raw
        if (res.statusCode >= 200 && res.statusCode < 300) {
          sucessoEnvio = true
        } else {
          erroEnvio = 'HTTP ' + res.statusCode + ': ' + JSON.stringify(respostaApi)
        }
      } catch (httpErr) {
        erroEnvio = 'Exceção HTTP: ' + httpErr.toString()
      }

      if (sucessoEnvio) {
        item.set('status', 'enviado')
        item.set('ultimo_erro', '')
        $app.save(item)
        enviadosCount++

        try {
          const log = new Record(logsCol)
          log.set('empresa_id', empresaId)
          log.set('direcao', 'envio')
          log.set('entidade', entidade)
          log.set('registro_id', item.getString('registro_id'))
          log.set('status', 'sucesso')
          log.set('mensagem', 'Sincronizado com sucesso com Dealernet Workflow (' + operacao + ')')
          log.set('payload_enviado', payload)
          log.set('payload_recebido', respostaApi)
          $app.save(log)
        } catch (_) {}

        resultados.push({ id: item.id, status: 'enviado' })
      } else {
        item.set('status', 'erro')
        item.set('ultimo_erro', erroEnvio)
        $app.save(item)
        errosCount++

        try {
          const log = new Record(logsCol)
          log.set('empresa_id', empresaId)
          log.set('direcao', 'envio')
          log.set('entidade', entidade)
          log.set('registro_id', item.getString('registro_id'))
          log.set('status', 'erro')
          log.set('mensagem', 'Falha ao sincronizar: ' + erroEnvio)
          log.set('payload_enviado', payload)
          log.set('payload_recebido', respostaApi)
          $app.save(log)
        } catch (_) {}

        resultados.push({ id: item.id, status: 'erro', erro: erroEnvio })
      }
    }

    // Atualiza ultimo_sync na integracoes_config
    try {
      config.set('ultimo_sync', new Date().toISOString())
      $app.save(config)
    } catch (_) {}

    return e.json(200, {
      processados: itens.length,
      enviados: enviadosCount,
      erros: errosCount,
      resultados: resultados,
    })
  },
  $apis.requireAuth(),
)
