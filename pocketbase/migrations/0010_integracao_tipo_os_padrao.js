migrate(
  (app) => {
    // O preço de TMO e de peça no Dealernet depende do Tipo de O.S. (cliente, garantia,
    // interna...). O webservice não lista os tipos, então o código padrão fica na configuração.
    const col = app.findCollectionByNameOrId('integracoes_config')
    if (!col.fields.getByName('tipo_os_padrao')) {
      col.fields.add(new NumberField({ name: 'tipo_os_padrao' }))
    }
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('integracoes_config')
    col.fields.removeByName('tipo_os_padrao')
    app.save(col)
  },
)
