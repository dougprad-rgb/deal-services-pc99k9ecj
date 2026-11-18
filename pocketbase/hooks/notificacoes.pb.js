/**
 * notificacoes.pb.js — notificações para a equipe (lib/notificacoes.js).
 *
 *  A lista é lida direto da coleção (cada usuário vê só as suas; o web acompanha em tempo real):
 *    GET /api/collections/notificacoes/records?filter=empresa_id='...'&sort=-created
 *  POST /backend/v1/notificacoes/lidas  { ids: [...] }  ou  { empresa_id, todas: true }
 *
 * Também registra o autor da O.S. do Dealsys (criado_por) e quem pôs o orçamento para o cliente
 * aprovar (orcamento_por): é quem recebe o aviso quando o cliente aprova.
 */

routerAdd(
  'POST',
  '/backend/v1/notificacoes/lidas',
  (e) => {
    const body = e.requestInfo().body || {}
    const agora = new Date().toISOString()
    let alvos = []
    if (body.todas === true && body.empresa_id) {
      alvos = $app.findRecordsByFilter(
        'notificacoes',
        "usuario_id = {:u} && empresa_id = {:e} && lida_em = ''",
        '',
        1000,
        0,
        { u: e.auth.id, e: String(body.empresa_id) },
      )
    } else if (Array.isArray(body.ids)) {
      body.ids.slice(0, 200).forEach((id) => {
        try {
          const r = $app.findRecordById('notificacoes', String(id))
          if (r.getString('usuario_id') === e.auth.id && !r.getString('lida_em')) alvos.push(r)
        } catch (_) {}
      })
    }
    alvos.forEach((r) => {
      r.set('lida_em', agora)
      $app.save(r)
    })
    return e.json(200, { lidas: alvos.length })
  },
  $apis.requireAuth('users'),
)

// O.S. criada pela equipe (web): guarda quem criou.
onRecordCreateRequest((e) => {
  if (e.auth && e.auth.collection().name === 'users' && !e.record.getString('criado_por')) {
    e.record.set('criado_por', e.auth.id)
  }
  e.next()
}, 'ordens_servico')

// Orçamento posto para o cliente aprovar: guarda quem fez.
onRecordUpdateRequest((e) => {
  if (
    e.auth &&
    e.auth.collection().name === 'users' &&
    e.record.getString('status') === 'aguardando_aprovacao' &&
    e.record.original().getString('status') !== 'aguardando_aprovacao'
  ) {
    e.record.set('orcamento_por', e.auth.id)
  }
  e.next()
}, 'ordens_servico')

// Notificações lidas há mais de 90 dias (e as não lidas há mais de 1 ano) saem do banco.
cronAdd('notificacoes_limpeza', '15 4 * * *', () => {
  const dia = 86400000
  const lidas = new Date(Date.now() - 90 * dia).toISOString().replace('T', ' ')
  const todas = new Date(Date.now() - 365 * dia).toISOString().replace('T', ' ')
  try {
    $app
      .findRecordsByFilter(
        'notificacoes',
        "(lida_em != '' && lida_em < {:lidas}) || created < {:todas}",
        '',
        5000,
        0,
        { lidas: lidas, todas: todas },
      )
      .forEach((r) => $app.delete(r))
  } catch (err) {
    console.log('[notificacoes] limpeza: ' + err)
  }
})
