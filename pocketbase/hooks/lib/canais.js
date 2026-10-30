/**
 * lib/canais.js — envio ao cliente pelos canais da empresa (coleção canais_envio): e-mail
 * pelo SMTP da loja, SMS pelo provedor da loja e WhatsApp pelo número da loja na API da Meta.
 * Canal sem configuração ativa na loja usa o do servidor (SMTP do PocketBase e variáveis
 * SMS_API_URL/SMS_API_TOKEN e WHATSAPP_API_TOKEN/WHATSAPP_PHONE_NUMBER_ID), como antes.
 */

/** Senhas e tokens: gravados, mas nunca devolvidos à tela. */
const SEGREDOS = ['smtp_senha', 'sms_api_token', 'whatsapp_token']

function ler(empresaId) {
  if (!empresaId) return null
  try {
    return $app.findFirstRecordByFilter('canais_envio', 'empresa_id = {:e}', {
      e: String(empresaId),
    })
  } catch (_) {
    return null
  }
}

/** Configuração para a tela: segredos trocados por "definido ou não". */
function publico(rec) {
  const out = {
    email_ativo: false,
    smtp_host: '',
    smtp_porta: 587,
    smtp_usuario: '',
    smtp_tls: false,
    smtp_auth: 'PLAIN',
    remetente_email: '',
    remetente_nome: '',
    sms_ativo: false,
    sms_api_url: '',
    whatsapp_ativo: false,
    whatsapp_phone_number_id: '',
  }
  if (rec) {
    for (const k in out) {
      const v = rec.get(k)
      if (v !== null && v !== undefined && v !== '' && v !== 0) out[k] = v
    }
  }
  for (const s of SEGREDOS) out[s + '_definido'] = !!(rec && rec.getString(s))
  // O que vale hoje para cada canal (a loja ou o servidor).
  out.origem = {
    email: out.email_ativo ? 'empresa' : smtpDoServidor() ? 'servidor' : '',
    sms: out.sms_ativo ? 'empresa' : $os.getenv('SMS_API_URL') ? 'servidor' : '',
    whatsapp: out.whatsapp_ativo
      ? 'empresa'
      : $os.getenv('WHATSAPP_API_TOKEN') && $os.getenv('WHATSAPP_PHONE_NUMBER_ID')
        ? 'servidor'
        : '',
  }
  return out
}

function smtpDoServidor() {
  try {
    return !!$app.settings().smtp.enabled
  } catch (_) {
    return false
  }
}

/**
 * Cliente de e-mail com o SMTP da loja. O JSVM só cria cliente com o SMTP das configurações
 * do PocketBase, e o cliente copia os dados ao ser criado: o SMTP da loja entra só durante a
 * criação (sem nenhuma espera entre trocar e devolver) e o do servidor volta em seguida.
 */
function clienteSmtpDaLoja(rec) {
  const smtp = $app.settings().smtp
  const antes = {
    enabled: smtp.enabled,
    host: smtp.host,
    port: smtp.port,
    username: smtp.username,
    password: smtp.password,
    authMethod: smtp.authMethod,
    tls: smtp.tls,
  }
  try {
    smtp.enabled = true
    smtp.host = rec.getString('smtp_host')
    smtp.port = rec.getInt('smtp_porta') || 587
    smtp.username = rec.getString('smtp_usuario')
    smtp.password = rec.getString('smtp_senha')
    smtp.authMethod = rec.getString('smtp_auth') || 'PLAIN'
    smtp.tls = rec.getBool('smtp_tls')
    return $app.newMailClient()
  } finally {
    smtp.enabled = antes.enabled
    smtp.host = antes.host
    smtp.port = antes.port
    smtp.username = antes.username
    smtp.password = antes.password
    smtp.authMethod = antes.authMethod
    smtp.tls = antes.tls
  }
}

/**
 * E-mail ao cliente. { para, assunto, html, nomeLoja } → { ok, erro, origem }.
 * origem: 'empresa' (SMTP da loja) ou 'servidor' (SMTP do PocketBase).
 */
function enviarEmail(empresaId, msg) {
  const rec = ler(empresaId)
  const daLoja = !!(rec && rec.getBool('email_ativo') && rec.getString('smtp_host'))
  if (!daLoja && !smtpDoServidor()) {
    return {
      ok: false,
      origem: '',
      erro: 'O e-mail da empresa não está configurado (Integração > E-mail).',
    }
  }
  try {
    const meta = $app.settings().meta
    const cliente = daLoja ? clienteSmtpDaLoja(rec) : $app.newMailClient()
    const remetente =
      (daLoja && rec.getString('remetente_email')) ||
      (daLoja && rec.getString('smtp_usuario')) ||
      meta.senderAddress
    const nome = (daLoja && rec.getString('remetente_nome')) || msg.nomeLoja || meta.senderName
    cliente.send(
      new MailerMessage({
        from: { address: remetente, name: nome },
        to: [{ address: msg.para }],
        subject: msg.assunto,
        html: msg.html,
      }),
    )
    return { ok: true, origem: daLoja ? 'empresa' : 'servidor', erro: '' }
  } catch (err) {
    return { ok: false, origem: daLoja ? 'empresa' : 'servidor', erro: String(err) }
  }
}

