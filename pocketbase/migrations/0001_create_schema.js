migrate(
  (app) => {
    // 1. empresas
    const empresas = new Collection({
      name: 'empresas',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != '' || @request.query.public = '1'",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        { name: 'slug', type: 'text', required: true },
        {
          name: 'logo',
          type: 'file',
          maxSelect: 1,
          maxSize: 5242880,
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'],
        },
        { name: 'telefone_whatsapp', type: 'text' },
        { name: 'dominio', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_empresas_slug ON empresas (slug)'],
    })
    app.save(empresas)

    const empresasId = empresas.id

    // 2. Add empresa_id to users collection if not exists
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.fields.add(
      new RelationField({
        name: 'empresa_id',
        collectionId: empresasId,
        maxSelect: 1,
        required: false,
      }),
    )
    app.save(users)

    // 3. clientes
    const clientes = new Collection({
      name: 'clientes',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != '' || @request.query.public = '1'",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        { name: 'telefone', type: 'text', required: true },
        { name: 'email', type: 'text' },
        {
          name: 'empresa_id',
          type: 'relation',
          required: true,
          collectionId: empresasId,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_clientes_empresa ON clientes (empresa_id)',
        'CREATE INDEX idx_clientes_telefone ON clientes (telefone)',
      ],
    })
    app.save(clientes)
    const clientesId = clientes.id

    // 4. veiculos
    const veiculos = new Collection({
      name: 'veiculos',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != '' || @request.query.public = '1'",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'placa', type: 'text', required: true },
        { name: 'marca', type: 'text' },
        { name: 'modelo', type: 'text' },
        { name: 'ano', type: 'number' },
        { name: 'cor', type: 'text' },
        { name: 'quilometragem', type: 'number' },
        {
          name: 'cliente_id',
          type: 'relation',
          required: true,
          collectionId: clientesId,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'empresa_id',
          type: 'relation',
          required: true,
          collectionId: empresasId,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_veiculos_placa ON veiculos (placa)',
        'CREATE INDEX idx_veiculos_cliente ON veiculos (cliente_id)',
        'CREATE INDEX idx_veiculos_empresa ON veiculos (empresa_id)',
      ],
    })
    app.save(veiculos)
    const veiculosId = veiculos.id

    // 5. ordens_servico
    // Public access needed for view and update when token_aprovacao is provided (/o/:id)
    const ordens = new Collection({
      name: 'ordens_servico',
      type: 'base',
      listRule: "@request.auth.id != '' || @request.query.token != ''",
      viewRule:
        "@request.auth.id != '' || token_aprovacao = @request.query.token || @request.query.public = '1'",
      createRule: "@request.auth.id != ''",
      updateRule:
        "@request.auth.id != '' || token_aprovacao = @request.query.token || token_aprovacao = @request.body.token",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'status',
          type: 'select',
          required: true,
          values: [
            'rascunho',
            'em_andamento',
            'aguardando_pecas',
            'pronto_para_orcamento',
            'aguardando_aprovacao',
            'aprovado',
            'recusado',
            'concluido',
          ],
          maxSelect: 1,
        },
        { name: 'veiculo_id', type: 'relation', collectionId: veiculosId, maxSelect: 1 },
        { name: 'cliente_id', type: 'relation', collectionId: clientesId, maxSelect: 1 },
        {
          name: 'empresa_id',
          type: 'relation',
          required: true,
          collectionId: empresasId,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'data_entrada', type: 'date' },
        { name: 'data_saida', type: 'date' },
        { name: 'itens_checklist', type: 'json' },
        { name: 'valor_total', type: 'number' },
        { name: 'token_aprovacao', type: 'text' },
        {
          name: 'status_envio_whatsapp',
          type: 'select',
          values: ['pendente', 'enviado', 'entregue', 'lido', 'falha'],
          maxSelect: 1,
        },
        { name: 'motivo_recusa', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_os_empresa ON ordens_servico (empresa_id)',
        'CREATE INDEX idx_os_status ON ordens_servico (status)',
        'CREATE INDEX idx_os_cliente ON ordens_servico (cliente_id)',
        'CREATE INDEX idx_os_veiculo ON ordens_servico (veiculo_id)',
        "CREATE UNIQUE INDEX idx_os_token ON ordens_servico (token_aprovacao) WHERE token_aprovacao IS NOT NULL AND token_aprovacao != ''",
      ],
    })
    app.save(ordens)
    const ordensId = ordens.id

    // 6. servicos_os
    const servicos = new Collection({
      name: 'servicos_os',
      type: 'base',
      listRule: "@request.auth.id != '' || @request.query.public = '1'",
      viewRule: "@request.auth.id != '' || @request.query.public = '1'",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'ordem_id',
          type: 'relation',
          required: true,
          collectionId: ordensId,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'descricao', type: 'text', required: true },
        { name: 'valor', type: 'number', required: true },
        { name: 'quantidade', type: 'number' },
        { name: 'empresa_id', type: 'relation', collectionId: empresasId, maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_servicos_ordem ON servicos_os (ordem_id)'],
    })
    app.save(servicos)

    // 7. pecas_os
    const pecas = new Collection({
      name: 'pecas_os',
      type: 'base',
      listRule: "@request.auth.id != '' || @request.query.public = '1'",
      viewRule: "@request.auth.id != '' || @request.query.public = '1'",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'ordem_id',
          type: 'relation',
          required: true,
          collectionId: ordensId,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'descricao', type: 'text', required: true },
        { name: 'quantidade', type: 'number', required: true },
        { name: 'valor_unitario', type: 'number', required: true },
        { name: 'empresa_id', type: 'relation', collectionId: empresasId, maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_pecas_ordem ON pecas_os (ordem_id)'],
    })
    app.save(pecas)

    // 8. planos_manutencao
    const planos = new Collection({
      name: 'planos_manutencao',
      type: 'base',
      listRule: "@request.auth.id != '' || @request.query.public = '1'",
      viewRule: "@request.auth.id != '' || @request.query.public = '1'",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        { name: 'descricao', type: 'text' },
        { name: 'periodicidade', type: 'text' },
        { name: 'itens', type: 'json' },
        {
          name: 'empresa_id',
          type: 'relation',
          required: true,
          collectionId: empresasId,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_planos_empresa ON planos_manutencao (empresa_id)'],
    })
    app.save(planos)

    // 9. midias
    const midias = new Collection({
      name: 'midias',
      type: 'base',
      listRule: "@request.auth.id != '' || @request.query.public = '1'",
      viewRule: "@request.auth.id != '' || @request.query.public = '1'",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'ordem_id',
          type: 'relation',
          required: true,
          collectionId: ordensId,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'tipo', type: 'select', required: true, values: ['foto', 'video'], maxSelect: 1 },
        { name: 'file', type: 'file', required: true, maxSelect: 1, maxSize: 52428800 },
        { name: 'legenda', type: 'text' },
        { name: 'empresa_id', type: 'relation', collectionId: empresasId, maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_midias_ordem ON midias (ordem_id)'],
    })
    app.save(midias)

    // 10. mensagens_whatsapp
    const mensagens = new Collection({
      name: 'mensagens_whatsapp',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'ordem_id',
          type: 'relation',
          required: true,
          collectionId: ordensId,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          values: ['enviada', 'recebida'],
          maxSelect: 1,
        },
        { name: 'conteudo', type: 'text' },
        { name: 'status', type: 'text' },
        { name: 'data', type: 'date' },
        { name: 'empresa_id', type: 'relation', collectionId: empresasId, maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_mensagens_ordem ON mensagens_whatsapp (ordem_id)'],
    })
    app.save(mensagens)
  },
  (app) => {
    const colNames = [
      'mensagens_whatsapp',
      'midias',
      'planos_manutencao',
      'pecas_os',
      'servicos_os',
      'ordens_servico',
      'veiculos',
      'clientes',
      'empresas',
    ]
    for (let i = 0; i < colNames.length; i++) {
      try {
        const col = app.findCollectionByNameOrId(colNames[i])
        app.delete(col)
      } catch (_) {}
    }
  },
)
