/**
 * Número da O.S. no Dealernet na O.S. local.
 *
 *  - ordens_servico.os_numero: o número que o consultor conhece (ex.: 105347). os_dealernet
 *    continua guardando a chave interna (ex.: 557086), usada nas chamadas ao ERP.
 */
migrate(
  (app) => {
    const os = app.findCollectionByNameOrId('ordens_servico')
    if (!os.fields.getByName('os_numero'))
      os.fields.add(new NumberField({ name: 'os_numero', min: 0, onlyInt: true }))
    app.save(os)
  },
  (app) => {
    const os = app.findCollectionByNameOrId('ordens_servico')
    os.fields.removeByName('os_numero')
    app.save(os)
  },
)
