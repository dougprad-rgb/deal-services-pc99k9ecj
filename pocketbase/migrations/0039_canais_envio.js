/**
 * Canais de envio ao cliente por empresa: e-mail (SMTP da loja), SMS (provedor da loja) e
 * WhatsApp (número da loja na API oficial da Meta). Uma linha por empresa.
 *
 * Fechada no banco (só superuser): a tela lê e grava pelas rotas /backend/v1/canais
 * (hooks/canais_envio.pb.js), que nunca devolvem senha nem token, só se estão definidos.
 */
migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    const col = new Collection({
      name: 'canais_envio',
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
        // E-mail (SMTP)
        { name: 'email_ativo', type: 'bool' },
        { name: 'smtp_host', type: 'text', max: 255 },
        { name: 'smtp_porta', type: 'number', onlyInt: true, min: 1, max: 65535 },
        { name: 'smtp_usuario', type: 'text', max: 255 },
        { name: 'smtp_senha', type: 'text', max: 500, hidden: true },
        // Conexão TLS direta (porta 465); sem ela, STARTTLS quando o servidor oferece.
        { name: 'smtp_tls', type: 'bool' },
        { name: 'smtp_auth', type: 'select', values: ['PLAIN', 'LOGIN'], maxSelect: 1 },
        { name: 'remetente_email', type: 'email' },
        { name: 'remetente_nome', type: 'text', max: 120 },
        // SMS: provedor HTTP (POST JSON { to, message }, Authorization: Bearer <token>)
        { name: 'sms_ativo', type: 'bool' },
        { name: 'sms_api_url', type: 'url' },
        { name: 'sms_api_token', type: 'text', max: 1000, hidden: true },
        // WhatsApp: API oficial (Meta Cloud)
        { name: 'whatsapp_ativo', type: 'bool' },
        { name: 'whatsapp_phone_number_id', type: 'text', max: 64 },
        { name: 'whatsapp_token', type: 'text', max: 2000, hidden: true },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_canais_envio_empresa ON canais_envio (empresa_id)'],
    })
    app.save(col)
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('canais_envio'))
  },
)
