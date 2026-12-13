/**
 * Canais de envio da empresa (e-mail, SMS e WhatsApp), configurados pela tela Integração.
 * Só quem tem a permissão "integracao" na loja (administrador).
 *
 *  GET  /backend/v1/canais/{empresa}          configuração, sem senha nem token
 *  POST /backend/v1/canais/{empresa}          grava; segredo em branco mantém o atual e
 *                                             limpar_<segredo>: true apaga
 *  POST /backend/v1/canais/{empresa}/testar   { canal, destino } envia uma mensagem de teste
 */
routerAdd(
  'GET',
  '/backend/v1/canais/{empresa}',
  (e) => {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    const canais = require(`${__hooks}/lib/canais.js`)
    const empresaId = e.request.pathValue('empresa')
    if (!acesso.pode(e.auth, empresaId, 'integracao')) return acesso.semPermissao(e, 'integracao')
    return e.json(200, { success: true, canais: canais.publico(canais.ler(empresaId)) })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/canais/{empresa}',
  (e) => {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    const canais = require(`${__hooks}/lib/canais.js`)
    const empresaId = e.request.pathValue('empresa')
    if (!acesso.pode(e.auth, empresaId, 'integracao')) return acesso.semPermissao(e, 'integracao')
    try {
      $app.findRecordById('empresas', empresaId)
    } catch (_) {
      return e.json(404, { success: false, mensagem: 'Empresa não encontrada.' })
    }
    const b = e.requestInfo().body || {}
    const texto = (v) => String(v === undefined || v === null ? '' : v).trim()

    let rec = canais.ler(empresaId)
    if (!rec) {
      rec = new Record($app.findCollectionByNameOrId('canais_envio'))
      rec.set('empresa_id', empresaId)
    }
    const CAMPOS = {
      email_ativo: 'bool',
      smtp_host: 'texto',
      smtp_porta: 'numero',
      smtp_usuario: 'texto',
      smtp_tls: 'bool',
      smtp_auth: 'texto',
      remetente_email: 'texto',
      remetente_nome: 'texto',
      sms_ativo: 'bool',
      sms_api_url: 'texto',
      whatsapp_ativo: 'bool',
      whatsapp_phone_number_id: 'texto',
    }
    for (const k in CAMPOS) {
      if (!(k in b)) continue
      if (CAMPOS[k] === 'bool') rec.set(k, !!b[k])
      else if (CAMPOS[k] === 'numero') rec.set(k, parseInt(b[k], 10) || 0)
      else rec.set(k, texto(b[k]))
    }
    for (const s of canais.SEGREDOS) {
      if (b['limpar_' + s]) rec.set(s, '')
      else if (texto(b[s])) rec.set(s, texto(b[s]))
    }

    // O canal ativo precisa do mínimo para funcionar.
    const faltas = []
    if (rec.getBool('email_ativo')) {
      if (!rec.getString('smtp_host')) faltas.push('servidor SMTP')
      if (!rec.getInt('smtp_porta')) faltas.push('porta SMTP')
      if (!rec.getString('remetente_email') && rec.getString('smtp_usuario').indexOf('@') < 0) {
        faltas.push('e-mail do remetente')
      }
    }
    if (rec.getBool('sms_ativo')) {
      if (!/^https:\/\//i.test(rec.getString('sms_api_url'))) {
        faltas.push('endereço (https) da API de SMS')
      }
    }
    if (rec.getBool('whatsapp_ativo')) {
      if (!rec.getString('whatsapp_phone_number_id')) faltas.push('ID do número do WhatsApp')
      if (!rec.getString('whatsapp_token')) faltas.push('token do WhatsApp')
    }
    if (faltas.length) {
      return e.json(400, { success: false, mensagem: 'Falta informar: ' + faltas.join(', ') + '.' })
    }

    try {
      $app.save(rec)
    } catch (err) {
      return e.json(400, { success: false, mensagem: 'Dados inválidos: ' + err })
    }
    return e.json(200, { success: true, canais: canais.publico(rec) })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/canais/{empresa}/testar',
  (e) => {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    const canais = require(`${__hooks}/lib/canais.js`)
    const tel = require(`${__hooks}/lib/telefone.js`)
    const empresaId = e.request.pathValue('empresa')
    if (!acesso.pode(e.auth, empresaId, 'integracao')) return acesso.semPermissao(e, 'integracao')
    const b = e.requestInfo().body || {}
    const destino = String(b.destino || '').trim()
    let loja = ''
    try {
      loja = $app.findRecordById('empresas', empresaId).getString('nome')
    } catch (_) {}
    const texto = 'Teste de envio do Dealsys Services' + (loja ? ' (' + loja + ')' : '') + '.'

    let r
    if (b.canal === 'email') {
      if (destino.indexOf('@') < 0) {
        return e.json(400, { success: false, mensagem: 'Informe o e-mail de destino.' })
      }
      r = canais.enviarEmail(empresaId, {
        para: destino,
        assunto: 'Teste de envio — Dealsys Services',
        html: '<p>' + texto + '</p><p>Se você recebeu este e-mail, o envio está funcionando.</p>',
        nomeLoja: loja,
      })
    } else if (b.canal === 'sms' || b.canal === 'whatsapp') {
      const fone = tel.whatsapp(destino)
      if (!tel.valido(fone)) {
        return e.json(400, { success: false, mensagem: 'Informe o celular com DDD.' })
      }
      if (b.canal === 'sms') {
        r = canais.enviarSms(empresaId, fone, texto)
      } else {
        const cred = canais.whatsapp(empresaId)
        r = cred
          ? Object.assign(canais.enviarWhatsapp(cred, fone, texto, false), { origem: cred.origem })
          : {
              ok: false,
              erro: 'O WhatsApp da empresa não está configurado (Integração > WhatsApp).',
            }
      }
    } else {
      return e.json(400, { success: false, mensagem: 'Canal inválido.' })
    }
    return e.json(200, {
      success: r.ok,
      origem: r.origem || '',
      mensagem: r.ok ? 'Mensagem de teste enviada para ' + destino + '.' : r.erro,
    })
  },
  $apis.requireAuth(),
)
