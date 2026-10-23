migrate(
  (app) => {
    // Vínculo agendamento -> O.S. aberta no Dealernet. Um agendamento abre no máximo
    // uma O.S.: o número fica gravado aqui e bloqueia uma segunda abertura.
    const ag = app.findCollectionByNameOrId('agendamentos')
    if (!ag.fields.getByName('os_dealernet')) ag.fields.add(new TextField({ name: 'os_dealernet' }))
    if (!ag.fields.getByName('os_aberta_em')) ag.fields.add(new DateField({ name: 'os_aberta_em' }))
    // Reserva enquanto a abertura está em andamento: impede dois cliques simultâneos.
    if (!ag.fields.getByName('os_reserva_em'))
      ag.fields.add(new DateField({ name: 'os_reserva_em' }))
    app.save(ag)

    // A O.S. local (a do checklist) também guarda o número da O.S. do Dealernet.
    const os = app.findCollectionByNameOrId('ordens_servico')
    if (!os.fields.getByName('os_dealernet')) os.fields.add(new TextField({ name: 'os_dealernet' }))
    app.save(os)
  },
  (app) => {
    const ag = app.findCollectionByNameOrId('agendamentos')
    ag.fields.removeByName('os_dealernet')
    ag.fields.removeByName('os_aberta_em')
    ag.fields.removeByName('os_reserva_em')
    app.save(ag)
    const os = app.findCollectionByNameOrId('ordens_servico')
    os.fields.removeByName('os_dealernet')
    app.save(os)
  },
)
