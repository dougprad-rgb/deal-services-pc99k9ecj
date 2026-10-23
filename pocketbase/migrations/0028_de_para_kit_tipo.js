migrate(
  (app) => {
    // Tipo do kit para a venda: 'obrigatorio' (revisão programada) ou 'opcional'
    // (serviço adicional). Vazio = automático: kit com km de revisão é obrigatório.
    const col = app.findCollectionByNameOrId('de_para')
    if (!col.fields.getByName('kit_tipo')) col.fields.add(new TextField({ name: 'kit_tipo' }))
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('de_para')
    col.fields.removeByName('kit_tipo')
    app.save(col)
  },
)
