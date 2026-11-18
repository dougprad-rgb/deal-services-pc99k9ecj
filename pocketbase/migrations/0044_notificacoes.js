/**
 * Notificações para a equipe (hooks/notificacoes.pb.js). A primeira: o cliente aprovou o
 * orçamento (principal ou complementar), e quem fez o orçamento é avisado.
 *
 * Cada usuário só vê as próprias notificações (lista, consulta e tempo real). Só os hooks criam
 * notificações; para marcar como lida existe uma rota.
 *
 * A O.S. do Dealsys passa a guardar quem a criou (criado_por) e quem enviou o orçamento ao
 * cliente (orcamento_por). O orçamento do Dealernet guarda o autor na lista
 * agendamentos.orcamentos.
 */
migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    const users = app.findCollectionByNameOrId('users')
    const col = new Collection({
      name: 'notificacoes',
      type: 'base',
      listRule: "@request.auth.id != '' && usuario_id = @request.auth.id",
      viewRule: "@request.auth.id != '' && usuario_id = @request.auth.id",
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'usuario_id',
          type: 'relation',
          required: true,
          collectionId: users.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'empresa_id',
          type: 'relation',
          required: true,
          collectionId: empresas.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'tipo', type: 'text', required: true, max: 60 },
        { name: 'titulo', type: 'text', required: true, max: 200 },
        { name: 'mensagem', type: 'text', max: 1000 },
        // O que a tela precisa para abrir o assunto (agendamento, dia, orçamento, O.S.).
        { name: 'dados', type: 'json', maxSize: 20000 },
        // Evita avisar duas vezes sobre o mesmo fato.
        { name: 'chave', type: 'text', max: 200 },
        { name: 'lida_em', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_notificacoes_usuario ON notificacoes (usuario_id, empresa_id, created)',
        "CREATE UNIQUE INDEX idx_notificacoes_chave ON notificacoes (usuario_id, chave) WHERE chave != ''",
      ],
    })
    app.save(col)

    const os = app.findCollectionByNameOrId('ordens_servico')
    ;['criado_por', 'orcamento_por'].forEach((nome) => {
      if (!os.fields.getByName(nome)) {
        os.fields.add(new RelationField({ name: nome, collectionId: users.id, maxSelect: 1 }))
      }
    })
    app.save(os)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('notificacoes'))
    } catch (_) {}
    const os = app.findCollectionByNameOrId('ordens_servico')
    ;['criado_por', 'orcamento_por'].forEach((nome) => {
      if (os.fields.getByName(nome)) os.fields.removeByName(nome)
    })
    app.save(os)
  },
)
