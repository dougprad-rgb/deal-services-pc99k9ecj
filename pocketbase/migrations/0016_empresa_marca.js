migrate(
  (app) => {
    // Marca (montadora) da loja: padrão do checklist, dos modelos e do walkaround
    // quando o veículo não traz a marca.
    const empresas = app.findCollectionByNameOrId('empresas')
    if (!empresas.fields.getByName('marca')) empresas.fields.add(new TextField({ name: 'marca' }))
    app.save(empresas)
  },
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    empresas.fields.removeByName('marca')
    app.save(empresas)
  },
)
