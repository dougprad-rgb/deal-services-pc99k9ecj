/**
 * empresas_acesso.pb.js — multiempresa.
 *
 *  - Quem cadastra uma empresa passa a ter acesso a ela.
 *  - GET  /backend/v1/empresas/{id}/usuarios   usuários com acesso à empresa
 *  - POST /backend/v1/empresas/{id}/usuarios   { email, acao: 'incluir' | 'remover' }
 *    Só quem tem acesso à empresa pode incluir ou retirar pessoas dela.
 */

onRecordCreateRequest((e) => {
  e.next()
  try {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    if (!e.auth || acesso.ehAdministrador(e.auth)) return
    const u = $app.findRecordById('users', e.auth.id)
    const lista = u.getStringSlice('empresas')
    if (lista.indexOf(e.record.id) < 0) lista.push(e.record.id)
    u.set('empresas', lista)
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
    if (!acesso.temAcesso(e.auth, id)) {
      return e.json(403, { mensagem: 'Você não tem acesso a esta empresa.' })
    }
    const usuarios = $app
      .findRecordsByFilter('users', 'empresa_id = {:id} || empresas.id ?= {:id}', 'name', 500, 0, {
        id: id,
      })
      .map((u) => ({
        id: u.id,
        nome: u.getString('name'),
        email: u.getString('email'),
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
    if (!acesso.temAcesso(e.auth, id)) {
      return e.json(403, { mensagem: 'Você não tem acesso a esta empresa.' })
    }
    const body = e.requestInfo().body || {}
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
    const lista = u.getStringSlice('empresas')
    if (body.acao === 'remover') {
      const resto = lista.filter((x) => x !== id)
      u.set('empresas', resto)
      // A empresa padrão não pode ser uma que a pessoa perdeu.
      if (u.getString('empresa_id') === id) u.set('empresa_id', resto[0] || '')
      $app.save(u)
      return e.json(200, { mensagem: u.getString('name') + ' não tem mais acesso a esta empresa.' })
    }
    if (lista.indexOf(id) < 0) lista.push(id)
    u.set('empresas', lista)
    if (!u.getString('empresa_id')) u.set('empresa_id', id)
    $app.save(u)
    return e.json(200, {
      mensagem: (u.getString('name') || email) + ' agora tem acesso a esta empresa.',
    })
  },
  $apis.requireAuth(),
)
