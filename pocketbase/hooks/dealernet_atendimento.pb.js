/**
 * dealernet_atendimento.js
 *
 * Endpoint POST /backend/v1/dealernet/atendimento
 * Fala com o webservice SOAP do Dealernet Workflow para o menu de Agendamentos.
 * `acao` no corpo escolhe a operação:
 *
 *   agendamentos -> AGENDAMENTOCONSULTAR (um dia por chamada) + nome do cliente e do consultor
 *   cliente      -> GETDADOSCLIENTE + conferência do cadastro
 *   kit          -> OFICINAKIT (composição e preço do kit para o veículo/cliente)
 *   precos       -> TMOCONSULTA + TMOVALOR e PRODUTOVALOR (preço sempre vem do Dealernet)
 *   abrir_os     -> ORDEMSERVICO (única ação que grava no DMS)
 *
 * Usuário e senha do webservice ficam só no servidor; o navegador nunca os recebe.
 */
routerAdd(
  'POST',
  '/backend/v1/dealernet/atendimento',
  (e) => {
    const wf = require(`${__hooks}/lib/dealernet.js`)
    const body = e.requestInfo().body || {}
    const acao = body.acao || ''

    let empresaId = body.empresa_id || ''
    if (!empresaId && e.auth) {
      empresaId = e.auth.getString('empresa_id') || ''
    }
    if (!empresaId) {
      return e.json(400, { success: false, mensagem: 'Parâmetro empresa_id é obrigatório.' })
    }

    let cfg
    try {
      cfg = wf.carregarConfig(empresaId)
    } catch (err) {
      return e.json(200, { success: false, mensagem: err.message || String(err) })
    }

    const inteiro = (v) => {
      const n = parseInt(v, 10)
      return isNaN(n) ? 0 : n
    }
    const tipoOs = inteiro(body.tipo_os) || cfg.tipoOsPadrao
    // "Atualizar preços" e afins: refaz a consulta no Dealernet mesmo com resposta em memória.
    cfg.forcar = !!body.forcar

    const lerCliente = (codigo) => {
      const res = wf.chamar(
        cfg,
        'GETDADOSCLIENTE',
        wf.credenciais(cfg) +
          wf.campos([['Sdt_cliente', { xml: wf.campos([['Codigo', codigo]]) }]]),
      )
      if (!res.ok) return { erro: res.erro }
      const c = wf.achar(res.raiz, 'Sdt_cliente')
      if (!c || !wf.num(c, 'Codigo')) {
        return { erro: wf.retorno(res.raiz).mensagem || 'Cliente não encontrado no Dealernet.' }
      }

      const contatos = wf.filhos(wf.filho(c, 'Contatos'), 'ContatosItem').map((t) => ({
        ddd: wf.txt(t, 'DDD'),
        fone: wf.txt(t, 'Fone'),
        tipo: wf.txt(t, 'TipoTelefone'),
      }))
      const enderecos = wf.filhos(wf.filho(c, 'Enderecos'), 'EnderecosItem').map((en) => ({
        logradouro: wf.txt(en, 'Logradouro'),
        numero: wf.txt(en, 'Numero'),
        complemento: wf.txt(en, 'Complemento'),
        cep: wf.txt(en, 'CEP'),
        bairro: wf.txt(en, 'Bairro'),
        municipio: wf.txt(en, 'Municipio'),
        uf: wf.txt(en, 'Estado_Cod'),
      }))
      const veiculos = wf.filhos(wf.filho(c, 'Veiculos'), 'VeiculosItem').map((v) => ({
        codigo: wf.num(v, 'Codigo'),
        placa: wf.txt(v, 'Placa'),
        marca: wf.txt(v, 'Marca_Descricao'),
        modelo_codigo: wf.num(v, 'ModeloVeiculo_Codigo'),
        modelo: wf.txt(v, 'ModeloVeiculo_Descricao'),
        ano_modelo: wf.num(v, 'Ano_Modelo'),
        chassi: wf.txt(v, 'Chassi'),
        cor: wf.txt(v, 'Cor_Descricao'),
        km: wf.num(v, 'Km'),
      }))
      const pendenciasDms = wf
        .filhos(wf.filho(c, 'PendenciaCliente'), 'PendenciaClienteItem')
        .map((p) => (wf.txt(p, 'Codigo') + ' ' + wf.txt(p, 'Descricao')).trim())
        .filter((p) => p)

      const cliente = {
        codigo: wf.num(c, 'Codigo'),
        nome: wf.txt(c, 'Nome'),
        tipo_pessoa: wf.txt(c, 'TipoPessoa'),
        documento: wf.txt(c, 'DocIdentificador'),
        email: wf.txt(c, 'Email'),
        data_nascimento: wf.txt(c, 'DataNascimento'),
        contatos: contatos,
        enderecos: enderecos,
        veiculos: veiculos,
      }

      // Conferência do cadastro: o que falta para o consultor atualizar com o cliente.
      const pendencias = []
      if (!cliente.documento) pendencias.push('CPF/CNPJ não informado')
      if (!cliente.email || cliente.email.indexOf('@') < 0) pendencias.push('E-mail não informado')
      if (!contatos.some((t) => t.fone && /cel/i.test(t.tipo))) {
        pendencias.push('Celular não informado')
      }
      if (enderecos.length === 0) {
        pendencias.push('Endereço não informado')
      } else {
        const en = enderecos[0]
        if (!en.logradouro || !en.cep || !en.municipio) pendencias.push('Endereço incompleto')
      }
      if (cliente.tipo_pessoa === 'F' && cliente.data_nascimento.indexOf('0001') === 0) {
        pendencias.push('Data de nascimento não informada')
      }
      for (let i = 0; i < pendenciasDms.length; i++) {
        pendencias.push('Pendência no Dealernet: ' + pendenciasDms[i])
      }

      return { cliente: cliente, pendencias: pendencias, cadastro_ok: pendencias.length === 0 }
    }

    // ------------------------------------------------------------------ agendamentos
    if (acao === 'agendamentos') {
      const data = /^\d{4}-\d{2}-\d{2}$/.test(body.data || '')
        ? body.data
        : new Date().toISOString().slice(0, 10)

      const res = wf.chamar(
        cfg,
        'AGENDAMENTOCONSULTAR',
        wf.campos([
          [
            'Sdt_oficina',
            {
              xml:
                wf.credenciais(cfg) +
                wf.campos([
                  ['Empresa', cfg.empresaWf],
                  ['Data', data + 'T00:00:00'],
                ]),
            },
          ],
        ]),
      )
      if (!res.ok) return e.json(200, { success: false, mensagem: res.erro })

      const lista = wf.filhos(wf.achar(res.raiz, 'Sdt_agendamentolista'), 'SDT_Agendamento')
      const todos = lista.map((a) => ({
        codigo: wf.num(a, 'Agendamento_Codigo'),
        data: wf.txt(a, 'Agendamento_Data'),
        placa: wf.txt(a, 'Agendamento_Placa'),
        status: wf.txt(a, 'Agendamento_Status'),
        tipo: wf.txt(a, 'Agendamento_Tipo'),
        observacao: wf.txt(a, 'Agendamento_Observacao'),
        km: wf.num(a, 'Agendamento_KM'),
        cliente_codigo: wf.num(a, 'Agendamento_PessoaCod'),
        prospect_codigo: wf.num(a, 'Agendamento_ProspectCod'),
        veiculo_codigo: wf.num(a, 'Agendamento_VeiculoCod'),
        veiculo_descricao: wf.txt(a, 'Agendamento_VeiculoDes'),
        modelo_codigo: wf.num(a, 'Agendamento_ModeloVeiculoCod'),
        consultor_codigo: wf.num(a, 'Agendamento_UsuarioCodResponsavel'),
        consultor_nome: '',
        cliente_nome: '',
        cliente_aguarda: wf.bool(a, 'Agendamento_ClienteAguarda'),
        tmos: wf.filhos(wf.filho(a, 'Tmo'), 'TmoItem').map((t) => ({
          codigo: wf.num(t, 'TMO_Codigo'),
          referencia: wf.txt(t, 'TMO_Referencia'),
          descricao: wf.txt(t, 'TMO_Descricao'),
          tempo: wf.num(t, 'TMO_Tempo'),
          valor: wf.num(t, 'TMO_Valor'),
          tipo_os: wf.num(t, 'TipoOS_Codigo'),
        })),
      }))

      // Na agenda do Workflow: CON = confirmado, AGE = agendado ainda sem confirmação,
      // CAN = cancelado. A lista traz os dois primeiros; a tela mostra qual é qual.
      const itens = body.incluir_todos
        ? todos
        : todos.filter((a) => a.status === 'CON' || a.status === 'AGE')

      // Nome do cliente e código do veículo: a lista só traz códigos e placa.
      const clientes = {}
      const consultores = {}
      for (let i = 0; i < itens.length && i < 40; i++) {
        const a = itens[i]
        if (a.cliente_codigo) {
          if (clientes[a.cliente_codigo] === undefined) {
            // No modo rápido só entra o cliente que já está em memória; os demais a tela
            // busca em paralelo pela ação `cliente`, sem segurar a lista.
            cfg.soCache = !!body.rapido
            clientes[a.cliente_codigo] = lerCliente(a.cliente_codigo)
            cfg.soCache = false
          }
          const c = clientes[a.cliente_codigo]
          if (c && c.cliente) {
            a.cliente_nome = c.cliente.nome
            a.cadastro_ok = c.cadastro_ok
            const placa = a.placa.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
            const v = c.cliente.veiculos.filter(
              (x) => x.placa.replace(/[^A-Za-z0-9]/g, '').toUpperCase() === placa,
            )[0]
            if (v) {
              if (!a.veiculo_codigo) a.veiculo_codigo = v.codigo
              if (!a.veiculo_descricao) a.veiculo_descricao = (v.marca + ' ' + v.modelo).trim()
            }
          }
        }
        if (a.consultor_codigo) {
          if (consultores[a.consultor_codigo] === undefined) {
            const u = wf.chamar(
              cfg,
              'USUARIOGET',
              wf.campos([
                [
                  'Sdt_oficina',
                  { xml: wf.credenciais(cfg) + wf.campos([['Empresa', cfg.empresaWf]]) },
                ],
                ['Usuario_codigoin', a.consultor_codigo],
              ]),
            )
            consultores[a.consultor_codigo] = u.ok
              ? wf.txt(wf.achar(u.raiz, 'Sdt_usuario'), 'Usuario_Nome')
              : ''
          }
          a.consultor_nome = consultores[a.consultor_codigo] || ''
        }
      }

      // Espelha na coleção local, pra Recepção achar o consultor pela placa.
      try {
        const col = $app.findCollectionByNameOrId('agendamentos')
        for (let i = 0; i < itens.length; i++) {
          const a = itens[i]
          if (!a.placa) continue
          let rec = null
          try {
            rec = $app.findFirstRecordByFilter(
              'agendamentos',
              'empresa_id = {:empresa} && codigo_externo = {:codigo}',
              { empresa: empresaId, codigo: String(a.codigo) },
            )
          } catch (_) {}
          if (!rec) {
            rec = new Record(col)
            rec.set('empresa_id', empresaId)
            rec.set('codigo_externo', String(a.codigo))
            rec.set('status', 'agendado')
          }
          rec.set('placa', a.placa)
          rec.set('data_agendada', a.data.replace('T', ' ') + '.000Z')
          rec.set('consultor_nome', a.consultor_nome || 'Consultor ' + a.consultor_codigo)
          rec.set('consultor_codigo_externo', String(a.consultor_codigo || ''))
          // No modo rápido o nome pode ainda não ter chegado: não apaga o que já foi gravado.
          if (a.cliente_nome) rec.set('cliente_nome', a.cliente_nome)
          rec.set('servico_previsto', a.tmos.map((t) => t.descricao).join('; '))
          $app.save(rec)
        }

        // O que foi cancelado no Dealernet deixa de valer aqui também (o Workflow cancela
        // sozinho o agendamento em que o cliente não compareceu).
        for (let i = 0; i < todos.length; i++) {
          if (todos[i].status !== 'CAN') continue
          try {
            const rec = $app.findFirstRecordByFilter(
              'agendamentos',
              "empresa_id = {:empresa} && codigo_externo = {:codigo} && status = 'agendado'",
              { empresa: empresaId, codigo: String(todos[i].codigo) },
            )
            rec.set('status', 'cancelado')
            $app.save(rec)
          } catch (_) {}
        }
      } catch (_) {}

      return e.json(200, {
        success: true,
        data: data,
        empresa_wf: cfg.empresaWf,
        tipo_os_padrao: cfg.tipoOsPadrao,
        total_no_dia: todos.length,
        agendamentos: itens,
      })
    }

    // ------------------------------------------------------------------ cliente
    if (acao === 'cliente') {
      const r = lerCliente(inteiro(body.cliente_codigo))
      if (r.erro) return e.json(200, { success: false, mensagem: r.erro })
      return e.json(200, {
        success: true,
        cliente: r.cliente,
        pendencias: r.pendencias,
        cadastro_ok: r.cadastro_ok,
      })
    }

    const oficinaContexto = () => ({
      xml:
        wf.credenciais(cfg) +
        wf.campos([
          ['Empresa', cfg.empresaWf],
          ['Veiculo', inteiro(body.veiculo_codigo)],
          ['Cliente', inteiro(body.cliente_codigo)],
        ]),
    })

    // ------------------------------------------------------------------ kit
    if (acao === 'kit') {
      if (!tipoOs) {
        return e.json(200, {
          success: false,
          mensagem: 'Informe o Tipo de O.S. para consultar o kit.',
        })
      }
      const res = wf.chamar(
        cfg,
        'OFICINAKIT',
        wf.campos([
          ['Sdt_oficina', oficinaContexto()],
          ['Tipoos_codigo', tipoOs],
          ['Kit_codigo', inteiro(body.kit_codigo)],
        ]),
      )
      if (!res.ok) return e.json(200, { success: false, mensagem: res.erro })

      const k = wf.achar(res.raiz, 'Sdt_oficinakit')
      const ret = wf.retorno(res.raiz)
      if (!k || !wf.txt(k, 'Kit_Descricao')) {
        return e.json(200, {
          success: false,
          mensagem: ret.mensagem || 'Kit não encontrado no Dealernet.',
        })
      }

      return e.json(200, {
        success: true,
        // O Dealernet devolve a composição mesmo quando não consegue precificar algum item;
        // nesse caso a mensagem explica o motivo e a tela mostra o aviso.
        aviso: ret.mensagem,
        // Quando o próprio Dealernet diz que o kit não pode ser incluído (peça sem preço na
        // tabela da loja, por exemplo), a O.S. com esse kit também será recusada.
        incluivel: !/n[ãa]o [ée] poss[íi]vel incluir o kit/i.test(ret.mensagem),
        kit: {
          codigo: wf.num(k, 'Kit_Codigo'),
          descricao: wf.txt(k, 'Kit_Descricao'),
          valor: wf.num(k, 'Kit_Valor'),
          valor_somado: wf.num(k, 'Kit_ValorSomado'),
          preco_fechado: wf.bool(k, 'OficinaServico_KitPrecoFechado'),
          tmos: wf.filhos(wf.filho(k, 'TMO'), 'TMOItem').map((t) => ({
            codigo: wf.num(t, 'KitTMO_TMOCod'),
            referencia: wf.txt(t, 'KitTMO_TMOReferencia'),
            descricao: wf.txt(t, 'KitTMO_TMODes'),
            quantidade: wf.num(t, 'KitTMO_Qtde') || 1,
            tempo: wf.num(t, 'KitTMO_Tempo'),
            valor: wf.num(t, 'KitTMO_Valor'),
            pecas: wf.filhos(wf.filho(t, 'Produto'), 'ProdutoItem').map((p) => ({
              codigo: wf.num(p, 'KitTMOProduto_ProdutoCod'),
              referencia: wf.txt(p, 'KitTMOProduto_ProdutoRef'),
              descricao: wf.txt(p, 'KitTMOProduto_ProdutoDes'),
              quantidade: wf.num(p, 'KitTMOProduto_Qtde') || 1,
              valor: wf.num(p, 'KitTMOProduto_Valor'),
            })),
          })),
        },
      })
    }

    /** Código, tempo e preço de um TMO no Dealernet para o Tipo de O.S. do atendimento. */
    const precoTmo = (item) => {
      const referencia = String(item.referencia || '').trim()
      const out = {
        referencia: referencia,
        codigo: inteiro(item.codigo),
        descricao: '',
        tempo: 0,
        valor_hora: 0,
        valor: 0,
        encontrado: false,
        erro: '',
      }

      // 1) Localiza o TMO pela referência (a consulta do Dealernet é por semelhança;
      //    só vale o registro com a referência idêntica).
      if (!out.codigo) {
        const busca = wf.chamar(
          cfg,
          'TMOCONSULTA',
          wf.credenciais(cfg) +
            wf.campos([
              ['Codigoempresa', cfg.empresaWf],
              ['Tmo', { xml: wf.campos([['TMO_Referencia', referencia]]) }],
            ]),
        )
        if (!busca.ok) {
          out.erro = busca.erro
          return out
        }
        const achados = wf
          .filhos(wf.achar(busca.raiz, 'Listatmo'), 'SDT_TMO')
          .filter((t) => wf.txt(t, 'TMO_Referencia').toUpperCase() === referencia.toUpperCase())
        if (achados.length === 0) {
          out.erro = 'TMO não encontrado no Dealernet com essa referência.'
          return out
        }
        out.codigo = wf.num(achados[0], 'TMO_Codigo')
        out.descricao = wf.txt(achados[0], 'TMO_Descricao')
      }

      // 2) Preço e tempo para o Tipo de O.S., veículo e cliente do atendimento.
      const valor = wf.chamar(
        cfg,
        'TMOVALOR',
        wf.credenciais(cfg) +
          wf.campos([
            [
              'Sdt_oficinaservicovalorin',
              {
                xml: wf.campos([
                  ['Empresa_Codigo', cfg.empresaWf],
                  ['OficinaServico_Codigo', 0],
                  ['TipoOS_Codigo', tipoOs],
                  ['TMO_Codigo', out.codigo],
                  ['Veiculo_Codigo', inteiro(body.veiculo_codigo)],
                  ['ModeloVeiculo_Codigo', inteiro(body.modelo_codigo)],
                  ['Pessoa_Codigo', inteiro(body.cliente_codigo)],
                  ['Prospect_Codigo', 0],
                  ['CondicaoPagamento_Codigo', 0],
                  ['Quantidade', item.quantidade || 1],
                  ['Usuario_Codigo', 0],
                  ['Agendamento', 'false'],
                  ['SPVN', 'false'],
                  ['OS_Codigo', 0],
                  ['TMOTempo_Aplicacao', ''],
                  ['TMOTempo_Controle', ''],
                  ['Marca_Sigla', ''],
                  ['IsCalcularTMOTempo', 'false'],
                  ['Marca_Codigo', 0],
                  ['IsIntegracao', 'true'],
                ]),
              },
            ],
          ]),
      )
      if (!valor.ok) {
        out.erro = valor.erro
        return out
      }
      const v = wf.achar(valor.raiz, 'Sdt_oficinaservicovalorout')
      out.encontrado = true
      out.descricao = wf.txt(v, 'TMO_Descricao') || out.descricao || item.descricao || ''
      // O Dealernet devolve o valor da hora para o Tipo de O.S.; o preço do serviço é
      // tempo x valor/hora (TMO sem tempo cadastrado usa o valor como preço fechado).
      out.tempo = wf.num(v, 'Tempo')
      out.valor_hora = wf.num(v, 'Valor')
      out.valor = out.tempo ? Math.round(out.tempo * out.valor_hora * 100) / 100 : out.valor_hora
      if (!out.valor) {
        out.erro =
          wf.retorno(valor.raiz).mensagem ||
          'Dealernet não devolveu preço para este TMO no Tipo de O.S. ' + tipoOs + '.'
      }
      return out
    }

    // ------------------------------------------------------------------ precos
    if (acao === 'precos') {
      if (!tipoOs) {
        return e.json(200, {
          success: false,
          mensagem: 'Informe o Tipo de O.S.: o preço no Dealernet depende dele.',
        })
      }

      const servicos = []
      const entradaTmos = body.tmos || []
      for (let i = 0; i < entradaTmos.length; i++) {
        servicos.push(precoTmo(entradaTmos[i]))
      }

      const pecas = []
      const entradaPecas = body.pecas || []
      const hoje = new Date().toISOString().slice(0, 10)
      for (let i = 0; i < entradaPecas.length; i++) {
        const item = entradaPecas[i]
        const out = {
          referencia: String(item.referencia || '').trim(),
          codigo: inteiro(item.codigo),
          valor: 0,
          estoque: null,
          encontrado: false,
          erro: '',
        }
        pecas.push(out)

        // O webservice de oficina só precifica peça pelo código interno do produto. Peça de
        // kit já chega com o código; peça avulsa só por referência é precificada na abertura.
        if (!out.codigo) {
          out.erro =
            'Preço indisponível na consulta: o Dealernet precifica esta peça pela referência ao abrir a O.S.'
          continue
        }

        const valor = wf.chamar(
          cfg,
          'PRODUTOVALOR',
          wf.credenciais(cfg) +
            wf.campos([
              [
                'Sdt_produtovalorin',
                {
                  xml: wf.campos([
                    ['Empresa_Codigo', cfg.empresaWf],
                    ['Marca_Codigo', 0],
                    ['Estoque_Codigo', 0],
                    ['TipoVenda', 'O'],
                    ['TipoPreco', ''],
                    ['TipoOs_Codigo', tipoOs],
                    ['NaturezaOperacao_Codigo', 0],
                    ['Prospect_Codigo', 0],
                    ['Pessoa_Codigo', inteiro(body.cliente_codigo)],
                    ['CondicaoPagamento_Codigo', 0],
                    ['Usuario_Vendedor', 0],
                    ['Produto_Codigo', out.codigo],
                    ['Quantidade', item.quantidade || 1],
                    ['Data', hoje],
                    ['NFOrigem', ''],
                    ['OS_Codigo', 0],
                    ['isCarregaDesconto', 'false'],
                    ['IsIntegracao', 'true'],
                  ]),
                },
              ],
            ]),
        )
        if (!valor.ok) {
          out.erro = valor.erro
          continue
        }
        const resp = wf.achar(valor.raiz, 'WS_Oficina.PRODUTOVALORResponse')
        out.valor = wf.num(resp, 'Valorpreco')
        out.encontrado = out.valor > 0
        if (!out.encontrado) {
          out.erro = wf.retorno(valor.raiz).mensagem || 'Dealernet não devolveu preço para a peça.'
        }

        const est = wf.chamar(
          cfg,
          'PRODUTOESTOQUE',
          wf.credenciais(cfg) +
            wf.campos([
              ['Produto_codigo', out.codigo],
              ['Empresain', cfg.empresaWf],
            ]),
        )
        if (est.ok) {
          const q = wf.achar(est.raiz, 'Produtoestoque_qtdedisponivel')
          if (q && q.texto !== '') out.estoque = parseFloat(q.texto)
        }
      }

      return e.json(200, { success: true, tipo_os: tipoOs, servicos: servicos, pecas: pecas })
    }

    // ------------------------------------------------------------------ abrir_os
    if (acao === 'abrir_os') {
      const servicosIn = body.servicos || []
      if (!tipoOs) {
        return e.json(200, {
          success: false,
          mensagem: 'Informe o Tipo de O.S. para abrir a ordem.',
        })
      }
      if (!inteiro(body.cliente_codigo)) {
        return e.json(200, {
          success: false,
          mensagem: 'Agendamento sem cliente cadastrado no Dealernet (apenas prospect).',
        })
      }
      if (servicosIn.length === 0) {
        return e.json(200, { success: false, mensagem: 'Selecione ao menos um serviço (TMO).' })
      }

      // Só referência e quantidade: valor unitário fica em branco para o Dealernet precificar.
      let servicosXml = ''
      for (let i = 0; i < servicosIn.length; i++) {
        const s = servicosIn[i]
        const kit = inteiro(s.kit_codigo)
        let produtosXml = ''
        const pecasIn = s.pecas || []
        for (let j = 0; j < pecasIn.length; j++) {
          const p = pecasIn[j]
          produtosXml += wf.campos([
            [
              'Produto',
              {
                xml: wf.campos([
                  ['TipoOS', tipoOs],
                  ['ProdutoReferencia', String(p.referencia || '').trim()],
                  ['Quantidade', p.quantidade || 1],
                  ['Kit', kit || null],
                ]),
              },
            ],
          ])
        }
        // O Dealernet recusa serviço com hora zero: o tempo vai junto. Vale o da tela (o do
        // kit ou o que o consultor digitou, que pode ser fracionado); sem ele, o tempo padrão
        // do TMO para este veículo e Tipo de O.S.
        const tmo = precoTmo({
          referencia: s.referencia,
          codigo: s.codigo,
          quantidade: s.quantidade,
        })
        if (Number(s.tempo) > 0) tmo.tempo = Number(s.tempo)
        if (!tmo.tempo) {
          return e.json(200, {
            success: false,
            mensagem:
              'O TMO ' +
              String(s.referencia || '')
                .trim()
                .toUpperCase() +
              ' não tem tempo cadastrado no Dealernet para este veículo e Tipo de O.S. ' +
              tipoOs +
              (tmo.erro ? ' (' + tmo.erro + ')' : '') +
              '. O Dealernet não grava serviço com hora zero: cadastre o tempo do TMO no DMS.',
          })
        }

        servicosXml += wf.campos([
          [
            'Servico',
            {
              xml: wf.campos([
                ['TipoOS', tipoOs],
                ['TMO', tmo.codigo || null],
                ['TMOReferencia', String(s.referencia || '').trim()],
                ['Tempo', tmo.tempo],
                ['Quantidade', s.quantidade || 1],
                ['Executar', 'true'],
                ['Cobrar', 'true'],
                ['Kit', kit || null],
                ['Produtos', produtosXml ? { xml: produtosXml } : null],
              ]),
            },
          ],
        ])
      }

      // Sigla do Tipo de O.S. (ex.: V1): vem do De/Para, cuja descrição começa por ela
      // ("V1 - SERVIÇO CLIENTE"). Sem ela, vai só o código.
      let siglaTipoOs = String(body.tipo_os_sigla || '').trim()
      if (!siglaTipoOs) {
        try {
          const dp = $app.findFirstRecordByFilter(
            'de_para',
            "empresa_id = {:empresa} && tipo = 'tipo_os' && codigo_dealernet = {:codigo}",
            { empresa: empresaId, codigo: String(tipoOs) },
          )
          const m = /^\s*([A-Za-z0-9]{1,5})\s*-/.exec(dp.getString('descricao'))
          if (m) siglaTipoOs = m[1].toUpperCase()
        } catch (_) {}
      }

      const agora = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 19)
      const agendamentoCodigo = inteiro(body.agendamento_codigo)
      const corpo = wf.campos([
        [
          'Sdt_oficina',
          {
            xml:
              wf.credenciais(cfg) +
              wf.campos([
                ['Chave', 0],
                ['Empresa', cfg.empresaWf],
                ['Veiculo', inteiro(body.veiculo_codigo) || null],
                ['VeiculoPlaca', body.placa || null],
                ['VeiculoKM', inteiro(body.km) || null],
                ['Cliente', inteiro(body.cliente_codigo)],
                ['Consultor', inteiro(body.consultor_codigo) || null],
                ['Data', agora],
                ['Observacao', body.observacao || null],
                [
                  'SDT_OficinaLinks',
                  agendamentoCodigo
                    ? { xml: wf.campos([['Agendamento_Codigo', agendamentoCodigo]]) }
                    : null,
                ],
                ['Servicos', { xml: servicosXml }],
                // Cabeçalho do Tipo de O.S.: o Dealernet só grava o serviço se a O.S. tiver
                // o tipo declarado aqui, além de no próprio serviço.
                [
                  'TipoOS',
                  {
                    xml: wf.campos([
                      [
                        'TipoOSItem',
                        {
                          xml: wf.campos([
                            ['TipoOS', tipoOs],
                            ['TipoOSSigla', siglaTipoOs || null],
                            ['Consultor', inteiro(body.consultor_codigo) || null],
                          ]),
                        },
                      ],
                    ]),
                  },
                ],
              ]),
          },
        ],
      ])

      const res = wf.chamar(cfg, 'ORDEMSERVICO', corpo)
      const ret = res.ok ? wf.retorno(res.raiz) : { status: '', mensagem: res.erro, chave: 0 }
      const sucesso = res.ok && ret.status === '1' && ret.chave > 0

      try {
        const log = new Record($app.findCollectionByNameOrId('integracoes_logs'))
        log.set('empresa_id', empresaId)
        log.set('direcao', 'envio')
        log.set('entidade', 'ordem_servico')
        log.set('registro_id', sucesso ? String(ret.chave) : 'agendamento ' + agendamentoCodigo)
        log.set('status', sucesso ? 'sucesso' : 'erro')
        log.set(
          'mensagem',
          sucesso
            ? 'O.S. ' + ret.chave + ' aberta no Dealernet Workflow.'
            : 'Falha ao abrir O.S.: ' + (ret.mensagem || 'Dealernet não devolveu o número da O.S.'),
        )
        log.set('payload_enviado', {
          operacao: 'ORDEMSERVICO',
          agendamento: agendamentoCodigo,
          cliente: inteiro(body.cliente_codigo),
          veiculo: inteiro(body.veiculo_codigo),
          placa: body.placa || '',
          tipo_os: tipoOs,
          servicos: servicosIn,
        })
        log.set('payload_recebido', ret)
        $app.save(log)
      } catch (_) {}

      return e.json(200, {
        success: sucesso,
        os_codigo: ret.chave,
        mensagem: sucesso
          ? 'O.S. ' +
            ret.chave +
            ' aberta no Dealernet Workflow.' +
            (ret.mensagem ? ' ' + ret.mensagem : '')
          : ret.mensagem || 'Dealernet não devolveu o número da O.S.',
      })
    }

    return e.json(400, { success: false, mensagem: 'Ação desconhecida: ' + acao })
  },
  $apis.requireAuth(),
)
