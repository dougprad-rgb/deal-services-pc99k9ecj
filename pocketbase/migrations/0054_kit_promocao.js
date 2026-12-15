/**
 * Promoção no kit e alçada de desconto da loja.
 *
 *  - empresas.desconto_maximo_percentual: desconto máximo que a loja dá sem aprovação, o mesmo
 *    configurado no Dealernet (acima dele o ERP deixa o desconto "pendente de aprovação").
 *    0 ou vazio = não configurado (só vale o limite de 0 a 100%).
 *  - kits_catalogo.validade_inicio / validade_fim: período da promoção (opcional). Fora dele o
 *    kit não é oferecido na O.S.; sem datas, o kit vale sempre.
 */
migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    if (!empresas.fields.getByName('desconto_maximo_percentual'))
      empresas.fields.add(
        new NumberField({ name: 'desconto_maximo_percentual', min: 0, max: 100 }),
      )
    app.save(empresas)

    const kits = app.findCollectionByNameOrId('kits_catalogo')
    if (!kits.fields.getByName('validade_inicio'))
      kits.fields.add(new DateField({ name: 'validade_inicio' }))
    if (!kits.fields.getByName('validade_fim'))
      kits.fields.add(new DateField({ name: 'validade_fim' }))
    app.save(kits)
  },
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    empresas.fields.removeByName('desconto_maximo_percentual')
    app.save(empresas)
    const kits = app.findCollectionByNameOrId('kits_catalogo')
    kits.fields.removeByName('validade_inicio')
    kits.fields.removeByName('validade_fim')
    app.save(kits)
  },
)
