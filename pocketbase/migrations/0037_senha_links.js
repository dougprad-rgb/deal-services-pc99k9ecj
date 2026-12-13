/**
 * Senha nos links do cliente (aprovação e assinatura): CPF/CNPJ do cliente no cadastro do
 * Dealsys e controle de tentativas por link (hooks/lib/senha_link.js).
 */
const CAMPOS_SENHA = () => [
  new NumberField({ name: 'senha_tentativas', onlyInt: true }),
  new DateField({ name: 'senha_bloqueio' }),
]

migrate(
  (app) => {
    for (const nome of ['ordens_servico', 'assinaturas']) {
      const col = app.findCollectionByNameOrId(nome)
      for (const campo of CAMPOS_SENHA()) {
        if (!col.fields.getByName(campo.name)) col.fields.add(campo)
      }
      app.save(col)
    }
    const clientes = app.findCollectionByNameOrId('clientes')
    if (!clientes.fields.getByName('documento')) {
      clientes.fields.add(new TextField({ name: 'documento', max: 14 }))
    }
    app.save(clientes)
  },
  (app) => {
    for (const nome of ['ordens_servico', 'assinaturas']) {
      const col = app.findCollectionByNameOrId(nome)
      for (const campo of CAMPOS_SENHA()) col.fields.removeByName(campo.name)
      app.save(col)
    }
    const clientes = app.findCollectionByNameOrId('clientes')
    clientes.fields.removeByName('documento')
    app.save(clientes)
  },
)
