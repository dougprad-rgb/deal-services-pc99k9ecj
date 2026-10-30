/**
 * Apontamento dos serviços da O.S. do Dealernet (fase 2): o mecânico inicia no Dealsys e, ao
 * pausar ou finalizar, o período completo vai ao Dealernet (OFICINAMARCACAO). Guarda também o
 * que deu erro para reenviar. Fechada no banco: só as rotas de hooks/dealernet_os.pb.js.
 */
migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    const users = app.findCollectionByNameOrId('users')
    const col = new Collection({
      name: 'os_apontamentos',
      type: 'base',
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
        { name: 'os_chave', type: 'number', onlyInt: true, required: true },
        { name: 'os_numero', type: 'number', onlyInt: true },
        { name: 'servico_chave', type: 'number', onlyInt: true, required: true },
        { name: 'servico_descricao', type: 'text', max: 300 },
        { name: 'produtivo_codigo', type: 'number', onlyInt: true, required: true },
        { name: 'produtivo_nome', type: 'text', max: 200 },
        { name: 'produtivo_identificador', type: 'text', max: 100 },
        { name: 'usuario_id', type: 'relation', collectionId: users.id, maxSelect: 1 },
        { name: 'inicio', type: 'date', required: true },
        { name: 'fim', type: 'date' },
        { name: 'motivo_codigo', type: 'number', onlyInt: true },
        { name: 'motivo_descricao', type: 'text', max: 200 },
        { name: 'motivo_tipo', type: 'select', values: ['FIM', 'TMP', 'PAR'], maxSelect: 1 },
        {
          name: 'situacao',
          type: 'select',
          values: ['em_andamento', 'enviado', 'erro'],
          maxSelect: 1,
          required: true,
        },
        { name: 'mensagem', type: 'text', max: 1000 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_os_apontamentos_os ON os_apontamentos (empresa_id, os_chave)'],
    })
    app.save(col)
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('os_apontamentos'))
  },
)
