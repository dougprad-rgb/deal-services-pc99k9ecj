migrate(
  (app) => {
    // Todos os orçamentos do agendamento: o primeiro (que vira a O.S.) e os complementares.
    // [{ codigo, complementar, gerado_em, enviado_em, mensagem, os, convertido_em }]
    const ag = app.findCollectionByNameOrId('agendamentos')
    if (!ag.fields.getByName('orcamentos'))
      ag.fields.add(new JSONField({ name: 'orcamentos', maxSize: 200000 }))
    app.save(ag)
  },
  (app) => {
    const ag = app.findCollectionByNameOrId('agendamentos')
    ag.fields.removeByName('orcamentos')
    app.save(ag)
  },
)
