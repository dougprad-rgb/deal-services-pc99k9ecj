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

/**
 * Senha do link: CPF/CNPJ do cliente da O.S. (ou o celular). Devolve null quando liberado,
 * ou { status, corpo } para responder.
 */
function exigirSenha(e, os) {
  const senha = require(`${__hooks}/lib/senha_link.js`)
  let doc = ''
  let fone = ''
  try {
    const cli = $app.findRecordById('clientes', os.getString('cliente_id'))
    doc = cli.getString('documento')
    fone = cli.getString('telefone')
  } catch (_) {}
  return senha.conferir(e, os, senha.senhaEsperada(doc, fone))
}

/** Situações em que a decisão do cliente já foi registrada. */
const DECIDIDA = ['aprovado', 'recusado', 'parcialmente_aprovado', 'concluido']

module.exports = { ordemDoToken, exigirSenha, DECIDIDA }
