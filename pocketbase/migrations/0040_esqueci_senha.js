/**
 * "Esqueci a senha" (app e web): e-mail em português com o link para a página do sistema
 * (/redefinir-senha/{TOKEN}, no web), em vez da página do painel do PocketBase. O hook
 * hooks/senha_reset.pb.js troca o endereço pelo público e, sem SMTP no servidor, envia pelo
 * SMTP da loja do usuário.
 *
 * Limite por IP para não virar disparador de e-mails: 3 pedidos e 10 confirmações por minuto.
 */
const ASSUNTO = 'Redefinição de senha — Dealsys Services'
const CORPO =
  '<div style="font-family:Arial,sans-serif;font-size:15px;color:#0f172a">' +
  '<p>Olá!</p>' +
  '<p>Recebemos um pedido para redefinir a senha da sua conta no Dealsys Services.</p>' +
  '<p><a href="{APP_URL}/redefinir-senha/{TOKEN}" target="_blank" rel="noopener" ' +
  'style="display:inline-block;padding:12px 20px;border-radius:10px;background:#2563EB;color:#fff;' +
  'text-decoration:none;font-weight:bold">Criar nova senha</a></p>' +
  '<p>O link vale por 30 minutos. Se não foi você, ignore este e-mail: a senha continua a mesma.</p>' +
  '</div>'

const REGRAS_NOVAS = [
  { label: '*:requestPasswordReset', audience: '@guest', duration: 60, maxRequests: 3 },
  { label: '*:confirmPasswordReset', audience: '@guest', duration: 60, maxRequests: 10 },
]

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')
    users.resetPasswordTemplate.subject = ASSUNTO
    users.resetPasswordTemplate.body = CORPO
    // Token do link: 30 minutos.
    users.passwordResetToken.duration = 1800
    app.save(users)

    const s = app.settings()
    const atuais = (s.rateLimits.rules || []).filter(
      (r) => !REGRAS_NOVAS.some((n) => n.label === r.label && n.audience === r.audience),
    )
    s.rateLimits.rules = REGRAS_NOVAS.concat(atuais)
    app.save(s)
  },
  (app) => {
    const s = app.settings()
    s.rateLimits.rules = (s.rateLimits.rules || []).filter(
      (r) => !REGRAS_NOVAS.some((n) => n.label === r.label && n.audience === r.audience),
    )
    app.save(s)
  },
)
