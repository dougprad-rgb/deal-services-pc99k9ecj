/**
 * empresas_acesso.pb.js — multiempresa com perfil de usuário por empresa.
 *
 *  - Quem cadastra uma empresa vira administrador dela.
 *  - GET  /backend/v1/empresas/{id}/usuarios   usuários da empresa e o perfil de cada um
 *  - POST /backend/v1/empresas/{id}/usuarios   { email, acao: 'incluir' | 'alterar' | 'remover', perfil }
 *    Só o administrador da empresa gerencia; a empresa nunca fica sem administrador.
 */

onRecordCreateRequest((e) => {
  e.next()
  try {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    if (!e.auth || acesso.ehAdministrador(e.auth)) return
    const u = $app.findRecordById('users', e.auth.id)
    const perfis = acesso.perfisDoUsuario(u)
    // Contas antigas: o acesso que já tinham entra na lista de perfis antes de recalcular.
    acesso.empresasDoUsuario(u).forEach((id) => {
      if (!perfis[id]) perfis[id] = 'consultor'
    })
    perfis[e.record.id] = 'administrador'
    acesso.aplicarPerfis(u, perfis)
    if (!u.getString('empresa_id')) u.set('empresa_id', e.record.id)
    $app.save(u)
  } catch (err) {
    console.log('[multiempresa] não foi possível dar acesso à empresa nova: ' + err)
  }
}, 'empresas')

routerAdd(
  'GET',
  '/backend/v1/empresas/{id}/usuarios',
  (e) => {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    const id = e.request.pathValue('id')
    if (!acesso.pode(e.auth, id, 'usuarios')) return acesso.semPermissao(e, 'usuarios')
    const usuarios = $app
      .findRecordsByFilter('users', 'empresa_id = {:id} || empresas.id ?= {:id}', 'name', 500, 0, {
        id: id,
      })
      .map((u) => ({
        id: u.id,
        nome: u.getString('name'),
        email: u.getString('email'),
        perfil: acesso.perfilNaEmpresa(u, id),
        padrao: u.getString('empresa_id') === id,
        voce: !!e.auth && u.id === e.auth.id,
      }))
    return e.json(200, { usuarios: usuarios })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/empresas/{id}/usuarios',
  (e) => {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    const id = e.request.pathValue('id')
    if (!acesso.pode(e.auth, id, 'usuarios')) return acesso.semPermissao(e, 'usuarios')

    const body = e.requestInfo().body || {}
    const acao = body.acao || 'incluir'
    const perfil = String(body.perfil || 'consultor')
    if (acao !== 'remover' && acesso.PERFIS.indexOf(perfil) < 0) {
      return e.json(400, { mensagem: 'Perfil inválido: ' + perfil + '.' })
    }
    const email = String(body.email || '')
      .trim()
      .toLowerCase()
    let u
    try {
      u = $app.findAuthRecordByEmail('users', email)
    } catch (_) {
      return e.json(404, {
        mensagem:
          'Nenhum usuário com o e-mail ' + email + '. Peça para a pessoa criar a conta antes.',
      })
    }

    const perfis = acesso.perfisDoUsuario(u)
    // Contas antigas: acesso sem perfil gravado entra como consultor antes de recalcular.
    acesso.empresasDoUsuario(u).forEach((emp) => {
      if (!perfis[emp]) perfis[emp] = 'consultor'
    })
    const perfilAtual = perfis[id] || ''
    const nome = u.getString('name') || email

    // A empresa precisa continuar com pelo menos um administrador.
    const deixaDeSerAdmin =
      perfilAtual === 'administrador' && (acao === 'remover' || perfil !== 'administrador')
    if (deixaDeSerAdmin) {
      const admins = $app.findRecordsByFilter('users', 'empresas_admin.id ?= {:id}', '', 2, 0, {
        id: id,
      })
      if (admins.length < 2) {
        return e.json(400, {
          mensagem:
            'A empresa precisa de pelo menos um administrador. Dê o perfil de administrador a outra pessoa antes.',
        })
      }
    }

    if (acao === 'remover') {
      if (!perfilAtual)
        return e.json(200, { mensagem: nome + ' já não tinha acesso a esta empresa.' })
      delete perfis[id]
      acesso.aplicarPerfis(u, perfis)
      $app.save(u)
      return e.json(200, { mensagem: nome + ' não tem mais acesso a esta empresa.' })
    }

    if (acao === 'alterar' && !perfilAtual) {
      return e.json(400, { mensagem: nome + ' não tem acesso a esta empresa.' })
    }

    perfis[id] = perfil
    acesso.aplicarPerfis(u, perfis)
    if (!u.getString('empresa_id')) u.set('empresa_id', id)
    $app.save(u)
    return e.json(200, {
      mensagem:
        acao === 'alterar' || perfilAtual
          ? nome + ' agora é ' + perfil + ' nesta empresa.'
          : nome + ' agora tem acesso a esta empresa como ' + perfil + '.',
    })
  },
  $apis.requireAuth(),
)
