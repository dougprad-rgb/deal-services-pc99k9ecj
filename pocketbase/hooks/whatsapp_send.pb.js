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
    const semLic = require(`${__hooks}/lib/licenca.js`).exigirLicenca(e, ordem.getString('empresa_id'))
    if (semLic) return semLic

    // Obter cliente e veículo
    let clienteNome = 'Cliente'
    let clienteTelefone = ''
    let clienteDocumento = ''
    let clienteEmail = ''
    try {
      const cliente = $app.findRecordById('clientes', ordem.getString('cliente_id'))
      clienteNome = cliente.getString('nome')
      clienteTelefone = cliente.getString('telefone')
      clienteDocumento = cliente.getString('documento')
      clienteEmail = cliente.getString('email')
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

    // API oficial (Meta Cloud): número da empresa (Integração > WhatsApp) ou o do servidor.
    // Sem nenhum dos dois, link wa.me.
    const canais = require(`${__hooks}/lib/canais.js`)
    // canal: whatsapp (padrão), email, sms ou link (só o link, para o cliente aprovar na tela
    // do aparelho do consultor).
    const canal = ['email', 'sms', 'link'].indexOf(body.canal) >= 0 ? body.canal : 'whatsapp'
    const cred = canal === 'whatsapp' ? canais.whatsapp(ordem.getString('empresa_id')) : null
    const senhaDica = senha ? senhaLink.dica(senha.tipo) : ''

    let metaEnviado = false
    let responseData = {}
    let metaErro = ''

    if (canal === 'email') {
      if (clienteEmail.indexOf('@') < 0)
        return e.json(200, { success: false, mensagem: 'O cliente não tem e-mail no cadastro.' })
      const esc = (t) =>
        String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      const r = canais.enviarEmail(ordem.getString('empresa_id'), {
        para: clienteEmail,
        assunto: 'Orçamento do ' + veiculoInfo + ' — ' + empresaNome,
        html:
          '<p>' +
          esc(mensagemTexto.split(linkAprovacao)[0]).replace(/\*/g, '').replace(/\n/g, '<br>') +
          '<a href="' +
          linkAprovacao +
          '">Ver e aprovar o orçamento</a></p>' +
          (senhaDica ? '<p>Para abrir, use como senha ' + esc(senhaDica) + '.</p>' : ''),
        nomeLoja: empresaNome,
      })
      if (!r.ok) return e.json(200, { success: false, mensagem: r.erro })
    } else if (canal === 'sms') {
      if (!cleanPhone)
        return e.json(200, { success: false, mensagem: 'O cliente não tem celular no cadastro.' })
      const r = canais.enviarSms(
        ordem.getString('empresa_id'),
        cleanPhone,
        empresaNome +
          ': seu orçamento (' +
          valorFormatado +
          ') está pronto. Veja e aprove: ' +
          linkAprovacao +
          (senhaDica ? ' Para abrir, use ' + senhaDica + '.' : ''),
      )
      if (!r.ok) return e.json(200, { success: false, mensagem: r.erro })
    } else if (canal === 'link') {
      // Nada é enviado: o consultor mostra o orçamento ao cliente no aparelho.
    } else if (cred && cleanPhone) {
      const env = canais.enviarWhatsapp(cred, cleanPhone, mensagemTexto, true)
      if (env.ok) {
        metaEnviado = true
        responseData = env.resposta
        ordem.set('status_envio_whatsapp', 'enviado')
      } else {
        ordem.set('status_envio_whatsapp', 'falha')
        metaErro = env.erro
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
    // Quem enviou é quem recebe o aviso quando o cliente aprovar.
    if (ordem.getString('status') === 'aguardando_aprovacao') {
      require(`${__hooks}/lib/notificacoes.js`).marcarAutor(ordem, e.auth, 'orcamento_por')
    }

    $app.save(ordem)
    if (canal !== 'whatsapp')
      return e.json(200, {
        success: true,
        canal: canal,
        linkAprovacao: linkAprovacao,
        senhaDica: senhaDica,
        mensagem:
          canal === 'email'
            ? 'Orçamento enviado por e-mail para ' + clienteEmail + '.'
            : canal === 'sms'
              ? 'Orçamento enviado por SMS.'
              : '',
      })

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
