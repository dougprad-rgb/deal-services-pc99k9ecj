migrate(
  (app) => {
    // Vistoria (walkaround) enviada ao Dealernet para a O.S. aberta do agendamento.
    const ag = app.findCollectionByNameOrId('agendamentos')
    if (!ag.fields.getByName('vistoria_dealernet'))
      ag.fields.add(new TextField({ name: 'vistoria_dealernet' }))
    if (!ag.fields.getByName('vistoria_enviada_em'))
      ag.fields.add(new DateField({ name: 'vistoria_enviada_em' }))
    if (!ag.fields.getByName('vistoria_mensagem'))
      ag.fields.add(new TextField({ name: 'vistoria_mensagem' }))
    app.save(ag)
  },
  (app) => {
    const ag = app.findCollectionByNameOrId('agendamentos')
    ag.fields.removeByName('vistoria_dealernet')
    ag.fields.removeByName('vistoria_enviada_em')
    ag.fields.removeByName('vistoria_mensagem')
    app.save(ag)
  },
)
