/**
 * A integração com o Dealernet é uma só para todas as lojas: qualquer usuário logado vê e
 * edita a mesma configuração (o que muda por loja é o "Código no DMS" do cadastro).
 * Sai o índice único por empresa, que não faz mais sentido.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('integracoes_config')
    const LOGADO = "@request.auth.id != ''"
    col.listRule = LOGADO
    col.viewRule = LOGADO
    col.createRule = LOGADO
    col.updateRule = LOGADO
    col.deleteRule = LOGADO
    col.indexes = (col.indexes || []).filter((i) => i.indexOf('idx_integracoes_config_empresa') < 0)
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('integracoes_config')
    const regra =
      "(@request.auth.id != '' && (empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= empresa_id))"
    col.listRule = regra
    col.viewRule = regra
    col.createRule =
      "(@request.auth.id != '' && (@request.body.empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= @request.body.empresa_id))"
    col.updateRule = regra
    col.deleteRule = regra
    app.save(col)
  },
)
