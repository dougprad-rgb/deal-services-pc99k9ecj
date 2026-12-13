migrate(
  (app) => {
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const empresasCol = app.findCollectionByNameOrId('empresas')
    const clientesCol = app.findCollectionByNameOrId('clientes')
    const veiculosCol = app.findCollectionByNameOrId('veiculos')
    const ordensCol = app.findCollectionByNameOrId('ordens_servico')
    const pecasCol = app.findCollectionByNameOrId('pecas_os')
    const servicosCol = app.findCollectionByNameOrId('servicos_os')
    const planosCol = app.findCollectionByNameOrId('planos_manutencao')

    // 1. Empresa demo
    let empresaRecord
    try {
      empresaRecord = app.findFirstRecordByData('empresas', 'slug', 'demo')
    } catch (_) {
      empresaRecord = new Record(empresasCol)
      empresaRecord.set('nome', 'Oficina Demo Motors')
      empresaRecord.set('slug', 'demo')
      empresaRecord.set('telefone_whatsapp', '+5511999999999')
      empresaRecord.set('dominio', 'demomotors.com.br')
      app.save(empresaRecord)
    }
    const empresaId = empresaRecord.id

    // 2. Seed initial user: contato@dealsys.com.br / Dealsys@123
    try {
      const existingUser = app.findAuthRecordByEmail('_pb_users_auth_', 'contato@dealsys.com.br')
      existingUser.set('empresa_id', empresaId)
      app.save(existingUser)
    } catch (_) {
      const userRecord = new Record(usersCol)
      userRecord.setEmail('contato@dealsys.com.br')
      userRecord.setPassword('Dealsys@123')
      userRecord.setVerified(true)
      userRecord.set('name', 'Administrador Demo')
      userRecord.set('empresa_id', empresaId)
      app.save(userRecord)
    }

    // 3. Seed 3 clientes
    const clientesData = [
      { nome: 'João Silva', telefone: '(11) 98765-4321', email: 'joao.silva@email.com' },
      { nome: 'Maria Oliveira', telefone: '(11) 97654-3210', email: 'maria.oliveira@email.com' },
      { nome: 'Carlos Santos', telefone: '(11) 96543-2109', email: 'carlos.santos@email.com' },
    ]

    const clienteRecords = []
    for (let i = 0; i < clientesData.length; i++) {
      const c = clientesData[i]
      let cr
      try {
        cr = app.findFirstRecordByData('clientes', 'telefone', c.telefone)
      } catch (_) {
        cr = new Record(clientesCol)
        cr.set('nome', c.nome)
        cr.set('telefone', c.telefone)
        cr.set('email', c.email)
        cr.set('empresa_id', empresaId)
        app.save(cr)
      }
      clienteRecords.push(cr)
    }

    // 4. Seed 4 veículos
    const veiculosData = [
      {
        placa: 'ABC-1D23',
        marca: 'Volkswagen',
        modelo: 'Gol 1.6 MSI',
        ano: 2018,
        cor: 'Prata',
        km: 68500,
        clienteIndex: 0,
      },
      {
        placa: 'BRA-2E45',
        marca: 'Fiat',
        modelo: 'Argo Drive 1.0',
        ano: 2021,
        cor: 'Branco',
        km: 42300,
        clienteIndex: 1,
      },
      {
        placa: 'COR-3F67',
        marca: 'Toyota',
        modelo: 'Corolla Altis 2.0',
        ano: 2022,
        cor: 'Preto',
        km: 29800,
        clienteIndex: 2,
      },
      {
        placa: 'CIV-4G89',
        marca: 'Honda',
        modelo: 'Civic Touring 1.5',
        ano: 2020,
        cor: 'Cinza',
        km: 55400,
        clienteIndex: 0,
      },
    ]

    const veiculoRecords = []
    for (let i = 0; i < veiculosData.length; i++) {
      const v = veiculosData[i]
      let vr
      try {
        vr = app.findFirstRecordByData('veiculos', 'placa', v.placa)
      } catch (_) {
        vr = new Record(veiculosCol)
        vr.set('placa', v.placa)
        vr.set('marca', v.marca)
        vr.set('modelo', v.modelo)
        vr.set('ano', v.ano)
        vr.set('cor', v.cor)
        vr.set('quilometragem', v.km)
        vr.set('cliente_id', clienteRecords[v.clienteIndex].id)
        vr.set('empresa_id', empresaId)
        app.save(vr)
      }
      veiculoRecords.push(vr)
    }

    // 5. Seed 3 planos de manutenção
    const planosData = [
      {
        nome: 'Plano Básico 20.000km',
        descricao:
          'Troca de óleo, substituição de filtros e inspeção geral de segurança preventiva.',
        periodicidade: '12 meses ou 20.000 km',
        itens: [
          'Troca de óleo do motor 5W30 Sintético',
          'Substituição do filtro de óleo',
          'Substituição do filtro de ar do motor',
          'Inspeção visual do sistema de freios',
          'Checagem do fluido de arrefecimento',
          'Revisão de luzes e palhetas',
        ],
      },
      {
        nome: 'Plano Completo 40.000km',
        descricao:
          'Revisão intermediária com troca de fluidos, alinhamento, balanceamento e freios.',
        periodicidade: '24 meses ou 40.000 km',
        itens: [
          'Todos os itens da revisão básica',
          'Substituição do filtro de combustível e filtro de cabine (A/C)',
          'Troca do fluido de freio DOT 4',
          'Alinhamento computadorizado 3D e balanceamento das 4 rodas',
          'Limpeza e regulagem do sistema de freio traseiro',
          'Higienização do ar-condicionado por ozônio',
        ],
      },
      {
        nome: 'Plano Premium 60.000km',
        descricao:
          'Revisão preventiva pesada com correias, velas de ignição, suspensão e sistema de arrefecimento.',
        periodicidade: '36 meses ou 60.000 km',
        itens: [
          'Todos os itens do Plano Completo',
          'Substituição do jogo de velas de ignição',
          'Substituição da correia dentada e tensor (ou inspeção de corrente)',
          'Troca completa do líquido de arrefecimento com aditivo orgânico',
          'Inspeção completa de amortecedores, buchas e pivôs',
          'Diagnóstico computadorizado com scanner OBD-II',
        ],
      },
    ]

    for (let i = 0; i < planosData.length; i++) {
      const p = planosData[i]
      try {
        app.findFirstRecordByData('planos_manutencao', 'nome', p.nome)
      } catch (_) {
        const pr = new Record(planosCol)
        pr.set('nome', p.nome)
        pr.set('descricao', p.descricao)
        pr.set('periodicidade', p.periodicidade)
        pr.set('itens', p.itens)
        pr.set('empresa_id', empresaId)
        app.save(pr)
      }
    }

    // 6. Seed 1 O.S. aguardando_aprovacao
    const sampleChecklist = [
      {
        categoria: 'Externas',
        item: 'Para-choque dianteiro',
        status: 'avaria',
        descricao: 'Pequeno arranhão no canto direito inferior',
        fotos: [],
      },
      { categoria: 'Externas', item: 'Capô', status: 'ok', descricao: '', fotos: [] },
      { categoria: 'Externas', item: 'Porta-malas', status: 'ok', descricao: '', fotos: [] },
      { categoria: 'Internas', item: 'Banco do motorista', status: 'ok', descricao: '', fotos: [] },
      { categoria: 'Internas', item: 'Painel', status: 'ok', descricao: '', fotos: [] },
      { categoria: 'Mecânicas', item: 'Pneus', status: 'ok', descricao: '', fotos: [] },
      {
        categoria: 'Mecânicas',
        item: 'Óleo',
        status: 'avaria',
        descricao: 'Nível baixo e viscosidade escura, recomendada substituição imediata',
        fotos: [],
      },
      {
        categoria: 'Mecânicas',
        item: 'Freios',
        status: 'avaria',
        descricao: 'Pastilhas dianteiras com menos de 2mm de espessura',
        fotos: [],
      },
    ]

    let osRecord
    try {
      osRecord = app.findFirstRecordByData(
        'ordens_servico',
        'token_aprovacao',
        'demo-token-aprovacao-1234',
      )
    } catch (_) {
      osRecord = new Record(ordensCol)
      osRecord.set('status', 'aguardando_aprovacao')
      osRecord.set('veiculo_id', veiculoRecords[0].id) // Gol 2018
      osRecord.set('cliente_id', clienteRecords[0].id) // João Silva
      osRecord.set('empresa_id', empresaId)
      osRecord.set('data_entrada', '2025-05-15 08:30:00.000Z')
      osRecord.set('itens_checklist', sampleChecklist)
      osRecord.set('valor_total', 880.0)
      osRecord.set('token_aprovacao', 'demo-token-aprovacao-1234')
      osRecord.set('status_envio_whatsapp', 'enviado')
      app.save(osRecord)

      // 3 Peças
      const pecasSeed = [
        { descricao: 'Óleo do Motor 5W30 Sintético 1L', quantidade: 4, valor_unitario: 55.0 },
        { descricao: 'Filtro de Óleo Blindado', quantidade: 1, valor_unitario: 45.0 },
        { descricao: 'Jogo de Pastilhas de Freio Dianteiro', quantidade: 1, valor_unitario: 265.0 },
      ]

      for (let j = 0; j < pecasSeed.length; j++) {
        const pc = new Record(pecasCol)
        pc.set('ordem_id', osRecord.id)
        pc.set('descricao', pecasSeed[j].descricao)
        pc.set('quantidade', pecasSeed[j].quantidade)
        pc.set('valor_unitario', pecasSeed[j].valor_unitario)
        pc.set('empresa_id', empresaId)
        app.save(pc)
      }

      // 2 Serviços (Mão de Obra)
      const servicosSeed = [
        {
          descricao: 'Mão de Obra: Troca de Óleo e Filtros com Higienização',
          valor: 150.0,
          quantidade: 1,
        },
        {
          descricao: 'Mão de Obra: Substituição das Pastilhas e Sangria de Freios',
          valor: 200.0,
          quantidade: 1,
        },
      ]

      for (let k = 0; k < servicosSeed.length; k++) {
        const sv = new Record(servicosCol)
        sv.set('ordem_id', osRecord.id)
        sv.set('descricao', servicosSeed[k].descricao)
        sv.set('valor', servicosSeed[k].valor)
        sv.set('quantidade', servicosSeed[k].quantidade)
        sv.set('empresa_id', empresaId)
        app.save(sv)
      }
    }
  },
  (app) => {
    // down: nothing destructive
  },
)
