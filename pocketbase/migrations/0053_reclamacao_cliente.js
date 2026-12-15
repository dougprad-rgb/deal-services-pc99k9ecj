/**
 * Reclamação do cliente na O.S.: o que o cliente relata no balcão da recepção (ex.: "barulho na
 * suspensão ao frear"). Texto livre, opcional, gravado pelo checklist do app e exibido no
 * cabeçalho da O.S. no app e no web.
 */
migrate(
  (app) => {
    const c = app.findCollectionByNameOrId('ordens_servico')
    if (!c.fields.getByName('reclamacao_cliente'))
      c.fields.add(new TextField({ name: 'reclamacao_cliente', max: 1000 }))
    app.save(c)
  },
  (app) => {
    const c = app.findCollectionByNameOrId('ordens_servico')
    c.fields.removeByName('reclamacao_cliente')
    app.save(c)
  },
)
