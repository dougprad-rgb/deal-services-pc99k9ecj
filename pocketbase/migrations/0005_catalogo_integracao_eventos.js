migrate(
  (app) => {
    let configs
    try {
      configs = app.findRecordsByFilter('integracoes_config', '', '', 200, 0)
    } catch (_) {
      configs = []
    }

    for (let i = 0; i < configs.length; i++) {
      const config = configs[i]
      const atual = config.get('eventos_habilitados') || {}
      if (
        atual.catalogo_kit_sync === undefined &&
        atual.catalogo_peca_sync === undefined &&
        atual.catalogo_servico_sync === undefined
      ) {
        // Monta um objeto novo (em vez de mutar o retornado por .get()) pra garantir
        // que o JSVM detecte a mudança de fato no campo JSON.
        const novo = Object.assign({}, atual, {
          catalogo_kit_sync: true,
          catalogo_peca_sync: true,
          catalogo_servico_sync: true,
        })
        config.set('eventos_habilitados', novo)
        app.save(config)
      }
    }
  },
  (app) => {
    let configs
    try {
      configs = app.findRecordsByFilter('integracoes_config', '', '', 200, 0)
    } catch (_) {
      configs = []
    }

    for (let i = 0; i < configs.length; i++) {
      const config = configs[i]
      const atual = config.get('eventos_habilitados') || {}
      const novo = Object.assign({}, atual)
      delete novo.catalogo_kit_sync
      delete novo.catalogo_peca_sync
      delete novo.catalogo_servico_sync
      config.set('eventos_habilitados', novo)
      app.save(config)
    }
  },
)
