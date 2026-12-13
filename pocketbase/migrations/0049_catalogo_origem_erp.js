/**
 * Peças e serviços do catálogo da loja trazidos do ERP (Cadastro › Serviços e Peças):
 * origem = 'erp' (vazio = cadastro manual ou importação de arquivo). Os itens do ERP não
 * entram na fila de envio ao Dealernet (hooks/catalogo_integracao_dispatch.pb.js).
 */
migrate(
  (app) => {
    for (const nome of ['pecas_catalogo', 'servicos_catalogo']) {
      const c = app.findCollectionByNameOrId(nome)
      if (!c.fields.getByName('origem')) c.fields.add(new TextField({ name: 'origem', max: 20 }))
      app.save(c)
    }
  },
  (app) => {
    for (const nome of ['pecas_catalogo', 'servicos_catalogo']) {
      const c = app.findCollectionByNameOrId(nome)
      c.fields.removeByName('origem')
      app.save(c)
    }
  },
)
