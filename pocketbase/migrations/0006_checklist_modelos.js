/**
 * 0006 — Modelo de checklist por montadora, vindo do Dealernet.
 *
 * A concessionária já configurou no DMS qual modelo de checklist usa
 * (ParametroEmpresaOfc_ModeloChecklist). Na base da Milazzo esse campo assume
 * NULL, '007', 'FCA' e 'JEP' — ou seja, já é por montadora. Em vez de pedir que
 * alguém recadastre isso aqui, lemos de lá e traduzimos para um layout nosso.
 *
 * Três peças:
 *   empresas.modelo_checklist_dms   o valor cru lido do DMS
 *   checklist_modelos               o layout: vistas do veículo e itens por categoria
 *   checklist_depara                traduz o valor do DMS para o código do layout
 *
 * O de-para existe porque cada instalação do Workflow grava esse parâmetro com
 * valores próprios. Traduzir por tabela deixa a regra visível e editável; sem
 * de-para o sistema cai no layout padrão e registra o aviso, em vez de escolher
 * em silêncio.
 */
migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')

    // ---------------------------------------------------- 1. campos na empresa
    const novosCampos = [
      { name: 'codigo_dms', type: 'text' },
      { name: 'modelo_checklist_dms', type: 'text' },
      { name: 'modelo_vistoria_dms', type: 'text' },
      { name: 'modelo_sincronizado_em', type: 'date' },
    ]

    for (const campo of novosCampos) {
      const existe = empresas.fields.find((f) => f.name === campo.name)
      if (!existe) {
        empresas.fields.add(new Field(campo))
      }
    }
    app.save(empresas)

    const empresasId = empresas.id

    // ------------------------------------------------- 2. layouts de checklist
    let modelos
    try {
      modelos = app.findCollectionByNameOrId('checklist_modelos')
    } catch (_) {
      modelos = new Collection({
        name: 'checklist_modelos',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'codigo', type: 'text', required: true },
          { name: 'nome', type: 'text', required: true },
          { name: 'montadora', type: 'text' },
          // itens do checklist: [{ categoria, item, exige_foto }]
          { name: 'itens', type: 'json', required: true },
          // vistas fotografadas: [{ codigo, nome, ordem, imagem, foto_obrigatoria, regioes: [{codigo,nome,poligono}] }]
          { name: 'vistas', type: 'json', required: true },
          { name: 'padrao', type: 'bool' },
          { name: 'ativo', type: 'bool' },
          // NULL = vale para todas as lojas do espaço
          {
            name: 'empresa_id',
            type: 'relation',
            required: false,
            collectionId: empresasId,
            maxSelect: 1,
            cascadeDelete: true,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_checklist_modelos_codigo ON checklist_modelos (codigo)'],
      })
      app.save(modelos)
    }

    // -------------------------------------------------------- 3. de-para do DMS
    try {
      app.findCollectionByNameOrId('checklist_depara')
    } catch (_) {
      const depara = new Collection({
        name: 'checklist_depara',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'provedor', type: 'text', required: true },
          // 'modelo_checklist' ou 'modelo_vistoria'
          { name: 'parametro', type: 'text', required: true },
          // valor exatamente como vem do DMS
          { name: 'valor_dms', type: 'text', required: true },
          // código do layout em checklist_modelos
          { name: 'modelo_codigo', type: 'text', required: true },
          { name: 'descricao', type: 'text' },
          {
            name: 'empresa_id',
            type: 'relation',
            required: false,
            collectionId: empresasId,
            maxSelect: 1,
            cascadeDelete: true,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_checklist_depara ON checklist_depara (provedor, parametro, valor_dms, empresa_id)',
        ],
      })
      app.save(depara)
    }
  },

  (app) => {
    for (const nome of ['checklist_depara', 'checklist_modelos']) {
      try {
        app.delete(app.findCollectionByNameOrId(nome))
      } catch (_) {
        /* já removida */
      }
    }

    try {
      const empresas = app.findCollectionByNameOrId('empresas')
      for (const campo of [
        'codigo_dms',
        'modelo_checklist_dms',
        'modelo_vistoria_dms',
        'modelo_sincronizado_em',
      ]) {
        const existente = empresas.fields.find((f) => f.name === campo)
        if (existente) {
          empresas.fields.removeById(existente.id)
        }
      }
      app.save(empresas)
    } catch (_) {
      /* coleção já removida */
    }
  },
)
