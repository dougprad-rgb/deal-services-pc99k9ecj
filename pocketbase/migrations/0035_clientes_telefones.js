/**
 * Celular corrigido na hora de enviar o orçamento (cadastro do Dealernet desatualizado).
 * O webservice do Dealernet não altera o cadastro do cliente: o número certo fica aqui e é
 * usado nos próximos envios até o cadastro do Dealernet mudar (telefone_dealernet guarda o
 * número que estava lá quando foi corrigido). Só os hooks leem e gravam (sem regras de API).
 */
migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId('clientes_telefones')
      return
    } catch (_) {}
    const col = new Collection({
      type: 'base',
      name: 'clientes_telefones',
      fields: [
        { type: 'text', name: 'empresa_id', required: true, max: 32 },
        { type: 'number', name: 'cliente_codigo', required: true, onlyInt: true },
        { type: 'text', name: 'telefone', required: true, max: 20 },
        { type: 'text', name: 'telefone_dealernet', max: 20 },
        { type: 'text', name: 'usuario_id', max: 32 },
        { type: 'autodate', name: 'created', onCreate: true },
        { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_clientes_telefones_cliente ON clientes_telefones (empresa_id, cliente_codigo)',
      ],
    })
    app.save(col)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('clientes_telefones'))
    } catch (_) {}
  },
)
