/**
 * lib/acesso.js — multiempresa com perfil de usuário por empresa.
 *
 *  users.perfis          { idEmpresa: perfil } — fonte da verdade, só alterada por rota
 *  users.empresas        empresas com acesso (qualquer perfil)
 *  users.empresas_gestao empresas onde é administrador ou gerente
 *  users.empresas_admin  empresas onde é administrador
 *  users.empresa_id      empresa padrão (sempre uma da lista)
 *
 * As três listas derivadas existem para as regras do banco (API rules) conferirem o perfil
 * sem ler JSON. Superuser do PocketBase pode tudo.
 */
const PERFIS = ['administrador', 'gerente', 'consultor', 'tecnico']

/** O que cada permissão libera está descrito em src/lib/perfis.ts (mesma tabela). */
const PERMISSOES = {
  operacao: ['administrador', 'gerente', 'consultor', 'tecnico'],
  atendimento: ['administrador', 'gerente', 'consultor'],
  vendas: ['administrador', 'gerente'],
  cadastros: ['administrador', 'gerente'],
  usuarios: ['administrador'],
  integracao: ['administrador'],
}

function ehAdministrador(auth) {
  try {
    return !!auth && auth.collection().name === '_superusers'
  } catch (_) {
    return false
  }
}

function perfisDoUsuario(auth) {
  if (!auth) return {}
  try {
    const p = JSON.parse(auth.getString('perfis') || '{}')
    return p && typeof p === 'object' && !Array.isArray(p) ? p : {}
  } catch (_) {
    return {}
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

/** Perfil na empresa; '' sem acesso. Acesso sem perfil gravado (conta antiga) vale consultor. */
function perfilNaEmpresa(auth, empresaId) {
  if (ehAdministrador(auth)) return 'administrador'
  if (!temAcesso(auth, empresaId)) return ''
  const p = perfisDoUsuario(auth)[String(empresaId)]
  return PERFIS.indexOf(p) >= 0 ? p : 'consultor'
}

function pode(auth, empresaId, permissao) {
  if (ehAdministrador(auth)) return true
  const perfil = perfilNaEmpresa(auth, empresaId)
  return !!perfil && (PERMISSOES[permissao] || []).indexOf(perfil) >= 0
}

/** Tem a permissão em pelo menos uma empresa (ex.: integração, que é única). */
function podeEmAlguma(auth, permissao) {
  if (ehAdministrador(auth)) return true
  return empresasDoUsuario(auth).some((id) => pode(auth, id, permissao))
}

/** Mensagem padrão quando o perfil não permite. */
function semPermissao(e, permissao) {
  const quem = (PERMISSOES[permissao] || []).join(', ')
  return e.json(403, {
    success: false,
    mensagem:
      'Seu perfil nesta empresa não permite esta ação' +
      (quem ? ' (permitido: ' + quem + ').' : '.'),
  })
}

/** Grava os perfis no usuário e recalcula as listas derivadas (não salva). */
function aplicarPerfis(user, perfis) {
  const limpos = {}
  Object.keys(perfis || {}).forEach((id) => {
    if (id && PERFIS.indexOf(perfis[id]) >= 0) limpos[id] = perfis[id]
  })
  const ids = Object.keys(limpos)
  user.set('perfis', limpos)
  user.set('empresas', ids)
  user.set(
    'empresas_gestao',
    ids.filter((id) => limpos[id] === 'administrador' || limpos[id] === 'gerente'),
  )
  user.set(
    'empresas_admin',
    ids.filter((id) => limpos[id] === 'administrador'),
  )
  if (ids.indexOf(user.getString('empresa_id')) < 0) user.set('empresa_id', ids[0] || '')
}

module.exports = {
  PERFIS: PERFIS,
  PERMISSOES: PERMISSOES,
  ehAdministrador: ehAdministrador,
  empresasDoUsuario: empresasDoUsuario,
  perfisDoUsuario: perfisDoUsuario,
  temAcesso: temAcesso,
  perfilNaEmpresa: perfilNaEmpresa,
  pode: pode,
  podeEmAlguma: podeEmAlguma,
  semPermissao: semPermissao,
  aplicarPerfis: aplicarPerfis,
}
