migrate(
  (app) => {
    // O webservice do Dealernet Workflow (aws_oficina.aspx) é SOAP e autentica por
    // usuário + senha em cada chamada. `api_key` continua valendo só para os webhooks de entrada.
    const col = app.findCollectionByNameOrId('integracoes_config')
    const novos = ['usuario_api', 'senha_api']
    for (let i = 0; i < novos.length; i++) {
      if (!col.fields.getByName(novos[i])) {
        col.fields.add(new TextField({ name: novos[i] }))
      }
    }
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('integracoes_config')
    col.fields.removeByName('usuario_api')
    col.fields.removeByName('senha_api')
    app.save(col)
  },
)
