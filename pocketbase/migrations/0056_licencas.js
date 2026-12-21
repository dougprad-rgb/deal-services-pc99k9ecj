/**
 * Licenciamento por empresa. O sistema é comercializado: cada empresa só opera com uma
 * licença ativa. A coleção é controlada pelo fornecedor (todas as regras = null, ou seja,
 * só superusuários criam/alteram/removem licenças pelo painel administrativo).
 *
 * Uma empresa está licenciada quando existe um registro em `licencas` com status = 'ativa'
 * e (validade vazia OU validade >= hoje). Ver hooks/lib/licenca.js e o guard nos endpoints
 * operacionais (HTTP 402 quando a empresa está sem licença).
 */
migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    const col = new Collection({
      name: 'licencas',
      type: 'base',
      // Controlado pelo fornecedor: ninguém da aplicação lê/escreve; só superusuários.
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'empresa_id',
          type: 'relation',
          required: true,
          collectionId: empresas.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'status', type: 'select', required: true, values: ['ativa', 'suspensa', 'cancelada'], maxSelect: 1 },
        // Vazio = sem expiração. Preenchido = licença vale até esta data (inclusive).
        { name: 'validade', type: 'date' },
        { name: 'plano', type: 'text', max: 120 },
        { name: 'observacao', type: 'text', max: 500 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        // Uma licença por empresa.
        'CREATE UNIQUE INDEX idx_licencas_empresa ON licencas (empresa_id)',
      ],
    })
    app.save(col)
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('licencas'))
  }
)
