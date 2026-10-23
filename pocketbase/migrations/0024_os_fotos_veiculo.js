migrate(
  (app) => {
    // Fotos no checklist sem depender de avaria: cada item pode ter fotos, e há fotos gerais
    // do veículo. As fotos vão comprimidas (data URL) no JSON; o limite padrão do campo é
    // pequeno para isso.
    const col = app.findCollectionByNameOrId('ordens_servico')
    const itens = col.fields.getByName('itens_checklist')
    if (itens) itens.maxSize = 20 * 1024 * 1024
    // [{ foto: dataURL, legenda?: string, em: ISO }]
    if (!col.fields.getByName('fotos_veiculo'))
      col.fields.add(new JSONField({ name: 'fotos_veiculo', maxSize: 20 * 1024 * 1024 }))
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('ordens_servico')
    col.fields.removeByName('fotos_veiculo')
    app.save(col)
  },
)
