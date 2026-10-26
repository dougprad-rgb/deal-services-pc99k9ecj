/**
 * Agendamento sem placa: o Dealernet aceita agendar sem o veículo cadastrado. A placa é
 * informada depois, na Recepção — o agendamento precisa existir aqui para o checklist.
 */
migrate(
  (app) => {
    let col
    try {
      col = app.findCollectionByNameOrId('agendamentos')
    } catch (_) {
      return
    }
    const campo = col.fields.getByName('placa')
    if (campo) {
      campo.required = false
      app.save(col)
    }
  },
  (app) => {
    let col
    try {
      col = app.findCollectionByNameOrId('agendamentos')
    } catch (_) {
      return
    }
    const campo = col.fields.getByName('placa')
    if (campo) {
      campo.required = true
      app.save(col)
    }
  },
)
