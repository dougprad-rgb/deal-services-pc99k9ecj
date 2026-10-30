/**
 * E-mail de "esqueci a senha" (app e web):
 *  - o link aponta para o endereço público do sistema (VITE_PUBLIC_URL ou FRONTEND_URL, como
 *    os links do cliente), mesmo que o "Application URL" do PocketBase esteja diferente;
 *  - sem SMTP no servidor, sai pelo SMTP da loja do usuário (Integração > E-mail).
 * O PocketBase responde igual com e-mail cadastrado ou não (não revela quem tem conta).
 */
onMailerRecordPasswordResetSend((e) => {
  const canais = require(`${__hooks}/lib/canais.js`)
  const publico = String($os.getenv('VITE_PUBLIC_URL') || $os.getenv('FRONTEND_URL') || '').replace(
    /\/+$/,
    '',
  )
  const appUrl = String($app.settings().meta.appURL || '').replace(/\/+$/, '')
  if (publico && appUrl && publico !== appUrl) {
    e.message.html = String(e.message.html)
      .split(appUrl + '/redefinir-senha/')
      .join(publico + '/redefinir-senha/')
  }
  if (!canais.smtpDoServidor()) {
    const daLoja = canais.mailerDaEmpresa(e.record.getString('empresa_id'))
    if (daLoja) {
      e.mailer = daLoja.mailer
      e.message.from = daLoja.remetente
    }
  }
  e.next()
}, 'users')
