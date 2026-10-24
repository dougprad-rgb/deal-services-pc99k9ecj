/**
 * Perfil de usuário por empresa (administrador, gerente, consultor, técnico).
 *
 *   users.perfis           { idEmpresa: perfil } — fonte da verdade (só a rota altera)
 *   users.empresas_gestao  empresas onde é administrador ou gerente   (para as regras)
 *   users.empresas_admin   empresas onde é administrador              (para as regras)
 *
 * Regras do banco:
 *   catálogo, kits, De/Para, checklists, planos   criar/alterar/excluir: gestão da empresa
 *   clientes, veículos, O.S., agendamentos         excluir: gestão da empresa
 *   integração (config única, fila, logs)          administrador
 *   checklist por marca (global)                   alterar: gestão em alguma empresa
 *   empresas                                        alterar/excluir: administrador dela
 *
 * Quem já usava o sistema vira administrador das empresas a que já tinha acesso — ninguém
 * perde o que fazia. Os perfis menores são dados depois, na tela da empresa.
 */
migrate(
  (app) => {
    // Coleção que não existe nesta base (criada à mão em outro ambiente): pula.
    const achar = (nome) => {
      try {
        return app.findCollectionByNameOrId(nome)
      } catch (_) {
        return null
      }
    }
    const ACESSO =
      '(empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= empresa_id)'
    const ACESSO_CRIAR =
      '(@request.body.empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= @request.body.empresa_id)'
    const GESTAO =
      '(@request.auth.empresas_gestao.id ?= empresa_id && (@request.body.empresa_id:isset = false || @request.auth.empresas_gestao.id ?= @request.body.empresa_id))'
    const GESTAO_CRIAR = '(@request.auth.empresas_gestao.id ?= @request.body.empresa_id)'
    const ADMIN = '(@request.auth.empresas_admin.id ?= empresa_id)'
    const ADMIN_CRIAR = '(@request.auth.empresas_admin.id ?= @request.body.empresa_id)'
    const LOGADO = "@request.auth.id != ''"
    const GESTAO_EM_ALGUMA = '@request.auth.empresas_gestao:length > 0'
    const ADMIN_EM_ALGUMA = '@request.auth.empresas_admin:length > 0'

    const empresas = app.findCollectionByNameOrId('empresas')
    const users = app.findCollectionByNameOrId('users')

    // 1. campos
    if (!users.fields.getByName('perfis')) users.fields.add(new JSONField({ name: 'perfis' }))
    for (const nome of ['empresas_gestao', 'empresas_admin']) {
      if (!users.fields.getByName(nome)) {
        users.fields.add(
          new RelationField({
            name: nome,
            collectionId: empresas.id,
            maxSelect: 999,
            cascadeDelete: false,
          }),
        )
      }
    }
    const intocaveis =
      '@request.body.empresas:isset = false && @request.body.perfis:isset = false && ' +
      '@request.body.empresas_gestao:isset = false && @request.body.empresas_admin:isset = false'
    users.updateRule =
      `id = @request.auth.id && ${intocaveis} && ` +
      '(@request.body.empresa_id:isset = false || @request.auth.empresas.id ?= @request.body.empresa_id)'
    users.createRule = `${intocaveis} && @request.body.empresa_id:isset = false`
    app.save(users)

    // 2. perfis de quem já existe: administrador de tudo a que já tinha acesso
    for (const u of app.findAllRecords('users')) {
      let perfis = {}
      try {
        perfis = JSON.parse(u.getString('perfis') || '{}') || {}
      } catch (_) {}
      const ids = u.getStringSlice('empresas').slice()
      const padrao = u.getString('empresa_id')
      if (padrao && ids.indexOf(padrao) < 0) ids.push(padrao)
      for (const id of ids) if (!perfis[id]) perfis[id] = 'administrador'
      const todos = Object.keys(perfis)
      u.set('perfis', perfis)
      u.set('empresas', todos)
      u.set(
        'empresas_gestao',
        todos.filter((id) => ['administrador', 'gerente'].indexOf(perfis[id]) >= 0),
      )
      u.set(
        'empresas_admin',
        todos.filter((id) => perfis[id] === 'administrador'),
      )
      app.saveNoValidate(u)
    }

    // 3. regras
    // A regra chega como valor do Go (não é string do JS): converte antes de trocar.
    const trocar = (regra, de, para) =>
      regra === null || regra === undefined ? regra : String(regra).split(de).join(para)

    const cadastros = [
      'servicos_catalogo',
      'pecas_catalogo',
      'kits_catalogo',
      'planos_manutencao',
      'de_para',
      'checklists_montadora',
      'checklist_modelos',
      'checklist_depara',
    ]
    for (const nome of cadastros) {
      const col = achar(nome)
      if (!col) continue
      col.createRule = trocar(col.createRule, ACESSO_CRIAR, GESTAO_CRIAR)
      col.updateRule = trocar(col.updateRule, ACESSO, GESTAO)
      col.deleteRule = trocar(col.deleteRule, ACESSO, GESTAO)
      // modelos sem empresa (valem para todas): só quem é gestão em alguma empresa mexe
      col.createRule = trocar(
        col.createRule,
        "@request.body.empresa_id = ''",
        `(@request.body.empresa_id = '' && ${GESTAO_EM_ALGUMA})`,
      )
      col.updateRule = trocar(
        col.updateRule,
        "(empresa_id = '' ||",
        `((empresa_id = '' && ${GESTAO_EM_ALGUMA}) ||`,
      )
      col.deleteRule = trocar(
        col.deleteRule,
        "(empresa_id = '' ||",
        `((empresa_id = '' && ${GESTAO_EM_ALGUMA}) ||`,
      )
      app.save(col)
    }

    for (const nome of ['clientes', 'veiculos', 'ordens_servico', 'agendamentos']) {
      const col = achar(nome)
      if (!col) continue
      col.deleteRule = trocar(col.deleteRule, ACESSO, GESTAO)
      app.save(col)
    }

    for (const nome of ['integracoes_fila', 'integracoes_logs']) {
      const col = achar(nome)
      if (!col) continue
      col.listRule = trocar(col.listRule, ACESSO, ADMIN)
      col.viewRule = trocar(col.viewRule, ACESSO, ADMIN)
      col.createRule = trocar(col.createRule, ACESSO_CRIAR, ADMIN_CRIAR)
      col.updateRule = trocar(col.updateRule, ACESSO, ADMIN)
      col.deleteRule = trocar(col.deleteRule, ACESSO, ADMIN)
      app.save(col)
    }

    // Configuração única da integração (tem a senha do webservice): só administradores.
    const config = achar('integracoes_config')
    const soAdmin = `${LOGADO} && ${ADMIN_EM_ALGUMA}`
    if (config) {
      config.listRule = soAdmin
      config.viewRule = soAdmin
      config.createRule = soAdmin
      config.updateRule = soAdmin
      config.deleteRule = soAdmin
      app.save(config)
    }

    const marcas = achar('checklist_marcas')
    if (marcas) {
      marcas.createRule = `${LOGADO} && ${GESTAO_EM_ALGUMA}`
      marcas.updateRule = `${LOGADO} && ${GESTAO_EM_ALGUMA}`
      marcas.deleteRule = `${LOGADO} && ${GESTAO_EM_ALGUMA}`
      app.save(marcas)
    }

    // Empresas: criar quem é administrador de alguma (ou ainda não tem nenhuma: 1ª loja);
    // alterar e excluir só o administrador dela.
    empresas.createRule = `${LOGADO} && (${ADMIN_EM_ALGUMA} || (@request.auth.empresas:length = 0 && @request.auth.empresa_id = ''))`
    empresas.updateRule = `${LOGADO} && @request.auth.empresas_admin.id ?= id`
    empresas.deleteRule = `${LOGADO} && @request.auth.empresas_admin.id ?= id`
    app.save(empresas)
  },
  (app) => {
    const ACESSO =
      '(empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= empresa_id)'
    const ACESSO_CRIAR =
      '(@request.body.empresa_id = @request.auth.empresa_id || @request.auth.empresas.id ?= @request.body.empresa_id)'
    const LOGADO = "@request.auth.id != ''"
    const GESTAO =
      '(@request.auth.empresas_gestao.id ?= empresa_id && (@request.body.empresa_id:isset = false || @request.auth.empresas_gestao.id ?= @request.body.empresa_id))'
    const GESTAO_CRIAR = '(@request.auth.empresas_gestao.id ?= @request.body.empresa_id)'
    const ADMIN = '(@request.auth.empresas_admin.id ?= empresa_id)'
    const ADMIN_CRIAR = '(@request.auth.empresas_admin.id ?= @request.body.empresa_id)'
    const GESTAO_EM_ALGUMA = '@request.auth.empresas_gestao:length > 0'
    const desfazer = (r) =>
      r === null || r === undefined
        ? r
        : String(r)
            .split(`(@request.body.empresa_id = '' && ${GESTAO_EM_ALGUMA})`)
            .join("@request.body.empresa_id = ''")
            .split(`((empresa_id = '' && ${GESTAO_EM_ALGUMA}) ||`)
            .join("(empresa_id = '' ||")
            .split(GESTAO)
            .join(ACESSO)
            .split(GESTAO_CRIAR)
            .join(ACESSO_CRIAR)
            .split(ADMIN)
            .join(ACESSO)
            .split(ADMIN_CRIAR)
            .join(ACESSO_CRIAR)
    for (const col of app.findAllCollections()) {
      if (col.system) continue
      for (const k of ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule'])
        col[k] = desfazer(col[k])
      app.save(col)
    }
    for (const nome of ['integracoes_config', 'checklist_marcas']) {
      let col = null
      try {
        col = app.findCollectionByNameOrId(nome)
      } catch (_) {
        continue
      }
      for (const k of ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule'])
        col[k] = LOGADO
      app.save(col)
    }
    const empresas = app.findCollectionByNameOrId('empresas')
    const acessoEmpresa = '(id = @request.auth.empresa_id || @request.auth.empresas.id ?= id)'
    empresas.createRule = LOGADO
    empresas.updateRule = `${LOGADO} && ${acessoEmpresa}`
    empresas.deleteRule = `${LOGADO} && ${acessoEmpresa}`
    app.save(empresas)
    const users = app.findCollectionByNameOrId('users')
    users.fields.removeByName('perfis')
    users.fields.removeByName('empresas_gestao')
    users.fields.removeByName('empresas_admin')
    users.updateRule =
      'id = @request.auth.id && @request.body.empresas:isset = false && ' +
      '(@request.body.empresa_id:isset = false || @request.auth.empresas.id ?= @request.body.empresa_id)'
    users.createRule =
      '@request.body.empresas:isset = false && @request.body.empresa_id:isset = false'
    app.save(users)
  },
)
