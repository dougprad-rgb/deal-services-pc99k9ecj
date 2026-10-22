migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')

    // De/Para: liga o código do Dealernet ao que existe no sistema. O webservice do
    // Workflow não lista tipos de O.S. nem kits, então essa relação é mantida aqui.
    try {
      app.findCollectionByNameOrId('de_para')
    } catch (_) {
      const col = new Collection({
        name: 'de_para',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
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
            name: 'tipo',
            type: 'select',
            required: true,
            values: ['tipo_os', 'kit', 'servico', 'peca'],
            maxSelect: 1,
          },
          // Tipo de O.S. e kit: código numérico. Serviço: referência do TMO. Peça: referência.
          { name: 'codigo_dealernet', type: 'text', required: true },
          { name: 'descricao', type: 'text', required: true },
          // Item do catálogo do sistema (kits_catalogo, servicos_catalogo ou pecas_catalogo).
          { name: 'registro_id', type: 'text' },
          { name: 'registro_nome', type: 'text' },
          // Aplicação do kit: usados para sugerir o kit certo para o veículo do atendimento.
          { name: 'marca', type: 'text' },
          { name: 'modelo', type: 'text' },
          { name: 'ano_inicial', type: 'number' },
          { name: 'ano_final', type: 'number' },
          { name: 'km', type: 'number' },
          { name: 'padrao', type: 'bool' },
          { name: 'ativo', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_de_para_codigo ON de_para (empresa_id, tipo, codigo_dealernet)',
          'CREATE INDEX idx_de_para_tipo ON de_para (empresa_id, tipo)',
        ],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('de_para'))
    } catch (_) {}
  },
)
