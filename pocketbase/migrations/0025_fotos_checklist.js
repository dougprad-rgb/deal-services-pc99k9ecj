migrate(
  (app) => {
    // Fotos do checklist como arquivo (WebP), não como texto base64 dentro do JSON da O.S.:
    // ~25% menor só por sair do base64, e o WebP ainda reduz ~30% em relação ao JPEG.
    // O checklist guarda só o endereço do arquivo. Fotos antigas (base64) continuam valendo.
    try {
      app.findCollectionByNameOrId('fotos_checklist')
    } catch (_) {
      const empresas = app.findCollectionByNameOrId('empresas')
      const col = new Collection({
        name: 'fotos_checklist',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: null,
        deleteRule: "@request.auth.id != ''",
        fields: [
          {
            name: 'empresa_id',
            type: 'relation',
            required: true,
            collectionId: empresas.id,
            maxSelect: 1,
            cascadeDelete: true,
          },
          {
            name: 'arquivo',
            type: 'file',
            required: true,
            maxSelect: 1,
            maxSize: 8 * 1024 * 1024,
            mimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
            thumbs: ['200x200'],
          },
          // item = foto de um item do checklist; veiculo = foto geral do veículo
          { name: 'origem', type: 'text' },
          { name: 'placa', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        ],
        indexes: ['CREATE INDEX idx_fotos_checklist_empresa ON fotos_checklist (empresa_id)'],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('fotos_checklist'))
    } catch (_) {}
  },
)
