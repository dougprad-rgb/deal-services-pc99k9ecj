/** O.S. do link público de aprovação: confere o token_aprovacao (comparação em tempo constante). */
function ordemDoToken(e) {
  const id = e.request.pathValue('id')
  const token = String(e.requestInfo().query.token || (e.requestInfo().body || {}).token || '')
  if (!id || token.length < 16) return null
  let os
  try {
    os = $app.findRecordById('ordens_servico', id)
  } catch (_) {
    return null
  }
  const guardado = os.getString('token_aprovacao')
  return guardado && $security.equal(guardado, token) ? os : null
}

/** Situações em que a decisão do cliente já foi registrada. */
const DECIDIDA = ['aprovado', 'recusado', 'parcialmente_aprovado', 'concluido']

module.exports = { ordemDoToken, DECIDIDA }
