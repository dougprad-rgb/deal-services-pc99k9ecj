migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    const empresasId = empresas.id

    // 1. servicos_catalogo
    let servicosCatalogo
    try {
      servicosCatalogo = app.findCollectionByNameOrId('servicos_catalogo')
    } catch (_) {
      servicosCatalogo = new Collection({
        name: 'servicos_catalogo',
        type: 'base',
        listRule: "@request.auth.id != '' || @request.query.public = '1'",
        viewRule: "@request.auth.id != '' || @request.query.public = '1'",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'nome', type: 'text', required: true },
          { name: 'descricao', type: 'text' },
          {
            name: 'categoria',
            type: 'select',
            required: true,
            values: [
              'revisao',
              'freios',
              'suspensao',
              'motor',
              'eletrica',
              'ar_condicionado',
              'estetica',
              'outros',
            ],
            maxSelect: 1,
          },
          { name: 'preco', type: 'number', required: true },
          { name: 'tempo_estimado_minutos', type: 'number' },
          { name: 'ativo', type: 'bool' },
          {
            name: 'empresa_id',
            type: 'relation',
            required: true,
            collectionId: empresasId,
            maxSelect: 1,
            cascadeDelete: true,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_servicos_cat_empresa ON servicos_catalogo (empresa_id)',
          'CREATE INDEX idx_servicos_cat_categoria ON servicos_catalogo (categoria)',
          'CREATE INDEX idx_servicos_cat_ativo ON servicos_catalogo (ativo)',
        ],
      })
      app.save(servicosCatalogo)
    }

    // 2. pecas_catalogo
    let pecasCatalogo
    try {
      pecasCatalogo = app.findCollectionByNameOrId('pecas_catalogo')
    } catch (_) {
      pecasCatalogo = new Collection({
        name: 'pecas_catalogo',
        type: 'base',
        listRule: "@request.auth.id != '' || @request.query.public = '1'",
        viewRule: "@request.auth.id != '' || @request.query.public = '1'",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'nome', type: 'text', required: true },
          { name: 'codigo', type: 'text' },
          { name: 'descricao', type: 'text' },
          { name: 'fabricante', type: 'text' },
          {
            name: 'unidade',
            type: 'select',
            required: true,
            values: ['un', 'litro', 'jg', 'kit', 'par', 'metro'],
            maxSelect: 1,
          },
          { name: 'preco', type: 'number', required: true },
          { name: 'estoque', type: 'number' },
          { name: 'ativo', type: 'bool' },
          {
            name: 'empresa_id',
            type: 'relation',
            required: true,
            collectionId: empresasId,
            maxSelect: 1,
            cascadeDelete: true,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_pecas_cat_empresa ON pecas_catalogo (empresa_id)',
          'CREATE INDEX idx_pecas_cat_codigo ON pecas_catalogo (codigo)',
          'CREATE INDEX idx_pecas_cat_ativo ON pecas_catalogo (ativo)',
        ],
      })
      app.save(pecasCatalogo)
    }

    // 3. kits_catalogo
    let kitsCatalogo
    try {
      kitsCatalogo = app.findCollectionByNameOrId('kits_catalogo')
    } catch (_) {
      kitsCatalogo = new Collection({
        name: 'kits_catalogo',
        type: 'base',
        listRule: "@request.auth.id != '' || @request.query.public = '1'",
        viewRule: "@request.auth.id != '' || @request.query.public = '1'",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'nome', type: 'text', required: true },
          { name: 'descricao', type: 'text' },
          {
            name: 'categoria',
            type: 'select',
            values: ['revisao', 'freios', 'suspensao', 'motor', 'preventiva', 'outros'],
            maxSelect: 1,
          },
          { name: 'itens_servicos', type: 'json' },
          { name: 'itens_pecas', type: 'json' },
          { name: 'desconto_percentual', type: 'number' },
          { name: 'preco_total', type: 'number' },
          { name: 'ativo', type: 'bool' },
          {
            name: 'empresa_id',
            type: 'relation',
            required: true,
            collectionId: empresasId,
            maxSelect: 1,
            cascadeDelete: true,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_kits_cat_empresa ON kits_catalogo (empresa_id)',
          'CREATE INDEX idx_kits_cat_ativo ON kits_catalogo (ativo)',
        ],
      })
      app.save(kitsCatalogo)
    }

    // 4. Seed de dados para a empresa demo
    let demoEmpresa
    try {
      demoEmpresa = app.findFirstRecordByData('empresas', 'slug', 'demo')
    } catch (_) {
      // Caso não ache pelo slug, pega o primeiro registro de empresas
      const empresasList = app.findRecordsByFilter('empresas', '', '-created', 1, 0)
      if (empresasList && empresasList.length > 0) {
        demoEmpresa = empresasList[0]
      }
    }

    if (demoEmpresa) {
      const demoId = demoEmpresa.id

      // Seed Serviços (~8 serviços realistas)
      const servicosSeed = [
        {
          nome: 'Troca de Óleo e Filtros',
          descricao:
            'Substituição completa do lubrificante de motor com dreno e substituição do elemento filtrante.',
          categoria: 'revisao',
          preco: 120.0,
          tempo_estimado_minutos: 45,
          ativo: true,
        },
        {
          nome: 'Alinhamento 3D e Balanceamento',
          descricao: 'Alinhamento computadorizado a laser 3D e balanceamento dinâmico das 4 rodas.',
          categoria: 'suspensao',
          preco: 160.0,
          tempo_estimado_minutos: 60,
          ativo: true,
        },
        {
          nome: 'Revisão do Sistema de Freios',
          descricao:
            'Desmontagem, limpeza dos calipers, medição de discos/tambores e regulagem do freio de mão.',
          categoria: 'freios',
          preco: 180.0,
          tempo_estimado_minutos: 90,
          ativo: true,
        },
        {
          nome: 'Troca de Correia Dentada e Tensores',
          descricao:
            'Substituição da correia de sincronismo do motor, tensor e rolamento guia com conferência de ponto.',
          categoria: 'motor',
          preco: 350.0,
          tempo_estimado_minutos: 180,
          ativo: true,
        },
        {
          nome: 'Geometria e Cambagem Dianteira',
          descricao: 'Ajuste de caster, camber e convergência das rodas dianteiras.',
          categoria: 'suspensao',
          preco: 140.0,
          tempo_estimado_minutos: 50,
          ativo: true,
        },
        {
          nome: 'Polimento Técnico e Cristalização',
          descricao:
            'Tratamento de verniz em 3 etapas com remoção de microrriscos e aplicação de selante sintético.',
          categoria: 'estetica',
          preco: 420.0,
          tempo_estimado_minutos: 240,
          ativo: true,
        },
        {
          nome: 'Montagem e Balanceamento de Pneus (Par)',
          descricao:
            'Desmontagem de pneus antigos, instalação de novos, troca de bicos e balanceamento de precisão.',
          categoria: 'suspensao',
          preco: 90.0,
          tempo_estimado_minutos: 40,
          ativo: true,
        },
        {
          nome: 'Diagnóstico Eletrônico com Scanner OBD-II',
          descricao:
            'Leitura de parâmetros da ECU, mapeamento de códigos de falha e teste de atuadores.',
          categoria: 'eletrica',
          preco: 150.0,
          tempo_estimado_minutos: 45,
          ativo: true,
        },
      ]

      const servicosSalvos = []
      for (let i = 0; i < servicosSeed.length; i++) {
        const item = servicosSeed[i]
        try {
          const existente = app.findFirstRecordByData('servicos_catalogo', 'nome', item.nome)
          servicosSalvos.push(existente)
        } catch (_) {
          const rec = new Record(servicosCatalogo)
          rec.set('nome', item.nome)
          rec.set('descricao', item.descricao)
          rec.set('categoria', item.categoria)
          rec.set('preco', item.preco)
          rec.set('tempo_estimado_minutos', item.tempo_estimado_minutos)
          rec.set('ativo', item.ativo)
          rec.set('empresa_id', demoId)
          app.save(rec)
          servicosSalvos.push(rec)
        }
      }

      // Seed Peças (~10 peças comuns)
      const pecasSeed = [
        {
          nome: 'Óleo de Motor 5W30 100% Sintético 1L',
          codigo: 'LUB-5W30-SYN',
          descricao:
            'Lubrificante de alta performance API SP / ACEA C3 para motores flex e diesel leve.',
          fabricante: 'Mobil / Shell',
          unidade: 'litro',
          preco: 58.0,
          estoque: 64,
          ativo: true,
        },
        {
          nome: 'Filtro de Óleo Blindado',
          codigo: 'FIL-OLE-001',
          descricao: 'Filtro de fluxo total de alta retenção de partículas.',
          fabricante: 'Mann Filter',
          unidade: 'un',
          preco: 45.0,
          estoque: 25,
          ativo: true,
        },
        {
          nome: 'Filtro de Ar do Motor',
          codigo: 'FIL-AR-002',
          descricao: 'Elemento filtrante de ar de admissão do motor.',
          fabricante: 'Tecfil',
          unidade: 'un',
          preco: 52.0,
          estoque: 18,
          ativo: true,
        },
        {
          nome: 'Filtro de Cabine / Ar-Condicionado',
          codigo: 'FIL-CAB-003',
          descricao: 'Filtro de partículas com carvão ativado para ar-condicionado.',
          fabricante: 'Fram',
          unidade: 'un',
          preco: 48.0,
          estoque: 15,
          ativo: true,
        },
        {
          nome: 'Jogo de Pastilhas de Freio Dianteiro Cerâmica',
          codigo: 'PAS-FR-DIANT',
          descricao: 'Pastilhas de freio dianteiras com composto de cerâmica de alta durabilidade.',
          fabricante: 'Fras-le',
          unidade: 'jg',
          preco: 240.0,
          estoque: 12,
          ativo: true,
        },
        {
          nome: 'Par de Discos de Freio Dianteiros Ventilados',
          codigo: 'DIS-FR-VENT',
          descricao: 'Discos ventilados com tratamento anticorrosivo de alta dissipação.',
          fabricante: 'Fremax',
          unidade: 'par',
          preco: 360.0,
          estoque: 8,
          ativo: true,
        },
        {
          nome: 'Kit Correia Dentada e Tensor de Distribuição',
          codigo: 'KIT-COR-DENT',
          descricao: 'Correia dentada HNBR com tensor automático e parafusos de fixação.',
          fabricante: 'Gates / Continental',
          unidade: 'kit',
          preco: 310.0,
          estoque: 6,
          ativo: true,
        },
        {
          nome: 'Jogo de Velas de Ignição Iridium (4 un)',
          codigo: 'VEL-IGN-IRID',
          descricao:
            'Velas de ignição ponta de irídio para ignição perfeita e economia de combustível.',
          fabricante: 'NGK',
          unidade: 'jg',
          preco: 220.0,
          estoque: 14,
          ativo: true,
        },
        {
          nome: 'Pneu Aro 15 185/65 R15 88H',
          codigo: 'PNEU-185-65-15',
          descricao:
            'Pneu radial com baixo ruído de rolagem e excelente aderência em piso molhado.',
          fabricante: 'Pirelli / Michelin',
          unidade: 'un',
          preco: 389.0,
          estoque: 20,
          ativo: true,
        },
        {
          nome: 'Bateria Automotiva 60Ah Selada',
          codigo: 'BAT-60AH-SL',
          descricao:
            'Bateria livre de manutenção com tecnologia de alta partida a frio (CCA 480A).',
          fabricante: 'Moura',
          unidade: 'un',
          preco: 490.0,
          estoque: 10,
          ativo: true,
        },
        {
          nome: 'Fluido de Freio DOT 4 500ml',
          codigo: 'FLU-DOT4-500',
          descricao: 'Fluido sintético de alta temperatura de ebulição para sistemas hidráulicos.',
          fabricante: 'Varga',
          unidade: 'un',
          preco: 38.0,
          estoque: 30,
          ativo: true,
        },
      ]

      const pecasSalvas = []
      for (let j = 0; j < pecasSeed.length; j++) {
        const item = pecasSeed[j]
        try {
          const existente = app.findFirstRecordByData('pecas_catalogo', 'codigo', item.codigo)
          pecasSalvas.push(existente)
        } catch (_) {
          const rec = new Record(pecasCatalogo)
          rec.set('nome', item.nome)
          rec.set('codigo', item.codigo)
          rec.set('descricao', item.descricao)
          rec.set('fabricante', item.fabricante)
          rec.set('unidade', item.unidade)
          rec.set('preco', item.preco)
          rec.set('estoque', item.estoque)
          rec.set('ativo', item.ativo)
          rec.set('empresa_id', demoId)
          app.save(rec)
          pecasSalvas.push(rec)
        }
      }

      // 3 Kits Compostos
      const kitsSeed = [
        {
          nome: 'Kit Revisão 10.000 km (Básica)',
          descricao:
            'Troca de óleo do motor 5W30 (4L) + filtro de óleo + filtro de combustível + inspeção visual e mão de obra de troca.',
          categoria: 'revisao',
          desconto_percentual: 10,
          itens_servicos: [
            {
              servico_id: servicosSalvos[0]?.id || '',
              nome: 'Troca de Óleo e Filtros',
              preco: 120.0,
              quantidade: 1,
            },
          ],
          itens_pecas: [
            {
              peca_id: pecasSalvas[0]?.id || '',
              nome: 'Óleo de Motor 5W30 100% Sintético 1L',
              preco: 58.0,
              quantidade: 4,
            },
            {
              peca_id: pecasSalvas[1]?.id || '',
              nome: 'Filtro de Óleo Blindado',
              preco: 45.0,
              quantidade: 1,
            },
          ],
          ativo: true,
        },
        {
          nome: 'Kit Revisão 20.000 km (Intermediária)',
          descricao:
            'Revisão periódica com óleo 5W30 (4L), filtros de óleo, ar do motor e cabine, mais alinhamento e balanceamento 3D.',
          categoria: 'revisao',
          desconto_percentual: 12,
          itens_servicos: [
            {
              servico_id: servicosSalvos[0]?.id || '',
              nome: 'Troca de Óleo e Filtros',
              preco: 120.0,
              quantidade: 1,
            },
            {
              servico_id: servicosSalvos[1]?.id || '',
              nome: 'Alinhamento 3D e Balanceamento',
              preco: 160.0,
              quantidade: 1,
            },
          ],
          itens_pecas: [
            {
              peca_id: pecasSalvas[0]?.id || '',
              nome: 'Óleo de Motor 5W30 100% Sintético 1L',
              preco: 58.0,
              quantidade: 4,
            },
            {
              peca_id: pecasSalvas[1]?.id || '',
              nome: 'Filtro de Óleo Blindado',
              preco: 45.0,
              quantidade: 1,
            },
            {
              peca_id: pecasSalvas[2]?.id || '',
              nome: 'Filtro de Ar do Motor',
              preco: 52.0,
              quantidade: 1,
            },
            {
              peca_id: pecasSalvas[3]?.id || '',
              nome: 'Filtro de Cabine / Ar-Condicionado',
              preco: 48.0,
              quantidade: 1,
            },
          ],
          ativo: true,
        },
        {
          nome: 'Kit Freio Dianteiro Completo',
          descricao:
            'Substituição do par de discos dianteiros ventilados, jogo de pastilhas cerâmica, fluido DOT 4 e mão de obra de revisão com sangria.',
          categoria: 'freios',
          desconto_percentual: 15,
          itens_servicos: [
            {
              servico_id: servicosSalvos[2]?.id || '',
              nome: 'Revisão do Sistema de Freios',
              preco: 180.0,
              quantidade: 1,
            },
          ],
          itens_pecas: [
            {
              peca_id: pecasSalvas[4]?.id || '',
              nome: 'Jogo de Pastilhas de Freio Dianteiro Cerâmica',
              preco: 240.0,
              quantidade: 1,
            },
            {
              peca_id: pecasSalvas[5]?.id || '',
              nome: 'Par de Discos de Freio Dianteiros Ventilados',
              preco: 360.0,
              quantidade: 1,
            },
            {
              peca_id: pecasSalvas[10]?.id || '',
              nome: 'Fluido de Freio DOT 4 500ml',
              preco: 38.0,
              quantidade: 1,
            },
          ],
          ativo: true,
        },
      ]

      for (let k = 0; k < kitsSeed.length; k++) {
        const item = kitsSeed[k]
        try {
          app.findFirstRecordByData('kits_catalogo', 'nome', item.nome)
        } catch (_) {
          const rec = new Record(kitsCatalogo)
          rec.set('nome', item.nome)
          rec.set('descricao', item.descricao)
          rec.set('categoria', item.categoria)
          rec.set('itens_servicos', item.itens_servicos)
          rec.set('itens_pecas', item.itens_pecas)
          rec.set('desconto_percentual', item.desconto_percentual)

          // Subtotal
          let subtotal = 0
          for (let s = 0; s < item.itens_servicos.length; s++) {
            subtotal +=
              (item.itens_servicos[s].preco || 0) * (item.itens_servicos[s].quantidade || 1)
          }
          for (let p = 0; p < item.itens_pecas.length; p++) {
            subtotal += (item.itens_pecas[p].preco || 0) * (item.itens_pecas[p].quantidade || 1)
          }
          const totalFinal = subtotal * (1 - (item.desconto_percentual || 0) / 100)
          rec.set('preco_total', Math.round(totalFinal * 100) / 100)
          rec.set('ativo', item.ativo)
          rec.set('empresa_id', demoId)
          app.save(rec)
        }
      }
    }
  },
  (app) => {
    const colNames = ['kits_catalogo', 'pecas_catalogo', 'servicos_catalogo']
    for (let i = 0; i < colNames.length; i++) {
      try {
        const col = app.findCollectionByNameOrId(colNames[i])
        app.delete(col)
      } catch (_) {}
    }
  },
)
