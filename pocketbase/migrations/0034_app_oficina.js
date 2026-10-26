/**
 * App nativo offline na Oficina: serviços, peças e mídias incluídos sem internet chegam
 * depois com o identificador gerado no aparelho (id_local) — reenviar não duplica.
 */
migrate(
  (app) => {
    for (const nome of ['servicos_os', 'pecas_os', 'midias']) {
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
    for (const nome of ['servicos_os', 'pecas_os', 'midias']) {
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
