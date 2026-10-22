migrate(
  (app) => {
    // Croqui gerado pela foto (serviço de visão), um por modelo de veículo e vista.
    // Gerado uma vez, vale para todos os carros do mesmo modelo, em todas as lojas.
    try {
      app.findCollectionByNameOrId('croquis_modelo')
    } catch (_) {
      const col = new Collection({
        name: 'croquis_modelo',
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
            name: 'vista',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['LATERAL_ESQ', 'LATERAL_DIR', 'FRENTE', 'TRASEIRA'],
          },
          { name: 'carroceria', type: 'text' },
          // { largura, altura, tracos, regioes, espelhado } — mesmo formato do croqui genérico
          { name: 'croqui', type: 'json', required: true, maxSize: 2000000 },
          { name: 'placa_origem', type: 'text' },
          { name: 'avisos', type: 'json' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_croquis_modelo_vista ON croquis_modelo (modelo_normalizado, vista)',
        ],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('croquis_modelo'))
    } catch (_) {}
  },
)
