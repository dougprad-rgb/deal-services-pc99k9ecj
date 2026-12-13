/**
 * App nativo offline: o que o celular grava sem internet chega depois com um identificador
 * gerado no aparelho (id_local). Reenviar o mesmo item (conexão caiu no meio) não duplica.
 *
 *   ordens_servico.id_local   checklist feito no app
 *   fotos_checklist.id_local  foto tirada no app
 */
migrate(
  (app) => {
    for (const nome of ['ordens_servico', 'fotos_checklist']) {
      let col
      try {
        col = app.findCollectionByNameOrId(nome)
      } catch (_) {
        continue
      }
      if (!col.fields.getByName('id_local')) {
        col.fields.add(new TextField({ name: 'id_local', max: 64 }))
      }
      const indice = `idx_${nome}_id_local`
      col.indexes = (col.indexes || []).filter((i) => i.indexOf(indice) < 0)
      col.indexes.push(`CREATE UNIQUE INDEX ${indice} ON ${nome} (id_local) WHERE id_local != ''`)
      app.save(col)
    }
  },
  (app) => {
    for (const nome of ['ordens_servico', 'fotos_checklist']) {
      let col
      try {
        col = app.findCollectionByNameOrId(nome)
      } catch (_) {
        continue
      }
      col.indexes = (col.indexes || []).filter((i) => i.indexOf(`idx_${nome}_id_local`) < 0)
      col.fields.removeByName('id_local')
      app.save(col)
    }
  },
)
