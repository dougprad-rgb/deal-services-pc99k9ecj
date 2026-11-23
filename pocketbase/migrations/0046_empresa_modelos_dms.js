/**
 * Modelos de documento da loja no Dealernet, no cadastro da empresa: O.S., orçamento e
 * requisição (o de checklist já existe em modelo_checklist_dms). Lidos dos parâmetros da
 * oficina do Dealernet quando possível; senão, digitados no cadastro.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('empresas')
    ;['modelo_os_dms', 'modelo_orcamento_dms', 'modelo_requisicao_dms'].forEach((nome) => {
      if (!col.fields.getByName(nome)) col.fields.add(new TextField({ name: nome, max: 60 }))
    })
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('empresas')
    ;['modelo_os_dms', 'modelo_orcamento_dms', 'modelo_requisicao_dms'].forEach((nome) => {
      if (col.fields.getByName(nome)) col.fields.removeByName(nome)
    })
    app.save(col)
  },
)
