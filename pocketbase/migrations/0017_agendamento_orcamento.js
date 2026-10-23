migrate(
  (app) => {
    // Orçamento gerado no Dealernet (operação ORCAMENTO) a partir do agendamento.
    const ag = app.findCollectionByNameOrId('agendamentos')
    if (!ag.fields.getByName('orcamento_dealernet'))
      ag.fields.add(new TextField({ name: 'orcamento_dealernet' }))
    if (!ag.fields.getByName('orcamento_em')) ag.fields.add(new DateField({ name: 'orcamento_em' }))
    if (!ag.fields.getByName('orcamento_enviado_em'))
      ag.fields.add(new DateField({ name: 'orcamento_enviado_em' }))
    if (!ag.fields.getByName('orcamento_mensagem'))
      ag.fields.add(new TextField({ name: 'orcamento_mensagem' }))
    app.save(ag)
  },
  (app) => {
    const ag = app.findCollectionByNameOrId('agendamentos')
    ag.fields.removeByName('orcamento_dealernet')
    ag.fields.removeByName('orcamento_em')
    ag.fields.removeByName('orcamento_enviado_em')
    ag.fields.removeByName('orcamento_mensagem')
    app.save(ag)
  },
)
