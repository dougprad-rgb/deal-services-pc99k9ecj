migrate(
  (app) => {
    // Pedidos de assinatura digital de documentos (por enquanto, o orçamento).
    //
    // provedor 'interno': assinatura eletrônica simples feita pela página pública do sistema
    // (/assinar/<token>): o cliente vê o documento, informa nome e CPF, desenha a assinatura
    // e aceita. Ficam como prova o documento assinado e o hash dele, data/hora, IP e
    // navegador. Outros provedores (ZapSign, Clicksign, D4Sign...) usam os mesmos campos,
    // com o id do documento lá em provedor_id.
    try {
      app.findCollectionByNameOrId('assinaturas')
    } catch (_) {
      const empresas = app.findCollectionByNameOrId('empresas')
      const col = new Collection({
        name: 'assinaturas',
        type: 'base',
        // Só a equipe lista; o cliente acessa pelo token, pelas rotas públicas do hook.
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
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
          { name: 'tipo', type: 'select', required: true, values: ['orcamento'], maxSelect: 1 },
          // Número do documento no Dealernet (orçamento).
          { name: 'referencia', type: 'text', required: true },
          { name: 'agendamento_codigo', type: 'text' },
          { name: 'token', type: 'text', required: true },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['pendente', 'assinado', 'recusado', 'cancelado'],
            maxSelect: 1,
          },
          { name: 'provedor', type: 'text' },
          { name: 'provedor_id', type: 'text' },
          // Documento exatamente como apresentado ao cliente, e o SHA-256 dele.
          { name: 'documento_html', type: 'text', max: 2000000 },
          { name: 'documento_hash', type: 'text' },
          // Itens do orçamento oferecidos ao cliente: [{ tipo:'S'|'P', chave, referencia, descricao, valor }]
          { name: 'itens', type: 'json', maxSize: 500000 },
          // Resposta do cliente por item: [{ tipo, chave, autorizado }]
          { name: 'decisoes', type: 'json', maxSize: 200000 },
          { name: 'signatario_nome', type: 'text' },
          { name: 'signatario_documento', type: 'text' },
          { name: 'signatario_email', type: 'text' },
          { name: 'signatario_telefone', type: 'text' },
          // PNG (data URL) da assinatura desenhada.
          { name: 'assinatura_imagem', type: 'text', max: 600000 },
          { name: 'aceite_texto', type: 'text', max: 2000 },
          { name: 'motivo_recusa', type: 'text', max: 1000 },
          { name: 'assinado_em', type: 'date' },
          { name: 'ip', type: 'text' },
          { name: 'navegador', type: 'text', max: 1000 },
          { name: 'expira_em', type: 'date' },
          { name: 'criado_por', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_assinaturas_token ON assinaturas (token)',
          'CREATE INDEX idx_assinaturas_ref ON assinaturas (empresa_id, tipo, referencia)',
        ],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('assinaturas'))
    } catch (_) {}
  },
)
