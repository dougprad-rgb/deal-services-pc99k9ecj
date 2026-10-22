/**
 * integracao_webhook.js
 *
 * Endpoint público POST /backend/v1/integracao/receber
 * Recebe eventos do Dealernet Workflow (DMS):
 * - Atualização de status de O.S. (ex.: faturada, em execução, finalizada, cancelada)
 * - Retorno de faturamento / nota fiscal
 * - Atualização de dados cadastrais
 *
 * Autenticação via header X-API-Key (ou Authorization: Bearer <key>) comparado com a api_key
 * da integracoes_config da empresa identificada por:
 *  - codigo_concessionaria (no header X-Concessionaria ou no body)
 *  - ou empresa_id (no body)
 *
 * Sempre loga em integracoes_logs (direcao: "recebimento").
 * Retorna 401 se credencial não bater, 404 se registro não existir.
 */
routerAdd('POST', '/backend/v1/integracao/receber', (e) => {
  const reqInfo = e.requestInfo()
  const headers = reqInfo.headers || {}
  const body = reqInfo.body || {}

  // Extrair credencial do header. IMPORTANTE: o PocketBase normaliza os nomes de header
  // pra lowercase com hífen -> underscore (ex.: "X-API-Key" chega aqui como "x_api_key").
  let apiKeyHeader = headers['x_api_key'] || ''
  if (!apiKeyHeader && headers.authorization) {
    const authVal = headers.authorization
    if (authVal.startsWith('Bearer ')) {
      apiKeyHeader = authVal.substring(7).trim()
    } else {
      apiKeyHeader = authVal.trim()
    }
  }

  // Identificar a empresa
  const codConcessionaria =
    headers['x_concessionaria'] || body.codigo_concessionaria || body.concessionaria || ''
  const empresaIdParam = body.empresa_id || ''

  let config = null

  // O código recebido é o "Código no DMS" do cadastro da empresa; o campo antigo da
  // configuração (codigo_concessionaria) fica como reserva para quem ainda não migrou.
  if (codConcessionaria) {
    try {
      const empresaDms = $app.findFirstRecordByData('empresas', 'codigo_dms', codConcessionaria)
      config = $app.findFirstRecordByData('integracoes_config', 'empresa_id', empresaDms.id)
    } catch (_) {}
  }

  if (!config && codConcessionaria) {
    try {
      config = $app.findFirstRecordByData(
        'integracoes_config',
        'codigo_concessionaria',
        codConcessionaria,
      )
    } catch (_) {}
  }

  if (!config && empresaIdParam) {
    try {
      config = $app.findFirstRecordByData('integracoes_config', 'empresa_id', empresaIdParam)
    } catch (_) {}
  }

  // Se não localizou config para concessionária/empresa
  if (!config) {
    return e.json(401, {
      error:
        'Não foi possível identificar a empresa/concessionária ou a integração não está configurada.',
    })
  }

  const empresaId = config.getString('empresa_id')
  const logsCol = $app.findCollectionByNameOrId('integracoes_logs')

  // Validar se integração está ativa
  if (!config.getBool('ativo')) {
    try {
      const log = new Record(logsCol)
      log.set('empresa_id', empresaId)
      log.set('direcao', 'recebimento')
      log.set('entidade', body.entidade || 'desconhecida')
      log.set('registro_id', body.registro_id || '')
      log.set('status', 'erro')
      log.set('mensagem', 'Webhook recebido mas integração Dealernet está inativa nesta empresa.')
      log.set('payload_enviado', null)
      log.set('payload_recebido', body)
      $app.save(log)
    } catch (_) {}

    return e.json(403, { error: 'Integração inativa para esta concessionária/empresa' })
  }

  // Validar direção permitida
  const direcao = config.getString('direcao')
  if (direcao === 'envio') {
    return e.json(403, {
      error: 'Integração configurada exclusivamente para envio (unidirecional)',
    })
  }

  // Validar API Key
  const configApiKey = (config.getString('api_key') || '').trim()
  if (!configApiKey || configApiKey !== (apiKeyHeader || '').trim()) {
    try {
      const log = new Record(logsCol)
      log.set('empresa_id', empresaId)
      log.set('direcao', 'recebimento')
      log.set('entidade', body.entidade || 'desconhecida')
      log.set('registro_id', body.registro_id || '')
      log.set('status', 'erro')
      log.set('mensagem', 'Chave de API inválida no header X-API-Key')
      log.set('payload_enviado', null)
      log.set('payload_recebido', body)
      $app.save(log)
    } catch (_) {}

    return e.json(401, { error: 'Credencial inválida ou ausente (X-API-Key)' })
  }

  // Processar o evento recebido
  const evento = body.evento || body.action || body.type || 'atualizacao_os'
  const entidade = body.entidade || 'ordem_servico'
  const dados = body.dados || body.data || body

  let registroId = body.registro_id || dados.codigo_os_externo || dados.os_id || dados.id || ''
  let sucesso = false
  let mensagemRetorno = ''

  try {
    // `entidade !== 'agendamento'` é necessário aqui porque o valor padrão de `evento`
    // ("atualizacao_os") contém a substring "os" e cairia neste branch por engano.
    if (
      entidade !== 'agendamento' &&
      (entidade === 'ordem_servico' || evento.indexOf('os') !== -1)
    ) {
      // Localiza a O.S. pelo id ou token ou filtro
      let os = null
      if (registroId) {
        try {
          os = $app.findRecordById('ordens_servico', registroId)
        } catch (_) {}
      }

      if (!os && dados.token_aprovacao) {
        try {
          os = $app.findFirstRecordByData(
            'ordens_servico',
            'token_aprovacao',
            dados.token_aprovacao,
          )
        } catch (_) {}
      }

      if (!os) {
        // Grava log de erro e retorna 404
        try {
          const log = new Record(logsCol)
          log.set('empresa_id', empresaId)
          log.set('direcao', 'recebimento')
          log.set('entidade', 'ordem_servico')
          log.set('registro_id', registroId || 'nao_informado')
          log.set('status', 'erro')
          log.set('mensagem', 'Ordem de serviço não encontrada no sistema Dealsys Services')
          log.set('payload_enviado', null)
          log.set('payload_recebido', body)
          $app.save(log)
        } catch (_) {}

        return e.json(404, {
          error: 'Ordem de serviço não encontrada para o identificador fornecido',
        })
      }

      // Mapear status do Dealernet Workflow para o status da nossa O.S.
      const statusRecebido = (
        dados.status_os ||
        dados.status ||
        dados.novo_status ||
        ''
      ).toLowerCase()

      let statusMapeado = ''
      if (
        statusRecebido === 'aprovado' ||
        statusRecebido === 'aprovada' ||
        statusRecebido === 'autorizado'
      ) {
        statusMapeado = 'aprovado'
      } else if (
        statusRecebido === 'recusado' ||
        statusRecebido === 'cancelado' ||
        statusRecebido === 'cancelada'
      ) {
        statusMapeado = 'recusado'
      } else if (
        statusRecebido === 'concluido' ||
        statusRecebido === 'concluida' ||
        statusRecebido === 'faturado' ||
        statusRecebido === 'finalizado'
      ) {
        statusMapeado = 'concluido'
      } else if (
        statusRecebido === 'em_andamento' ||
        statusRecebido === 'em_execucao' ||
        statusRecebido === 'executando'
      ) {
        statusMapeado = 'em_andamento'
      } else if (
        statusRecebido === 'aguardando_pecas' ||
        statusRecebido === 'pecas' ||
        statusRecebido === 'aguardando_peca'
      ) {
        statusMapeado = 'aguardando_pecas'
      }

      if (statusMapeado) {
        os.set('status', statusMapeado)
      }

      if (dados.valor_total && typeof dados.valor_total === 'number') {
        os.set('valor_total', dados.valor_total)
      }

      if (dados.motivo_recusa) {
        os.set('motivo_recusa', dados.motivo_recusa)
      }

      if (dados.data_saida || dados.data_conclusao) {
        os.set('data_saida', dados.data_saida || dados.data_conclusao)
      }

      $app.save(os)
      sucesso = true
      registroId = os.id
      mensagemRetorno =
        'O.S. ' +
        os.id +
        ' atualizada com sucesso via Dealernet Webhook (status: ' +
        os.getString('status') +
        ')'
    } else if (entidade === 'agendamento') {
      // Upsert por codigo_externo (idempotente) dentro da empresa identificada acima
      const codigoExterno = dados.codigo_externo || dados.id || registroId || ''
      let agendamento = null

      if (codigoExterno) {
        try {
          agendamento = $app.findFirstRecordByFilter(
            'agendamentos',
            'empresa_id = {:empresa} && codigo_externo = {:codigo}',
            { empresa: empresaId, codigo: codigoExterno },
          )
        } catch (_) {}
      }

      if (!agendamento) {
        const agendamentosCol = $app.findCollectionByNameOrId('agendamentos')
        agendamento = new Record(agendamentosCol)
        agendamento.set('empresa_id', empresaId)
      }

      if (dados.placa) agendamento.set('placa', dados.placa)
      if (dados.data_agendada) agendamento.set('data_agendada', dados.data_agendada)
      if (dados.consultor_nome) agendamento.set('consultor_nome', dados.consultor_nome)
      if (dados.consultor_codigo_externo) {
        agendamento.set('consultor_codigo_externo', dados.consultor_codigo_externo)
      }
      if (dados.cliente_nome) agendamento.set('cliente_nome', dados.cliente_nome)
      if (dados.servico_previsto) agendamento.set('servico_previsto', dados.servico_previsto)
      agendamento.set('status', dados.status || 'agendado')
      if (codigoExterno) agendamento.set('codigo_externo', codigoExterno)

      $app.save(agendamento)
      sucesso = true
      registroId = agendamento.id
      mensagemRetorno = 'Agendamento ' + agendamento.id + ' sincronizado com sucesso'
    } else {
      // Outras entidades (ex: cliente, veiculo)
      sucesso = true
      mensagemRetorno = 'Evento ' + evento + ' para entidade ' + entidade + ' recebido com sucesso'
    }
  } catch (err) {
    sucesso = false
    mensagemRetorno = 'Erro ao processar dados do webhook: ' + err.toString()
  }

  // Grava log
  try {
    const log = new Record(logsCol)
    log.set('empresa_id', empresaId)
    log.set('direcao', 'recebimento')
    log.set('entidade', entidade)
    log.set('registro_id', registroId)
    log.set('status', sucesso ? 'sucesso' : 'erro')
    log.set('mensagem', mensagemRetorno)
    log.set('payload_enviado', null)
    log.set('payload_recebido', body)
    $app.save(log)
  } catch (_) {}

  // Atualiza ultimo_sync na integracoes_config
  try {
    config.set('ultimo_sync', new Date().toISOString())
    $app.save(config)
  } catch (_) {}

  if (!sucesso) {
    return e.json(500, { error: mensagemRetorno })
  }

  return e.json(200, {
    success: true,
    mensagem: mensagemRetorno,
    registro_id: registroId,
  })
})