/**
 * Cliente de e-mail e remetente da loja, para mensagens do próprio PocketBase (ex.: redefinição
 * de senha) quando o servidor não tem SMTP. null sem e-mail ativo na loja.
 */
function mailerDaEmpresa(empresaId) {
  const rec = ler(empresaId)
  if (!rec || !rec.getBool('email_ativo') || !rec.getString('smtp_host')) return null
  return {
    mailer: clienteSmtpDaLoja(rec),
    remetente: {
      address: rec.getString('remetente_email') || rec.getString('smtp_usuario'),
      name: rec.getString('remetente_nome') || 'Dealsys Services',
    },
  }
}

/** SMS ao cliente (fone com DDI 55). → { ok, erro, origem }. */
function enviarSms(empresaId, fone, texto) {
  const rec = ler(empresaId)
  const daLoja = !!(rec && rec.getBool('sms_ativo') && rec.getString('sms_api_url'))
  const url = daLoja ? rec.getString('sms_api_url') : $os.getenv('SMS_API_URL') || ''
  const token = daLoja ? rec.getString('sms_api_token') : $os.getenv('SMS_API_TOKEN') || ''
  if (!url) {
    return {
      ok: false,
      origem: '',
      erro: 'O SMS da empresa não está configurado (Integração > SMS).',
    }
  }
  try {
    const resp = $http.send({
      url: url,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token ? 'Bearer ' + token : '',
      },
      body: JSON.stringify({ to: fone, message: String(texto).slice(0, 300) }),
      timeout: 20,
    })
    const ok = resp.statusCode >= 200 && resp.statusCode < 300
    return {
      ok: ok,
      origem: daLoja ? 'empresa' : 'servidor',
      erro: ok ? '' : 'O provedor de SMS respondeu HTTP ' + resp.statusCode + '.',
    }
  } catch (err) {
    return { ok: false, origem: daLoja ? 'empresa' : 'servidor', erro: 'Falha no provedor: ' + err }
  }
}

/** Credenciais do WhatsApp (Meta) da loja ou do servidor; null sem API configurada. */
function whatsapp(empresaId) {
  const rec = ler(empresaId)
  if (
    rec &&
    rec.getBool('whatsapp_ativo') &&
    rec.getString('whatsapp_token') &&
    rec.getString('whatsapp_phone_number_id')
  ) {
    return {
      token: rec.getString('whatsapp_token'),
      phoneId: rec.getString('whatsapp_phone_number_id'),
      origem: 'empresa',
    }
  }
  const token = $os.getenv('WHATSAPP_API_TOKEN') || ''
  const phoneId = $os.getenv('WHATSAPP_PHONE_NUMBER_ID') || ''
  return token && phoneId ? { token: token, phoneId: phoneId, origem: 'servidor' } : null
}

/** Mensagem de texto pela API da Meta. → { ok, erro }. */
function enviarWhatsapp(cred, fone, texto, comPrevia) {
  try {
    const resp = $http.send({
      url: 'https://graph.facebook.com/v19.0/' + cred.phoneId + '/messages',
      method: 'POST',
      headers: { Authorization: 'Bearer ' + cred.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: fone,
        type: 'text',
        text: { preview_url: !!comPrevia, body: texto },
      }),
      timeout: 20,
    })
    if (resp.statusCode >= 200 && resp.statusCode < 300) {
      return { ok: true, erro: '', resposta: resp.json }
    }
    const erro = (resp.json && resp.json.error) || {}
    return {
      ok: false,
      erro: 'A Meta respondeu HTTP ' + resp.statusCode + (erro.message ? ': ' + erro.message : ''),
    }
  } catch (err) {
    return { ok: false, erro: 'Falha ao falar com a Meta: ' + err }
  }
}

module.exports = {
  SEGREDOS: SEGREDOS,
  ler: ler,
  publico: publico,
  enviarEmail: enviarEmail,
  mailerDaEmpresa: mailerDaEmpresa,
  smtpDoServidor: smtpDoServidor,
  enviarSms: enviarSms,
  whatsapp: whatsapp,
  enviarWhatsapp: enviarWhatsapp,
}
