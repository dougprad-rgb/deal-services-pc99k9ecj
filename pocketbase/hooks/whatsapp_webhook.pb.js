routerAdd('GET', '/backend/v1/whatsapp/webhook', (e) => {
  const query = e.requestInfo().query || {}
  const mode = query['hub.mode']
  const token = query['hub.verify_token']
  const challenge = query['hub.challenge']

  const webhookVerifyToken =
    $os.getenv('WHATSAPP_WEBHOOK_VERIFY_TOKEN') ||
    'oficina_webhook_token_123'

  if (mode === 'subscribe' && token === webhookVerifyToken) {
    return e.string(200, challenge || '')
  }

  return e.json(403, { error: 'Token de verificação inválido' })
})

routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
  const body = e.requestInfo().body || {}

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
