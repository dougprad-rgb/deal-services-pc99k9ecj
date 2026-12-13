migrate(
  (app) => {
    // Assinatura também da ordem de serviço, e assinatura presencial (tablet/celular da loja).
    const col = app.findCollectionByNameOrId('assinaturas')
    const tipo = col.fields.getByName('tipo')
    if (tipo && tipo.values.indexOf('os') < 0) tipo.values = tipo.values.concat(['os'])
    // remoto = link enviado ao cliente; presencial = assinado no aparelho da loja.
    if (!col.fields.getByName('modo')) col.fields.add(new TextField({ name: 'modo' }))
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('assinaturas')
    col.fields.removeByName('modo')
    app.save(col)
  },
)
