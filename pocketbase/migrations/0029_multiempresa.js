/**
 * Multiempresa: cada usuário tem a lista das empresas (lojas) a que tem acesso, e os dados
 * de cada empresa só aparecem para quem tem acesso a ela.
 *
 *   users.empresas        empresas com acesso (além da empresa padrão, users.empresa_id)
 *   empresas              só as empresas do usuário
 *   tabelas da empresa    só registros de empresas do usuário (o acesso público por token
 *                         — aprovação de orçamento, assinatura — continua como era)
 *
 * O usuário não pode se dar acesso: não altera a própria lista nem escolhe empresa padrão
 * fora dela; o acesso é dado pela tela da empresa (rota que confere quem pede).
 * Usuários que já existem recebem acesso a todas as empresas atuais, para ninguém perder o
 * que já via.
 */
migrate(
  (app) => {
    const ACESSO =
      '(empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= empresa_id)'
    const ACESSO_CRIAR =
      '(@request.body.empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= @request.body.empresa_id)'
    // Tabelas em que a empresa é opcional (registro sem empresa vale para todas).
    const OPCIONAL = [
      'servicos_os',
      'pecas_os',
      'midias',
      'mensagens_whatsapp',
      'checklist_modelos',
      'checklist_depara',
    ]
    const LOGADO = "@request.auth.id != ''"

    function escopar(regra, criar, opcional) {
      if (regra === null || regra === undefined) return regra
      if (regra.indexOf(LOGADO) < 0) return regra
      let escopo = criar ? ACESSO_CRIAR : ACESSO
      if (opcional)
        escopo = criar
          ? `(@request.body.empresa_id = '' || ${escopo})`
          : `(empresa_id = '' || ${escopo})`
      return regra.split(LOGADO).join(`(${LOGADO} && ${escopo})`)
    }

    const empresas = app.findCollectionByNameOrId('empresas')

    // 1. lista de empresas do usuário
    const users = app.findCollectionByNameOrId('users')
    if (!users.fields.getByName('empresas')) {
      users.fields.add(
        new RelationField({
          name: 'empresas',
          collectionId: empresas.id,
          maxSelect: 999,
          cascadeDelete: false,
        }),
      )
    }
    // O próprio usuário não mexe no acesso: nem na lista, nem numa empresa padrão de fora dela.
    users.updateRule =
      'id = @request.auth.id && @request.body.empresas:isset = false && ' +
      '(@request.body.empresa_id:isset = false || @request.auth.empresas.id ?= @request.body.empresa_id)'
    // Autocadastro não escolhe empresa: o acesso é dado depois, por quem administra a loja.
    users.createRule =
      '@request.body.empresas:isset = false && @request.body.empresa_id:isset = false'
    app.save(users)

    // 2. empresas: só as do usuário
    const acessoEmpresa = '(id = @request.auth.empresa_id || @request.auth.empresas.id ?= id)'
    empresas.listRule = `${LOGADO} && ${acessoEmpresa}`
    empresas.viewRule = `(${LOGADO} && ${acessoEmpresa}) || @request.query.public = '1'`
    empresas.createRule = LOGADO
    empresas.updateRule = `${LOGADO} && ${acessoEmpresa}`
    empresas.deleteRule = `${LOGADO} && ${acessoEmpresa}`
    app.save(empresas)

    // 3. tabelas com empresa
    for (const col of app.findAllCollections()) {
      if (col.system || col.name === 'users' || col.name === 'empresas') continue
      if (!col.fields.getByName('empresa_id')) continue
      const opcional = OPCIONAL.indexOf(col.name) >= 0
      col.listRule = escopar(col.listRule, false, opcional)
      col.viewRule = escopar(col.viewRule, false, opcional)
      col.createRule = escopar(col.createRule, true, opcional)
      col.updateRule = escopar(col.updateRule, false, opcional)
      col.deleteRule = escopar(col.deleteRule, false, opcional)
      app.save(col)
    }

    // 4. usuários atuais: acesso a todas as empresas que já existem
    const todas = app.findAllRecords('empresas').map((r) => r.id)
    for (const u of app.findAllRecords('users')) {
      const atuais = u.getStringSlice('empresas')
      const lista = todas.filter((id) => atuais.indexOf(id) < 0).concat(atuais)
      u.set('empresas', lista)
      app.saveNoValidate(u)
    }
  },
  (app) => {
    const ACESSO =
      '(empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= empresa_id)'
    const ACESSO_CRIAR =
      '(@request.body.empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= @request.body.empresa_id)'
    // Tabelas em que a empresa é opcional (registro sem empresa vale para todas).
    const OPCIONAL = [
      'servicos_os',
      'pecas_os',
      'midias',
      'mensagens_whatsapp',
      'checklist_modelos',
      'checklist_depara',
    ]
    const LOGADO = "@request.auth.id != ''"

    function escopar(regra, criar, opcional) {
      if (regra === null || regra === undefined) return regra
      if (regra.indexOf(LOGADO) < 0) return regra
      let escopo = criar ? ACESSO_CRIAR : ACESSO
      if (opcional)
        escopo = criar
          ? `(@request.body.empresa_id = '' || ${escopo})`
          : `(empresa_id = '' || ${escopo})`
      return regra.split(LOGADO).join(`(${LOGADO} && ${escopo})`)
    }

    const users = app.findCollectionByNameOrId('users')
    users.fields.removeByName('empresas')
    users.updateRule = 'id = @request.auth.id'
    users.createRule = ''
    app.save(users)
    const empresas = app.findCollectionByNameOrId('empresas')
    empresas.listRule = LOGADO
    empresas.viewRule = `${LOGADO} || @request.query.public = '1'`
    empresas.createRule = LOGADO
    empresas.updateRule = LOGADO
    empresas.deleteRule = LOGADO
    app.save(empresas)
    for (const col of app.findAllCollections()) {
      if (col.system || !col.fields.getByName('empresa_id') || col.name === 'users') continue
      for (const k of ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']) {
        const r = col[k]
        if (typeof r !== 'string') continue
        col[k] = r
          .split(`(${LOGADO} && (empresa_id = '' || ${ACESSO}))`)
          .join(LOGADO)
          .split(`(${LOGADO} && (@request.body.empresa_id = '' || ${ACESSO_CRIAR}))`)
          .join(LOGADO)
          .split(`(${LOGADO} && ${ACESSO})`)
          .join(LOGADO)
          .split(`(${LOGADO} && ${ACESSO_CRIAR})`)
          .join(LOGADO)
      }
      app.save(col)
    }
  },
)
