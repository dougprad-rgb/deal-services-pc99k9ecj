/**
 * "Modo cliente" do orçamento no app:
 *  - de_para.midia_url: vídeo ou foto do serviço (TMO) ou do kit, aberto com um ▶;
 *  - empresas.parcelas_sem_juros: em quantas vezes sem juros a loja divide (0 = não mostra).
 */
migrate(
  (app) => {
    const dePara = app.findCollectionByNameOrId('de_para')
    if (!dePara.fields.getByName('midia_url'))
      dePara.fields.add(new URLField({ name: 'midia_url' }))
    app.save(dePara)
    const empresas = app.findCollectionByNameOrId('empresas')
    if (!empresas.fields.getByName('parcelas_sem_juros')) {
      empresas.fields.add(
        new NumberField({ name: 'parcelas_sem_juros', onlyInt: true, min: 0, max: 24 }),
      )
    }
    app.save(empresas)
  },
  (app) => {
    const dePara = app.findCollectionByNameOrId('de_para')
    dePara.fields.removeByName('midia_url')
    app.save(dePara)
    const empresas = app.findCollectionByNameOrId('empresas')
    empresas.fields.removeByName('parcelas_sem_juros')
    app.save(empresas)
  },
)
