migrate(
  (app) => {
    // Envio do documento assinado ao Dealernet:
    //   dealernet_assinatura_*  a assinatura do cliente na O.S./orçamento (OSAssinatura /
    //                           OficinaOrcamentoAssinatura, tipo OSA), pelo webservice;
    //   dealernet_documento_*   o PDF assinado em documentos digitalizados (ImagemDocumento).
    const col = app.findCollectionByNameOrId('assinaturas')
    const novos = [
      new DateField({ name: 'dealernet_assinatura_em' }),
      new TextField({ name: 'dealernet_assinatura_msg', max: 1000 }),
      new TextField({ name: 'dealernet_documento_codigo' }),
      new DateField({ name: 'dealernet_documento_em' }),
      new TextField({ name: 'dealernet_documento_msg', max: 1000 }),
    ]
    for (const f of novos) if (!col.fields.getByName(f.name)) col.fields.add(f)
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('assinaturas')
    for (const n of [
      'dealernet_assinatura_em',
      'dealernet_assinatura_msg',
      'dealernet_documento_codigo',
      'dealernet_documento_em',
      'dealernet_documento_msg',
    ])
      col.fields.removeByName(n)
    app.save(col)
  },
)
