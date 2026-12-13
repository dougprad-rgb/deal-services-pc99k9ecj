migrate(
  (app) => {
    // Fotos do checklist só para usuários logados: o arquivo protegido exige um token de
    // arquivo (curto, pedido pela aplicação) além do endereço.
    const col = app.findCollectionByNameOrId('fotos_checklist')
    const arquivo = col.fields.getByName('arquivo')
    arquivo.protected = true
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('fotos_checklist')
    col.fields.getByName('arquivo').protected = false
    app.save(col)
  },
)
