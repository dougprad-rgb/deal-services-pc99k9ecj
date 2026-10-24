/**
 * lib/acesso.js — multiempresa: o usuário só usa as empresas a que tem acesso
 * (users.empresa_id, a padrão, e users.empresas, a lista). Administrador (superuser) usa todas.
 */
function ehAdministrador(auth) {
  try {
    return !!auth && auth.collection().name === '_superusers'
  } catch (_) {
    return false
  }
}

function empresasDoUsuario(auth) {
  if (!auth) return []
  const lista = auth.getStringSlice('empresas') || []
  const padrao = auth.getString('empresa_id')
  return padrao && lista.indexOf(padrao) < 0 ? [padrao].concat(lista) : lista
}

function temAcesso(auth, empresaId) {
  if (!auth || !empresaId) return false
  if (ehAdministrador(auth)) return true
  return empresasDoUsuario(auth).indexOf(String(empresaId)) >= 0
}

module.exports = {
  ehAdministrador: ehAdministrador,
  empresasDoUsuario: empresasDoUsuario,
  temAcesso: temAcesso,
}
