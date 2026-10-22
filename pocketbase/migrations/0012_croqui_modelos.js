migrate(
  (app) => {
    // Tipo de carroceria por modelo de veículo, para escolher o croqui do checklist.
    // Uma linha por modelo: o que a regra, a IA ou o consultor decidiu fica guardado e
    // vale para todas as lojas (um Argo é hatch em qualquer uma).
    try {
      app.findCollectionByNameOrId('croqui_modelos')
    } catch (_) {
      const col = new Collection({
        name: 'croqui_modelos',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'modelo_normalizado', type: 'text', required: true },
          { name: 'modelo', type: 'text' },
          { name: 'marca', type: 'text' },
          {
            name: 'carroceria',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['hatch', 'seda', 'suv', 'picape_cs', 'picape_cd', 'furgao'],
          },
          // regra: dicionário de modelos; ia: classificado pela IA; manual: corrigido pelo consultor
          {
            name: 'fonte',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['regra', 'ia', 'manual'],
          },
          { name: 'motivo', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_croqui_modelos_nome ON croqui_modelos (modelo_normalizado)',
        ],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('croqui_modelos'))
    } catch (_) {}
  },
)
