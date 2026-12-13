migrate(
  (app) => {
    // Vídeos no checklist (gravados na hora ou escolhidos da galeria), no mesmo armazenamento
    // protegido das fotos. Vídeo vai sem compressão: até 30 MB (o envio de registros do
    // PocketBase aceita até 32 MB por pedido).
    const col = app.findCollectionByNameOrId('fotos_checklist')
    const arquivo = col.fields.getByName('arquivo')
    arquivo.maxSize = 30 * 1024 * 1024
    arquivo.mimeTypes = [
      'image/webp',
      'image/jpeg',
      'image/png',
      'video/mp4',
      'video/quicktime',
      'video/webm',
      'video/3gpp',
      'video/x-m4v',
    ]
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('fotos_checklist')
    const arquivo = col.fields.getByName('arquivo')
    arquivo.maxSize = 8 * 1024 * 1024
    arquivo.mimeTypes = ['image/webp', 'image/jpeg', 'image/png']
    app.save(col)
  },
)
