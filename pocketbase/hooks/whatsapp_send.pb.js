routerAdd(
  'POST',
  '/backend/v1/whatsapp/send',
  (e) => {
    const body = e.requestInfo().body || {}
    const ordemId = body.ordemId

    if (!ordemId) {
      return e.json(400, { error: "Parâmetro 'ordemId' é obrigatório" })
    }

    let ordem
    try {
      ordem = $app.findRecordById('ordens_servico', ordemId)
    } catch (err) {
      return e.json(404, { error: 'Ordem de serviço não encontrada' })
    }

    if (!require(`${__hooks}/lib/acesso.js`).temAcesso(e.auth, ordem.getString('empresa_id'))) {
      return e.json(403, { error: 'Você não tem acesso a esta empresa.' })
    }

    // Obter cliente e veículo
    let clienteNome = 'Cliente'
    let clienteTelefone = ''
    let clienteDocumento = ''
    try {
      const cliente = $app.findRecordById('clientes', ordem.getString('cliente_id'))
      clienteNome = cliente.getString('nome')
      clienteTelefone = cliente.getString('telefone')
      clienteDocumento = cliente.getString('documento')
    } catch (_) {}
    const senhaLink = require(`${__hooks}/lib/senha_link.js`)
    const senha = senhaLink.senhaEsperada(clienteDocumento, clienteTelefone)

    let veiculoInfo = 'Veículo'
    try {
      const veiculo = $app.findRecordById('veiculos', ordem.getString('veiculo_id'))
      veiculoInfo =
        veiculo.getString('marca') +
        ' ' +
        veiculo.getString('modelo') +
        ' (' +
        veiculo.getString('placa') +
        ')'
    } catch (_) {}

    let empresaNome = 'Dealsys Services'
    let empresaTelefone = ''
    try {
      const empresa = $app.findRecordById('empresas', ordem.getString('empresa_id'))
      if (empresa.getString('nome')) empresaNome = empresa.getString('nome')
      empresaTelefone = empresa.getString('telefone_whatsapp')
    } catch (_) {}

    // Garante token de aprovação
    let token = ordem.getString('token_aprovacao')
    if (!token) {
      token = $security.randomString(32)
      ordem.set('token_aprovacao', token)
      $app.save(ordem)
    }

    const appOrigin =
      $os.getenv('VITE_PUBLIC_URL') || $os.getenv('FRONTEND_URL') || 'http://localhost:5173'
    const linkAprovacao = appOrigin + '/o/' + ordem.id + '?token=' + token

    const valorFormatado = 'R$ ' + (ordem.getFloat('valor_total') || 0).toFixed(2).replace('.', ',')

    const mensagemTexto =
      'Olá, ' +
      clienteNome +
      '!\n\n' +
      'Seu orçamento na *' +
      empresaNome +
      '* para o veículo *' +
      veiculoInfo +
      '* está pronto.\n\n' +
      '💰 *Valor total:* ' +
      valorFormatado +
      '\n\n' +
      'Para visualizar todos os detalhes dos serviços, peças e aprovar ou recusar o orçamento com 1 clique, acesse o link seguro abaixo:\n' +
      linkAprovacao +
      '\n\n' +
      (senha ? '🔒 Para abrir, use como senha ' + senhaLink.dica(senha.tipo) + '.\n\n' : '') +
      'Caso tenha dúvidas, estamos à disposição por aqui!'

    // Normalizar telefone (remover caracteres não numéricos)
    const cleanPhone = require(`${__hooks}/lib/telefone.js`).whatsapp(clienteTelefone)

    const waMeLink = 'https://wa.me/' + cleanPhone + '?text=' + encodeURIComponent(mensagemTexto)

    // API oficial (Meta Cloud): variáveis de ambiente do PocketBase. Sem elas, link wa.me.
    const metaToken = $os.getenv('WHATSAPP_API_TOKEN') || ''
    const phoneId = $os.getenv('WHATSAPP_PHONE_NUMBER_ID') || ''

    let metaEnviado = false
    let responseData = {}
    let metaErro = ''

    if (metaToken && phoneId && cleanPhone) {
      try {
        const res = $http.send({
          url: 'https://graph.facebook.com/v19.0/' + phoneId + '/messages',
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + metaToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: cleanPhone,
            type: 'text',
            text: { preview_url: true, body: mensagemTexto },
          }),
          timeout: 15,
        })

        if (res.statusCode >= 200 && res.statusCode < 300) {
          metaEnviado = true
          responseData = res.json
          ordem.set('status_envio_whatsapp', 'enviado')
        } else {
          ordem.set('status_envio_whatsapp', 'falha')
          const erro = (res.json && res.json.error) || {}
          metaErro =
            'Meta respondeu HTTP ' + res.statusCode + (erro.message ? ': ' + erro.message : '')
        }
      } catch (httpErr) {
        ordem.set('status_envio_whatsapp', 'falha')
        metaErro = 'Falha ao falar com a Meta: ' + httpErr
      }
    } else {
      // Modo fallback direto para wa.me
      ordem.set('status_envio_whatsapp', 'enviado')
    }

    // Atualizar O.S. para aguardando aprovação se estava pronto_para_orcamento ou em andamento
    const statusAtual = ordem.getString('status')
    if (
      statusAtual === 'pronto_para_orcamento' ||
      statusAtual === 'em_andamento' ||
      statusAtual === 'rascunho'
    ) {
      ordem.set('status', 'aguardando_aprovacao')
    }

    $app.save(ordem)

    // Gravar histórico em mensagens_whatsapp
    try {
      const mensagensCol = $app.findCollectionByNameOrId('mensagens_whatsapp')
      const msgRecord = new Record(mensagensCol)
      msgRecord.set('ordem_id', ordem.id)
      msgRecord.set('tipo', 'enviada')
      msgRecord.set('conteudo', mensagemTexto)
      msgRecord.set('status', metaEnviado ? 'enviado_meta' : 'gerado_wame')
      msgRecord.set('data', new Date().toISOString())
      msgRecord.set('empresa_id', ordem.getString('empresa_id'))
      $app.save(msgRecord)
    } catch (_) {}

    return e.json(200, {
      success: true,
      metaEnviado: metaEnviado,
      metaErro: metaErro,
      waMeLink: waMeLink,
      mensagemTexto: mensagemTexto,
      tokenAprovacao: token,
      linkAprovacao: linkAprovacao,
      metaResponse: responseData,
    })
  },
  $apis.requireAuth(),
)
