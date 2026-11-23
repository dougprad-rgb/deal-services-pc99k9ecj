/**
 * O checklist de entrada vai junto da assinatura da O.S.: o cliente (ou o condutor que deixou o
 * veículo) assina a O.S. e as condições do veículo na chegada, com as avarias.
 *
 * assinaturas.checklist_os_id: O.S. do Dealsys com o checklist anexado ao documento assinado.
 * assinaturas.conteudo_hash: identifica o checklist assinado (alterado depois, pede nova).
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('assinaturas')
    if (!col.fields.getByName('conteudo_hash')) {
      col.fields.add(new TextField({ name: 'conteudo_hash', max: 100 }))
    }
    if (!col.fields.getByName('checklist_os_id')) {
      col.fields.add(new TextField({ name: 'checklist_os_id', max: 30 }))
    }
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('assinaturas')
    ;['conteudo_hash', 'checklist_os_id'].forEach((nome) => {
      if (col.fields.getByName(nome)) col.fields.removeByName(nome)
    })
    app.save(col)
  },
)
