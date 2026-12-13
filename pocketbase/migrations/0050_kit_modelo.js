/**
 * Modelo do veículo no kit do catálogo (Cadastro › Catálogo da loja › Kits): campo opcional
 * `modelo` (JSON) com a marca da loja, a família do ERP e o modelo escolhido, tudo do que o
 * cardápio já traz do Dealernet (MODELOVEICULO). Vazio = kit vale para qualquer veículo.
 *
 * Formato:
 *   { marca, familia_codigo, familia, modelo_chave, modelo_nome }
 */
migrate(
  (app) => {
    const c = app.findCollectionByNameOrId('kits_catalogo')
    if (!c.fields.getByName('modelo'))
      c.fields.add(new JSONField({ name: 'modelo', maxSize: 5000 }))
    app.save(c)
  },
  (app) => {
    const c = app.findCollectionByNameOrId('kits_catalogo')
    c.fields.removeByName('modelo')
    app.save(c)
  },
)
