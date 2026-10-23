migrate(
  (app) => {
    // Checklist por marca: quais itens do walkaround do Dealernet entram no checklist de
    // cada montadora. O webservice devolve o mesmo walkaround para todas as marcas; aqui
    // fica a seleção (ex.: só os itens da Volkswagen). Sem registro, entram todos.
    try {
      app.findCollectionByNameOrId('checklist_marcas')
    } catch (_) {
      const col = new Collection({
        name: 'checklist_marcas',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'marca', type: 'text', required: true },
          // Códigos ItemAvaliaUsado_Codigo do walkaround que valem para a marca.
          { name: 'itens', type: 'json', maxSize: 200000 },
          { name: 'ativo', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_checklist_marcas_marca ON checklist_marcas (marca)'],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('checklist_marcas'))
    } catch (_) {}
  },
)
