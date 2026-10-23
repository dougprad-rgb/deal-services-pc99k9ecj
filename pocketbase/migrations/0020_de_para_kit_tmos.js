migrate(
  (app) => {
    // Composição do kit (referências dos TMOs), lida do Dealernet (OFICINAKIT) e guardada
    // para achar o kit que contém o TMO do agendamento sem consultar todos os kits a cada vez.
    const col = app.findCollectionByNameOrId('de_para')
    if (!col.fields.getByName('kit_tmos')) col.fields.add(new JSONField({ name: 'kit_tmos' }))
    if (!col.fields.getByName('kit_tmos_em')) col.fields.add(new DateField({ name: 'kit_tmos_em' }))
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('de_para')
    col.fields.removeByName('kit_tmos')
    col.fields.removeByName('kit_tmos_em')
    app.save(col)
  },
)
