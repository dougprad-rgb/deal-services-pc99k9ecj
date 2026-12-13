migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    const empresasId = empresas.id

    // 1. Nova coleção `agendamentos` (sincronizada do ERP via integracao_webhook.pb.js)
    let agendamentosCol
    try {
      agendamentosCol = app.findCollectionByNameOrId('agendamentos')
    } catch (_) {
      agendamentosCol = new Collection({
        name: 'agendamentos',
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
            collectionId: empresasId,
            maxSelect: 1,
            cascadeDelete: true,
          },
          { name: 'placa', type: 'text', required: true },
          { name: 'data_agendada', type: 'date', required: true },
          { name: 'consultor_nome', type: 'text', required: true },
          { name: 'consultor_codigo_externo', type: 'text' },
          { name: 'cliente_nome', type: 'text' },
          { name: 'servico_previsto', type: 'text' },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['agendado', 'atendido', 'cancelado'],
            maxSelect: 1,
          },
          { name: 'codigo_externo', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_agendamentos_empresa ON agendamentos (empresa_id)',
          'CREATE INDEX idx_agendamentos_placa ON agendamentos (placa)',
          'CREATE INDEX idx_agendamentos_codigo_externo ON agendamentos (codigo_externo)',
        ],
      })
      app.save(agendamentosCol)
    }
    const agendamentosId = agendamentosCol.id

    // 2. ordens_servico: novos campos + novo valor de status
    const ordens = app.findCollectionByNameOrId('ordens_servico')

    const statusField = ordens.fields.getByName('status')
    if (statusField && statusField.values.indexOf('parcialmente_aprovado') === -1) {
      statusField.values.push('parcialmente_aprovado')
    }

    if (!ordens.fields.getByName('consultor_nome')) {
      ordens.fields.add(new TextField({ name: 'consultor_nome' }))
    }
    if (!ordens.fields.getByName('agendamento_id')) {
      ordens.fields.add(
        new RelationField({
          name: 'agendamento_id',
          collectionId: agendamentosId,
          maxSelect: 1,
        }),
      )
    }
    if (!ordens.fields.getByName('motivo_perda_consultor')) {
      ordens.fields.add(
        new SelectField({
          name: 'motivo_perda_consultor',
          maxSelect: 1,
          values: [
            'preco_elevado',
            'concorrencia',
            'cliente_desistiu',
            'sem_prazo',
            'divergencia_diagnostico',
            'sem_peca_disponivel',
            'outro',
          ],
        }),
      )
    }
    if (!ordens.fields.getByName('valor_aprovado')) {
      ordens.fields.add(new NumberField({ name: 'valor_aprovado' }))
    }
    app.save(ordens)

    // 3. servicos_os / pecas_os: campo `status` por item + updateRule pública via token
    const itemUpdateRule =
      "@request.auth.id != '' || ordem_id.token_aprovacao = @request.query.token || ordem_id.token_aprovacao = @request.body.token"

    for (const nomeColecao of ['servicos_os', 'pecas_os']) {
      const col = app.findCollectionByNameOrId(nomeColecao)
      if (!col.fields.getByName('status')) {
        col.fields.add(
          new SelectField({
            name: 'status',
            maxSelect: 1,
            values: ['pendente', 'aprovado', 'recusado'],
          }),
        )
      }
      col.updateRule = itemUpdateRule
      app.save(col)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('agendamentos')
      app.delete(col)
    } catch (_) {}

    try {
      const ordens = app.findCollectionByNameOrId('ordens_servico')
      for (const nome of ['consultor_nome', 'agendamento_id', 'motivo_perda_consultor', 'valor_aprovado']) {
        if (ordens.fields.getByName(nome)) ordens.fields.removeByName(nome)
      }
      app.save(ordens)
    } catch (_) {}

    for (const nomeColecao of ['servicos_os', 'pecas_os']) {
      try {
        const col = app.findCollectionByNameOrId(nomeColecao)
        if (col.fields.getByName('status')) col.fields.removeByName('status')
        col.updateRule = "@request.auth.id != ''"
        app.save(col)
      } catch (_) {}
    }
  },
)
