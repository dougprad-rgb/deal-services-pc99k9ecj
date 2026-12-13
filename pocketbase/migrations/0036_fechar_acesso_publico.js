/**
 * Fecha o acesso sem login às coleções. Antes, "?public=1" abria O.S., clientes, veículos,
 * serviços, peças, fotos e empresas de todas as lojas, e "?token=qualquer" listava as O.S.
 * com o token_aprovacao — com ele, qualquer pessoa alterava a O.S. sem login.
 *
 * A página pública de aprovação (/o/:id?token=) passa a usar as rotas
 * /backend/v1/aprovacao/{id} (hooks/aprovacao_publica.pb.js), que conferem o token no
 * servidor e devolvem só aquela O.S.
 */
const LOJA =
  "@request.auth.id != '' && (empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= empresa_id)"
const ITEM_LOJA =
  "@request.auth.id != '' && (empresa_id = '' || (empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= empresa_id))"
const EMPRESA =
  "@request.auth.id != '' && (id = @request.auth.empresa_id || @request.auth.empresas.id ?= id)"

const NOVAS = {
  ordens_servico: { listRule: LOJA, viewRule: LOJA, updateRule: LOJA },
  servicos_os: { listRule: ITEM_LOJA, viewRule: ITEM_LOJA, updateRule: ITEM_LOJA },
  pecas_os: { listRule: ITEM_LOJA, viewRule: ITEM_LOJA, updateRule: ITEM_LOJA },
  midias: { listRule: ITEM_LOJA, viewRule: ITEM_LOJA },
  clientes: { viewRule: LOJA },
  veiculos: { viewRule: LOJA },
  empresas: { viewRule: EMPRESA },
}

// Regras anteriores, para desfazer a migração.
const PUBLICO = " || @request.query.public = '1'"
const PORTOKEN =
  ' || ordem_id.token_aprovacao = @request.query.token || ordem_id.token_aprovacao = @request.body.token'
const ANTIGAS = {
  ordens_servico: {
    listRule: `(${LOJA}) || @request.query.token != ''`,
    viewRule: `(${LOJA}) || token_aprovacao = @request.query.token${PUBLICO}`,
    updateRule: `(${LOJA}) || token_aprovacao = @request.query.token || token_aprovacao = @request.body.token`,
  },
  servicos_os: {
    listRule: `(${ITEM_LOJA})${PUBLICO}`,
    viewRule: `(${ITEM_LOJA})${PUBLICO}`,
    updateRule: `(${ITEM_LOJA})${PORTOKEN}`,
  },
  pecas_os: {
    listRule: `(${ITEM_LOJA})${PUBLICO}`,
    viewRule: `(${ITEM_LOJA})${PUBLICO}`,
    updateRule: `(${ITEM_LOJA})${PORTOKEN}`,
  },
  midias: { listRule: `(${ITEM_LOJA})${PUBLICO}`, viewRule: `(${ITEM_LOJA})${PUBLICO}` },
  clientes: { viewRule: `(${LOJA})${PUBLICO}` },
  veiculos: { viewRule: `(${LOJA})${PUBLICO}` },
  empresas: { viewRule: `(${EMPRESA})${PUBLICO}` },
}

const aplicar = (app, regras) => {
  for (const nome of Object.keys(regras)) {
    let col
    try {
      col = app.findCollectionByNameOrId(nome)
    } catch (_) {
      continue
    }
    for (const campo of Object.keys(regras[nome])) col[campo] = regras[nome][campo]
    app.save(col)
  }
}

migrate(
  (app) => aplicar(app, NOVAS),
  (app) => aplicar(app, ANTIGAS),
)
