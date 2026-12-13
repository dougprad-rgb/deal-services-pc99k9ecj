/**
 * Modelo do veículo no kit vira LISTA: um mesmo kit pode valer para vários modelos e/ou
 * famílias inteiras do ERP. Troca o campo único `modelo` (0050) pela lista `modelos` (JSON).
 *
 * Cada item:
 *   { tipo: 'modelo', marca, familia, familia_codigo, modelo_chave, modelo_nome }
 *   { tipo: 'familia', marca, familia, familia_codigo }   // toda a família
 *
 * Vazio = kit vale para qualquer veículo.
 */
migrate(
  (app) => {
    const c = app.findCollectionByNameOrId('kits_catalogo')
    if (c.fields.getByName('modelo')) c.fields.removeByName('modelo')
    if (!c.fields.getByName('modelos'))
      c.fields.add(new JSONField({ name: 'modelos', maxSize: 50000 }))
    app.save(c)
  },
  (app) => {
    const c = app.findCollectionByNameOrId('kits_catalogo')
    if (c.fields.getByName('modelos')) c.fields.removeByName('modelos')
    if (!c.fields.getByName('modelo'))
      c.fields.add(new JSONField({ name: 'modelo', maxSize: 5000 }))
    app.save(c)
  },
)
