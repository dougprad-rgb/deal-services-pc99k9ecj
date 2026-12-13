routerAdd('GET', '/backend/v1/whatsapp/webhook', (e) => {
  const query = e.requestInfo().query || {}
  const mode = query['hub.mode']
  const token = query['hub.verify_token']
  const challenge = query['hub.challenge']

  // Sem token configurado: recusa (fail closed). Antes havia um padrão fixo no código, que
  // qualquer um podia ler no repositório e usar para registrar o próprio webhook na Meta.
  const webhookVerifyToken = ($os.getenv('WHATSAPP_WEBHOOK_VERIFY_TOKEN') || '').trim()
  if (!webhookVerifyToken) {
    return e.json(503, { error: 'Webhook do WhatsApp não configurado neste servidor.' })
  }

  if (mode === 'subscribe' && $security.equal(String(token || ''), webhookVerifyToken)) {
    return e.string(200, challenge || '')
  }

  return e.json(403, { error: 'Token de verificação inválido' })
})

routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
  // Confere a assinatura da Meta (X-Hub-Signature-256 = "sha256=" + HMAC-SHA256 do corpo bruto
  // com o App Secret). Sem isto, qualquer um poderia forjar uma resposta do cliente e APROVAR
  // ou RECUSAR a O.S. de outra pessoa (o alvo é achado só pelos últimos 8 dígitos do telefone).
  // Lê o corpo bruto ANTES de parsear: o HMAC tem que ser sobre os bytes exatos recebidos.
  let raw = ''
  try {
    raw = readerToString(e.request.body)
  } catch (_) {}

  const appSecret = ($os.getenv('WHATSAPP_APP_SECRET') || '').trim()
  if (!appSecret) {
    // Falha fechada: sem o segredo não há como distinguir evento legítimo de forjado.
    console.log('[whatsapp/webhook] WHATSAPP_APP_SECRET não configurado; evento recusado')
    return e.json(503, { error: 'Webhook do WhatsApp não configurado neste servidor.' })
  }

  const assinatura = (e.request.header.get('X-Hub-Signature-256') || '').trim()
  const esperado = 'sha256=' + $security.hs256(raw, appSecret)
  if (!assinatura || !$security.equal(assinatura, esperado)) {
    console.log('[whatsapp/webhook] assinatura inválida (IP ' + e.realIP() + ')')
    return e.json(401, { error: 'Assinatura inválida.' })
  }

  let body = {}
  try {
    body = JSON.parse(raw || '{}') || {}
  } catch (_) {
    return e.json(400, { error: 'Corpo inválido.' })
  }

  // Meta Cloud API structure: entry -> changes -> value -> statuses / messages
  const entries = body.entry || []
  for (let i = 0; i < entries.length; i++) {
    const changes = entries[i].changes || []
    for (let j = 0; j < changes.length; j++) {
      const val = changes[j].value || {}

      // 1. Status updates: sent, delivered, read, failed
      const statuses = val.statuses || []
      for (let s = 0; s < statuses.length; s++) {
        const statusItem = statuses[s]
        const st = statusItem.status // 'sent', 'delivered', 'read', 'failed'
        const recipientId = statusItem.recipient_id

        if (recipientId) {
          try {
            // Tenta encontrar cliente por telefone
            let cleanPhone = recipientId.replace(/[^0-9]/g, '')
            const clientes = $app.findRecordsByFilter(
              'clientes',
              'telefone ~ {:phone}',
              '-created',
              1,
              0,
              { phone: cleanPhone.slice(-8) },
            )
            if (clientes && clientes.length > 0) {
              const clienteId = clientes[0].id
              const ordens = $app.findRecordsByFilter(
                'ordens_servico',
                "cliente_id = {:cid} && status = 'aguardando_aprovacao'",
                '-created',
                1,
                0,
                { cid: clienteId },
              )
              if (ordens && ordens.length > 0) {
                const ordem = ordens[0]
                if (st === 'sent') ordem.set('status_envio_whatsapp', 'enviado')
                else if (st === 'delivered') ordem.set('status_envio_whatsapp', 'entregue')
                else if (st === 'read') ordem.set('status_envio_whatsapp', 'lido')
                else if (st === 'failed') ordem.set('status_envio_whatsapp', 'falha')
                $app.save(ordem)
              }
            }
          } catch (_) {}
        }
      }

      // 2. Incoming messages from client (text or button reply)
      const messages = val.messages || []
      for (let m = 0; m < messages.length; m++) {
        const msg = messages[m]
        const from = msg.from || ''
        let textBody = ''
        if (msg.type === 'text' && msg.text) {
          textBody = msg.text.body || ''
        } else if (msg.type === 'interactive' && msg.interactive) {
          if (msg.interactive.button_reply) {
            textBody = msg.interactive.button_reply.title || msg.interactive.button_reply.id || ''
          }
        }

        const normalizedText = textBody.trim().toLowerCase()

        if (from) {
          try {
            const cleanFrom = from.replace(/[^0-9]/g, '').slice(-8)
            const clientes = $app.findRecordsByFilter(
              'clientes',
              'telefone ~ {:phone}',
              '-created',
              1,
              0,
              { phone: cleanFrom },
            )
            if (clientes && clientes.length > 0) {
              const clienteId = clientes[0].id
              const ordens = $app.findRecordsByFilter(
                'ordens_servico',
                "cliente_id = {:cid} && status = 'aguardando_aprovacao'",
                '-created',
                1,
                0,
                { cid: clienteId },
              )
              if (ordens && ordens.length > 0) {
                const ordem = ordens[0]

                if (
                  normalizedText === 'aprovo' ||
                  normalizedText === 'aprovar' ||
                  normalizedText === 'aprovado' ||
                  normalizedText.indexOf('aprovar') !== -1
                ) {
                  ordem.set('status', 'aprovado')
                  ordem.set('status_envio_whatsapp', 'entregue')
                  $app.save(ordem)
                  require(`${__hooks}/lib/notificacoes.js`).ordemAprovada(ordem.id)
                } else if (
                  normalizedText === 'recuso' ||
                  normalizedText === 'recusar' ||
                  normalizedText === 'recusado' ||
                  normalizedText.indexOf('recusar') !== -1
                ) {
                  ordem.set('status', 'recusado')
                  ordem.set('motivo_recusa', 'Recusado via mensagem WhatsApp: ' + textBody)
                  $app.save(ordem)
                }

                // Salvar histórico em mensagens_whatsapp
                try {
                  const mensagensCol = $app.findCollectionByNameOrId('mensagens_whatsapp')
                  const inMsg = new Record(mensagensCol)
                  inMsg.set('ordem_id', ordem.id)
                  inMsg.set('tipo', 'recebida')
                  inMsg.set('conteudo', textBody)
                  inMsg.set('status', 'recebido')
                  inMsg.set('data', new Date().toISOString())
                  inMsg.set('empresa_id', ordem.getString('empresa_id'))
                  $app.save(inMsg)
                } catch (_) {}
              }
            }
          } catch (_) {}
        }
      }
    }
  }

  return e.json(200, { status: 'success' })
})
