migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    const empresasId = empresas.id

    // 1. integracoes_config (uma por empresa)
    let configCol
    try {
      configCol = app.findCollectionByNameOrId('integracoes_config')
    } catch (_) {
      configCol = new Collection({
        name: 'integracoes_config',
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
          { name: 'provedor', type: 'text', required: true },
          { name: 'ativo', type: 'bool' },
          { name: 'url_base_api', type: 'text' },
          { name: 'api_key', type: 'text' },
          { name: 'codigo_concessionaria', type: 'text' },
          {
            name: 'direcao',
            type: 'select',
            required: true,
            values: ['envio', 'recebimento', 'bidirecional'],
            maxSelect: 1,
          },
          { name: 'eventos_habilitados', type: 'json' },
          { name: 'ultimo_sync', type: 'date' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_integracoes_config_empresa ON integracoes_config (empresa_id)',
          'CREATE INDEX idx_integracoes_config_ativo ON integracoes_config (ativo)',
          'CREATE INDEX idx_integracoes_config_cod ON integracoes_config (codigo_concessionaria)',
        ],
      })
      app.save(configCol)
    }

    // 2. integracoes_fila (fila de sincronização)
    let filaCol
    try {
      filaCol = app.findCollectionByNameOrId('integracoes_fila')
    } catch (_) {
      filaCol = new Collection({
        name: 'integracoes_fila',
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
          { name: 'entidade', type: 'text', required: true },
          { name: 'registro_id', type: 'text', required: true },
          {
            name: 'operacao',
            type: 'select',
            required: true,
            values: ['criar', 'atualizar'],
            maxSelect: 1,
          },
          { name: 'payload', type: 'json' },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['pendente', 'enviado', 'erro'],
            maxSelect: 1,
          },
          { name: 'tentativas', type: 'number' },
          { name: 'ultimo_erro', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_integracoes_fila_empresa ON integracoes_fila (empresa_id)',
          'CREATE INDEX idx_integracoes_fila_status ON integracoes_fila (status)',
          'CREATE INDEX idx_integracoes_fila_entidade ON integracoes_fila (entidade)',
          'CREATE INDEX idx_integracoes_fila_registro ON integracoes_fila (registro_id)',
        ],
      })
      app.save(filaCol)
    }

    // 3. integracoes_logs (histórico de sincronização)
    let logsCol
    try {
      logsCol = app.findCollectionByNameOrId('integracoes_logs')
    } catch (_) {
      logsCol = new Collection({
        name: 'integracoes_logs',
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
          {
            name: 'direcao',
            type: 'select',
            required: true,
            values: ['envio', 'recebimento'],
            maxSelect: 1,
          },
          { name: 'entidade', type: 'text', required: true },
          { name: 'registro_id', type: 'text' },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['sucesso', 'erro'],
            maxSelect: 1,
          },
          { name: 'mensagem', type: 'text' },
          { name: 'payload_enviado', type: 'json' },
          { name: 'payload_recebido', type: 'json' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_integracoes_logs_empresa ON integracoes_logs (empresa_id)',
          'CREATE INDEX idx_integracoes_logs_status ON integracoes_logs (status)',
          'CREATE INDEX idx_integracoes_logs_direcao ON integracoes_logs (direcao)',
          'CREATE INDEX idx_integracoes_logs_entidade ON integracoes_logs (entidade)',
        ],
      })
      app.save(logsCol)
    }

    // 4. Seed demo para a empresa existente
    let demoEmpresa
    try {
      demoEmpresa = app.findFirstRecordByData('empresas', 'slug', 'demo')
    } catch (_) {
      const empresasList = app.findRecordsByFilter('empresas', '', '-created', 1, 0)
      if (empresasList && empresasList.length > 0) {
        demoEmpresa = empresasList[0]
      }
    }

    if (demoEmpresa) {
      try {
        app.findFirstRecordByData('integracoes_config', 'empresa_id', demoEmpresa.id)
      } catch (_) {
        const demoConfig = new Record(configCol)
        demoConfig.set('empresa_id', demoEmpresa.id)
        demoConfig.set('provedor', 'dealernet_workflow')
        demoConfig.set('ativo', false)
        demoConfig.set('url_base_api', 'https://api.dealernet.com.br/workflow/v1')
        demoConfig.set('api_key', '')
        demoConfig.set('codigo_concessionaria', 'CONC-DEMO-01')
        demoConfig.set('direcao', 'bidirecional')
        demoConfig.set('eventos_habilitados', {
          os_criada: true,
          os_aprovada: true,
          cliente_criado: true,
          veiculo_criado: true,
        })
        app.save(demoConfig)
      }
    }
  },
  (app) => {
    const colNames = ['integracoes_logs', 'integracoes_fila', 'integracoes_config']
    for (let i = 0; i < colNames.length; i++) {
      try {
        const col = app.findCollectionByNameOrId(colNames[i])
        app.delete(col)
      } catch (_) {}
    }
  },
)
