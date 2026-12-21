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
      return e.json(400, {
        success: false,
        mensagem: 'Parâmetro empresa_id é obrigatório.',
      })
    }

    const acesso = require(`${__hooks}/lib/acesso.js`)
    if (!acesso.temAcesso(e.auth, empresaId)) {
      return e.json(403, { success: false, mensagem: 'Você não tem acesso a esta empresa.' })
    }
    // Consultas e o checklist (vistoria) valem para todos os perfis; o que grava orçamento,
    // O.S. e assinatura no Dealernet é do atendimento; sincronizar o catálogo, da gestão.
    const PERMISSAO_DA_ACAO = {
      abrir_os: 'atendimento',
      orcamento: 'atendimento',
      orcamento_autorizar: 'atendimento',
      orcamento_incluir_os: 'atendimento',
      passante_enviar: 'atendimento',
      enviar_orcamento: 'atendimento',
      assinatura_dealernet: 'atendimento',
      sincronizar_pecas: 'cadastros',
      erp_trazer: 'cadastros',
      erp_cadastrar_veiculo: 'atendimento',
      erp_veiculo_situacao: 'atendimento',
    }
    const permissaoAcao = PERMISSAO_DA_ACAO[acao] || 'operacao'
    if (!acesso.pode(e.auth, empresaId, permissaoAcao)) return acesso.semPermissao(e, permissaoAcao)
    const semLic = require(`${__hooks}/lib/licenca.js`).exigirLicenca(e, empresaId)
    if (semLic) return semLic

    let cfg
    try {
      cfg = wf.carregarConfig(empresaId)
    } catch (err) {
      return e.json(200, {
        success: false,
        mensagem: err.message || String(err),
      })
    }

    const inteiro = (v) => {
      const n = parseInt(v, 10)
      return isNaN(n) ? 0 : n
    }
    const tipoOs = inteiro(body.tipo_os) || cfg.tipoOsPadrao
    // "Atualizar preços" e afins: refaz a consulta no Dealernet mesmo com resposta em memória.
    cfg.forcar = !!body.forcar

    // O.S. finalizada no Dealernet (tipos encerrados, nota emitida ou solicitada): nada do
    // atendimento muda mais. Vale para quem chamar a API direto, não só para o app.
    const ALTERAM_ATENDIMENTO = [
      'abrir_os',
      'orcamento',
      'orcamento_autorizar',
      'orcamento_incluir_os',
      'enviar_orcamento',
      'enviar_vistoria',
      'assinatura_dealernet',
    ]
    if (ALTERAM_ATENDIMENTO.indexOf(acao) >= 0) {
      let codigoAg = String(inteiro(body.agendamento_codigo) || '')
      if (!codigoAg && body.assinatura_id) {
        try {
          codigoAg = $app
            .findRecordById('assinaturas', String(body.assinatura_id))
            .getString('agendamento_codigo')
        } catch (_) {}
      }
      let chaveOs = 0
      if (codigoAg) {
        try {
          chaveOs = inteiro(
            $app
              .findFirstRecordByFilter(
                'agendamentos',
                'empresa_id = {:empresa} && codigo_externo = {:codigo}',
                { empresa: empresaId, codigo: codigoAg },
              )
              .getString('os_dealernet'),
          )
        } catch (_) {}
      }
      if (chaveOs) {
        const fs = require(`${__hooks}/lib/fastservice.js`)
        const fim = fs.osFinalizada(cfg, chaveOs)
        if (fim.finalizada) {
          return e.json(200, { success: false, os_finalizada: true, mensagem: fim.mensagem })
        }
      }
    }

    const lerCliente = (codigo, semCache) => {
      const res = wf.chamar(
        semCache ? Object.assign({}, cfg, { forcar: true }) : cfg,
        'GETDADOSCLIENTE',
        wf.credenciais(cfg) +
          wf.campos([['Sdt_cliente', { xml: wf.campos([['Codigo', codigo]]) }]]),
      )
      if (!res.ok) return { erro: res.erro }
      const c = wf.achar(res.raiz, 'Sdt_cliente')
      if (!c || !wf.num(c, 'Codigo')) {
        return {
          erro: wf.retorno(res.raiz).mensagem || 'Cliente não encontrado no Dealernet.',
        }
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

      return {
        cliente: cliente,
        pendencias: pendencias,
        cadastro_ok: pendencias.length === 0,
      }
    }

    // ------------------------------------------------------------------ FastService
    // Consultas de TMO, peça e kit pelo aws_fastserviceapi: a loja vai pelo CNPJ (EMPRESAGET)
    // e o Tipo de O.S. pela sigla (TIPOOS), os dois 1 dia em memória. Referências vão em lista
    // (<item>), várias numa chamada só. Falhou ou não achou: a ação volta ao aws_oficina.
    let fsDocumento = null
    let fsErro = ''
    // Falhou a comunicação (fora do ar, tempo esgotado): o resto da requisição vai direto ao
    // aws_oficina, sem esperar o FastService de novo a cada item.
    let fsFora = false
    const fsFalhou = (res) => {
      if (!res.ok && !res.semCache) {
        fsFora = true
        fsErro = res.erro
      }
      return !res.ok
    }
    const fsLoja = () => {
      if (fsFora) return ''
      if (fsDocumento !== null) return fsDocumento
      const emp = wf.chamar(
        cfg,
        'EMPRESAGET',
        wf.credenciais(cfg) +
          wf.campos([
            ['Empresain', cfg.empresaWf],
            ['Empresadocumentoin', ''],
          ]),
      )
      const no = emp.ok ? wf.achar(emp.raiz, 'Empresa_DocIdentificador') : null
      fsDocumento = no ? no.texto.trim() : ''
      if (!fsDocumento) {
        fsErro = emp.erro || 'Loja não encontrada no Dealernet (confira o "Código no DMS").'
      }
      return fsDocumento
    }

    /** Tipos de O.S. da loja: código, sigla, classificação e o preço de peça que usam. */
    let fsTiposLidos = null
    const fsTipos = () => {
      if (fsTiposLidos) return fsTiposLidos
      fsTiposLidos = []
      const documento = fsLoja()
      if (!documento) return fsTiposLidos
      const res = wf.chamar(
        cfg,
        'TIPOOS',
        wf.credenciais(cfg) +
          wf.campos([
            [
              'Sdt_fstipoosin',
              {
                xml: wf.campos([
                  ['Empresa_Documento', documento],
                  ['Sigla', ''],
                  ['Descricao', ''],
                ]),
              },
            ],
          ]),
        'fastservice',
      )
      if (fsFalhou(res)) return fsTiposLidos
      fsTiposLidos = wf
        .filhos(wf.achar(res.raiz, 'Sdt_fstipoosout'), 'SDT_FSTipoOSOut')
        .map((t) => {
          const empresa = wf.filhos(wf.filho(t, 'Empresas'), 'Empresa')[0]
          return {
            codigo: wf.num(t, 'TipoOS_Codigo'),
            sigla: wf.txt(t, 'TipoOS_Sigla').trim(),
            descricao: wf.txt(t, 'TipoOS_Descricao').replace(/\s+/g, ' ').trim(),
            classificacao: wf.txt(t, 'Classificacao_Descricao'),
            ativo: wf.txt(t, 'TipoOS_Status') === 'true',
            tipo_preco: empresa ? wf.txt(empresa, 'TipoPreco') : '',
          }
        })
      return fsTiposLidos
    }
    const fsTipoDoAtendimento = () => fsTipos().filter((t) => t.codigo === tipoOs)[0] || null

    /** Placa (ou chassi) do veículo do atendimento: o FastService filtra pela marca dele. */
    let fsPlacaLida = null
    const fsPlaca = () => {
      if (fsPlacaLida !== null) return fsPlacaLida
      fsPlacaLida = String(body.placa || '').trim()
      if (!fsPlacaLida && inteiro(body.cliente_codigo) && inteiro(body.veiculo_codigo)) {
        const r = lerCliente(inteiro(body.cliente_codigo))
        const v = r.cliente
          ? r.cliente.veiculos.filter((x) => x.codigo === inteiro(body.veiculo_codigo))[0]
          : null
        fsPlacaLida = v ? String(v.placa || v.chassi || '').trim() : ''
      }
      return fsPlacaLida
    }

    const fsLista = (valores) => ({
      xml: valores.map((v) => wf.campos([['item', String(v)]])).join(''),
    })

    /**
     * TMOs do FastService por referências (lista), código ou descrição. Com a sigla do Tipo de
     * O.S. vêm tempo e valor da hora; sem ela, só o cadastro. Devolve { ok, erro, tmos }.
     */
    const fsTmos = (filtro) => {
      const documento = fsLoja()
      if (!documento) return { ok: false, erro: fsErro, tmos: [] }
      const res = wf.chamar(
        cfg,
        'TMO',
        wf.credenciais(cfg) +
          wf.campos([
            [
              'Sdt_fstmoin',
              {
                xml: wf.campos([
                  ['Empresa_Documento', documento],
                  ['TMO_Codigo', inteiro(filtro.codigo)],
                  ['TMO_Referencia', fsLista(filtro.referencias || [])],
                  ['TMO_Descricao', filtro.descricao || ''],
                  ['TipoOS_Sigla', filtro.sigla || ''],
                  ['Veiculo_PlacaChassi', filtro.placa || ''],
                  ['TipoServico', ''],
                ]),
              },
            ],
          ]),
        'fastservice',
      )
      if (fsFalhou(res)) return { ok: false, erro: res.erro, tmos: [] }
      const itens = wf.filhos(wf.achar(res.raiz, 'Sdt_fstmooutlista'), 'SDT_FSTMOOut')
      return {
        ok: true,
        erro: '',
        // Sem resultado, o FastService devolve um item vazio só com a mensagem.
        tmos: itens
          .filter((t) => wf.num(t, 'TMO_Codigo'))
          .map((t) => ({
            codigo: wf.num(t, 'TMO_Codigo'),
            referencia: wf.txt(t, 'TMO_Referencia').trim(),
            descricao: wf.txt(t, 'TMO_Descricao').trim(),
            tempo: wf.num(t, 'Tempo'),
            valor_hora: wf.num(t, 'Valor'),
            cobrar: wf.txt(t, 'Cobrar') === 'true',
            mensagem: wf.txt(t, 'Mensagem').trim(),
          })),
      }
    }

    /** Peças do FastService por referências (lista), código ou descrição: estoque e preços. */
    const fsProdutos = (filtro) => {
      const documento = fsLoja()
      if (!documento) return { ok: false, erro: fsErro, produtos: [] }
      const res = wf.chamar(
        cfg,
        'PRODUTO',
        wf.credenciais(cfg) +
          wf.campos([
            [
              'Sdt_fsprodutoin',
              {
                xml: wf.campos([
                  ['EmpresaDocumento', documento],
                  ['ProdutoCodigo', inteiro(filtro.codigo)],
                  ['ProdutoReferencia', fsLista(filtro.referencias || [])],
                  ['ProdutoDescricao', filtro.descricao || ''],
                  ['VeiculoPlacaChassi', filtro.placa || ''],
                  ['MarcaSigla', ''],
                  ['QTDE_REGISTROS', filtro.limite || 50],
                ]),
              },
            ],
          ]),
        'fastservice',
      )
      if (fsFalhou(res)) return { ok: false, erro: res.erro, produtos: [] }
      return {
        ok: true,
        erro: '',
        produtos: wf
          .filhos(wf.achar(res.raiz, 'Sdt_fsprodutooutlista'), 'SDT_FSProdutoOut')
          .filter((p) => wf.num(p, 'ProdutoCodigo'))
          .map((p) => ({
            codigo: wf.num(p, 'ProdutoCodigo'),
            referencia: wf.txt(p, 'ProdutoReferencia').trim(),
            descricao: wf.txt(p, 'ProdutoDescricao').trim(),
            marca: wf.txt(p, 'ProdutoMarca_Sigla').trim(),
            estoque: wf.num(p, 'QuantidadeDisponivel'),
            publico: wf.num(p, 'PrecoPublico'),
            sugerido: wf.num(p, 'PrecoSugerido'),
            garantia: wf.num(p, 'PrecoGarantia'),
            reposicao: wf.num(p, 'PrecoReposicao'),
          })),
      }
    }

    /**
     * Preço da peça no Tipo de O.S., pelo "Tipo de preço" que o TIPOOS informa para a loja
     * (conferido com o PRODUTOVALOR em HML: Público, Sugerido, Garantia e Custo + Impostos =
     * reposição). Tipo de preço desconhecido devolve null (a ação usa o aws_oficina).
     */
    const fsPrecoDaPeca = (produto, tipoPreco) => {
      const t = String(tipoPreco || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
      let valor = null
      if (t.indexOf('publico') >= 0) valor = produto.publico
      else if (t.indexOf('sugerido') >= 0) valor = produto.sugerido
      else if (t.indexOf('garantia') >= 0) valor = produto.garantia
      else if (t.indexOf('custo') >= 0 || t.indexOf('reposi') >= 0) valor = produto.reposicao
      return valor === null ? null : Math.round(valor * 100) / 100
    }

    /**
     * Kit do FastService com serviços e peças. O FastService não diz se o kit é de preço
     * fechado: quando a soma dos itens não bate com o valor do kit, ele é tratado como fechado
     * e a diferença vai para os serviços (como o OFICINAKIT faz). Devolve null se não achar.
     */
    const fsKit = (codigo) => {
      const documento = fsLoja()
      const tipo = fsTipoDoAtendimento()
      if (!documento || !tipo) return null
      const res = wf.chamar(
        cfg,
        'KIT',
        wf.credenciais(cfg) +
          wf.campos([
            [
              'Sdt_fskitin',
              {
                xml: wf.campos([
                  ['EmpresaDocumento', documento],
                  ['Kit_Codigo', inteiro(codigo)],
                  ['Kit_Descricao', ''],
                  ['GrupoKit_Codigo', 0],
                  ['TipoOS_Sigla', tipo.sigla],
                  ['Veiculo_PlacaChassi', fsPlaca()],
                ]),
              },
            ],
          ]),
        'fastservice',
      )
      if (fsFalhou(res)) return null
      const k = wf.filhos(wf.achar(res.raiz, 'Sdt_fskitout'), 'SDT_FSKitOut.Item')[0]
      return k && wf.num(k, 'Kit_Codigo') ? fsMontarKit(k) : null
    }

    /** Kit do FastService (SDT_FSKitOut.Item) com serviços, peças e a regra do preço fechado. */
    const fsMontarKit = (k) => {
      const tmos = wf.filhos(wf.filho(k, 'Servico'), 'ServicoItem').map((t) => ({
        codigo: wf.num(t, 'KitTMO_TMOCod'),
        referencia: wf.txt(t, 'KitTMO_TMOReferencia').trim(),
        descricao: wf.txt(t, 'KitTMO_TMODes').trim(),
        quantidade: 1,
        tempo: wf.num(t, 'KitTMO_Tempo'),
        valor: wf.num(t, 'KitTMO_Valor'),
        preco_fechado: wf.txt(t, 'KitTMO_PrecoFechado') === 'true',
        pecas: wf.filhos(wf.filho(t, 'Produto'), 'ProdutoItem').map((p) => ({
          codigo: wf.num(p, 'KitTMOProduto_ProdutoCod'),
          referencia: wf.txt(p, 'KitTMOProduto_ProdutoRef').trim(),
          descricao: wf.txt(p, 'KitTMOProduto_ProdutoDes').trim(),
          quantidade: wf.num(p, 'KitTMOProduto_Quantidade') || 1,
          valor: wf.num(p, 'KitTMOProduto_Valor'),
        })),
      }))
      const centavos = (v) => Math.round(v * 100) / 100
      const valorKit = wf.num(k, 'Kit_Valor')
      let somaPecas = 0
      let somaServicos = 0
      tmos.forEach((t) => {
        somaServicos += t.valor
        t.pecas.forEach((p) => (somaPecas += p.valor * p.quantidade))
      })
      const soma = centavos(somaServicos + somaPecas)
      const fechado =
        tmos.some((t) => t.preco_fechado) || (valorKit > 0 && Math.abs(soma - valorKit) > 0.01)
      if (fechado && tmos.length) {
        // Parte dos serviços = valor do kit menos as peças, dividida pelo peso de cada serviço.
        const resto = Math.max(0, valorKit - somaPecas)
        let distribuido = 0
        tmos.forEach((t, i) => {
          const parte =
            i === tmos.length - 1
              ? centavos(resto - distribuido)
              : centavos(somaServicos ? (resto * t.valor) / somaServicos : resto / tmos.length)
          distribuido += parte
          t.valor = parte
        })
      }
      tmos.forEach((t) => delete t.preco_fechado)
      return {
        codigo: wf.num(k, 'Kit_Codigo'),
        descricao: wf.txt(k, 'Kit_Descricao').trim(),
        valor: valorKit,
        valor_somado: fechado ? valorKit : soma,
        preco_fechado: fechado,
        marca: wf.txt(k, 'Kit_MarcaDesc').trim(),
        grupo: wf.txt(k, 'GrupoKit_Descricao').trim(),
        mensagem: wf.txt(k, 'Mensagem').trim(),
        tmos: tmos,
      }
    }

    /**
     * Checklist do agendamento: a O.S. local mais recente ligada a ele (feita na Recepção).
     * Concluído = existe e nenhum item ficou "não verificado".
     */
    const situacaoChecklist = (agendamentoLocalId) => {
      try {
        const lista = $app.findRecordsByFilter(
          'ordens_servico',
          'agendamento_id = {:ag}',
          '-created',
          1,
          0,
          { ag: agendamentoLocalId },
        )
        if (!lista || lista.length === 0)
          return { osId: '', pendentes: -1, ok: false, mensagem: '' }
        const itens = JSON.parse(lista[0].getString('itens_checklist') || '[]') || []
        const pendentes = itens.filter((i) => !i || i.status === 'nao_verificado').length
        return {
          osId: lista[0].id,
          pendentes: pendentes,
          ok: itens.length > 0 && pendentes === 0,
          mensagem: 'Conclua o checklist: ' + pendentes + ' item(ns) sem verificação.',
        }
      } catch (_) {
        return { osId: '', pendentes: -1, ok: false, mensagem: '' }
      }
    }

    /** KM informado no checklist de entrada (veículo da O.S. do Dealsys), ou 0. */
    const kmDoChecklist = (osId) => {
      if (!osId) return 0
      try {
        const os = $app.findRecordById('ordens_servico', osId)
        const v = $app.findRecordById('veiculos', os.getString('veiculo_id'))
        return v.getInt('quilometragem') || 0
      } catch (_) {
        return 0
      }
    }

    /** Recusa do Dealernet por causa do KM do veículo: a tela pede o KM certo e tenta de novo. */
    const erroDeKm = (mensagem) => /\bkm\b|quilometragem/i.test(String(mensagem || ''))

    /**
     * O.S. já aberta para o agendamento que não ficou gravada nele (aberta antes de o
     * vínculo existir, ou falha ao gravar depois do sucesso no Dealernet): recupera pelo
     * log da integração e grava no agendamento. Devolve o número ou ''.
     */
    const recuperarOsDoLog = (agRec) => {
      if (!agRec) return ''
      if (agRec.getString('os_dealernet')) return agRec.getString('os_dealernet')
      try {
        const logs = $app.findRecordsByFilter(
          'integracoes_logs',
          "empresa_id = {:empresa} && entidade = 'ordem_servico' && status = 'sucesso' && payload_enviado ~ {:trecho}",
          '-created',
          1,
          0,
          {
            empresa: agRec.getString('empresa_id'),
            trecho: '"agendamento":' + agRec.getString('codigo_externo') + ',',
          },
        )
        if (!logs || logs.length === 0) return ''
        const os = String(inteiro(logs[0].getString('registro_id')) || '')
        if (!os) return ''
        agRec.set('os_dealernet', os)
        agRec.set('os_aberta_em', logs[0].getString('created'))
        $app.save(agRec)
        return os
      } catch (err) {
        console.log('[dealernet] não foi possível recuperar a O.S. do log: ' + err)
        return ''
      }
    }

    /**
     * Orçamentos do agendamento: o primeiro (que vira a O.S.) e os complementares.
     * Agendamentos de antes da lista só tinham orcamento_dealernet: entra como o primeiro.
     */
    const orcamentosDo = (rec) => {
      let lista = []
      try {
        // Campo JSON: getString devolve o JSON cru ('' ou 'null' quando vazio).
        lista = JSON.parse(rec.getString('orcamentos') || '[]') || []
      } catch (_) {
        lista = []
      }
      if (!Array.isArray(lista)) lista = []
      const principal = rec.getString('orcamento_dealernet')
      if (principal && !lista.some((o) => String(o.codigo) === principal)) {
        lista.unshift({
          codigo: principal,
          complementar: false,
          gerado_em: rec.getString('orcamento_em'),
          enviado_em: rec.getString('orcamento_enviado_em'),
          mensagem: rec.getString('orcamento_mensagem'),
        })
      }
      return lista
    }

    /** Altera um orçamento da lista do agendamento (ou acrescenta) e grava. */
    const atualizarOrcamentoDo = (agId, codigo, dados) => {
      try {
        const ag = $app.findRecordById('agendamentos', agId)
        const lista = orcamentosDo(ag)
        const i = lista.findIndex((o) => String(o.codigo) === String(codigo))
        if (i >= 0) lista[i] = Object.assign({}, lista[i], dados)
        else lista.push(Object.assign({ codigo: String(codigo) }, dados))
        ag.set('orcamentos', lista)
        $app.save(ag)
        return lista
      } catch (err) {
        console.log('[dealernet] falha ao gravar a lista de orçamentos: ' + err)
        return null
      }
    }

    /**
     * Converte as marcas do croqui/fotos no Vistoria_JSON do Dealernet.
     *
     * O Dealernet desenha a vistoria numa tela de 900x600 com o desenho padrão
     * (ImagemVistoria 1, VEICULO.JPG, 481x357) no canto superior esquerdo. Cada marca é
     * {"id": tipo, "position": "[topo,esquerda]"} da caixa do ícone (~34x30 px).
     * Tipos, na ordem da legenda atual: 1 Risco, 2 Amassado, 3 Descascado, 4 Trinca,
     * 5 Corrosão. Marca de peça faltando não tem ícone lá e vai só na observação do item.
     *
     * No desenho padrão (frente sempre para a esquerda):
     *   lateral direita  em cima, de ponta-cabeça   x 63-418  y 17-135
     *   teto             no meio                    x 77-414  y 118-248
     *   lateral esquerda embaixo                    x 63-418  y 228-349
     *   frente           à esquerda, deitada        x 29-77   (teto do carro para a direita)
     *   traseira         à direita, deitada         x 414-472 (teto do carro para a esquerda)
     */
    const TIPO_MARCA_DEALERNET = {
      risco: 1,
      amassado: 2,
      descascado: 3,
      trinca: 4,
      quebrado: 4,
      oxidacao: 5,
      corrosao: 5,
    }
    const posicaoNoDesenhoDealernet = (m) => {
      // Marca feita direto no croqui do Dealernet: já está em pixels do desenho.
      if (Array.isArray(m.dealernet) && m.dealernet.length === 2) {
        return [Number(m.dealernet[0]), Number(m.dealernet[1])]
      }
      const caixa = Array.isArray(m.caixa) && m.caixa.length === 4 ? m.caixa : [0, 0, 100, 100]
      const lim = (v) => Math.max(0, Math.min(1, v))
      const u = lim((Number(m.x) - caixa[0]) / (caixa[2] - caixa[0] || 100))
      const v = lim((Number(m.y) - caixa[1]) / (caixa[3] - caixa[1] || 100))
      switch (m.vista) {
        case 'LATERAL_ESQ':
          return [63 + u * 355, 228 + v * 121]
        case 'LATERAL_DIR':
          // Nossa lateral direita tem a frente à direita; lá ela fica de ponta-cabeça
          // com a frente à esquerda.
          return [63 + (1 - u) * 355, 135 - v * 118]
        case 'TETO':
          return [77 + u * 337, 118 + v * 130]
        case 'FRENTE':
          // Nossa frente: esquerda da imagem = lado direito do carro (em cima, lá).
          return [77 - v * 48, 115 + u * 137]
        case 'TRASEIRA':
          // Nossa traseira: esquerda da imagem = lado esquerdo do carro (embaixo, lá).
          return [414 + v * 58, 252 - u * 144]
        default:
          return null
      }
    }
    const marcasParaDealernet = (itensChecklist) => {
      const marcas = []
      for (const it of itensChecklist || []) {
        for (const m of (it && it.marcacoes) || []) {
          const tipo =
            TIPO_MARCA_DEALERNET[
              String(m.tipo || '')
                .normalize('NFD')
                .replace(/[̀-ͯ]/g, '')
                .toLowerCase()
            ]
          const ponto = tipo ? posicaoNoDesenhoDealernet(m) : null
          if (!ponto) continue
          // position = [topo, esquerda] da caixa do ícone, centrada no ponto marcado.
          marcas.push({
            id: tipo,
            position: '[' + Math.round(ponto[1] - 15) + ',' + Math.round(ponto[0] - 17) + ']',
          })
        }
      }
      return marcas
    }

    /**
     * Envia ao Dealernet as respostas do walkaround feito na Recepção, como vistoria da
     * O.S. (operação VISTORIA). Só vão os itens que vieram do walkaround do Dealernet
     * (têm código e resposta). Se o agendamento já tem vistoria enviada, ela é atualizada.
     * Grava o resultado no agendamento; nunca lança.
     */
    /** Número da vistoria (walkaround) gravada na O.S. do Dealernet, ou 0. Só leitura. */
    const vistoriaDaOS = (osCodigo) => {
      try {
        const r = wf.chamar(
          cfg,
          'VISTORIAGET',
          wf.campos([
            [
              'Sdt_oficina',
              {
                xml:
                  wf.credenciais(cfg) +
                  wf.campos([
                    ['Empresa', cfg.empresaWf],
                    ['Chave', inteiro(osCodigo)],
                  ]),
              },
            ],
            ['Itemavaliausadouso', 'WAL'],
            [
              'Sdt_vistoria',
              {
                xml: wf.campos([
                  ['Vistoria_Codigo', 0],
                  ['Vistoria_Chave', inteiro(osCodigo)],
                  ['Vistoria_Origem', 'OS'],
                ]),
              },
            ],
          ]),
        )
        return r.ok ? wf.num(wf.achar(r.raiz, 'Sdt_vistoria'), 'Vistoria_Codigo') : 0
      } catch (_) {
        return 0
      }
    }

    const enviarVistoria = (agLocal, osCodigo, veiculoCodigo, placa) => {
      const resultado = { success: false, vistoria: 0, mensagem: '' }
      try {
        const ck = situacaoChecklist(agLocal.id)
        if (!ck.osId) {
          resultado.mensagem = 'Checklist do agendamento não encontrado.'
          return resultado
        }
        const osLocal = $app.findRecordById('ordens_servico', ck.osId)
        const todosItens = JSON.parse(osLocal.getString('itens_checklist') || '[]') || []
        const itens = todosItens.filter((i) => i && i.codigo_dealernet && i.resposta)
        const marcas = marcasParaDealernet(todosItens)
        if (itens.length === 0) {
          resultado.mensagem =
            'O checklist não é o walkaround do Dealernet (sem códigos de item); nada a enviar.'
          return resultado
        }

        let avaliacaoXml = ''
        for (let k = 0; k < itens.length; k++) {
          const it = itens[k]
          // Observação: descrição da avaria + peças marcadas no croqui.
          const marcas = (it.marcacoes || [])
            .map((m) => m.regiao + ' (' + String(m.tipo || '').toLowerCase() + ')')
            .join('; ')
          const obs = [it.descricao || '', marcas]
            .filter((x) => x)
            .join(' | ')
            .slice(0, 500)
          avaliacaoXml += wf.campos([
            [
              'AvaliacaoItem',
              {
                xml: wf.campos([
                  ['ItemAvaliaUsado_Codigo', it.codigo_dealernet],
                  ['ItemAvaliaUsadoGrupo_Codigo', it.grupo_codigo || null],
                  ['ItemAvaliaUsadoResposta_Avaliacao', it.resposta],
                  ['VistoriaResposta_Observacao', obs || null],
                ]),
              },
            ],
          ])
        }

        // Reenvio atualiza a vistoria que já existe na O.S. (mesmo se a gravação anterior não
        // ficou registrada aqui), em vez de criar outra.
        const vistoriaAnterior =
          inteiro(agLocal.getString('vistoria_dealernet')) || vistoriaDaOS(osCodigo)
        const res = wf.chamar(
          cfg,
          'VISTORIA',
          wf.credenciais(cfg) +
            wf.campos([
              [
                'Sdt_vistoria',
                {
                  xml: wf.campos([
                    ['Vistoria_Codigo', vistoriaAnterior],
                    ['Vistoria_Chave', inteiro(osCodigo)],
                    ['Vistoria_Origem', 'OS'],
                    ['Vistoria_VeiculoPlaca', placa || null],
                    ['Vistoria_VeiculoCod', inteiro(veiculoCodigo) || null],
                    ['Vistoria_JSON', marcas.length ? JSON.stringify(marcas) : null],
                    // Na tabela Vistoria o walkaround fica gravado como 'W'
                    // (a consulta de itens, ITEMAVALIACAOGET, é que usa 'WAL').
                    ['Vistoria_ItemAvaliaUsadoUso', 'W'],
                    ['Avaliacao', { xml: avaliacaoXml }],
                  ]),
                },
              ],
            ]),
        )
        if (!res.ok) {
          resultado.mensagem = res.erro
        } else {
          const ret = wf.retorno(res.raiz)
          let codigo = wf.num(wf.achar(res.raiz, 'Sdt_vistoria'), 'Vistoria_Codigo')
          // O Dealernet grava a vistoria mas devolve o número zerado: relê pela O.S.
          // (VISTORIAGET) para saber se ficou gravada e com que número.
          if (!codigo && ret.status !== '0') codigo = vistoriaDaOS(osCodigo)
          resultado.success = codigo > 0
          resultado.vistoria = codigo
          resultado.mensagem = resultado.success
            ? 'Vistoria ' +
              codigo +
              ' gravada no Dealernet com ' +
              itens.length +
              ' itens' +
              (marcas.length ? ' e ' + marcas.length + ' marca(s) de avaria' : '') +
              '.' +
              (ret.mensagem ? ' ' + ret.mensagem : '')
            : ret.mensagem || 'O Dealernet não devolveu o número da vistoria.'
        }

        const ag = $app.findRecordById('agendamentos', agLocal.id)
        if (resultado.success) {
          ag.set('vistoria_dealernet', String(resultado.vistoria))
          ag.set('vistoria_enviada_em', new Date().toISOString())
        }
        ag.set('vistoria_mensagem', resultado.mensagem.slice(0, 500))
        $app.save(ag)

        const log = new Record($app.findCollectionByNameOrId('integracoes_logs'))
        log.set('empresa_id', empresaId)
        log.set('direcao', 'envio')
        log.set('entidade', 'vistoria')
        log.set('registro_id', String(resultado.vistoria || 'O.S. ' + osCodigo))
        log.set('status', resultado.success ? 'sucesso' : 'erro')
        log.set('mensagem', resultado.mensagem)
        log.set('payload_enviado', {
          operacao: 'VISTORIA',
          os: osCodigo,
          itens: itens.length,
        })
        log.set('payload_recebido', resultado)
        $app.save(log)
      } catch (err) {
        resultado.mensagem = 'Falha ao enviar a vistoria: ' + err
      }
      return resultado
    }

    /**
     * Monta o Sdt_oficina (cabeçalho, serviços, peças e Tipo de O.S.) usado tanto na
     * abertura da O.S. (ORDEMSERVICO) quanto no orçamento (ORCAMENTO), que têm a mesma
     * estrutura. Devolve { corpo } ou { erro }.
     */
    const montarSdtOficina = (servicosIn, extras) => {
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
          return {
            erro:
              'O TMO ' +
              String(s.referencia || '')
                .trim()
                .toUpperCase() +
              ' não tem tempo cadastrado no Dealernet para este veículo e Tipo de O.S. ' +
              tipoOs +
              (tmo.erro ? ' (' + tmo.erro + ')' : '') +
              '. O Dealernet não grava serviço com hora zero: cadastre o tempo do TMO no DMS.',
          }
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
                // Orçamento: o Dealernet exige prazo de entrega (dias) e validade.
                ['DiasPrazoEntrega', extras.diasPrazoEntrega || null],
                ['DataValidade', extras.dataValidade || null],
                ['ClienteEmail', extras.clienteEmail || null],
                // Orçamento complementar: vem depois do primeiro orçamento do atendimento.
                ['Complementar', extras.complementar ? 'true' : null],
                [
                  'SDT_OficinaLinks',
                  agendamentoCodigo || extras.osCodigo
                    ? {
                        xml: wf.campos([
                          ['Agendamento_Codigo', agendamentoCodigo || null],
                          ['OS_Codigo', inteiro(extras.osCodigo) || null],
                        ]),
                      }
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
      return { corpo: corpo }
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

      // Tipo de O.S., kit e peças de cada serviço: só o FastService traz (uma chamada para o
      // dia). Sem ele, a agenda segue com os serviços do aws_oficina.
      try {
        const fs = require(`${__hooks}/lib/fastservice.js`)
        const loja = fs.documentoDaLoja(cfg)
        const doDia = loja.documento
          ? fs.servicosDosAgendamentos(cfg, loja.documento, data)
          : { ok: false, porCodigo: {} }
        todos.forEach((a) => {
          const servicos = doDia.porCodigo[a.codigo]
          if (!servicos || !servicos.length) return
          a.tmos = servicos.map((s) => {
            const daAgenda =
              a.tmos.filter((t) => t.referencia.toUpperCase() === s.referencia.toUpperCase())[0] ||
              {}
            return Object.assign({}, daAgenda, s, {
              descricao: s.descricao || daAgenda.descricao || '',
              tempo: s.tempo || daAgenda.tempo || 0,
            })
          })
        })
      } catch (err) {
        console.log('[dealernet] peças/tipo de O.S. da agenda (FastService): ' + err)
      }

      // Na agenda do Workflow: CON = confirmado, AGE = agendado ainda sem confirmação,
      // CAN = cancelado. A lista traz os dois primeiros; a tela mostra qual é qual.
      // Com a O.S. aberta o Workflow pode mudar o status do agendamento; ele continua
      // na lista se a O.S. foi aberta por aqui (para acompanhar O.S. e vistoria).
      const comOsAberta = (a) => {
        if (a.status === 'CAN') return false
        try {
          const rec = $app.findFirstRecordByFilter(
            'agendamentos',
            'empresa_id = {:empresa} && codigo_externo = {:codigo}',
            { empresa: empresaId, codigo: String(a.codigo) },
          )
          return !!recuperarOsDoLog(rec)
        } catch (_) {
          return false
        }
      }
      const itens = body.incluir_todos
        ? todos
        : todos.filter((a) => a.status === 'CON' || a.status === 'AGE' || comOsAberta(a))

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
                  {
                    xml: wf.credenciais(cfg) + wf.campos([['Empresa', cfg.empresaWf]]),
                  },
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
          // Sem placa também entra (veículo ainda não cadastrado): a placa vai na Recepção.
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
          rec.set('placa', a.placa || '')
          rec.set('data_agendada', a.data.replace('T', ' ') + '.000Z')
          rec.set('consultor_nome', a.consultor_nome || 'Consultor ' + a.consultor_codigo)
          rec.set('consultor_codigo_externo', String(a.consultor_codigo || ''))
          // No modo rápido o nome pode ainda não ter chegado: não apaga o que já foi gravado.
          if (a.cliente_nome) rec.set('cliente_nome', a.cliente_nome)
          rec.set('servico_previsto', a.tmos.map((t) => t.descricao).join('; '))
          $app.save(rec)

          // O que a tela precisa saber deste agendamento no sistema.
          a.local_id = rec.id
          a.os_dealernet = recuperarOsDoLog(rec)
          a.orcamento_dealernet = rec.getString('orcamento_dealernet')
          a.orcamentos = orcamentosDo(rec)
          a.orcamento_enviado_em = rec.getString('orcamento_enviado_em')
          a.orcamento_mensagem = rec.getString('orcamento_mensagem')
          a.vistoria_dealernet = rec.getString('vistoria_dealernet')
          a.vistoria_mensagem = rec.getString('vistoria_mensagem')
          const ck = situacaoChecklist(rec.id)
          a.checklist_os_id = ck.osId
          a.checklist_pendentes = ck.pendentes
          a.checklist_ok = ck.ok
          // KM do checklist (ou da abertura da O.S.): a agenda do Dealernet costuma vir com 0.
          a.km_checklist = kmDoChecklist(ck.osId)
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

      // Situação da O.S. no Dealernet (número, finalizada, nota): com todos os Tipos de O.S.
      // encerrados o atendimento fica só para consulta (a nota é emitida no Dealernet).
      const comOS = itens.filter((a) => inteiro(a.os_dealernet))
      if (comOS.length) {
        try {
          const fs = require(`${__hooks}/lib/fastservice.js`)
          const loja = fs.documentoDaLoja(cfg)
          for (const a of comOS) {
            if (!loja.documento) break
            const lida = fs.consultarOS(cfg, loja.documento, { chave: inteiro(a.os_dealernet) })
            const os = lida.ok ? lida.lista[0] : null
            if (!os) continue
            a.os_numero = os.numero
            a.os_finalizada = os.tipos.length > 0 && os.tipos.every((t) => !!t.encerrada_em)
            if (a.os_finalizada) {
              const nota = fs
                .notasDaOS(cfg, loja.documento, os)
                .notas.find((n) => !/cancel|deneg|inutiliz/i.test(n.situacao || ''))
              a.os_nota = nota ? nota.numero + '/' + nota.serie : ''
            }
          }
        } catch (err) {
          console.log('[dealernet] situação da O.S. na agenda: ' + err)
        }
      }

      return e.json(200, {
        success: true,
        data: data,
        empresa_wf: cfg.empresaWf,
        tipo_os_padrao: cfg.tipoOsPadrao,
        total_no_dia: todos.length,
        agendamentos: itens,
      })
    }

    // ------------------------------------------------------------------ checklist_walkaround
    // Roteiro de vistoria (walkaround) configurado no Dealernet: grupos, itens e as
    // opções de resposta de cada grupo (ex.: SIM/NÃO, OK/Não OK, SIM/INCOMPLETO/NÃO TEM/AVARIADO).
    if (acao === 'checklist_walkaround') {
      // Marca: a da loja (cadastro da empresa) — o checklist é o da montadora da loja.
      // Sem ela, a do veículo; por último FIAT.
      let marcaLoja = ''
      try {
        marcaLoja = $app.findRecordById('empresas', empresaId).getString('marca')
      } catch (_) {}
      const res = wf.chamar(
        cfg,
        'ITEMAVALIACAOGET',
        wf.campos([
          [
            'Sdt_oficina',
            {
              xml: wf.credenciais(cfg) + wf.campos([['Empresa', cfg.empresaWf]]),
            },
          ],
          ['Itemavaliausadouso', 'WAL'],
          [
            'Marca_sigla',
            String(marcaLoja || body.marca || 'FIAT')
              .trim()
              .toUpperCase(),
          ],
          ['Veiculokm', Math.max(1, inteiro(body.km) || 1)],
        ]),
      )
      if (!res.ok) return e.json(200, { success: false, mensagem: res.erro })

      const ehAvaria = (rotulo) => /avari|n[ãa]o ok/i.test(rotulo)
      const grupos = wf
        .filhos(wf.achar(res.raiz, 'Sdt_itemavaliausado'), 'SDT_ItemAvaliaUsadoGrupo.Grupo')
        .map((g) => {
          // A, B, M, N são as colunas de resposta; cada grupo dá o próprio nome a elas.
          const opcoes = ['A', 'N', 'M', 'B']
            .map((cod) => ({
              codigo: cod,
              rotulo: wf.txt(g, 'Avaliacao' + cod).trim(),
            }))
            .filter((o) => o.rotulo)
            .map((o) => ({
              codigo: o.codigo,
              rotulo: o.rotulo,
              avaria: ehAvaria(o.rotulo),
            }))
          return {
            codigo: wf.num(g, 'ItemAvaliaUsadoGrupo_Codigo'),
            nome: wf.txt(g, 'ItemAvaliaUsadoGrupo_Descricao').trim(),
            ordem: wf.num(g, 'ItemAvaliaUsadoGrupo_Ordem'),
            opcoes: opcoes,
            itens: wf.filhos(wf.filho(g, 'Item'), 'ItemItem').map((it) => ({
              codigo: wf.num(it, 'ItemAvaliaUsado_Codigo'),
              descricao: wf.txt(it, 'ItemAvaliaUsado_Descricao').trim(),
              ordem: wf.num(it, 'ItemAvaliaUsado_Ordem'),
              critico: wf.bool(it, 'ItemAvaliaUsado_Critico'),
            })),
          }
        })
        .filter((g) => g.itens.length > 0)

      if (grupos.length === 0) {
        return e.json(200, {
          success: false,
          mensagem: wf.retorno(res.raiz).mensagem || 'Nenhum checklist de walkaround configurado.',
        })
      }
      return e.json(200, { success: true, grupos: grupos })
    }

    // ------------------------------------------------------------------ cliente
    // ------------------------------------------------------------------ telefone_cliente
    // Celular para enviar o orçamento (WhatsApp/SMS), conferido no cadastro atual do Dealernet
    // (sem cache). Se o consultor já corrigiu o número aqui, usa o corrigido — até o cadastro
    // do Dealernet mudar, quando a correção perde o sentido e é apagada.
    const telefoneDoCliente = (clienteCodigo) => {
      const tel = require(`${__hooks}/lib/telefone.js`)
      const r = lerCliente(inteiro(clienteCodigo), true)
      if (r.erro) return { erro: r.erro }
      const contatos = r.cliente.contatos.filter((t) => t.fone)
      const cel = contatos.find((t) => /cel/i.test(t.tipo)) || contatos[0]
      const doDealernet = cel ? tel.whatsapp(cel.ddd + cel.fone) : ''
      let corrigido = null
      try {
        corrigido = $app.findFirstRecordByFilter(
          'clientes_telefones',
          'empresa_id = {:e} && cliente_codigo = {:c}',
          { e: empresaId, c: inteiro(clienteCodigo) },
        )
      } catch (_) {}
      if (corrigido && corrigido.getString('telefone_dealernet') !== doDealernet) {
        $app.delete(corrigido) // o Dealernet foi atualizado: vale o de lá
        corrigido = null
      }
      const situacao = !doDealernet ? 'sem_celular' : tel.valido(doDealernet) ? 'ok' : 'invalido'
      return {
        telefone: corrigido ? corrigido.getString('telefone') : doDealernet,
        telefone_dealernet: doDealernet,
        corrigido: !!corrigido,
        situacao: situacao,
        mensagem:
          situacao === 'sem_celular'
            ? 'Telefone desatualizado: o cliente não tem celular no cadastro do Dealernet.'
            : situacao === 'invalido'
              ? 'Telefone desatualizado: o celular do cadastro do Dealernet (' +
                tel.formatar(doDealernet) +
                ') não é um celular válido.'
              : '',
      }
    }

    /** Guarda o número digitado pelo consultor quando ele difere do cadastro do Dealernet. */
    const guardarTelefoneCorrigido = (clienteCodigo, telefone, doDealernet) => {
      const tel = require(`${__hooks}/lib/telefone.js`)
      const numero = tel.whatsapp(telefone)
      let rec = null
      try {
        rec = $app.findFirstRecordByFilter(
          'clientes_telefones',
          'empresa_id = {:e} && cliente_codigo = {:c}',
          { e: empresaId, c: inteiro(clienteCodigo) },
        )
      } catch (_) {}
      if (numero === doDealernet) {
        if (rec) $app.delete(rec)
        return
      }
      if (!rec) {
        rec = new Record($app.findCollectionByNameOrId('clientes_telefones'))
        rec.set('empresa_id', empresaId)
        rec.set('cliente_codigo', inteiro(clienteCodigo))
      }
      rec.set('telefone', numero)
      rec.set('telefone_dealernet', doDealernet)
      rec.set('usuario_id', e.auth ? e.auth.id : '')
      $app.save(rec)
    }

    if (acao === 'telefone_cliente') {
      const t = telefoneDoCliente(body.cliente_codigo)
      if (t.erro) return e.json(200, { success: false, mensagem: t.erro })
      return e.json(200, Object.assign({ success: true }, t))
    }

    // ------------------------------------------------------------------ tipos_os
    // Tipos de O.S. ativos da loja, direto do Dealernet (consultas, nada é gravado): o CNPJ da
    // loja vem do EMPRESAGET (pelo "Código no DMS") e filtra o TIPOOS do FastService. Assim o
    // consultor escolhe pelo nome, mesmo sem os tipos cadastrados no De/Para. 1 dia em memória.
    if (acao === 'tipos_os') {
      const lidos = fsTipos()
      if (!lidos.length) {
        return e.json(200, { success: false, mensagem: fsErro || 'Nenhum Tipo de O.S. na loja.' })
      }
      const ORDEM = { Cliente: 0, Garantia: 1, Departamento: 2 }
      const ordem = (c) => (c in ORDEM ? ORDEM[c] : 9)
      const tipos = lidos
        .filter((t) => t.ativo)
        .map((t) => ({ codigo: t.codigo, descricao: t.descricao, classificacao: t.classificacao }))
        .sort(
          (a, b) =>
            ordem(a.classificacao) - ordem(b.classificacao) ||
            a.descricao.localeCompare(b.descricao),
        )
      return e.json(200, { success: true, padrao: cfg.tipoOsPadrao, tipos: tipos })
    }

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

    /** Kit pelo OFICINAKIT do aws_oficina (quando o FastService não o encontra). */
    const kitOficina = (codigo) => {
      const res = wf.chamar(
        cfg,
        'OFICINAKIT',
        wf.campos([
          ['Sdt_oficina', oficinaContexto()],
          ['Tipoos_codigo', tipoOs],
          ['Kit_codigo', inteiro(codigo)],
        ]),
      )
      if (!res.ok) return { erro: res.erro }
      const k = wf.achar(res.raiz, 'Sdt_oficinakit')
      const ret = wf.retorno(res.raiz)
      if (!k || !wf.txt(k, 'Kit_Descricao')) {
        return { erro: ret.mensagem || 'Kit não encontrado no Dealernet.' }
      }
      return {
        mensagem: ret.mensagem,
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
      }
    }

    /** Kit no Tipo de O.S. do atendimento: FastService e, sem ele, o aws_oficina. */
    const lerKit = (codigo) => {
      const doFs = fsKit(codigo)
      if (doFs) {
        const kit = {
          codigo: doFs.codigo,
          descricao: doFs.descricao,
          valor: doFs.valor,
          valor_somado: doFs.valor_somado,
          preco_fechado: doFs.preco_fechado,
          tmos: doFs.tmos,
        }
        return { mensagem: doFs.mensagem, kit: kit, fonte: 'fastservice' }
      }
      const r = kitOficina(codigo)
      r.fonte = 'oficina'
      return r
    }

    // ------------------------------------------------------------------ kits_precos
    // Preço de vários kits no Tipo de O.S. do atendimento, para ordenar a vitrine de kits.
    // OFICINAKIT fica em memória por alguns minutos; cada pedido consulta no máximo ~12 s de
    // kits novos e diz quantos ficaram para depois (`pendentes`).
    if (acao === 'kits_precos') {
      if (!tipoOs)
        return e.json(200, { success: false, mensagem: 'Informe o Tipo de O.S.', precos: {} })
      const codigos = (body.codigos || []).map((c) => inteiro(c)).filter((c) => c > 0)
      const inicio = Date.now()
      const precos = {}
      let pendentes = 0
      for (const codigo of codigos.slice(0, 60)) {
        // Passados 12 s, só o que já está em memória (o resto fica para a próxima consulta).
        const soMemoria = Date.now() - inicio > 12000
        cfg.soCache = soMemoria
        const lido = lerKit(codigo)
        cfg.soCache = false
        if (!lido.kit) {
          if (soMemoria) pendentes++
          continue
        }
        // Kit de preço fechado vale o Kit_Valor; senão, a soma dos itens.
        precos[codigo] = lido.kit.preco_fechado
          ? lido.kit.valor
          : lido.kit.valor_somado || lido.kit.valor
      }
      return e.json(200, { success: true, precos: precos, pendentes: pendentes })
    }

    // ------------------------------------------------------------------ kits_do_tmo
    // Kits do De/Para (marca da loja) que contêm alguma das referências de TMO informadas.
    // A composição de cada kit vem do Dealernet (OFICINAKIT) e fica guardada no próprio
    // De/Para por 24 h. Para não segurar a tela, cada pedido atualiza no máximo ~15 s de
    // kits; os que faltarem são lidos no próximo (a resposta diz quantos faltam).
    if (acao === 'kits_do_tmo') {
      const referencias = (body.referencias || [])
        .map((r) =>
          String(r || '')
            .trim()
            .toUpperCase(),
        )
        .filter((r) => r)
      if (referencias.length === 0) return e.json(200, { success: true, kits: [], pendentes: 0 })
      if (!tipoOs) {
        return e.json(200, { success: false, mensagem: 'Informe o Tipo de O.S.', kits: [] })
      }

      let marcaLoja = ''
      try {
        marcaLoja = $app.findRecordById('empresas', empresaId).getString('marca').trim()
      } catch (_) {}
      const semAcento = (t) =>
        String(t || '')
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .toUpperCase()
          .trim()

      let kits = []
      try {
        kits = $app.findRecordsByFilter(
          'de_para',
          "empresa_id = {:empresa} && tipo = 'kit' && ativo = true",
          'descricao',
          500,
          0,
          { empresa: empresaId },
        )
      } catch (_) {}
      kits = kits.filter(
        (k) =>
          !marcaLoja ||
          !k.getString('marca') ||
          semAcento(k.getString('marca')) === semAcento(marcaLoja),
      )

      const inicio = Date.now()
      let pendentes = 0
      const achados = []
      for (const k of kits) {
        let tmos = []
        try {
          tmos = JSON.parse(k.getString('kit_tmos') || '[]') || []
        } catch (_) {
          tmos = []
        }
        const lidoEm = k.getDateTime('kit_tmos_em')
        const velho = lidoEm.isZero() || Date.now() - lidoEm.unix() * 1000 > 24 * 3600 * 1000
        if (velho) {
          if (Date.now() - inicio > 15000) {
            pendentes++
            if (!tmos.length) continue
          } else {
            const lido = lerKit(k.getString('codigo_dealernet'))
            if (lido.kit) {
              tmos = lido.kit.tmos
                .map((t) => ({
                  referencia: String(t.referencia || '')
                    .trim()
                    .toUpperCase(),
                  descricao: t.descricao,
                }))
                .filter((t) => t.referencia)
              try {
                k.set('kit_tmos', tmos)
                k.set('kit_tmos_em', new Date().toISOString())
                $app.save(k)
              } catch (_) {}
            }
          }
        }
        const coincidentes = tmos.filter((t) => referencias.indexOf(t.referencia) >= 0)
        if (coincidentes.length) {
          achados.push({
            kit_codigo: inteiro(k.getString('codigo_dealernet')),
            descricao: k.getString('descricao'),
            marca: k.getString('marca'),
            modelo: k.getString('modelo'),
            ano_inicial: k.getInt('ano_inicial'),
            ano_final: k.getInt('ano_final'),
            km: k.getInt('km'),
            tmos_coincidentes: coincidentes.map((t) => t.referencia),
            tmos_do_kit: tmos.map((t) => t.referencia),
          })
        }
      }
      return e.json(200, { success: true, kits: achados, pendentes: pendentes })
    }

    // ------------------------------------------------------------------ kit
    // ------------------------------------------------------------------ buscar_peca
    // Peças por descrição ou referência, direto no PRODUTO do FastService (com estoque). Sem
    // resultado lá, o serviço interno (visao), que guarda o cadastro de produtos do gateway
    // (CONSULTA_PRODUTO) e é renovado quando passa de 24 h.
    /**
     * Tipo de Produto e "original" de cada referência, pelo cadastro do Dealernet no serviço
     * interno (peça sem tipo é consultada pelo código). Falhando, devolve {} (sem selo).
     */
    const origemDasReferencias = (referencias) => {
      const lista = referencias.filter(Boolean)
      if (!lista.length) return {}
      try {
        const r = $http.send({
          url:
            ($os.getenv('VISAO_URL') || 'http://visao:8000').replace(/\/+$/, '') +
            '/produtos/qualificar',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            referencias: lista,
            url_gateway: cfg.url.replace(/aws_oficina\.aspx/i, 'aws_gateway.aspx'),
            usuario: cfg.usuario,
            senha: cfg.senha,
            empresa: cfg.empresaWf,
          }),
          timeout: 60,
        })
        return (r.json && r.json.itens) || {}
      } catch (_) {
        return {}
      }
    }
    const comOrigem = (pecas) => {
      const origem = origemDasReferencias(pecas.map((p) => p.referencia))
      return pecas.map((p) => {
        const q = origem[p.referencia] || {}
        return Object.assign({}, p, {
          tipo: p.tipo || q.tipo || '',
          original:
            typeof p.original === 'boolean'
              ? p.original
              : typeof q.original === 'boolean'
                ? q.original
                : null,
        })
      })
    }

    // ------------------------------------------------------------------ veículo e cliente no ERP
    // Recepção: a placa (ou o chassi) é consultada primeiro no ERP (FastService VEICULO, Acao
    // LST) e o proprietário vem do PESSOA (LST). Sem cadastro, o consultor escolhe na FIPE
    // (Brasil API) e cadastra no ERP pelo clique (PESSOA e VEICULO com Acao INC). Valores de
    // Acao do FastService: INC (incluir), ALT (alterar) e LST (listar).
    const soDigitos = (v) => String(v || '').replace(/\D/g, '')
    const fsChamar = (operacao, sdt, campos) =>
      wf.chamar(
        Object.assign({}, cfg, { forcar: true }),
        operacao,
        wf.credenciais(cfg) + wf.campos([[sdt, { xml: wf.campos(campos) }]]),
        'fastservice',
      )
    const pessoaJson = (x) => {
      const fones = wf.filhos(wf.filho(x, 'Telefone'), 'TelefoneItem').map((t) => ({
        tipo: wf.txt(t, 'PessoaTelefone_TipoTelefone').trim(),
        ddd: wf.txt(t, 'PessoaTeleFone_DDD').trim(),
        fone: wf.txt(t, 'PessoaTelefone_Fone').trim(),
      }))
      const celular =
        fones.filter((f) => /cel/i.test(f.tipo) && f.fone)[0] || fones.filter((f) => f.fone)[0]
      const end = wf.filhos(wf.filho(x, 'Endereco'), 'EnderecoItem')[0]
      return {
        codigo: wf.num(x, 'Pessoa_Codigo'),
        nome: wf.txt(x, 'Pessoa_Nome').trim(),
        tipo: wf.txt(x, 'Pessoa_TipoPessoa').trim(),
        documento: soDigitos(wf.txt(x, 'Pessoa_DocIdentificador')),
        email: wf.txt(x, 'Pessoa_Email').trim(),
        telefone: celular ? soDigitos(celular.ddd + celular.fone) : '',
        cidade: end ? wf.txt(end, 'PessoaEndereco_Cidade').trim() : '',
        uf: end ? wf.txt(end, 'PessoaEndereco_Estado').trim() : '',
      }
    }
    /** Pessoa no ERP pelo código ou pelo documento; null se não houver. */
    const erpPessoa = (filtro) => {
      const r = fsChamar('PESSOA', 'Sdt_fspessoain', [
        ['Pessoa_Codigo', inteiro(filtro.codigo)],
        ['Pessoa_DocIdentificador', soDigitos(filtro.documento)],
        ['Acao', 'LST'],
      ])
      if (!r.ok) return { erro: r.erro || 'O ERP não respondeu.' }
      const x = wf
        .filhos(wf.achar(r.raiz, 'Sdt_fspessoaout'), 'SDT_FSPessoaOut')
        .filter((p) => wf.num(p, 'Pessoa_Codigo'))[0]
      return { pessoa: x ? pessoaJson(x) : null }
    }
    /** Anos do código do ERP (VeiculoAno_Codigo) ou o código dos anos. */
    const erpAno = (filtro) => {
      const r = fsChamar('ANOMODELO', 'Sdt_fsanomodeloin', [
        ['Ano_Codigo', inteiro(filtro.codigo)],
        ['Ano_Fabricacao', inteiro(filtro.fabricacao)],
        ['Ano_Modelo', inteiro(filtro.modelo)],
      ])
      if (!r.ok) return null
      const x = wf.filhos(wf.achar(r.raiz, 'Sdt_fsanomodeloout'), 'SDT_FSAnoModeloOut')[0]
      return x && wf.num(x, 'Ano_Codigo')
        ? {
            codigo: wf.num(x, 'Ano_Codigo'),
            fabricacao: wf.num(x, 'Ano_Fabricacao'),
            modelo: wf.num(x, 'Ano_Modelo'),
          }
        : null
    }
    const erpVeiculoJson = (v) => {
      const ano = erpAno({ codigo: wf.num(v, 'VeiculoAno_Codigo') })
      return {
        codigo: wf.num(v, 'Veiculo'),
        placa: wf.txt(v, 'VeiculoPlaca').trim(),
        chassi: wf.txt(v, 'VeiculoChassi').trim(),
        marca: wf.txt(v, 'VeiculoMarca_Descricao').trim(),
        familia: wf.txt(v, 'VeiculoFamilia_Descricao').trim(),
        modelo: wf.txt(v, 'VeiculoModelo_Descricao').trim(),
        modelo_codigo: wf.num(v, 'VeiculoModelo_Codigo'),
        ano_codigo: wf.num(v, 'VeiculoAno_Codigo'),
        ano_fabricacao: ano ? ano.fabricacao : 0,
        ano_modelo: ano ? ano.modelo : 0,
        cor: wf.txt(v, 'Veiculo_CorExternaDescricao').trim(),
        cor_codigo: wf.num(v, 'Veiculo_CorExterna'),
        cor_interna_codigo: wf.num(v, 'Veiculo_CorInterna'),
        marca_codigo: wf.num(v, 'VeiculoMarca_Codigo'),
        km: wf.num(v, 'Veiculo_Km'),
        combustivel: wf.txt(v, 'Veiculo_Combustivel').trim(),
        cliente_codigo: wf.num(v, 'Cliente'),
        cliente_nome: wf.txt(v, 'ClienteNome').trim(),
      }
    }
    /** Veículo no ERP pela placa ou pelo chassi; null se não houver. */
    const erpVeiculo = (placa, chassi) => {
      const r = fsChamar('VEICULO', 'Sdt_fsveiculoin', [
        ['Veiculo_Codigo', 0],
        [
          'Veiculo_Placa',
          String(placa || '')
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, ''),
        ],
        [
          'Veiculo_Chassi',
          String(chassi || '')
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, ''),
        ],
        ['Acao', 'LST'],
      ])
      if (!r.ok) return { erro: r.erro || 'O ERP não respondeu.' }
      const v = wf
        .filhos(wf.achar(r.raiz, 'Sdt_fsveiculoout'), 'SDT_FSVeiculoOut')
        .filter((x) => wf.num(x, 'Veiculo'))[0]
      return { veiculo: v ? erpVeiculoJson(v) : null }
    }

    /**
     * Situação do veículo no ERP (Veiculo_Status no banco): "N" novo, "U" usado. Usado quando o
     * ano de fabricação e o ano modelo são anteriores ao atual (2026/2027 segue novo).
     */
    const situacaoPeloAno = (anoFab, anoMod) => {
      const atual = new Date().getFullYear()
      return inteiro(anoFab) < atual && inteiro(anoMod) < atual ? 'U' : 'N'
    }
    /**
     * Grava a situação pelo VEICULO do aws_oficina (o FastService não tem o campo e inclui como
     * novo). Vai a ficha inteira do veículo, como está no ERP, para nada ser apagado.
     */
    const erpGravarSituacao = (v, situacao) => {
      const res = wf.chamar(
        Object.assign({}, cfg, { forcar: true }),
        'VEICULO',
        wf.credenciais(cfg) +
          wf.campos([
            [
              'Sdt_veiculo',
              {
                xml: wf.campos([
                  ['Veiculo_Codigo', v.codigo],
                  ['Veiculo_Placa', v.placa],
                  ['VeiculoAno_Codigo', v.ano_codigo],
                  ['VeiculoAno_Modelo', v.ano_modelo],
                  ['Veiculo_CorCodInterna', v.cor_interna_codigo],
                  ['Veiculo_ChassiCondicao', 'N'],
                  ['Veiculo_Status', situacao],
                  ['Veiculo_UsoSevero', 'false'],
                  ['Veiculo_Ativo', 'true'],
                  ['Veiculo_ModeloVeiculoCod', v.modelo_codigo],
                  ['Veiculo_AdaptacaoVeiculoCod', 1],
                  ['Veiculo_CorCodExterna', v.cor_codigo],
                  ['Veiculo_Km', v.km],
                  ['Veiculo_Chassi', v.chassi],
                  ['Veiculo_ModeloVeiculoMarcaCod', v.marca_codigo],
                  ['VeiculoProprietario_PessoaCod', v.cliente_codigo],
                ]),
              },
            ],
          ]),
      )
      const ret = res.ok ? wf.retorno(res.raiz) : { status: '', mensagem: res.erro, chave: 0 }
      $app
        .logger()
        .info(
          'ERP: situação do veículo (aws_oficina VEICULO)',
          'empresa',
          empresaId,
          'veiculo',
          v.codigo,
          'placa',
          v.placa,
          'situacao',
          situacao,
          'status',
          ret.status,
          'mensagem',
          ret.mensagem,
        )
      return { ok: res.ok && ret.status === '1', mensagem: ret.mensagem || res.erro || '' }
    }

    // Marca no ERP a situação de um veículo que já existe (ex.: cadastrado como novo por engano).
    if (acao === 'erp_veiculo_situacao') {
      const situacao = body.situacao === 'N' ? 'N' : 'U'
      const r = erpVeiculo(body.placa, body.chassi)
      if (r.erro) return e.json(200, { success: false, mensagem: r.erro })
      if (!r.veiculo)
        return e.json(404, { success: false, mensagem: 'Veículo não encontrado no ERP.' })
      const g = erpGravarSituacao(r.veiculo, situacao)
      if (!g.ok)
        return e.json(200, {
          success: false,
          mensagem: 'O ERP não alterou a situação: ' + (g.mensagem || 'sem mensagem do ERP') + '.',
        })
      return e.json(200, { success: true, situacao: situacao, veiculo: r.veiculo.codigo })
    }

    if (acao === 'erp_veiculo') {
      const placa = String(body.placa || '').trim()
      const chassi = String(body.chassi || '').trim()
      if (placa.replace(/[^A-Za-z0-9]/g, '').length < 7 && chassi.length < 17)
        return e.json(400, { success: false, mensagem: 'Informe a placa ou o chassi completo.' })
      const r = erpVeiculo(placa, chassi)
      if (r.erro) return e.json(200, { success: false, mensagem: r.erro })
      if (!r.veiculo) return e.json(200, { success: true, encontrado: false })
      let cliente = null
      if (r.veiculo.cliente_codigo) {
        const p = erpPessoa({ codigo: r.veiculo.cliente_codigo })
        cliente = p.pessoa || {
          codigo: r.veiculo.cliente_codigo,
          nome: r.veiculo.cliente_nome,
          documento: '',
          email: '',
          telefone: '',
        }
      }
      return e.json(200, { success: true, encontrado: true, veiculo: r.veiculo, cliente: cliente })
    }

    if (acao === 'erp_pessoa') {
      const doc = soDigitos(body.documento)
      if (doc.length !== 11 && doc.length !== 14)
        return e.json(400, { success: false, mensagem: 'Informe o CPF ou o CNPJ completo.' })
      const r = erpPessoa({ documento: doc })
      if (r.erro) return e.json(200, { success: false, mensagem: r.erro })
      return e.json(200, { success: true, encontrado: !!r.pessoa, cliente: r.pessoa })
    }

    // Modelos da marca no ERP (MODELOVEICULO), para ligar a escolha da FIPE ao modelo do ERP.
    if (acao === 'erp_modelos') {
      // Marca da FIPE ("VW - VolksWagen", "GM - Chevrolet"): no ERP é o nome depois do traço.
      const bruta = String(body.marca || '').trim()
      const marca = (bruta.indexOf(' - ') > 0 ? bruta.split(' - ').slice(1).join(' - ') : bruta)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .trim()
      const termo = String(body.termo || '').trim()
      if (!marca && termo.length < 2)
        return e.json(400, { success: false, mensagem: 'Informe a marca ou parte do modelo.' })
      const r = fsChamar('MODELOVEICULO', 'Sdt_fsmodeloveiculoin', [
        ['ModeloVeiculo_Codigo', 0],
        ['ModeloVeiculo_Descricao', termo ? '%' + termo + '%' : ''],
        ['Marca_Descricao', marca],
        ['ModeloMontadora_Codigo', ''],
      ])
      if (!r.ok) return e.json(200, { success: false, mensagem: r.erro || 'O ERP não respondeu.' })
      const modelos = wf
        .filhos(wf.achar(r.raiz, 'Sdt_fsmodeloveiculoout'), 'SDT_FSModeloVeiculoOut')
        .filter((m) => wf.num(m, 'ModeloVeiculo_Codigo'))
        .map((m) => ({
          codigo: wf.num(m, 'ModeloVeiculo_Codigo'),
          descricao: wf.txt(m, 'ModeloVeiculo_Descricao').trim(),
          marca: wf.txt(m, 'Marca_Descricao').trim(),
        }))
        .slice(0, 80)
      return e.json(200, { success: true, modelos: modelos })
    }

    // Cores do ERP (FastService COR): pela descrição digitada e, com a descrição do modelo do
    // ERP, as cores que vêm nela ("BYD KING ... - Time Grey - Black"). Nenhum webservice liga
    // cor a modelo; só as externas (tipo diferente de "Interna").
    if (acao === 'erp_cores') {
      const buscarCor = (texto) => {
        const r = fsChamar('COR', 'Sdt_fscorin', [
          ['Codigo', 0],
          ['Descricao', String(texto || '').toUpperCase()],
        ])
        if (!r.ok) return { erro: r.erro || 'O ERP não respondeu.', cores: [] }
        return {
          cores: wf
            .filhos(wf.achar(r.raiz, 'Sdt_fscorout'), 'SDT_FSCorOut')
            .filter(
              (x) =>
                wf.num(x, 'Codigo') &&
                wf.txt(x, 'Ativo') !== 'false' &&
                !/interna/i.test(wf.txt(x, 'Tipo')),
            )
            .map((x) => ({
              codigo: wf.num(x, 'Codigo'),
              descricao: wf.txt(x, 'Descricao').trim(),
              tipo: wf.txt(x, 'Tipo').trim(),
            })),
        }
      }
      const doModelo = []
      const partes = String(body.modelo_descricao || '')
        .split(' - ')
        .slice(1)
        .map((x) => x.trim())
        .filter((x) => x.length >= 3 && !/\d/.test(x))
      for (const parte of partes.slice(0, 4)) {
        const r = buscarCor(parte)
        const igual = r.cores.filter((c) => c.descricao.toUpperCase() === parte.toUpperCase())[0]
        if (igual && !doModelo.some((c) => c.codigo === igual.codigo)) doModelo.push(igual)
      }
      const termo = String(body.termo || '').trim()
      let cores = []
      if (termo.length >= 2) {
        const r = buscarCor(termo)
        if (r.erro) return e.json(200, { success: false, mensagem: r.erro })
        // A mesma descrição com códigos diferentes aparece uma vez só.
        const vistas = {}
        cores = r.cores
          .filter((c) => {
            const k = c.descricao.toUpperCase()
            if (vistas[k]) return false
            vistas[k] = true
            return true
          })
          .slice(0, 30)
      }
      return e.json(200, { success: true, do_modelo: doModelo, cores: cores })
    }

    // Anos do modelo na tabela FIPE (FIPE API: a Brasil API não tem os anos por modelo). Os
    // códigos de marca e modelo são os mesmos da Brasil API. "32000" = zero km (ano atual).
    if (acao === 'fipe_anos') {
      const tipo = ['carros', 'motos', 'caminhoes'].indexOf(body.tipo) >= 0 ? body.tipo : 'carros'
      const url =
        'https://parallelum.com.br/fipe/api/v1/' +
        tipo +
        '/marcas/' +
        encodeURIComponent(String(inteiro(body.marca))) +
        '/modelos/' +
        encodeURIComponent(String(inteiro(body.modelo))) +
        '/anos'
      try {
        const r = $http.send({ url: url, method: 'GET', timeout: 20 })
        if (r.statusCode !== 200 || !Array.isArray(r.json))
          return e.json(200, {
            success: false,
            mensagem: 'Os anos da FIPE estão indisponíveis agora. Digite o ano.',
          })
        const atual = new Date().getFullYear()
        const anos = r.json
          .map((x) => {
            const ano = inteiro(String(x.codigo).split('-')[0])
            const zero = ano >= 30000
            return {
              codigo: String(x.codigo),
              ano: zero ? atual : ano,
              nome: zero ? String(x.nome).replace(/^32000/, 'Zero km') : String(x.nome),
            }
          })
          .sort((a, b) => b.ano - a.ano)
        return e.json(200, { success: true, anos: anos })
      } catch (err) {
        return e.json(200, {
          success: false,
          mensagem: 'Os anos da FIPE não responderam (' + err + '). Digite o ano.',
        })
      }
    }

    // Tabela FIPE pela Brasil API (marcas e modelos), para o veículo que o ERP não tem.
    if (acao === 'fipe_marcas' || acao === 'fipe_modelos') {
      const tipo = ['carros', 'motos', 'caminhoes'].indexOf(body.tipo) >= 0 ? body.tipo : 'carros'
      const url =
        acao === 'fipe_marcas'
          ? 'https://brasilapi.com.br/api/fipe/marcas/v1/' + tipo
          : 'https://brasilapi.com.br/api/fipe/veiculos/v1/' +
            tipo +
            '/' +
            encodeURIComponent(String(inteiro(body.marca)))
      try {
        const r = $http.send({ url: url, method: 'GET', timeout: 20 })
        if (r.statusCode !== 200 || !Array.isArray(r.json))
          return e.json(200, {
            success: false,
            mensagem: 'A tabela FIPE (Brasil API) está indisponível agora. Tente de novo.',
          })
        const itens =
          acao === 'fipe_marcas'
            ? r.json.map((x) => ({ codigo: String(x.valor), nome: String(x.nome) }))
            : r.json.map((x) => ({ codigo: String(x.valor), nome: String(x.modelo) }))
        return e.json(200, { success: true, itens: itens })
      } catch (err) {
        return e.json(200, {
          success: false,
          mensagem: 'A tabela FIPE (Brasil API) não respondeu: ' + err,
        })
      }
    }

    // Cadastra no ERP o cliente (se o documento não existir lá) e o veículo. Só pelo clique do
    // consultor; nada vai para o ERP sem ele.
    if (acao === 'erp_cadastrar_veiculo') {
      // Cada tentativa e cada parada ficam no log (sem credenciais), para conferir depois.
      const registrar = (etapa, detalhe) =>
        $app
          .logger()
          .info(
            'ERP: cadastro de veículo — ' + etapa,
            'empresa',
            empresaId,
            'placa',
            String((body.veiculo || {}).placa || ''),
            'detalhe',
            String(detalhe || ''),
          )
      registrar('início', '')
      const c = body.cliente || {}
      const v = body.veiculo || {}
      const doc = soDigitos(c.documento)
      const placa = String(v.placa || '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
      const chassi = String(v.chassi || '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
      const faltas = []
      if (doc.length !== 11 && doc.length !== 14) faltas.push('CPF ou CNPJ do cliente')
      if (!String(c.nome || '').trim()) faltas.push('nome do cliente')
      if (placa.length < 7 && chassi.length < 17) faltas.push('placa ou chassi')
      // Placa brasileira: antiga (ABC1234) ou Mercosul (ABC1D23).
      if (placa && !/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa))
        faltas.push('placa válida (ABC1234 ou ABC1D23)')
      if (chassi && chassi.length !== 17) faltas.push('chassi com 17 caracteres')
      if (!inteiro(v.modelo_codigo)) faltas.push('modelo no ERP')
      if (!inteiro(v.ano_modelo)) faltas.push('ano do modelo')
      if (faltas.length) registrar('dados faltando', faltas.join(', '))
      if (faltas.length)
        return e.json(400, { success: false, mensagem: 'Falta: ' + faltas.join(', ') + '.' })

      const jaTem = erpVeiculo(placa, chassi)
      if (jaTem.erro) registrar('erro na consulta do veículo', jaTem.erro)
      if (jaTem.erro) return e.json(200, { success: false, mensagem: jaTem.erro })
      if (jaTem.veiculo) registrar('veículo já existe', jaTem.veiculo.codigo)
      if (jaTem.veiculo)
        return e.json(409, {
          success: false,
          mensagem: 'O veículo já está cadastrado no ERP (código ' + jaTem.veiculo.codigo + ').',
        })

      // 1. Cliente: o do ERP com o documento ou um novo.
      const existente = erpPessoa({ documento: doc })
      if (existente.erro) registrar('erro na consulta do cliente', existente.erro)
      if (existente.erro) return e.json(200, { success: false, mensagem: existente.erro })
      let cliente = existente.pessoa
      let clienteNovo = false
      if (!cliente) {
        const fone = soDigitos(c.telefone)
        const r = fsChamar('PESSOA', 'Sdt_fspessoain', [
          ['Pessoa_Codigo', 0],
          ['Pessoa_Nome', String(c.nome).trim().toUpperCase().slice(0, 100)],
          ['Pessoa_TipoPessoa', doc.length === 14 ? 'J' : 'F'],
          ['Pessoa_DocIdentificador', doc],
          ['Pessoa_Email', String(c.email || '').trim()],
          ['Pessoa_Telefone_DDD', fone.length >= 10 ? fone.slice(0, 2) : ''],
          ['Pessoa_Telefone_Fone', fone.length >= 10 ? fone.slice(2) : fone],
          ['Acao', 'INC'],
        ])
        if (!r.ok) registrar('cliente sem resposta do ERP', r.erro || '')
        if (!r.ok)
          return e.json(200, { success: false, mensagem: r.erro || 'O ERP não respondeu.' })
        const x = wf.filhos(wf.achar(r.raiz, 'Sdt_fspessoaout'), 'SDT_FSPessoaOut')[0]
        // Resposta do ERP no log (sem credenciais), para conferir o que aconteceu.
        $app
          .logger()
          .info(
            'ERP: inclusão de cliente (PESSOA INC)',
            'empresa',
            empresaId,
            'codigo',
            x ? wf.num(x, 'Pessoa_Codigo') : 0,
            'mensagem',
            x ? wf.txt(x, 'Pessoa_Mensagem') : r.erro || '',
          )
        if (!x || !wf.num(x, 'Pessoa_Codigo'))
          return e.json(200, {
            success: false,
            mensagem:
              'O ERP não cadastrou o cliente: ' +
              ((x && wf.txt(x, 'Pessoa_Mensagem')) || 'sem mensagem do ERP') +
              '.',
          })
        cliente = pessoaJson(x)
        clienteNovo = true
      }

      // 2. Ano e cor no código do ERP.
      const ano = erpAno({
        fabricacao: inteiro(v.ano_fabricacao) || inteiro(v.ano_modelo),
        modelo: inteiro(v.ano_modelo),
      })
      if (!ano) registrar('ano não encontrado no ERP', inteiro(v.ano_modelo))
      if (!ano)
        return e.json(200, {
          success: false,
          mensagem: 'O ERP não tem o ano ' + inteiro(v.ano_modelo) + ' cadastrado.',
          cliente: cliente,
        })
      let corCodigo = 0
      // "Cadastrar sem cor": o ERP recusou a cor para o modelo e o consultor escolheu seguir.
      const corTexto = body.sem_cor ? '' : String(v.cor || '').trim()
      if (corTexto) {
        const rc = fsChamar('COR', 'Sdt_fscorin', [
          ['Codigo', 0],
          ['Descricao', corTexto.toUpperCase()],
        ])
        if (rc.ok) {
          const cores = wf
            .filhos(wf.achar(rc.raiz, 'Sdt_fscorout'), 'SDT_FSCorOut')
            .filter((x) => wf.num(x, 'Codigo'))
          const exata = cores.filter(
            (x) => wf.txt(x, 'Descricao').trim().toUpperCase() === corTexto.toUpperCase(),
          )[0]
          const cor = exata || cores[0]
          if (cor) corCodigo = wf.num(cor, 'Codigo')
        }
      }

      // 3. Veículo.
      const rv = fsChamar('VEICULO', 'Sdt_fsveiculoin', [
        ['Veiculo_Codigo', 0],
        ['Veiculo_Placa', placa],
        ['Veiculo_Chassi', chassi],
        ['VeiculoAno_Codigo', ano.codigo],
        ['Veiculo_Modelo', inteiro(v.modelo_codigo)],
        ['Veiculo_CorExterna', corCodigo],
        ['Veiculo_Km', inteiro(v.km)],
        ['Cliente_Documento', cliente.documento || doc],
        ['Acao', 'INC'],
      ])
      if (!rv.ok) {
        $app
          .logger()
          .warn('ERP: inclusão de veículo sem resposta', 'placa', placa, 'erro', rv.erro || '')
        return e.json(200, { success: false, mensagem: rv.erro || 'O ERP não respondeu.', cliente })
      }
      const vx = wf.filhos(wf.achar(rv.raiz, 'Sdt_fsveiculoout'), 'SDT_FSVeiculoOut')[0]
      $app
        .logger()
        .info(
          'ERP: inclusão de veículo (VEICULO INC)',
          'empresa',
          empresaId,
          'placa',
          placa,
          'chassi',
          chassi,
          'modelo',
          inteiro(v.modelo_codigo),
          'cor',
          corCodigo,
          'veiculo',
          vx ? wf.num(vx, 'Veiculo') : 0,
          'mensagem',
          vx ? wf.txt(vx, 'Mensagem') : '',
        )
      if (!vx || !wf.num(vx, 'Veiculo')) {
        // O FastService começa toda mensagem com "Os dados foram inseridos com sucesso." e
        // separa os avisos com "|": sem código do veículo, nada foi inserido.
        const motivos = String((vx && wf.txt(vx, 'Mensagem')) || '')
          .split('|')
          .map((x) => x.trim())
          .filter((x) => x && !/inseridos com sucesso/i.test(x))
        const corInvalida = motivos.some((x) => /cor .*n[aã]o cadastrada para o modelo/i.test(x))
        return e.json(200, {
          success: false,
          mensagem:
            'O ERP não cadastrou o veículo: ' +
            (motivos.join(' ') || 'sem mensagem do ERP') +
            (corInvalida ? ' Escolha outra cor ou cadastre sem a cor.' : '') +
            (clienteNovo ? ' O cliente foi cadastrado (código ' + cliente.codigo + ').' : ''),
          // A tela oferece "Escolher outra cor" ou "Cadastrar sem cor".
          corrigir: corInvalida ? 'cor' : '',
          cliente: cliente,
        })
      }
      registrar('veículo cadastrado', wf.num(vx, 'Veiculo'))
      const veiculoNovo = erpVeiculoJson(vx)
      // O FastService inclui como novo: usado (ano anterior ao atual) é gravado no aws_oficina.
      const situacao = situacaoPeloAno(v.ano_fabricacao || v.ano_modelo, v.ano_modelo)
      let aviso = ''
      if (situacao === 'U') {
        const g = erpGravarSituacao(
          Object.assign({}, veiculoNovo, {
            cliente_codigo: veiculoNovo.cliente_codigo || cliente.codigo,
          }),
          'U',
        )
        if (!g.ok)
          aviso =
            'O veículo foi cadastrado como novo; não foi possível marcar como usado (' +
            (g.mensagem || 'sem mensagem do ERP') +
            '). Use "Marcar como usado no ERP".'
      }
      return e.json(200, {
        success: true,
        cliente: cliente,
        cliente_novo: clienteNovo,
        veiculo: veiculoNovo,
        situacao: aviso ? 'N' : situacao,
        aviso: aviso,
      })
    }

    // ------------------------------------------------------------------ erp_servicos / erp_pecas
    // Cadastro › Serviços e Peças: o que o ERP (Dealernet, pelo FastService) tem, só leitura,
    // com o item do catálogo da loja já ligado a ele (De/Para) quando houver.
    const ligadosNoCatalogo = (tipo, referencias) => {
      const mapa = {}
      if (!referencias.length) return mapa
      try {
        $app
          .findRecordsByFilter(
            'de_para',
            "empresa_id = {:e} && tipo = {:t} && registro_id != ''",
            '',
            5000,
            0,
            { e: empresaId, t: tipo },
          )
          .forEach((d) => {
            const ref = d.getString('codigo_dealernet').trim()
            if (referencias.indexOf(ref) >= 0 && !mapa[ref])
              mapa[ref] = { id: d.getString('registro_id'), nome: d.getString('registro_nome') }
          })
      } catch (_) {}
      return mapa
    }
    const semRepetir = (lista) => {
      const vistos = {}
      return lista.filter((x) => {
        if (!x.codigo || vistos[x.codigo]) return false
        vistos[x.codigo] = true
        return true
      })
    }
    const tmoJson = (t) => ({
      codigo: t.codigo,
      referencia: t.referencia,
      descricao: t.descricao,
      tempo: t.tempo,
      valor_hora: t.valor_hora,
      // Preço do serviço = tempo (horas) x valor da hora no ERP.
      valor: Math.round((t.tempo || 0) * (t.valor_hora || 0) * 100) / 100,
      cobrar: t.cobrar,
    })
    const pecaJson = (p) => ({
      codigo: p.codigo,
      referencia: p.referencia,
      descricao: p.descricao,
      marca: p.marca,
      estoque: p.estoque,
      publico: p.publico,
      sugerido: p.sugerido,
      garantia: p.garantia,
      reposicao: p.reposicao,
    })

    if (acao === 'erp_servicos' || acao === 'erp_pecas') {
      const termo = String(body.termo || '').trim()
      if (termo.length < 2) return e.json(200, { success: true, itens: [] })
      const pareceReferencia = !/\s/.test(termo) && /\d/.test(termo)
      if (acao === 'erp_servicos') {
        // Com a sigla do Tipo de O.S. (o da tela ou o padrão da Integração) vem o valor da hora.
        const sigla = (fsTipoDoAtendimento() || {}).sigla || ''
        const porRef = pareceReferencia
          ? fsTmos({ referencias: [termo], sigla: sigla })
          : { ok: true, tmos: [] }
        const porDesc = fsTmos({ descricao: termo, sigla: sigla })
        if (!porDesc.ok && !porRef.tmos.length)
          return e.json(200, { success: false, mensagem: porDesc.erro || 'O ERP não respondeu.' })
        const itens = semRepetir(porRef.tmos.concat(porDesc.tmos)).slice(0, 60).map(tmoJson)
        const ligados = ligadosNoCatalogo(
          'servico',
          itens.map((t) => t.referencia),
        )
        return e.json(200, {
          success: true,
          itens: itens.map((t) => Object.assign(t, { catalogo: ligados[t.referencia] || null })),
        })
      }
      const porRef = pareceReferencia
        ? fsProdutos({ referencias: [termo], limite: 10 })
        : { ok: true, produtos: [] }
      const porDesc = fsProdutos({ descricao: termo, limite: 50 })
      if (!porDesc.ok && !porRef.produtos.length)
        return e.json(200, { success: false, mensagem: porDesc.erro || 'O ERP não respondeu.' })
      const itens = comOrigem(
        semRepetir(porRef.produtos.concat(porDesc.produtos)).slice(0, 60).map(pecaJson),
      )
      const refs = itens.map((p) => p.referencia)
      const ligados = ligadosNoCatalogo('peca', refs)
      // Sem De/Para: a peça do catálogo com o mesmo código também conta.
      const semLigacao = refs.filter((r) => r && !ligados[r])
      if (semLigacao.length) {
        try {
          $app
            .findRecordsByFilter('pecas_catalogo', 'empresa_id = {:e}', '', 5000, 0, {
              e: empresaId,
            })
            .forEach((r) => {
              const c = r.getString('codigo').trim()
              if (semLigacao.indexOf(c) >= 0 && !ligados[c])
                ligados[c] = { id: r.id, nome: r.getString('nome') }
            })
        } catch (_) {}
      }
      return e.json(200, {
        success: true,
        itens: itens.map((p) => Object.assign(p, { catalogo: ligados[p.referencia] || null })),
      })
    }

    // ------------------------------------------------------------------ erp_trazer
    // Traz o serviço ou a peça do ERP para o catálogo da loja (para usar nos kits), com o preço
    // conferido no ERP de novo, e grava a ligação no De/Para. Nada é gravado no Dealernet
    // (origem = 'erp' fica fora da fila de envio).
    if (acao === 'erp_trazer') {
      const tipo = body.tipo === 'servico' ? 'servico' : 'peca'
      const ref = String(body.referencia || '').trim()
      if (!ref) return e.json(400, { success: false, mensagem: 'Informe a referência.' })
      let doErp = null
      if (tipo === 'servico') {
        const r = fsTmos({ referencias: [ref], sigla: (fsTipoDoAtendimento() || {}).sigla || '' })
        const t = r.tmos.filter((x) => x.referencia === ref)[0]
        if (t) doErp = tmoJson(t)
      } else {
        const r = fsProdutos({ referencias: [ref], limite: 10 })
        const p = r.produtos.filter((x) => x.referencia === ref)[0]
        if (p) doErp = pecaJson(p)
      }
      if (!doErp)
        return e.json(404, { success: false, mensagem: 'Não encontrado no ERP: ' + ref + '.' })
      // O catálogo da loja exige preço: sem preço no ERP, não traz.
      const precoErp = tipo === 'servico' ? doErp.valor : doErp.publico || doErp.sugerido || 0
      if (!(precoErp > 0))
        return e.json(400, {
          success: false,
          mensagem:
            tipo === 'servico'
              ? 'O ERP não deu preço para este serviço no Tipo de O.S. escolhido. Escolha outro Tipo de O.S.'
              : 'A peça está sem preço no ERP.',
        })

      const colecao = tipo === 'servico' ? 'servicos_catalogo' : 'pecas_catalogo'
      let rec = null
      const ligado = ligadosNoCatalogo(tipo, [ref])[ref]
      if (ligado) {
        try {
          rec = $app.findRecordById(colecao, ligado.id)
          if (rec.getString('empresa_id') !== empresaId) rec = null
        } catch (_) {
          rec = null
        }
      }
      if (!rec && tipo === 'peca') {
        try {
          rec = $app.findFirstRecordByFilter(
            'pecas_catalogo',
            'empresa_id = {:e} && codigo = {:c}',
            { e: empresaId, c: ref },
          )
        } catch (_) {}
      }
      const novo = !rec
      if (novo) {
        rec = new Record($app.findCollectionByNameOrId(colecao))
        rec.set('empresa_id', empresaId)
        rec.set('ativo', true)
      }
      rec.set('nome', doErp.descricao.slice(0, 200) || ref)
      rec.set('origem', 'erp')
      if (tipo === 'servico') {
        if (novo) rec.set('categoria', 'outros')
        rec.set('preco', doErp.valor)
        rec.set('tempo_estimado_minutos', Math.round((doErp.tempo || 0) * 60))
        rec.set('descricao', 'TMO ' + ref + ' no ERP')
      } else {
        rec.set('codigo', ref)
        rec.set('fabricante', doErp.marca || '')
        if (novo) rec.set('unidade', 'un')
        // Preço público do ERP (sem ele, o sugerido).
        rec.set('preco', doErp.publico || doErp.sugerido || 0)
        rec.set('estoque', doErp.estoque || 0)
      }
      $app.save(rec)

      let dp = null
      try {
        dp = $app.findFirstRecordByFilter(
          'de_para',
          'empresa_id = {:e} && tipo = {:t} && codigo_dealernet = {:c}',
          { e: empresaId, t: tipo, c: ref },
        )
      } catch (_) {}
      if (!dp) {
        dp = new Record($app.findCollectionByNameOrId('de_para'))
        dp.set('empresa_id', empresaId)
        dp.set('tipo', tipo)
        dp.set('codigo_dealernet', ref)
        dp.set('ativo', true)
      }
      dp.set('descricao', doErp.descricao || ref)
      dp.set('registro_id', rec.id)
      dp.set('registro_nome', rec.getString('nome'))
      $app.save(dp)

      return e.json(200, {
        success: true,
        novo: novo,
        registro: { id: rec.id, nome: rec.getString('nome'), preco: rec.getFloat('preco') },
      })
    }

    if (acao === 'buscar_peca') {
      const termo = String(body.termo || '').trim()
      if (termo.length >= 2) {
        const pareceReferencia = !/\s/.test(termo) && /\d/.test(termo)
        const porReferencia = pareceReferencia
          ? fsProdutos({ referencias: [termo], limite: 5 })
          : { produtos: [] }
        const porDescricao = fsProdutos({ descricao: termo, limite: 30 })
        const vistos = {}
        const pecas = porReferencia.produtos
          .concat(porDescricao.produtos)
          .filter((p) => {
            if (vistos[p.codigo]) return false
            vistos[p.codigo] = true
            return true
          })
          .map((p) => ({
            codigo: p.codigo,
            referencia: p.referencia,
            descricao: p.descricao,
            marca: p.marca,
            estoque: p.estoque,
          }))
        if (pecas.length) {
          return e.json(200, {
            success: true,
            // Selo de original pelo Tipo de Produto do Dealernet.
            pecas: comOrigem(pecas),
            fonte: 'fastservice',
            catalogo: { total: pecas.length, atualizado_em: null, sincronizando: false, erro: '' },
          })
        }
      }
    }
    if (acao === 'buscar_peca' || acao === 'sincronizar_pecas' || acao === 'qualificar_pecas') {
      const visao = ($os.getenv('VISAO_URL') || 'http://visao:8000').replace(/\/+$/, '')
      const sincronizar = () => {
        try {
          const r = $http.send({
            url: visao + '/produtos/sincronizar',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url_gateway: cfg.url.replace(/aws_oficina\.aspx/i, 'aws_gateway.aspx'),
              usuario: cfg.usuario,
              senha: cfg.senha,
              empresa: cfg.empresaWf,
            }),
            timeout: 30,
          })
          return r.json || null
        } catch (err) {
          return { erro: 'Serviço de catálogo indisponível: ' + err }
        }
      }

      if (acao === 'sincronizar_pecas') {
        const s = sincronizar()
        return e.json(200, { success: !(s && s.erro && !s.sincronizando), catalogo: s })
      }

      // ---------------------------------------------------------------- qualificar_pecas
      // Original ou não, pelo Tipo de Produto do cadastro do Dealernet (nenhum webservice traz
      // o ProdutoMarca_Genuino). Recebe as peças do kit ({ peca_id, referencia }); a referência
      // do De/Para da peça vale no lugar da do catálogo. Só leitura.
      if (acao === 'qualificar_pecas') {
        const pecas = (Array.isArray(body.pecas) ? body.pecas : []).slice(0, 300)
        const refDoDePara = {}
        const ids = pecas.map((p) => String((p && p.peca_id) || '')).filter(Boolean)
        if (ids.length) {
          try {
            $app
              .findRecordsByFilter(
                'de_para',
                "empresa_id = {:e} && tipo = 'peca' && registro_id != ''",
                '',
                5000,
                0,
                { e: empresaId },
              )
              .forEach((d) => {
                const id = d.getString('registro_id')
                if (ids.indexOf(id) >= 0 && !refDoDePara[id])
                  refDoDePara[id] = d.getString('codigo_dealernet').trim()
              })
          } catch (_) {}
        }
        const comRef = pecas.map((p) => {
          const id = String((p && p.peca_id) || '')
          return {
            peca_id: id,
            referencia: refDoDePara[id] || String((p && p.referencia) || '').trim(),
          }
        })
        const referencias = comRef.map((p) => p.referencia).filter(Boolean)
        let dados = {}
        if (referencias.length) {
          try {
            const r = $http.send({
              url: visao + '/produtos/qualificar',
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              // Com as credenciais, a peça sem Tipo de Produto é consultada pelo código.
              body: JSON.stringify({
                referencias: referencias,
                url_gateway: cfg.url.replace(/aws_oficina\.aspx/i, 'aws_gateway.aspx'),
                usuario: cfg.usuario,
                senha: cfg.senha,
                empresa: cfg.empresaWf,
              }),
              timeout: 90,
            })
            dados = r.json || {}
          } catch (err) {
            return e.json(200, {
              success: false,
              mensagem: 'Serviço de catálogo indisponível: ' + err,
            })
          }
        }
        const itens = dados.itens || {}
        // Cadastro vazio, velho ou ainda sem o Tipo de Produto: pede a renovação.
        const idade = dados.atualizado_em
          ? Date.now() - new Date(dados.atualizado_em + 'Z').getTime()
          : Infinity
        let sincronizando = !!dados.sincronizando
        // No expediente o Dealernet recusa a exportação completa (fica para a madrugada).
        const recusadoNoExpediente = /expediente/i.test(String(dados.erro || ''))
        if (
          referencias.length &&
          !sincronizando &&
          !recusadoNoExpediente &&
          (!dados.total || !dados.com_tipo || idade > 24 * 3600 * 1000)
        ) {
          const s = sincronizar()
          if (s && s.sincronizando) sincronizando = true
        }
        return e.json(200, {
          success: true,
          pecas: comRef.map((p) => {
            const q = itens[p.referencia] || {}
            return {
              peca_id: p.peca_id,
              referencia: p.referencia,
              encontrada: !!q.encontrada,
              tipo: q.tipo || '',
              original: typeof q.original === 'boolean' ? q.original : null,
            }
          }),
          catalogo: {
            total: dados.total || 0,
            atualizado_em: dados.atualizado_em || null,
            sincronizando: sincronizando,
            com_tipo: !!dados.com_tipo,
          },
        })
      }

      const termo = String(body.termo || '').trim()
      let marcaLoja = ''
      try {
        marcaLoja = $app.findRecordById('empresas', empresaId).getString('marca').trim()
      } catch (_) {}

      let r
      try {
        r = $http.send({
          url:
            visao +
            '/produtos/busca?termo=' +
            encodeURIComponent(termo) +
            (marcaLoja ? '&marca=' + encodeURIComponent(marcaLoja) : '') +
            '&limite=30',
          method: 'GET',
          timeout: 20,
        })
      } catch (err) {
        return e.json(200, { success: false, mensagem: 'Serviço de catálogo indisponível: ' + err })
      }
      const dados = r.json || {}
      let catalogo = {
        total: dados.total || 0,
        atualizado_em: dados.atualizado_em || null,
        sincronizando: !!dados.sincronizando,
        erro: dados.erro || '',
      }
      // Catálogo vazio ou com mais de 24 h: pede a renovação (roda em segundo plano).
      const idade = catalogo.atualizado_em
        ? Date.now() - new Date(catalogo.atualizado_em + 'Z').getTime()
        : Infinity
      if (!catalogo.sincronizando && (!catalogo.total || idade > 24 * 3600 * 1000)) {
        const s = sincronizar()
        if (s && s.sincronizando) catalogo.sincronizando = true
      }
      return e.json(200, {
        success: true,
        pecas: comOrigem(dados.itens || []),
        catalogo: catalogo,
      })
    }

    // ------------------------------------------------------------------ buscar_tmo
    // Busca de TMO por descrição ("ALINHAMENTO") ou por referência ("0010C"). No FastService a
    // descrição é por trecho (sem acento) e a referência é exata; sem resultado lá, a busca
    // por semelhança do aws_oficina (TMOCONSULTA).
    if (acao === 'buscar_tmo') {
      const termo = String(body.termo || '').trim()
      if (termo.length < 2) return e.json(200, { success: true, tmos: [] })
      // Sem espaço e com número parece referência: pesquisa também por ela.
      const pareceReferencia = !/\s/.test(termo) && /\d/.test(termo)
      const termoMaiusculo = termo.toUpperCase()
      const ordenar = (lista) => {
        const vistos = {}
        return (
          lista
            .filter((t) => {
              if (!t.codigo || vistos[t.codigo]) return false
              vistos[t.codigo] = true
              return true
            })
            // Referência que começa com o termo primeiro; depois por descrição.
            .sort((a, b) => {
              const ra = a.referencia.toUpperCase().indexOf(termoMaiusculo) === 0 ? 0 : 1
              const rb = b.referencia.toUpperCase().indexOf(termoMaiusculo) === 0 ? 0 : 1
              return ra - rb || a.descricao.localeCompare(b.descricao)
            })
            .slice(0, 40)
            .map((t) => ({ codigo: t.codigo, referencia: t.referencia, descricao: t.descricao }))
        )
      }
      const porDescricao = fsTmos({ descricao: termo })
      const porReferencia = pareceReferencia ? fsTmos({ referencias: [termo] }) : { tmos: [] }
      const doFastService = porReferencia.tmos.concat(porDescricao.tmos)
      if (doFastService.length) {
        return e.json(200, { success: true, tmos: ordenar(doFastService), fonte: 'fastservice' })
      }

      const consultar = (campo) => {
        const r = wf.chamar(
          cfg,
          'TMOCONSULTA',
          wf.credenciais(cfg) +
            wf.campos([
              ['Codigoempresa', cfg.empresaWf],
              ['Tmo', { xml: wf.campos([[campo, termo]]) }],
            ]),
        )
        return r.ok ? wf.filhos(wf.achar(r.raiz, 'Listatmo'), 'SDT_TMO') : []
      }
      const achados = (pareceReferencia ? consultar('TMO_Referencia') : []).concat(
        consultar('TMO_Descricao'),
      )
      const tmos = ordenar(
        achados.map((t) => ({
          codigo: wf.num(t, 'TMO_Codigo'),
          referencia: wf.txt(t, 'TMO_Referencia'),
          descricao: wf.txt(t, 'TMO_Descricao'),
        })),
      )
      return e.json(200, { success: true, tmos: tmos, fonte: 'oficina' })
    }

    // ------------------------------------------------------------------ kits_loja
    // Kits cadastrados no Dealernet (ERP) para a loja, já com serviços, peças e preços no Tipo
    // de O.S. do atendimento: uma chamada ao KIT do FastService, pela descrição (ao menos 4
    // letras; sem termo, "%%%%"). O FastService devolve no máximo 110 kits por busca
    // (conferido em HML): "limitado" avisa a tela para refinar o termo.
    const LIMITE_KITS_FS = 110
    if (acao === 'kits_loja') {
      if (!tipoOs) {
        return e.json(200, { success: false, mensagem: 'Informe o Tipo de O.S.', kits: [] })
      }
      const documento = fsLoja()
      const tipo = fsTipoDoAtendimento()
      if (!documento || !tipo) {
        return e.json(200, {
          success: false,
          mensagem: fsErro || 'Tipo de O.S. não encontrado no Dealernet para esta loja.',
          kits: [],
        })
      }
      const termo = String(body.termo || '').trim()
      if (termo && termo.length < 4) {
        return e.json(200, {
          success: false,
          mensagem: 'Digite ao menos 4 letras da descrição do kit.',
          kits: [],
        })
      }
      const res = wf.chamar(
        cfg,
        'KIT',
        wf.credenciais(cfg) +
          wf.campos([
            [
              'Sdt_fskitin',
              {
                xml: wf.campos([
                  ['EmpresaDocumento', documento],
                  ['Kit_Codigo', 0],
                  ['Kit_Descricao', termo || '%%%%'],
                  ['GrupoKit_Codigo', 0],
                  ['TipoOS_Sigla', tipo.sigla],
                  ['Veiculo_PlacaChassi', fsPlaca()],
                ]),
              },
            ],
          ]),
        'fastservice',
      )
      if (fsFalhou(res)) return e.json(200, { success: false, mensagem: res.erro, kits: [] })
      const kits = wf
        .filhos(wf.achar(res.raiz, 'Sdt_fskitout'), 'SDT_FSKitOut.Item')
        .filter((k) => wf.num(k, 'Kit_Codigo'))
        .map(fsMontarKit)
        .sort((a, b) => a.descricao.localeCompare(b.descricao))
      return e.json(200, { success: true, kits: kits, limitado: kits.length >= LIMITE_KITS_FS })
    }

    if (acao === 'kit') {
      if (!tipoOs) {
        return e.json(200, {
          success: false,
          mensagem: 'Informe o Tipo de O.S. para consultar o kit.',
        })
      }
      const lido = lerKit(body.kit_codigo)
      if (lido.erro) return e.json(200, { success: false, mensagem: lido.erro })
      const kit = lido.kit
      const avisoDms = lido.mensagem || ''

      // Kit de outra montadora: o De/Para diz a marca do kit; o Dealernet não diz, mas as
      // peças dele ficam sem preço na tabela da loja (ex.: kit Citroën numa loja FIAT).
      let marcaLoja = ''
      let marcaKit = ''
      try {
        marcaLoja = $app.findRecordById('empresas', empresaId).getString('marca').trim()
      } catch (_) {}
      try {
        marcaKit = $app
          .findFirstRecordByFilter(
            'de_para',
            "empresa_id = {:empresa} && tipo = 'kit' && codigo_dealernet = {:codigo}",
            { empresa: empresaId, codigo: String(inteiro(body.kit_codigo)) },
          )
          .getString('marca')
          .trim()
      } catch (_) {}
      const mesmaMarca = (a, b) =>
        String(a).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase() ===
        String(b).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
      // No FastService a peça sem preço na tabela da loja vem com valor zero.
      const pecaSemPreco =
        lido.fonte === 'fastservice' && kit.tmos.some((t) => t.pecas.some((p) => !(p.valor > 0)))

      let motivo = ''
      if (marcaLoja && marcaKit && !mesmaMarca(marcaLoja, marcaKit)) {
        motivo =
          'O kit ' +
          kit.codigo +
          ' é da marca ' +
          marcaKit.toUpperCase() +
          ' e a loja é ' +
          marcaLoja.toUpperCase() +
          '.'
      } else if (/n[ãa]o [ée] poss[íi]vel incluir o kit/i.test(avisoDms)) {
        motivo = 'O Dealernet não permite incluir este kit neste atendimento.'
      } else if (
        pecaSemPreco ||
        /n[ãa]o foi encontrado pre[çc]o v[áa]lido|n[ãa]o foi poss[íi]vel determinar o pre[çc]o/i.test(
          avisoDms,
        )
      ) {
        motivo =
          'Peças do kit sem preço na tabela da loja' +
          (marcaLoja ? ' (' + marcaLoja.toUpperCase() + ')' : '') +
          ': o kit é de outra marca ou falta cadastro de preço no Dealernet.'
      }

      return e.json(200, {
        success: true,
        // O Dealernet devolve a composição mesmo quando não consegue precificar algum item;
        // nesse caso a mensagem explica o motivo e a tela mostra o aviso.
        aviso: avisoDms,
        // Kit de outra marca ou com peça sem preço na tabela da loja: a O.S. com ele seria
        // recusada pelo Dealernet, então nem entra no atendimento.
        incluivel: !motivo,
        motivo: motivo,
        fonte: lido.fonte,
        kit: kit,
      })
    }

    // TMOs já consultados no FastService nesta requisição (a ação precos busca todos de uma
    // vez), pela referência em maiúsculas.
    const fsTmoLidos = {}
    const guardarTmosFs = (tmos) =>
      tmos.forEach((t) => (fsTmoLidos[t.referencia.toUpperCase()] = t))

    /** Preço do TMO pelo FastService; null quando não acha ou vem sem valor da hora. */
    const precoTmoFs = (item) => {
      const tipo = fsTipoDoAtendimento()
      if (!tipo) return null
      const referencia = String(item.referencia || '').trim()
      const codigo = inteiro(item.codigo)
      let t = referencia ? fsTmoLidos[referencia.toUpperCase()] : null
      if (!t && (referencia || codigo)) {
        const r = fsTmos({
          referencias: referencia ? [referencia] : [],
          codigo: referencia ? 0 : codigo,
          sigla: tipo.sigla,
          placa: fsPlaca(),
        })
        guardarTmosFs(r.tmos)
        t = r.tmos.filter((x) =>
          referencia
            ? x.referencia.toUpperCase() === referencia.toUpperCase()
            : x.codigo === codigo,
        )[0]
      }
      if (!t || !(t.valor_hora > 0)) return null
      // Como no TMOVALOR: o FastService devolve o valor da hora; o preço é tempo x hora (TMO
      // sem tempo usa o valor como preço fechado).
      return {
        referencia: referencia || t.referencia,
        codigo: t.codigo,
        descricao: t.descricao,
        tempo: t.tempo,
        valor_hora: t.valor_hora,
        valor: t.tempo ? Math.round(t.tempo * t.valor_hora * 100) / 100 : t.valor_hora,
        encontrado: true,
        erro: '',
      }
    }

    /** Código, tempo e preço de um TMO no Dealernet para o Tipo de O.S. do atendimento. */
    const precoTmo = (item) => {
      const doFs = precoTmoFs(item)
      if (doFs) return doFs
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
      const entradaPecas = body.pecas || []
      // FastService: todos os TMOs numa chamada e todas as peças em outra.
      const tipoFs = fsTipoDoAtendimento()
      const referenciasDe = (lista) =>
        lista.map((x) => String(x.referencia || '').trim()).filter((r) => r)
      if (tipoFs && referenciasDe(entradaTmos).length) {
        guardarTmosFs(
          fsTmos({ referencias: referenciasDe(entradaTmos), sigla: tipoFs.sigla, placa: fsPlaca() })
            .tmos,
        )
      }
      const produtosFs =
        tipoFs && referenciasDe(entradaPecas).length
          ? fsProdutos({
              referencias: referenciasDe(entradaPecas),
              limite: entradaPecas.length + 10,
            }).produtos
          : []
      for (let i = 0; i < entradaTmos.length; i++) {
        servicos.push(precoTmo(entradaTmos[i]))
      }

      /** Preço da peça pelo PRODUTOVALOR do aws_oficina. Devolve { ok, valor, erro }. */
      const produtoValorOficina = (codigo, quantidade) => {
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
                    ['Produto_Codigo', codigo],
                    ['Quantidade', quantidade],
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
        if (!valor.ok) return { ok: false, valor: 0, erro: valor.erro }
        const resp = wf.achar(valor.raiz, 'WS_Oficina.PRODUTOVALORResponse')
        const v = wf.num(resp, 'Valorpreco')
        return {
          ok: true,
          valor: v,
          erro:
            v > 0
              ? ''
              : wf.retorno(valor.raiz).mensagem || 'Dealernet não devolveu preço para a peça.',
        }
      }
      // O PRODUTO do FastService não confere se o Tipo de O.S. vale para a marca da loja: o
      // PRODUTOVALOR da primeira peça confere (null = ainda não conferido).
      let recusaDoTipo = null

      const pecas = []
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

        // FastService: preço do "Tipo de preço" do Tipo de O.S. e estoque, também para a peça
        // que chega só com a referência.
        if (tipoFs) {
          let produto = produtosFs.filter(
            (p) =>
              (out.referencia && p.referencia.toUpperCase() === out.referencia.toUpperCase()) ||
              (out.codigo && p.codigo === out.codigo),
          )[0]
          if (!produto && out.codigo && !out.referencia) {
            produto = fsProdutos({ codigo: out.codigo, limite: 1 }).produtos[0]
          }
          if (produto) {
            out.codigo = out.codigo || produto.codigo
            const valor = fsPrecoDaPeca(produto, tipoFs.tipo_preco)
            if (valor > 0 && recusaDoTipo === null) {
              const conferido = produtoValorOficina(out.codigo, 1)
              recusaDoTipo =
                conferido.ok && !(conferido.valor > 0) && /tipo de os/i.test(conferido.erro)
                  ? conferido.erro
                  : ''
            }
            if (recusaDoTipo) {
              out.erro = recusaDoTipo
              continue
            }
            if (valor > 0) {
              out.valor = valor
              out.estoque = produto.estoque
              out.encontrado = true
              continue
            }
          }
        }

        // O webservice de oficina só precifica peça pelo código interno do produto. Peça de
        // kit já chega com o código; peça avulsa só por referência é precificada na abertura.
        if (!out.codigo) {
          out.erro =
            'Preço indisponível na consulta: o Dealernet precifica esta peça pela referência ao abrir a O.S.'
          continue
        }

        const valor = produtoValorOficina(out.codigo, item.quantidade || 1)
        if (!valor.ok) {
          out.erro = valor.erro
          continue
        }
        out.valor = valor.valor
        out.encontrado = out.valor > 0
        if (!out.encontrado) out.erro = valor.erro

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

      return e.json(200, {
        success: true,
        tipo_os: tipoOs,
        servicos: servicos,
        pecas: pecas,
      })
    }

    // ------------------------------------------------------------------ abrir_os
    // ------------------------------------------------------------------ orçamento: itens,
    // autorização do cliente e conversão em O.S.
    // No Dealernet cada serviço e cada peça do orçamento tem StatusAutorizacao:
    // PEN = pendente, AUT = autorizado pelo cliente, CAN = não autorizado.

    /** Sdt_oficina de um orçamento (tipo 'ORC') ou O.S. ('OS'), lido com OFICINAGETSDT. */
    const lerSdtOficina = (chave, tipo) => {
      const res = wf.chamar(
        cfg,
        'OFICINAGETSDT',
        wf.campos([
          [
            'Sdt_oficina',
            {
              xml:
                wf.credenciais(cfg) +
                wf.campos([
                  ['Chave', inteiro(chave)],
                  ['Empresa', cfg.empresaWf],
                  ['OficinaTipo', tipo],
                ]),
            },
          ],
        ]),
      )
      if (!res.ok) return { erro: res.erro }
      const sdt = wf.achar(res.raiz, 'Sdt_oficina')
      if (!sdt || !wf.num(sdt, 'Cliente')) {
        return {
          erro: (tipo === 'ORC' ? 'Orçamento ' : 'O.S. ') + chave + ' não encontrado no Dealernet.',
        }
      }
      const servicos = wf.filhos(wf.filho(sdt, 'Servicos'), 'Servico').map((s) => ({
        chave: wf.num(s, 'Chave'),
        referencia: wf.txt(s, 'TMOReferencia'),
        descricao: wf.txt(s, 'Descricao'),
        tempo: wf.num(s, 'Tempo'),
        quantidade: wf.num(s, 'Quantidade'),
        valor: wf.num(s, 'ValorUnitario'),
        // Desconto do item em reais (já para a quantidade toda).
        desconto: wf.num(s, 'Desconto'),
        kit: wf.num(s, 'Kit'),
        status: wf.txt(s, 'StatusAutorizacao'),
        pecas: wf.filhos(wf.filho(s, 'Produtos'), 'Produto').map((p) => ({
          chave: wf.num(p, 'Chave'),
          referencia: wf.txt(p, 'ProdutoReferencia'),
          descricao: wf.txt(p, 'Descricao'),
          quantidade: wf.num(p, 'Quantidade'),
          valor: wf.num(p, 'ValorUnitario'),
          desconto: wf.num(p, 'Desconto'),
          status: wf.txt(p, 'StatusAutorizacao'),
        })),
      }))
      const raw = res.raw || ''
      const ini = raw.indexOf('<Sdt_oficina>')
      const fim = raw.lastIndexOf('</Sdt_oficina>')
      return {
        servicos: servicos,
        cabecalho: {
          numero: wf.num(sdt, 'Chave'),
          data: wf.txt(sdt, 'Data'),
          validade: wf.txt(sdt, 'DataValidade'),
          cliente_codigo: wf.num(sdt, 'Cliente'),
          cliente_nome: wf.txt(sdt, 'ClienteNome'),
          cliente_documento: wf.txt(sdt, 'ClienteDocumento'),
          cliente_email: wf.txt(sdt, 'ClienteEmail'),
          placa: wf.txt(sdt, 'VeiculoPlaca'),
          modelo: wf.txt(sdt, 'ModeloVeiculo').trim(),
          km: wf.num(sdt, 'VeiculoKM'),
          observacao: wf.txt(sdt, 'Observacao'),
          complementar: wf.bool(sdt, 'Complementar'),
        },
        status: wf.txt(sdt, 'StatusAutorizacao'),
        xml: ini >= 0 && fim > ini ? raw.slice(ini + '<Sdt_oficina>'.length, fim) : '',
      }
    }

    /** Quantos itens (serviços + peças) estão em cada situação de autorização. */
    const contarAutorizacao = (servicos) => {
      const c = { PEN: 0, AUT: 0, CAN: 0 }
      for (const s of servicos) {
        c[s.status] = (c[s.status] || 0) + 1
        for (const p of s.pecas) c[p.status] = (c[p.status] || 0) + 1
      }
      return c
    }

    /**
     * Venda do atendimento na O.S. local (relatório de vendas): valor orçado, valor autorizado
     * e o status (aprovado / parcialmente_aprovado / recusado), lidos do orçamento ou da O.S.
     * do Dealernet (itens recusados vêm com status CAN). Grava sem hooks: a O.S. já existe no
     * Dealernet e a mudança de status não pode entrar na fila de integração (abriria outra).
     */
    const registrarVenda = (osLocalId, servicos) => {
      if (!osLocalId || !servicos || !servicos.length) return
      const c = contarAutorizacao(servicos)
      if (c.PEN > 0) return
      let total = 0
      let aprovado = 0
      const somar = (valor, status) => {
        total += valor
        if (status !== 'CAN') aprovado += valor
      }
      for (const sv of servicos) {
        // Serviço: preço da hora × horas do TMO.
        somar(
          sv.valor * (sv.tempo > 0 ? sv.tempo : 1) * (sv.quantidade || 1) - (sv.desconto || 0),
          sv.status,
        )
        for (const p of sv.pecas) somar(p.valor * (p.quantidade || 1) - (p.desconto || 0), p.status)
      }
      total = Math.round(total * 100) / 100
      aprovado = Math.round(aprovado * 100) / 100
      const status = !c.AUT ? 'recusado' : c.CAN ? 'parcialmente_aprovado' : 'aprovado'
      try {
        const rec = $app.findRecordById('ordens_servico', osLocalId)
        if (['concluido', 'em_andamento', 'aguardando_pecas'].indexOf(rec.getString('status')) >= 0)
          return
        if (
          rec.getString('status') === status &&
          rec.getFloat('valor_total') === total &&
          rec.getFloat('valor_aprovado') === aprovado
        )
          return
        rec.set('status', status)
        rec.set('valor_total', total)
        rec.set('valor_aprovado', aprovado)
        $app.unsafeWithoutHooks().save(rec)
      } catch (err) {
        console.log('[dealernet] falha ao registrar a venda da O.S. local: ' + err)
      }
    }

    /**
     * Grava no orçamento do Dealernet a resposta do cliente, item a item. Lê o orçamento,
     * troca só o StatusAutorizacao dos itens decididos e devolve o mesmo Sdt_oficina pela
     * operação ORCAMENTO (Chave = número do orçamento). Depois relê para conferir.
     * decisoes: { 'S:<chave do serviço>': 'AUT' | 'CAN', 'P:<chave da peça>': ... }
     */
    const gravarAutorizacao = (orcamento, decisoes) => {
      const lido = lerSdtOficina(orcamento, 'ORC')
      if (lido.erro) return { erro: lido.erro }
      if (!lido.xml) return { erro: 'Resposta do Dealernet sem o orçamento completo.' }

      const xml = lido.xml
      const TAG = '<StatusAutorizacao>'
      let out = ''
      let pos = 0
      let alterados = 0
      for (;;) {
        const i = xml.indexOf(TAG, pos)
        if (i < 0) break
        const j = xml.indexOf('</StatusAutorizacao>', i)
        if (j < 0) break
        // O item é o da <Chave> mais próxima antes do status: serviço ou peça, conforme
        // o status esteja dentro de <Produtos> ou direto no <Servico>.
        const antes = xml.slice(0, i)
        const c = antes.lastIndexOf('<Chave>')
        const chaveItem =
          c >= 0 ? parseInt(antes.slice(c + 7, antes.indexOf('</Chave>', c)), 10) : 0
        const abreServ = antes.lastIndexOf('<Servico>')
        const abreProd = antes.lastIndexOf('<Produtos>')
        const ehPeca = abreProd > abreServ && abreProd > antes.lastIndexOf('</Produtos>')
        const ehServico = !ehPeca && abreServ > antes.lastIndexOf('</Servico>')
        const novo = ehPeca || ehServico ? decisoes[(ehPeca ? 'P:' : 'S:') + chaveItem] : null
        out += xml.slice(pos, i + TAG.length)
        if (novo) {
          out += novo
          if (novo !== xml.slice(i + TAG.length, j)) alterados++
        } else {
          out += xml.slice(i + TAG.length, j)
        }
        pos = j
      }
      out += xml.slice(pos)
      if (alterados === 0)
        return { servicos: lido.servicos, cabecalho: lido.cabecalho, alterados: 0 }

      // Credenciais da integração no lugar das que vieram na leitura.
      const fimSenha = out.indexOf('</Senha>')
      const resto = fimSenha >= 0 ? out.slice(fimSenha + '</Senha>'.length) : out
      const res = wf.chamar(
        cfg,
        'ORCAMENTO',
        '<deal:Sdt_oficina xmlns="DealerNet">' +
          wf.credenciais(cfg) +
          resto +
          '</deal:Sdt_oficina>',
      )
      const ret = res.ok ? wf.retorno(res.raiz) : { status: '', mensagem: res.erro, chave: 0 }
      if (!res.ok || ret.status !== '1') {
        return {
          erro: 'O Dealernet não gravou a autorização: ' + (ret.mensagem || 'sem resposta.'),
        }
      }

      // Confere: os itens são os mesmos e cada um ficou com a decisão do cliente.
      const relido = lerSdtOficina(orcamento, 'ORC')
      if (relido.erro)
        return { erro: 'Autorização enviada, mas a releitura falhou: ' + relido.erro }
      const divergencias = []
      for (const s of relido.servicos) {
        const d = decisoes['S:' + s.chave]
        if (d && d !== s.status) divergencias.push(s.referencia)
        for (const p of s.pecas) {
          const dp = decisoes['P:' + p.chave]
          if (dp && dp !== p.status) divergencias.push(p.referencia)
        }
      }
      const antes = lido.servicos.reduce((n, s) => n + 1 + s.pecas.length, 0)
      const depois = relido.servicos.reduce((n, s) => n + 1 + s.pecas.length, 0)
      if (antes !== depois) {
        divergencias.push('o orçamento tinha ' + antes + ' itens e ficou com ' + depois)
      }
      return {
        servicos: relido.servicos,
        cabecalho: relido.cabecalho,
        alterados: alterados,
        aviso: divergencias.length
          ? 'Conferência após gravar: ' + divergencias.join(', ') + '.'
          : '',
      }
    }

    /**
     * Converte o orçamento em O.S. (OFICINAORCAMENTOCONFIRMA). O Dealernet leva os itens
     * autorizados. Sem osAberta cria a O.S.; com ela (orçamento complementar), os itens
     * entram na O.S. já aberta. A O.S. é relida para conferir que nenhum item não
     * autorizado entrou. Devolve { ret, aviso }.
     */
    const converterOrcamento = (orcamento, autorizados, km, osAberta) => {
      let itensAntes = 0
      if (osAberta) {
        const antes = lerSdtOficina(osAberta, 'OS')
        if (!antes.erro)
          itensAntes = antes.servicos.reduce(
            (n, s) =>
              n + (s.status !== 'CAN' ? 1 : 0) + s.pecas.filter((p) => p.status !== 'CAN').length,
            0,
          )
      }
      // Data prometida: hoje às 18h (Brasília); depois das 17h, amanhã às 18h.
      const agora = new Date(Date.now() - 3 * 60 * 60 * 1000)
      if (agora.getUTCHours() >= 17) agora.setUTCDate(agora.getUTCDate() + 1)
      const prometida = agora.toISOString().slice(0, 10) + 'T18:00:00'

      const res = wf.chamar(
        cfg,
        'OFICINAORCAMENTOCONFIRMA',
        wf.credenciais(cfg) +
          wf.campos([
            ['Oficinaorcamento_codigo', inteiro(orcamento)],
            ['Os_codigoaberta', inteiro(osAberta) || 0],
            ['Os_km', inteiro(km) || 0],
            ['Os_dataprometida', prometida],
            ['Prisma_codigo', 0],
            ['Os_perccombustivel', 0],
            ['Os_nroprisma', ''],
          ]),
      )
      const ret = res.ok ? wf.retorno(res.raiz) : { status: '', mensagem: res.erro, chave: 0 }
      if (osAberta && res.ok && ret.status === '1' && !(ret.chave > 0))
        ret.chave = inteiro(osAberta)
      if (!res.ok || ret.status !== '1' || !(ret.chave > 0)) return { ret: ret, aviso: '' }

      // Conferência da O.S.
      let aviso = ''
      const os = lerSdtOficina(ret.chave, 'OS')
      if (os.erro) {
        aviso = 'Não foi possível conferir os itens da O.S.: ' + os.erro
      } else {
        // O Dealernet leva para a O.S. também as linhas que o cliente recusou, mas como CAN
        // (canceladas, sem cobrança): isso é o esperado e não conta. Alarme só para PEN, que
        // entraria na O.S. sem a resposta do cliente.
        const naoAutorizados = []
        let itens = 0
        for (const s of os.servicos) {
          if (s.status !== 'CAN') itens += 1
          if (s.status === 'PEN') naoAutorizados.push(s.referencia)
          for (const p of s.pecas) {
            if (p.status !== 'CAN') itens += 1
            if (p.status === 'PEN') naoAutorizados.push(p.referencia)
          }
        }
        if (naoAutorizados.length) {
          aviso =
            'Atenção: a O.S. ' +
            ret.chave +
            ' recebeu itens sem a resposta do cliente (' +
            naoAutorizados.join(', ') +
            '). Confira no Dealernet.'
        } else if (itens !== itensAntes + autorizados) {
          aviso =
            'A O.S. ' +
            ret.chave +
            ' tem ' +
            itens +
            ' itens; eram esperados ' +
            (itensAntes + autorizados) +
            (itensAntes ? ' (' + itensAntes + ' já existentes + ' : ' (') +
            autorizados +
            ' autorizados do orçamento). Confira no Dealernet.'
        }
      }
      return { ret: ret, aviso: aviso }
    }

    // ------------------------------------------------------------------ os_documento
    // Conteúdo da ordem de serviço para o documento a assinar: a O.S. como está no Dealernet
    // (serviços, peças, valores) e as avarias registradas no checklist de entrada.
    if (acao === 'os_documento') {
      let agRec = null
      try {
        agRec = $app.findFirstRecordByFilter(
          'agendamentos',
          'empresa_id = {:empresa} && codigo_externo = {:codigo}',
          { empresa: empresaId, codigo: String(inteiro(body.agendamento_codigo)) },
        )
      } catch (_) {}
      const os = inteiro(body.os_codigo) || (agRec ? inteiro(recuperarOsDoLog(agRec)) : 0)
      if (!os) return e.json(200, { success: false, mensagem: 'Este agendamento não tem O.S.' })
      const lido = lerSdtOficina(os, 'OS')
      if (lido.erro) return e.json(200, { success: false, mensagem: lido.erro })

      // Avarias do checklist de entrada (Recepção) ligado ao agendamento.
      const avarias = []
      if (agRec) {
        const ck = situacaoChecklist(agRec.id)
        registrarVenda(ck.osId, lido.servicos)
        if (ck.osId) {
          try {
            const itens =
              JSON.parse(
                $app.findRecordById('ordens_servico', ck.osId).getString('itens_checklist') || '[]',
              ) || []
            for (const it of itens) {
              const marcas = (it.marcacoes || []).map(
                (m) => m.regiao + ' (' + String(m.tipo || '').toLowerCase() + ')',
              )
              if (it.status === 'avaria' || marcas.length) {
                avarias.push({
                  item: it.item,
                  descricao: it.descricao || '',
                  marcas: marcas,
                })
              }
            }
          } catch (_) {}
        }
      }
      return e.json(200, {
        success: true,
        os_codigo: os,
        cabecalho: lido.cabecalho,
        servicos: lido.servicos,
        avarias: avarias,
        consultor: agRec ? agRec.getString('consultor_nome') : '',
      })
    }

    // ------------------------------------------------------------------ assinatura_dealernet
    // Leva ao Dealernet um documento assinado no sistema:
    //  1) a assinatura do cliente na O.S. / no orçamento (bloco Assinatura do Sdt_oficina,
    //     tipo OSA = abertura), pelo webservice: lê o documento, acrescenta a assinatura e
    //     regrava com a mesma chave (ORDEMSERVICO / ORCAMENTO); depois relê para conferir
    //     que os itens não mudaram e que a assinatura entrou;
    //  2) o PDF assinado nos documentos digitalizados (ImagemDocumento), pelo serviço
    //     interno, quando o banco do Dealernet estiver configurado para isso.
    if (acao === 'assinatura_dealernet') {
      let ass
      try {
        ass = $app.findRecordById('assinaturas', String(body.assinatura_id || ''))
      } catch (_) {
        return e.json(200, { success: false, mensagem: 'Assinatura não encontrada.' })
      }
      if (ass.getString('empresa_id') !== empresaId) {
        return e.json(200, { success: false, mensagem: 'Assinatura de outra empresa.' })
      }
      if (ass.getString('status') !== 'assinado') {
        return e.json(200, { success: false, mensagem: 'O documento ainda não foi assinado.' })
      }
      const ehOS = ass.getString('tipo') === 'os'
      const chave = inteiro(ass.getString('referencia'))
      const imagem = ass.getString('assinatura_imagem')
      const base64 = imagem.indexOf(',') > 0 ? imagem.slice(imagem.indexOf(',') + 1) : ''
      const resultado = { assinatura: null, documento: null }

      // ---- 1) assinatura pelo webservice
      if (body.etapa !== 'documento') {
        const r = { success: false, mensagem: '' }
        const lido = lerSdtOficina(chave, ehOS ? 'OS' : 'ORC')
        if (lido.erro || !lido.xml) {
          r.mensagem = lido.erro || 'Resposta do Dealernet sem o documento completo.'
        } else if (!base64) {
          r.mensagem = 'Assinatura sem imagem.'
        } else {
          const item =
            '<AssinaturaItem><AssinaturaTipo>OSA</AssinaturaTipo>' +
            '<Assinatura_Image>' +
            base64 +
            '</Assinatura_Image><Assinatura_ImageURL></Assinatura_ImageURL>' +
            '<Assinatura_Codigo>0</Assinatura_Codigo><Assinatura_ImageGUID></Assinatura_ImageGUID>' +
            '</AssinaturaItem>'
          let xml = lido.xml
          const ini = xml.indexOf('<Assinatura>')
          const fim = xml.indexOf('</Assinatura>')
          if (ini >= 0 && fim > ini) {
            // Mantém as demais assinaturas (ex.: entrega, OSE) e troca a de abertura.
            let bloco = xml.slice(ini + '<Assinatura>'.length, fim)
            let p = bloco.indexOf('<AssinaturaItem>')
            let mantidos = ''
            while (p >= 0) {
              const q = bloco.indexOf('</AssinaturaItem>', p)
              const it = bloco.slice(p, q + '</AssinaturaItem>'.length)
              if (it.indexOf('<AssinaturaTipo>OSA</AssinaturaTipo>') < 0) mantidos += it
              p = bloco.indexOf('<AssinaturaItem>', q)
            }
            xml = xml.slice(0, ini) + '<Assinatura>' + mantidos + item + xml.slice(fim)
          } else if (xml.indexOf('<Assinatura />') >= 0) {
            xml = xml.replace('<Assinatura />', '<Assinatura>' + item + '</Assinatura>')
          } else {
            const s = xml.indexOf('<Servicos')
            xml =
              s >= 0 ? xml.slice(0, s) + '<Assinatura>' + item + '</Assinatura>' + xml.slice(s) : ''
          }
          if (!xml) {
            r.mensagem = 'Não foi possível montar o documento com a assinatura.'
          } else {
            const fimSenha = xml.indexOf('</Senha>')
            const resto = fimSenha >= 0 ? xml.slice(fimSenha + '</Senha>'.length) : xml
            const res = wf.chamar(
              cfg,
              ehOS ? 'ORDEMSERVICO' : 'ORCAMENTO',
              '<deal:Sdt_oficina xmlns="DealerNet">' +
                wf.credenciais(cfg) +
                resto +
                '</deal:Sdt_oficina>',
            )
            const ret = res.ok ? wf.retorno(res.raiz) : { status: '', mensagem: res.erro, chave: 0 }
            if (!res.ok || ret.status !== '1') {
              r.mensagem =
                'O Dealernet não gravou a assinatura: ' + (ret.mensagem || 'sem resposta.')
            } else {
              // Conferência: mesmos itens e assinatura de abertura presente.
              const relido = lerSdtOficina(chave, ehOS ? 'OS' : 'ORC')
              const contar = (l) => (l.servicos || []).reduce((n, x) => n + 1 + x.pecas.length, 0)
              // Identificador da assinatura de abertura: tem de existir e ser outro que o de antes.
              const guidOSA = (x) => {
                const m =
                  /<AssinaturaTipo>OSA<\/AssinaturaTipo>(?:(?!<\/AssinaturaItem>)[\s\S])*?<Assinatura_ImageGUID>([0-9a-f-]{36})</i.exec(
                    x || '',
                  )
                return m && !/^0{8}-0{4}/.test(m[1]) ? m[1] : ''
              }
              const temOSA =
                !relido.erro && !!guidOSA(relido.xml) && guidOSA(relido.xml) !== guidOSA(lido.xml)
              r.success = !relido.erro && temOSA
              r.mensagem = relido.erro
                ? 'Assinatura enviada, mas a releitura falhou: ' + relido.erro
                : !temOSA
                  ? 'O Dealernet respondeu ok, mas a assinatura não aparece no documento.'
                  : 'Assinatura do cliente gravada na ' +
                    (ehOS ? 'O.S. ' : 'orçamento ') +
                    chave +
                    ' no Dealernet.'
              if (!relido.erro && contar(relido) !== contar(lido)) {
                r.mensagem +=
                  ' Atenção: o documento tinha ' +
                  contar(lido) +
                  ' itens e ficou com ' +
                  contar(relido) +
                  '. Confira no Dealernet.'
              }
            }
          }
        }
        ass.set('dealernet_assinatura_msg', r.mensagem.slice(0, 1000))
        if (r.success) ass.set('dealernet_assinatura_em', new Date().toISOString())
        resultado.assinatura = r
      }

      // ---- 2) PDF nos documentos digitalizados
      if (body.etapa !== 'assinatura') {
        const r = { success: false, mensagem: '', codigo: '' }
        const visao = ($os.getenv('VISAO_URL') || 'http://visao:8000').replace(/\/+$/, '')
        let loja = ''
        try {
          loja = $app.findRecordById('empresas', empresaId).getString('nome')
        } catch (_) {}
        let itens = []
        let decisoes = []
        try {
          itens = JSON.parse(ass.getString('itens') || '[]') || []
          decisoes = JSON.parse(ass.getString('decisoes') || '[]') || []
        } catch (_) {}
        try {
          const pdf = $http.send({
            url: visao + '/documentos/pdf',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              documento_html: ass.getString('documento_html'),
              assinatura: {
                tipo: ass.getString('tipo'),
                referencia: ass.getString('referencia'),
                loja: loja,
                signatario_nome: ass.getString('signatario_nome'),
                signatario_documento: ass.getString('signatario_documento'),
                assinado_em: ass.getString('assinado_em'),
                ip: ass.getString('ip'),
                navegador: ass.getString('navegador'),
                modo: ass.getString('modo') || 'remoto',
                documento_hash: ass.getString('documento_hash'),
                aceite_texto: ass.getString('aceite_texto'),
                assinatura_imagem: imagem,
                decisoes: decisoes,
                itens: itens,
              },
            }),
            timeout: 60,
          })
          if (pdf.statusCode !== 200 || !pdf.json || !pdf.json.pdf) {
            r.mensagem = 'Não foi possível gerar o PDF assinado (HTTP ' + pdf.statusCode + ').'
          } else {
            const grava = $http.send({
              url: visao + '/documentos/dealernet',
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                tipo: ass.getString('tipo'),
                chave: chave,
                nome_arquivo: (ehOS ? 'OS_' : 'ORC_') + chave + '_assinado_' + ass.id + '.pdf',
                pdf: pdf.json.pdf,
              }),
              timeout: 90,
            })
            const d = grava.json || {}
            r.success = grava.statusCode === 200 && !!d.codigo
            r.codigo = r.success ? String(d.codigo) : ''
            r.mensagem = r.success
              ? 'PDF assinado gravado nos documentos digitalizados do Dealernet (código ' +
                d.codigo +
                ').'
              : d.detail || 'Falha ao gravar o PDF (HTTP ' + grava.statusCode + ').'
          }
        } catch (err) {
          r.mensagem = 'Serviço de documentos indisponível: ' + err
        }
        ass.set('dealernet_documento_msg', r.mensagem.slice(0, 1000))
        if (r.success) {
          ass.set('dealernet_documento_codigo', r.codigo)
          ass.set('dealernet_documento_em', new Date().toISOString())
        }
        resultado.documento = r
      }

      $app.save(ass)
      try {
        const log = new Record($app.findCollectionByNameOrId('integracoes_logs'))
        log.set('empresa_id', empresaId)
        log.set('direcao', 'envio')
        log.set('entidade', 'assinatura')
        log.set('registro_id', (ehOS ? 'OS ' : 'ORC ') + chave)
        const ok =
          (!resultado.assinatura || resultado.assinatura.success) &&
          (!resultado.documento || resultado.documento.success)
        log.set('status', ok ? 'sucesso' : 'erro')
        log.set(
          'mensagem',
          [
            resultado.assinatura && resultado.assinatura.mensagem,
            resultado.documento && resultado.documento.mensagem,
          ]
            .filter((x) => x)
            .join(' | ')
            .slice(0, 1000),
        )
        log.set('payload_enviado', {
          assinatura: ass.id,
          tipo: ass.getString('tipo'),
          chave: chave,
          etapa: body.etapa || 'ambas',
        })
        $app.save(log)
      } catch (_) {}
      return e.json(200, Object.assign({ success: true }, resultado))
    }

    if (acao === 'orcamento_itens' || acao === 'orcamento_autorizar') {
      let agRec = null
      try {
        agRec = $app.findFirstRecordByFilter(
          'agendamentos',
          'empresa_id = {:empresa} && codigo_externo = {:codigo}',
          { empresa: empresaId, codigo: String(inteiro(body.agendamento_codigo)) },
        )
      } catch (_) {}
      const orcamento =
        inteiro(body.orcamento_codigo) ||
        (agRec ? inteiro(agRec.getString('orcamento_dealernet')) : 0)
      if (!orcamento) {
        return e.json(200, { success: false, mensagem: 'Este agendamento não tem orçamento.' })
      }

      let r
      if (acao === 'orcamento_autorizar') {
        const decisoes = {}
        for (const d of body.decisoes || []) {
          if (!inteiro(d.chave)) continue
          decisoes[(d.tipo === 'P' ? 'P:' : 'S:') + inteiro(d.chave)] = d.autorizado ? 'AUT' : 'CAN'
        }
        r = gravarAutorizacao(orcamento, decisoes)
        try {
          const log = new Record($app.findCollectionByNameOrId('integracoes_logs'))
          log.set('empresa_id', empresaId)
          log.set('direcao', 'envio')
          log.set('entidade', 'orcamento')
          log.set('registro_id', String(orcamento))
          log.set('status', r.erro ? 'erro' : 'sucesso')
          log.set(
            'mensagem',
            r.erro
              ? r.erro
              : 'Autorização do cliente gravada no orçamento ' +
                  orcamento +
                  (r.aviso ? '. ' + r.aviso : '.'),
          )
          log.set('payload_enviado', { operacao: 'ORCAMENTO (autorização)', decisoes: decisoes })
          $app.save(log)
        } catch (_) {}
      } else {
        r = lerSdtOficina(orcamento, 'ORC')
      }
      if (r.erro) return e.json(200, { success: false, mensagem: r.erro })
      const contagem = contarAutorizacao(r.servicos)
      return e.json(200, {
        success: true,
        orcamento_codigo: orcamento,
        servicos: r.servicos,
        cabecalho: r.cabecalho || null,
        contagem: contagem,
        aviso: r.aviso || '',
        mensagem:
          acao === 'orcamento_autorizar'
            ? r.alterados
              ? 'Autorização do cliente gravada no orçamento ' + orcamento + '.'
              : 'Nada a alterar no orçamento ' + orcamento + '.'
            : '',
      })
    }

    if (acao === 'abrir_os') {
      const servicosIn = body.servicos || []
      if (!inteiro(body.cliente_codigo)) {
        return e.json(200, {
          success: false,
          mensagem: 'Agendamento sem cliente cadastrado no Dealernet (apenas prospect).',
        })
      }
      // Uma O.S. por agendamento, e só depois do checklist de entrada.
      const codigoAgendamento = String(inteiro(body.agendamento_codigo) || '')
      if (!codigoAgendamento) {
        return e.json(200, {
          success: false,
          mensagem: 'O.S. só pode ser aberta a partir de um agendamento.',
        })
      }
      let agLocal = null
      try {
        agLocal = $app.findFirstRecordByFilter(
          'agendamentos',
          'empresa_id = {:empresa} && codigo_externo = {:codigo}',
          { empresa: empresaId, codigo: codigoAgendamento },
        )
      } catch (_) {}
      if (!agLocal) {
        return e.json(200, {
          success: false,
          mensagem: 'Agendamento não encontrado no sistema. Atualize a agenda e tente de novo.',
        })
      }
      const checklist = situacaoChecklist(agLocal.id)
      if (!checklist.ok) {
        return e.json(200, {
          success: false,
          mensagem:
            checklist.osId === ''
              ? 'Faça o checklist de entrada do veículo antes de abrir a O.S.'
              : checklist.mensagem,
        })
      }

      // KM da abertura: o da tela (correção pedida ao usuário) ou o do checklist de entrada.
      // O do agendamento do Dealernet costuma vir zerado, e o Dealernet recusa KM 0.
      const km = inteiro(body.km) || kmDoChecklist(checklist.osId)
      if (!km) {
        return e.json(200, {
          success: false,
          corrigir: 'km',
          km: 0,
          mensagem: 'Informe o KM atual do veículo para abrir a O.S.',
        })
      }
      body.km = km

      if (recuperarOsDoLog(agLocal)) {
        return e.json(200, {
          success: false,
          ja_aberta: true,
          mensagem:
            'Este agendamento já gerou a O.S. ' +
            agLocal.getString('os_dealernet') +
            ' no Dealernet.',
        })
      }

      // Com orçamento, a O.S. é a conversão dele e leva só o que o cliente autorizou;
      // sem orçamento, é aberta com os itens da tela.
      const orcamentoAg = inteiro(agLocal.getString('orcamento_dealernet'))
      let autorizados = 0
      let servicosDoOrcamento = null
      let corpo = ''
      if (orcamentoAg) {
        const orc = lerSdtOficina(orcamentoAg, 'ORC')
        if (orc.erro) return e.json(200, { success: false, mensagem: orc.erro })
        const c = contarAutorizacao(orc.servicos)
        if (c.PEN > 0) {
          return e.json(200, {
            success: false,
            mensagem:
              'O orçamento ' +
              orcamentoAg +
              ' tem ' +
              c.PEN +
              ' item(ns) sem resposta do cliente. Registre o que foi autorizado antes de abrir a O.S.',
          })
        }
        if (!c.AUT) {
          return e.json(200, {
            success: false,
            mensagem: 'Nenhum item do orçamento ' + orcamentoAg + ' foi autorizado pelo cliente.',
          })
        }
        autorizados = c.AUT
        servicosDoOrcamento = orc.servicos
      } else {
        // Com orçamento, a O.S. herda o Tipo de O.S. escolhido nele; sem, vale o da tela.
        if (!tipoOs) {
          return e.json(200, {
            success: false,
            mensagem: 'Informe o Tipo de O.S. para abrir a ordem.',
          })
        }
        if (servicosIn.length === 0) {
          return e.json(200, { success: false, mensagem: 'Selecione ao menos um serviço (TMO).' })
        }
        const montado = montarSdtOficina(servicosIn, {})
        if (montado.erro) return e.json(200, { success: false, mensagem: montado.erro })
        corpo = montado.corpo
      }
      const agendamentoCodigo = inteiro(body.agendamento_codigo)

      // Reserva atômica: só um pedido por agendamento passa daqui. Uma reserva com mais de
      // 3 minutos é de uma tentativa que caiu no meio e pode ser retomada.
      let bloqueio = ''
      try {
        $app.runInTransaction((txApp) => {
          const ag = txApp.findRecordById('agendamentos', agLocal.id)
          if (ag.getString('os_dealernet')) {
            bloqueio =
              'Este agendamento já gerou a O.S. ' + ag.getString('os_dealernet') + ' no Dealernet.'
            return
          }
          const reserva = ag.getDateTime('os_reserva_em')
          if (!reserva.isZero() && Date.now() - reserva.unix() * 1000 < 3 * 60 * 1000) {
            bloqueio = 'A O.S. deste agendamento já está sendo aberta. Aguarde alguns segundos.'
            return
          }
          ag.set('os_reserva_em', new Date().toISOString())
          txApp.save(ag)
        })
      } catch (err) {
        return e.json(200, {
          success: false,
          mensagem: 'Não foi possível reservar o agendamento: ' + err,
        })
      }
      if (bloqueio)
        return e.json(200, {
          success: false,
          mensagem: bloqueio,
          ja_aberta: true,
        })

      const liberarReserva = (numeroOs) => {
        try {
          const ag = $app.findRecordById('agendamentos', agLocal.id)
          ag.set('os_reserva_em', '')
          if (numeroOs) {
            ag.set('os_dealernet', String(numeroOs))
            ag.set('os_aberta_em', new Date().toISOString())
            ag.set('status', 'atendido')
          }
          $app.save(ag)
          if (numeroOs && checklist.osId) {
            const osLocal = $app.findRecordById('ordens_servico', checklist.osId)
            osLocal.set('os_dealernet', String(numeroOs))
            // O número que o consultor conhece (os_dealernet é a chave interna do ERP).
            try {
              const fsx = require(`${__hooks}/lib/fastservice.js`)
              const lida = fsx.consultarOS(cfg, fsx.documentoDaLoja(cfg).documento, {
                chave: inteiro(numeroOs),
              })
              if (lida.ok && lida.lista[0] && lida.lista[0].numero)
                osLocal.set('os_numero', lida.lista[0].numero)
            } catch (_) {}
            $app.save(osLocal)
            if (servicosDoOrcamento) registrarVenda(checklist.osId, servicosDoOrcamento)
            // O KM aceito pelo Dealernet na abertura vale para os próximos orçamentos.
            try {
              const v = $app.findRecordById('veiculos', osLocal.getString('veiculo_id'))
              if (inteiro(body.km) > v.getInt('quilometragem')) {
                v.set('quilometragem', inteiro(body.km))
                $app.save(v)
              }
            } catch (_) {}
          }
        } catch (err) {
          console.log('[dealernet] falha ao gravar vínculo agendamento/O.S.: ' + err)
        }
      }

      let ret
      let avisoConversao = ''
      try {
        if (orcamentoAg) {
          const conv = converterOrcamento(orcamentoAg, autorizados, body.km)
          ret = conv.ret
          avisoConversao = conv.aviso
        } else {
          const res = wf.chamar(cfg, 'ORDEMSERVICO', corpo)
          ret = res.ok ? wf.retorno(res.raiz) : { status: '', mensagem: res.erro, chave: 0 }
        }
      } catch (err) {
        liberarReserva(0)
        throw err
      }
      const sucesso = ret.status === '1' && ret.chave > 0
      const origem = orcamentoAg ? ' (orçamento ' + orcamentoAg + ' convertido)' : ''
      // Grava que a O.S. veio deste agendamento (ou libera para nova tentativa, se falhou).
      liberarReserva(sucesso ? ret.chave : 0)
      if (sucesso && orcamentoAg) {
        atualizarOrcamentoDo(agLocal.id, orcamentoAg, {
          os: String(ret.chave),
          convertido_em: new Date().toISOString(),
        })
      }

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
            ? 'O.S. ' + ret.chave + ' aberta no Dealernet Workflow' + origem + '.'
            : 'Falha ao abrir O.S.' +
                origem +
                ': ' +
                (ret.mensagem || 'Dealernet não devolveu o número da O.S.'),
        )
        log.set('payload_enviado', {
          operacao: orcamentoAg ? 'OFICINAORCAMENTOCONFIRMA' : 'ORDEMSERVICO',
          agendamento: agendamentoCodigo,
          orcamento: orcamentoAg || undefined,
          autorizados: orcamentoAg ? autorizados : undefined,
          cliente: inteiro(body.cliente_codigo),
          veiculo: inteiro(body.veiculo_codigo),
          placa: body.placa || '',
          km: km,
          tipo_os: orcamentoAg
            ? inteiro(
                (orcamentosDo(agLocal).find((o) => inteiro(o.codigo) === orcamentoAg) || {})
                  .tipo_os,
              ) || undefined
            : tipoOs,
          servicos: servicosIn,
        })
        log.set('payload_recebido', ret)
        $app.save(log)
      } catch (_) {}

      // Com a O.S. aberta, a vistoria (respostas do walkaround) vai junto para o Dealernet.
      // Falha aqui não desfaz a O.S.: o resultado volta para a tela, que permite reenviar.
      const vistoria = sucesso
        ? enviarVistoria(agLocal, ret.chave, body.veiculo_codigo, body.placa)
        : null

      const corrigirKm = !sucesso && erroDeKm(ret.mensagem)
      return e.json(200, {
        success: sucesso,
        os_codigo: ret.chave,
        vistoria: vistoria,
        aviso: avisoConversao,
        corrigir: corrigirKm ? 'km' : undefined,
        km: km,
        mensagem: sucesso
          ? 'O.S. ' +
            ret.chave +
            ' aberta no Dealernet Workflow' +
            origem +
            '.' +
            (ret.mensagem ? ' ' + ret.mensagem : '')
          : corrigirKm
            ? // Milhar com ponto (o toLocaleString do JSVM não aceita 'pt-BR').
              'O Dealernet não aceitou o KM ' +
              String(km).replace(/\B(?=(\d{3})+(?!\d))/g, '.') +
              ' para este veículo. Confira o KM no painel (não pode ser menor que o último registrado) e o cadastro do veículo no Dealernet. Resposta do Dealernet: ' +
              (ret.mensagem || '').replace(/^ERRO:\s*/i, '')
            : ret.mensagem || 'Dealernet não devolveu o número da O.S.',
      })
    }

    // ------------------------------------------------------------------ orcamento
    // Orçamento no Dealernet (operação ORCAMENTO, mesma estrutura da O.S.) com os serviços,
    // peças e kits escolhidos. O Dealernet precifica e guarda o orçamento com o modelo dele;
    // o envio ao cliente sai pelo sistema (veja "envio do orçamento").
    const lerAgendamentoLocal = (codigo) => {
      try {
        return $app.findFirstRecordByFilter(
          'agendamentos',
          'empresa_id = {:empresa} && codigo_externo = {:codigo}',
          { empresa: empresaId, codigo: String(inteiro(codigo)) },
        )
      } catch (_) {
        return null
      }
    }

    const logOrcamento = (sucesso, registro, mensagem, enviado, recebido) => {
      try {
        const log = new Record($app.findCollectionByNameOrId('integracoes_logs'))
        log.set('empresa_id', empresaId)
        log.set('direcao', 'envio')
        log.set('entidade', 'orcamento')
        log.set('registro_id', registro)
        log.set('status', sucesso ? 'sucesso' : 'erro')
        log.set('mensagem', String(mensagem || '').slice(0, 1000))
        log.set('payload_enviado', enviado)
        log.set('payload_recebido', recebido)
        $app.save(log)
      } catch (_) {}
    }

    // ------------------------------------------------------------------ envio do orçamento
    // Canais: e-mail, SMS e WhatsApp, todos pelo próprio sistema (o Dealernet não envia nada
    // ao cliente): SMTP do PocketBase (e-mail), provedor de SMS (SMS_API_URL/SMS_API_TOKEN) e
    // API oficial do WhatsApp (WHATSAPP_API_TOKEN/WHATSAPP_PHONE_NUMBER_ID). Sem API de
    // WhatsApp, devolve o link wa.me com a mensagem pronta para o consultor enviar. Os dados
    // (itens, total e validade) vêm do orçamento gravado no Dealernet.

    /** Totais e dados do orçamento gravado no Dealernet, para montar as mensagens. */
    const resumoOrcamento = (orcamentoCodigo) => {
      const lido = lerSdtOficina(orcamentoCodigo, 'ORC')
      if (lido.erro) return { erro: lido.erro }
      let total = 0
      const itens = []
      for (const sv of lido.servicos) {
        if (sv.status !== 'CAN') {
          // Serviço: preço da hora × horas do TMO.
          total += sv.valor * (sv.tempo > 0 ? sv.tempo : 1) * (sv.quantidade || 1) - (sv.desconto || 0)
          itens.push(sv.descricao || sv.referencia)
        }
        for (const p of sv.pecas) {
          if (p.status !== 'CAN') total += p.valor * (p.quantidade || 1) - (p.desconto || 0)
        }
      }
      return { cab: lido.cabecalho, total: Math.round(total * 100) / 100, itens: itens }
    }

    const reais = (v) =>
      'R$ ' +
      Number(v || 0)
        .toFixed(2)
        .replace('.', ',')
        .replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    const dataBr = (iso) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '')
      return m && m[1] !== '0001' ? m[3] + '/' + m[2] + '/' + m[1] : ''
    }
    const nomeLoja = () => {
      try {
        return $app.findRecordById('empresas', empresaId).getString('nome')
      } catch (_) {
        return ''
      }
    }
    const telefoneLoja = () => {
      try {
        return $app.findRecordById('empresas', empresaId).getString('telefone_whatsapp')
      } catch (_) {
        return ''
      }
    }
    /** Só dígitos, com DDI 55 (celular brasileiro). */
    const telefoneE164 = (fone) => require(`${__hooks}/lib/telefone.js`).whatsapp(fone)

    const registrarEnvio = (agLocal, orcamentoCodigo, canal, resultado, enviado, recebido) => {
      if (agLocal) {
        const dados = { mensagem: resultado.mensagem.slice(0, 500) }
        if (resultado.success) {
          dados[canal === 'email' ? 'enviado_em' : canal + '_em'] = new Date().toISOString()
        }
        atualizarOrcamentoDo(agLocal.id, orcamentoCodigo, dados)
      }
      logOrcamento(
        resultado.success,
        String(orcamentoCodigo),
        resultado.mensagem,
        enviado,
        recebido,
      )
    }

    /** E-mail pelo SMTP da empresa: o HTML da prévia (web) ou um resumo do orçamento. */
    const enviarOrcamentoPorEmail = (orcamentoCodigo, email, agLocal, html) => {
      const resultado = { success: false, mensagem: '', via: '' }
      if (!email || email.indexOf('@') < 0) {
        resultado.mensagem = 'Cliente sem e-mail no cadastro do Dealernet.'
        return resultado
      }
      let corpo = html ? String(html) : ''
      if (!corpo) {
        const r = resumoOrcamento(orcamentoCodigo)
        if (r.erro) {
          resultado.mensagem = r.erro
          return resultado
        }
        corpo = htmlDoOrcamento(orcamentoCodigo, r)
      }
      const loja = nomeLoja()
      const env = require(`${__hooks}/lib/canais.js`).enviarEmail(empresaId, {
        para: email,
        assunto: 'Orçamento ' + orcamentoCodigo + (loja ? ' — ' + loja : ''),
        html: corpo,
        nomeLoja: loja,
      })
      resultado.success = env.ok
      resultado.via = env.origem
      resultado.mensagem = env.ok
        ? 'Orçamento ' + orcamentoCodigo + ' enviado para ' + email + '.'
        : env.erro
      registrarEnvio(
        agLocal,
        orcamentoCodigo,
        'email',
        resultado,
        {
          operacao: 'EMAIL',
          via: resultado.via,
          orcamento: inteiro(orcamentoCodigo),
          email: email,
        },
        {},
      )
      return resultado
    }

    /** SMS pelo provedor da empresa (ou o do servidor, SMS_API_URL/SMS_API_TOKEN). */
    const enviarOrcamentoPorSms = (orcamentoCodigo, telefone, agLocal) => {
      const resultado = { success: false, mensagem: '', via: '' }
      const fone = telefoneE164(telefone)
      if (fone.length < 12) {
        resultado.mensagem = 'Informe o celular do cliente com DDD.'
        return resultado
      }
      const r = resumoOrcamento(orcamentoCodigo)
      const texto = r.erro
        ? 'Seu orçamento ' + orcamentoCodigo + ' está pronto. ' + nomeLoja()
        : (nomeLoja() ? nomeLoja() + ': ' : '') +
          'orçamento ' +
          orcamentoCodigo +
          ' p/ ' +
          (r.cab.placa || 'seu veículo') +
          ', total ' +
          reais(r.total) +
          ', válido até ' +
          dataBr(r.cab.validade) +
          '.' +
          (telefoneLoja() ? ' Dúvidas: ' + telefoneLoja() : '')
      const env = require(`${__hooks}/lib/canais.js`).enviarSms(empresaId, fone, texto)
      resultado.success = env.ok
      resultado.via = env.origem
      resultado.mensagem = env.ok ? 'SMS do orçamento ' + orcamentoCodigo + ' enviado.' : env.erro
      registrarEnvio(
        agLocal,
        orcamentoCodigo,
        'sms',
        resultado,
        {
          operacao: 'SMS',
          via: resultado.via,
          orcamento: inteiro(orcamentoCodigo),
          telefone: fone,
        },
        {},
      )
      return resultado
    }

    /** HTML simples do orçamento, para o e-mail enviado pelo app (o web manda a prévia). */
    const htmlDoOrcamento = (orcamentoCodigo, r) => {
      const esc = (t) =>
        String(t || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
      const loja = nomeLoja()
      return (
        '<div style="font-family:Arial,sans-serif;font-size:15px;color:#0f172a">' +
        '<p>Olá, ' +
        esc((r.cab.cliente_nome || '').split(' ')[0]) +
        '!</p><p>Seu orçamento <b>' +
        esc(orcamentoCodigo) +
        '</b>' +
        (loja ? ' na <b>' + esc(loja) + '</b>' : '') +
        ' para o veículo <b>' +
        esc([r.cab.modelo, r.cab.placa].filter((x) => x).join(' – ')) +
        '</b> está pronto.</p><ul>' +
        r.itens.map((i) => '<li>' + esc(i) + '</li>').join('') +
        '</ul><p><b>Total:</b> ' +
        esc(reais(r.total)) +
        '<br>Válido até ' +
        esc(dataBr(r.cab.validade)) +
        '</p>' +
        (telefoneLoja() ? '<p>Dúvidas: ' + esc(telefoneLoja()) + '</p>' : '') +
        '</div>'
      )
    }

    /** WhatsApp: API oficial (Meta) se configurada; senão, link wa.me com a mensagem pronta. */
    const enviarOrcamentoPorWhatsapp = (orcamentoCodigo, telefone, agLocal) => {
      const resultado = { success: false, mensagem: '', via: '', link: '' }
      const fone = telefoneE164(telefone)
      if (fone.length < 12) {
        resultado.mensagem = 'Informe o celular do cliente com DDD.'
        return resultado
      }
      const r = resumoOrcamento(orcamentoCodigo)
      if (r.erro) {
        resultado.mensagem = r.erro
        return resultado
      }
      const loja = nomeLoja()
      const texto =
        'Olá, ' +
        (r.cab.cliente_nome || '').split(' ')[0] +
        '!\n\n' +
        'Seu orçamento *' +
        orcamentoCodigo +
        '*' +
        (loja ? ' na *' + loja + '*' : '') +
        ' para o veículo *' +
        [r.cab.modelo, r.cab.placa].filter((x) => x).join(' – ') +
        '* está pronto.\n\n' +
        r.itens
          .slice(0, 12)
          .map((i) => '• ' + i)
          .join('\n') +
        (r.itens.length > 12 ? '\n• e mais ' + (r.itens.length - 12) + ' item(ns)' : '') +
        '\n\n💰 *Total:* ' +
        reais(r.total) +
        '\n📅 Válido até ' +
        dataBr(r.cab.validade) +
        '\n\nResponda esta mensagem para autorizar ou tirar dúvidas.'

      const canais = require(`${__hooks}/lib/canais.js`)
      const cred = canais.whatsapp(empresaId)
      resultado.link = 'https://wa.me/' + fone + '?text=' + encodeURIComponent(texto)
      if (cred) {
        const env = canais.enviarWhatsapp(cred, fone, texto, false)
        resultado.success = env.ok
        resultado.via = 'api'
        resultado.mensagem = env.ok
          ? 'WhatsApp do orçamento ' + orcamentoCodigo + ' enviado.'
          : env.erro + '. Use o link para enviar.'
      } else {
        // Sem API: o consultor envia pelo WhatsApp dele, com a mensagem já escrita.
        resultado.success = true
        resultado.via = 'link'
        resultado.mensagem = 'Mensagem pronta: confirme o envio no WhatsApp que foi aberto.'
      }
      registrarEnvio(
        agLocal,
        orcamentoCodigo,
        'whatsapp',
        resultado,
        {
          operacao: 'WHATSAPP',
          via: resultado.via,
          orcamento: inteiro(orcamentoCodigo),
          telefone: fone,
        },
        {},
      )
      return resultado
    }

    const emailDoCliente = (clienteCodigo, informado) => {
      const e1 = String(informado || '').trim()
      if (e1) return e1
      const c = lerCliente(inteiro(clienteCodigo))
      return c && c.cliente ? c.cliente.email : ''
    }

    if (acao === 'orcamento') {
      const servicosIn = body.servicos || []
      if (!tipoOs) {
        return e.json(200, { success: false, mensagem: 'Informe o Tipo de O.S. do orçamento.' })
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
      // Campos que o Dealernet exige no orçamento (todos os orçamentos dele têm): veículo
      // cadastrado, KM e prazo de entrega. Conferidos aqui para a mensagem ser clara.
      if (!inteiro(body.veiculo_codigo)) {
        return e.json(200, {
          success: false,
          mensagem:
            'Veículo sem cadastro no Dealernet para este cliente: cadastre o veículo no Dealernet e atualize a agenda.',
        })
      }
      const prazoEntrega = inteiro(body.prazo_entrega_dias)
      if (prazoEntrega < 1) {
        return e.json(200, { success: false, mensagem: 'Informe o prazo de entrega (dias).' })
      }

      const agLocal = lerAgendamentoLocal(body.agendamento_codigo)
      if (!agLocal) {
        return e.json(200, {
          success: false,
          mensagem: 'Agendamento não encontrado no sistema. Atualize a agenda e tente de novo.',
        })
      }
      const ckOrc = situacaoChecklist(agLocal.id)
      if (!ckOrc.ok) {
        return e.json(200, {
          success: false,
          mensagem: ckOrc.osId
            ? ckOrc.mensagem
            : 'Faça o checklist de entrada do veículo antes de gerar o orçamento.',
        })
      }
      // KM da tela ou, sem ele, o do checklist (que guarda também o KM da abertura da O.S.).
      if (!inteiro(body.km)) body.km = kmDoChecklist(ckOrc.osId)
      if (!inteiro(body.km)) {
        return e.json(200, { success: false, mensagem: 'Informe o KM atual do veículo.' })
      }
      // O primeiro orçamento do atendimento é o principal (vira a O.S.); os seguintes são
      // complementares e, com a O.S. aberta, ficam ligados a ela.
      const anteriores = orcamentosDo(agLocal)
      // App offline: o mesmo pedido reenviado (conexão caiu no meio) devolve o orçamento já
      // gerado, em vez de criar outro no Dealernet.
      const idLocal = String(body.id_local || '').trim()
      const repetido = idLocal ? anteriores.find((o) => o.id_local === idLocal) : null
      if (repetido) {
        return e.json(200, {
          success: true,
          orcamento_codigo: inteiro(repetido.codigo),
          complementar: !!repetido.complementar,
          orcamentos: anteriores,
          repetido: true,
          mensagem: 'Orçamento ' + repetido.codigo + ' já tinha sido gerado.',
        })
      }
      // Complementar só quando já existe orçamento no atendimento. A O.S. pode ser aberta sem
      // orçamento (só o checklist é obrigatório): o primeiro orçamento feito depois dela continua
      // sendo o principal, mas fica ligado à O.S. e, autorizado, entra nela.
      const osAberta = recuperarOsDoLog(agLocal)
      const complementar = anteriores.length > 0
      // Orçamento complementar: cada serviço precisa de foto mostrando ao cliente por que o
      // item é necessário (evidências), além do motivo opcional.
      const evidencias = (body.evidencias || [])
        .map((ev) => ({
          referencia: String(ev.referencia || '').trim(),
          descricao: String(ev.descricao || '').slice(0, 200),
          motivo: String(ev.motivo || '').slice(0, 500),
          fotos: (ev.fotos || []).map((f) => String(f)).filter((f) => f.indexOf('pbfile:') === 0),
        }))
        .filter((ev) => ev.referencia)
      if (complementar) {
        const semFoto = servicosIn
          .map((sv) => String(sv.referencia || '').trim())
          .filter((ref) => !evidencias.some((ev) => ev.referencia === ref && ev.fotos.length > 0))
        if (semFoto.length) {
          return e.json(200, {
            success: false,
            mensagem:
              'Orçamento complementar: anexe ao menos uma foto de cada item para mostrar ao cliente (falta: ' +
              semFoto.join(', ') +
              ').',
          })
        }
      }
      const email = emailDoCliente(body.cliente_codigo, body.email)
      const dias = Math.max(1, Math.min(60, inteiro(body.validade_dias) || 7))
      // Horário de Brasília, como na abertura da O.S.
      const validade = new Date(Date.now() - 3 * 60 * 60 * 1000 + dias * 86400000)
        .toISOString()
        .slice(0, 10)

      const montado = montarSdtOficina(servicosIn, {
        dataValidade: validade + 'T23:59:59',
        diasPrazoEntrega: prazoEntrega,
        clienteEmail: email || null,
        complementar: complementar,
        osCodigo: osAberta || null,
      })
      if (montado.erro) return e.json(200, { success: false, mensagem: montado.erro })

      const res = wf.chamar(cfg, 'ORCAMENTO', montado.corpo)
      const ret = res.ok ? wf.retorno(res.raiz) : { status: '', mensagem: res.erro, chave: 0 }
      const sucesso = res.ok && ret.status === '1' && ret.chave > 0
      const tipoOrc = complementar ? 'Orçamento complementar ' : 'Orçamento '
      const mensagem = sucesso
        ? tipoOrc +
          ret.chave +
          ' gerado no Dealernet (válido até ' +
          validade.split('-').reverse().join('/') +
          ').' +
          (ret.mensagem ? ' ' + ret.mensagem : '')
        : 'Falha ao gerar o orçamento: ' +
          (ret.mensagem || 'Dealernet não devolveu o número do orçamento.')

      let orcamentos = anteriores
      // O Dealernet pode gravar os itens do orçamento novo já como autorizados (AUT), conforme a
      // configuração da loja. A autorização é do cliente: os itens voltam a pendentes (PEN) e o
      // cliente responde Sim/Não no atendimento ou no link. Falhar aqui não desfaz o orçamento.
      let avisoAutorizacao = ''
      if (sucesso) {
        try {
          const lido = lerSdtOficina(ret.chave, 'ORC')
          const pendentes = {}
          ;(lido.servicos || []).forEach((sv) => {
            if (sv.status === 'AUT') pendentes['S:' + sv.chave] = 'PEN'
            ;(sv.pecas || []).forEach((pc) => {
              if (pc.status === 'AUT') pendentes['P:' + pc.chave] = 'PEN'
            })
          })
          if (Object.keys(pendentes).length) {
            const r = gravarAutorizacao(ret.chave, pendentes)
            if (r.erro) avisoAutorizacao = r.erro
          }
        } catch (err) {
          avisoAutorizacao = String(err)
        }
        if (avisoAutorizacao)
          console.log('[dealernet] orçamento ' + ret.chave + ' sem itens pendentes: ' + avisoAutorizacao)
      }
      if (sucesso) {
        if (!complementar) {
          try {
            const ag = $app.findRecordById('agendamentos', agLocal.id)
            ag.set('orcamento_dealernet', String(ret.chave))
            ag.set('orcamento_em', new Date().toISOString())
            $app.save(ag)
          } catch (err) {
            console.log('[dealernet] falha ao gravar o orçamento no agendamento: ' + err)
          }
        }
        orcamentos =
          atualizarOrcamentoDo(agLocal.id, ret.chave, {
            id_local: idLocal || undefined,
            complementar: complementar,
            // Quem fez o orçamento recebe o aviso quando o cliente aprovar.
            criado_por: e.auth ? e.auth.id : '',
            tipo_os: tipoOs,
            gerado_em: new Date().toISOString(),
            os_vinculada: osAberta || '',
            evidencias: complementar ? evidencias : [],
            mensagem: mensagem.slice(0, 500),
          }) || anteriores
      }
      logOrcamento(
        sucesso,
        sucesso ? String(ret.chave) : 'agendamento ' + inteiro(body.agendamento_codigo),
        mensagem,
        {
          operacao: 'ORCAMENTO',
          complementar: complementar,
          os: osAberta || undefined,
          agendamento: inteiro(body.agendamento_codigo),
          cliente: inteiro(body.cliente_codigo),
          placa: body.placa || '',
          tipo_os: tipoOs,
          validade: validade,
          servicos: servicosIn,
        },
        ret,
      )

      const envio =
        sucesso && body.enviar_email ? enviarOrcamentoPorEmail(ret.chave, email, agLocal) : null

      return e.json(200, {
        success: sucesso,
        orcamento_codigo: sucesso ? ret.chave : 0,
        complementar: complementar,
        orcamentos: orcamentos,
        validade: validade,
        email: email,
        envio: envio,
        aviso_autorizacao: avisoAutorizacao,
        mensagem: mensagem,
      })
    }

    // Envio do orçamento ao cliente: e-mail, SMS ou WhatsApp (canal).
    if (acao === 'enviar_orcamento') {
      const agLocal = lerAgendamentoLocal(body.agendamento_codigo)
      const orcamento =
        inteiro(body.orcamento_codigo) ||
        (agLocal ? inteiro(agLocal.getString('orcamento_dealernet')) : 0)
      if (!orcamento) {
        return e.json(200, { success: false, mensagem: 'Gere o orçamento antes de enviar.' })
      }
      const canal = body.canal || 'email'
      let r
      if (canal === 'sms' || canal === 'whatsapp') {
        // Confere o celular no cadastro atual do Dealernet antes de enviar.
        const tel = require(`${__hooks}/lib/telefone.js`)
        const t = telefoneDoCliente(body.cliente_codigo)
        if (t.erro) return e.json(200, { success: false, mensagem: t.erro })
        const informado = tel.whatsapp(body.telefone)
        if (!informado) {
          if (t.situacao !== 'ok' && !t.corrigido) {
            return e.json(200, Object.assign({ success: false, telefone_desatualizado: true }, t))
          }
          body.telefone = t.telefone
        } else {
          if (!tel.valido(informado)) {
            return e.json(200, {
              success: false,
              mensagem: 'Celular inválido: informe DDD e os 9 dígitos.',
            })
          }
          if (informado !== t.telefone)
            guardarTelefoneCorrigido(body.cliente_codigo, informado, t.telefone_dealernet)
          body.telefone = informado
        }
      }
      if (canal === 'sms') {
        r = enviarOrcamentoPorSms(orcamento, body.telefone, agLocal)
      } else if (canal === 'whatsapp') {
        r = enviarOrcamentoPorWhatsapp(orcamento, body.telefone, agLocal)
      } else {
        const email = emailDoCliente(body.cliente_codigo, body.email)
        r = enviarOrcamentoPorEmail(orcamento, email, agLocal, body.html)
      }
      return e.json(
        200,
        Object.assign({}, r, {
          orcamentos: agLocal ? orcamentosDo($app.findRecordById('agendamentos', agLocal.id)) : [],
        }),
      )
    }

    // Orçamento autorizado com a O.S. já aberta (complementar, ou o principal feito depois da
    // O.S.): os itens autorizados entram nela.
    if (acao === 'orcamento_incluir_os') {
      const agLocal = lerAgendamentoLocal(body.agendamento_codigo)
      const orcamento = inteiro(body.orcamento_codigo)
      if (!agLocal || !orcamento) {
        return e.json(200, { success: false, mensagem: 'Agendamento ou orçamento não informado.' })
      }
      const osAberta = recuperarOsDoLog(agLocal)
      if (!osAberta) {
        return e.json(200, {
          success: false,
          mensagem: 'Abra a O.S. do agendamento antes de incluir o orçamento nela.',
        })
      }
      const item = orcamentosDo(agLocal).filter((o) => String(o.codigo) === String(orcamento))[0]
      if (!item) {
        return e.json(200, {
          success: false,
          mensagem: 'O orçamento ' + orcamento + ' não é deste agendamento.',
        })
      }
      if (item.os) {
        return e.json(200, {
          success: false,
          mensagem: 'O orçamento ' + orcamento + ' já foi incluído na O.S. ' + item.os + '.',
        })
      }
      // Complementar só entra na O.S. com o cliente tendo assinado a autorização (link ou
      // presencial), como no restante do atendimento.
      let assinado = null
      try {
        assinado = $app.findFirstRecordByFilter(
          'assinaturas',
          "empresa_id = {:empresa} && tipo = 'orcamento' && referencia = {:ref} && status = 'assinado'",
          { empresa: empresaId, ref: String(orcamento) },
        )
      } catch (_) {}
      if (!assinado) {
        return e.json(200, {
          success: false,
          mensagem:
            'O cliente ainda não assinou o orçamento ' +
            orcamento +
            '. Peça a assinatura (link ou presencial) na prévia do orçamento.',
        })
      }
      const orc = lerSdtOficina(orcamento, 'ORC')
      if (orc.erro) return e.json(200, { success: false, mensagem: orc.erro })
      const c = contarAutorizacao(orc.servicos)
      if (c.PEN > 0) {
        return e.json(200, {
          success: false,
          mensagem:
            'O orçamento ' + orcamento + ' tem ' + c.PEN + ' item(ns) sem resposta do cliente.',
        })
      }
      if (!c.AUT) {
        return e.json(200, {
          success: false,
          mensagem: 'Nenhum item do orçamento ' + orcamento + ' foi autorizado pelo cliente.',
        })
      }

      const conv = converterOrcamento(orcamento, c.AUT, body.km, osAberta)
      const sucesso = conv.ret.status === '1' && conv.ret.chave > 0
      const mensagem = sucesso
        ? (item.complementar ? 'Orçamento complementar ' : 'Orçamento ') +
          orcamento +
          ': ' +
          c.AUT +
          ' item(ns) autorizado(s) incluído(s) na O.S. ' +
          conv.ret.chave +
          '.'
        : 'O Dealernet não incluiu o orçamento ' +
          orcamento +
          ' na O.S. ' +
          osAberta +
          ': ' +
          (conv.ret.mensagem || 'sem resposta.')
      const orcamentos = sucesso
        ? atualizarOrcamentoDo(agLocal.id, orcamento, {
            os: String(conv.ret.chave),
            convertido_em: new Date().toISOString(),
          })
        : orcamentosDo(agLocal)
      logOrcamento(
        sucesso,
        String(orcamento),
        mensagem + (conv.aviso ? ' ' + conv.aviso : ''),
        {
          operacao: 'OFICINAORCAMENTOCONFIRMA',
          orcamento: orcamento,
          os: osAberta,
          autorizados: c.AUT,
        },
        conv.ret,
      )
      return e.json(200, {
        success: sucesso,
        os_codigo: sucesso ? conv.ret.chave : 0,
        aviso: conv.aviso,
        orcamentos: orcamentos || [],
        mensagem: mensagem,
      })
    }

    // ------------------------------------------------------------------ passante
    // Cliente sem agendamento (passante): o orçamento é feito na O.S. do Dealsys e, aprovado
    // pelo cliente, vai para o Dealernet. Antes, a consulta das O.S. abertas do veículo (pela
    // placa, conferindo o chassi): o consultor vincula o orçamento a uma delas ou abre uma
    // nova. Nos dois casos os serviços e as peças aprovados entram no Dealernet, cada um pelo
    // código do De/Para (ou pelo código da peça no catálogo da loja).

    /** Código do item no Dealernet a partir da descrição na O.S. ("[Kit · Nível] Nome"). */
    const codigoDealernetDoItem = (tipo, descricao) => {
      const nome = String(descricao || '')
        .replace(/^\s*\[[^\]]*\]\s*/, '')
        .trim()
      if (!nome) return ''
      const deParaDe = (filtro, params) => {
        try {
          const dp = $app.findFirstRecordByFilter(
            'de_para',
            'empresa_id = {:empresa} && tipo = {:tipo} && ativo = true && ' + filtro,
            Object.assign({ empresa: empresaId, tipo: tipo }, params),
          )
          return dp.getString('codigo_dealernet').trim()
        } catch (_) {
          return ''
        }
      }
      let cat = null
      try {
        cat = $app.findFirstRecordByFilter(
          tipo === 'servico' ? 'servicos_catalogo' : 'pecas_catalogo',
          'empresa_id = {:empresa} && nome = {:nome}',
          { empresa: empresaId, nome: nome },
        )
      } catch (_) {}
      if (cat) {
        const doCatalogo = deParaDe('registro_id = {:reg}', { reg: cat.id })
        if (doCatalogo) return doCatalogo
        if (tipo === 'peca' && cat.getString('codigo').trim()) return cat.getString('codigo').trim()
      }
      return deParaDe('(registro_nome = {:nome} || descricao = {:nome})', { nome: nome })
    }

    /**
     * Itens aprovados da O.S. local no formato do envio ao Dealernet. No Dealernet toda peça
     * fica dentro de um serviço: a peça de um kit vai no primeiro serviço do mesmo kit; a
     * avulsa, no primeiro serviço da O.S. → { servicos, semCodigo, erro }
     */
    const itensDoPassante = (osLocalId) => {
      const ler = (colecao) => {
        try {
          return $app
            .findRecordsByFilter(colecao, 'ordem_id = {:os}', 'created', 500, 0, { os: osLocalId })
            .filter((r) => r.getString('status') !== 'recusado')
        } catch (_) {
          return []
        }
      }
      const rotulo = (d) => {
        const m = /^\s*\[([^\]]*)\]/.exec(String(d || ''))
        return m ? m[1].trim() : ''
      }
      const semCodigo = []
      const servicos = ler('servicos_os').map((r) => {
        const ref = codigoDealernetDoItem('servico', r.getString('descricao'))
        if (!ref) semCodigo.push(r.getString('descricao'))
        return {
          referencia: ref,
          quantidade: r.getInt('quantidade') || 1,
          rotulo: rotulo(r.getString('descricao')),
          pecas: [],
        }
      })
      const pecas = ler('pecas_os')
      for (const r of pecas) {
        const ref = codigoDealernetDoItem('peca', r.getString('descricao'))
        if (!ref) semCodigo.push(r.getString('descricao'))
        const kit = rotulo(r.getString('descricao'))
        const dono = servicos.filter((s) => kit && s.rotulo === kit)[0] || servicos[0]
        if (dono) dono.pecas.push({ referencia: ref, quantidade: r.getInt('quantidade') || 1 })
      }
      if (!servicos.length) {
        return {
          servicos: [],
          semCodigo: semCodigo,
          erro: pecas.length
            ? 'No Dealernet toda peça entra num serviço: inclua na O.S. o serviço (TMO) das peças.'
            : 'A O.S. não tem serviço aprovado para levar ao Dealernet.',
        }
      }
      return {
        servicos: servicos.map((s) => ({
          referencia: s.referencia,
          quantidade: s.quantidade,
          pecas: s.pecas,
        })),
        semCodigo: semCodigo,
        erro: '',
      }
    }

    /** O.S. local do passante, com veículo e cliente. → { os, veiculo, cliente, erro } */
    const lerPassante = (osLocalId) => {
      let os = null
      try {
        os = $app.findRecordById('ordens_servico', String(osLocalId || ''))
      } catch (_) {}
      if (!os || os.getString('empresa_id') !== empresaId) {
        return { erro: 'O.S. não encontrada nesta loja.' }
      }
      let veiculo = null
      let cliente = null
      try {
        veiculo = $app.findRecordById('veiculos', os.getString('veiculo_id'))
      } catch (_) {}
      try {
        cliente = $app.findRecordById('clientes', os.getString('cliente_id'))
      } catch (_) {}
      if (!veiculo || !veiculo.getString('placa')) {
        return { erro: 'A O.S. não tem veículo com placa.' }
      }
      return { os: os, veiculo: veiculo, cliente: cliente, erro: '' }
    }

    /** O.S. abertas do veículo no Dealernet (últimos 120 dias), pela placa e chassi. */
    const osAbertasDoVeiculo = (placa, chassi) => {
      const fs = require(`${__hooks}/lib/fastservice.js`)
      const loja = fs.documentoDaLoja(cfg)
      if (!loja.documento) return { erro: loja.erro }
      const dia = 86400000
      let fim = Date.now() - 3 * 3600 * 1000
      const achadas = []
      for (let i = 0; i < 2; i++) {
        const ini = fim - 59 * dia
        const r = fs.consultarOS(cfg, loja.documento, {
          placa: placa,
          de: new Date(ini).toISOString().slice(0, 10),
          ate: new Date(fim).toISOString().slice(0, 10),
        })
        if (!r.ok) return { erro: r.erro }
        for (const o of r.lista) {
          if (!achadas.some((x) => x.chave === o.chave)) achadas.push(o)
        }
        fim = ini - dia
      }
      const chassiOk = (o) =>
        !chassi || !o.chassi || o.chassi.toUpperCase() === String(chassi).toUpperCase()
      const aberta = (o) =>
        o.tipos.length > 0 &&
        o.tipos.some((t) => !t.encerrada_em && !/cancel/i.test(t.situacao || ''))
      return {
        lista: achadas
          .filter((o) => chassiOk(o) && aberta(o))
          .sort((a, b) => (b.data || '').localeCompare(a.data || ''))
          .map((o) => {
            const t = o.tipos.filter((x) => !x.encerrada_em)[0] || o.tipos[0]
            return {
              chave: o.chave,
              numero: o.numero,
              data: o.data,
              cliente_nome: o.cliente_nome,
              tipo_os: t ? t.tipo : 0,
              tipo_sigla: t ? t.sigla : '',
              situacao: t ? t.situacao : '',
              consultor: t ? t.consultor : '',
              servicos: o.servicos.length,
              total: o.total,
            }
          }),
      }
    }

    /**
     * Consultores da loja no Dealernet (código e nome), dos agendamentos recebidos: a O.S. do
     * passante precisa de um, e o Dealsys não liga o usuário dele ao do Dealernet.
     */
    const consultoresDaLoja = () => {
      const vistos = {}
      try {
        $app
          .findRecordsByFilter(
            'agendamentos',
            "empresa_id = {:empresa} && consultor_codigo_externo != ''",
            '-data_agendada',
            1000,
            0,
            { empresa: empresaId },
          )
          .forEach((a) => {
            const codigo = inteiro(a.getString('consultor_codigo_externo'))
            const nome = a.getString('consultor_nome').trim()
            if (codigo && !vistos[codigo] && !/^Consultor \d+$/.test(nome)) vistos[codigo] = nome
          })
      } catch (_) {}
      return Object.keys(vistos)
        .map((c) => ({ codigo: inteiro(c), nome: vistos[c] }))
        .sort((a, b) => a.nome.localeCompare(b.nome))
    }

    const placaDoVeiculo = (v) =>
      String(v.getString('placa') || '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')

    if (acao === 'passante_os_abertas') {
      const p = lerPassante(body.os_id)
      if (p.erro) return e.json(200, { success: false, mensagem: p.erro })
      if (p.os.getString('os_dealernet')) {
        return e.json(200, {
          success: false,
          ja_enviada: true,
          mensagem: 'Esta O.S. já está no Dealernet (' + p.os.getString('os_dealernet') + ').',
        })
      }
      const itens = itensDoPassante(p.os.id)
      if (itens.erro) return e.json(200, { success: false, mensagem: itens.erro })
      if (itens.semCodigo.length) {
        return e.json(200, {
          success: false,
          mensagem:
            'Sem código do Dealernet no De/Para: ' +
            itens.semCodigo.join('; ') +
            '. Cadastre em Códigos Dealernet ou troque o item por um do ERP.',
        })
      }
      const placa = placaDoVeiculo(p.veiculo)
      const erp = erpVeiculo(placa, '')
      if (erp.erro) return e.json(200, { success: false, mensagem: erp.erro })
      if (!erp.veiculo) {
        return e.json(200, {
          success: false,
          mensagem:
            'O veículo ' + placa + ' não está cadastrado no Dealernet. Cadastre-o antes de levar o orçamento.',
        })
      }
      const abertas = osAbertasDoVeiculo(placa, erp.veiculo.chassi)
      if (abertas.erro) return e.json(200, { success: false, mensagem: abertas.erro })
      return e.json(200, {
        success: true,
        placa: placa,
        chassi: erp.veiculo.chassi,
        os_abertas: abertas.lista,
        consultores: consultoresDaLoja(),
      })
    }

    if (acao === 'passante_enviar') {
      const p = lerPassante(body.os_id)
      if (p.erro) return e.json(200, { success: false, mensagem: p.erro })
      const situacao = p.os.getString('status')
      if (situacao !== 'aprovado' && situacao !== 'concluido' && situacao !== 'em_andamento') {
        return e.json(200, {
          success: false,
          mensagem: 'Aprove o orçamento com o cliente antes de levá-lo ao Dealernet.',
        })
      }
      if (p.os.getString('os_dealernet')) {
        return e.json(200, {
          success: false,
          ja_enviada: true,
          mensagem: 'Esta O.S. já está no Dealernet (' + p.os.getString('os_dealernet') + ').',
        })
      }
      if (!tipoOs) {
        return e.json(200, { success: false, mensagem: 'Informe o Tipo de O.S.' })
      }
      if (!inteiro(body.consultor_codigo)) {
        return e.json(200, { success: false, mensagem: 'Escolha o consultor da O.S.' })
      }
      const itens = itensDoPassante(p.os.id)
      if (itens.erro) return e.json(200, { success: false, mensagem: itens.erro })
      if (itens.semCodigo.length) {
        return e.json(200, {
          success: false,
          mensagem: 'Sem código do Dealernet no De/Para: ' + itens.semCodigo.join('; ') + '.',
        })
      }
      const placa = placaDoVeiculo(p.veiculo)
      const erp = erpVeiculo(placa, '')
      if (erp.erro) return e.json(200, { success: false, mensagem: erp.erro })
      if (!erp.veiculo) {
        return e.json(200, {
          success: false,
          mensagem: 'O veículo ' + placa + ' não está cadastrado no Dealernet.',
        })
      }
      const osAberta = inteiro(body.os_aberta)
      let alvo = null
      if (osAberta) {
        const abertas = osAbertasDoVeiculo(placa, erp.veiculo.chassi)
        if (abertas.erro) return e.json(200, { success: false, mensagem: abertas.erro })
        alvo = abertas.lista.filter((o) => o.chave === osAberta)[0] || null
        if (!alvo) {
          return e.json(200, {
            success: false,
            mensagem: 'A O.S. escolhida não está mais aberta para o veículo ' + placa + '.',
          })
        }
      }

      // Cliente: o da O.S. aberta; na O.S. nova, o do documento da O.S. local ou o dono do
      // veículo no Dealernet.
      const fs = require(`${__hooks}/lib/fastservice.js`)
      let clienteCodigo = alvo ? fs.clienteDaOS(cfg, alvo.chave) : 0
      if (!clienteCodigo && p.cliente && soDigitos(p.cliente.getString('documento'))) {
        const pessoa = erpPessoa({ documento: p.cliente.getString('documento') })
        if (pessoa.pessoa) clienteCodigo = pessoa.pessoa.codigo
      }
      if (!clienteCodigo) clienteCodigo = erp.veiculo.cliente_codigo
      if (!clienteCodigo) {
        return e.json(200, {
          success: false,
          mensagem: 'O cliente não está cadastrado no Dealernet. Cadastre-o antes de abrir a O.S.',
        })
      }
      const km = inteiro(body.km) || p.veiculo.getInt('quilometragem') || erp.veiculo.km
      if (!km) {
        return e.json(200, {
          success: false,
          corrigir: 'km',
          km: 0,
          mensagem: 'Informe o KM atual do veículo.',
        })
      }

      // Um envio por vez para a mesma O.S. local (toque duplo, conexão que caiu no meio).
      const trava = 'passante:' + p.os.id
      const travadaEm = inteiro($app.store().get(trava))
      if (travadaEm && Date.now() - travadaEm < 3 * 60 * 1000) {
        return e.json(200, {
          success: false,
          mensagem: 'O orçamento desta O.S. já está sendo enviado. Aguarde alguns segundos.',
        })
      }
      $app.store().set(trava, Date.now())

      // Dados do cabeçalho que o montarSdtOficina lê do corpo do pedido.
      body.veiculo_codigo = erp.veiculo.codigo
      body.placa = placa
      body.km = km
      body.cliente_codigo = clienteCodigo
      body.agendamento_codigo = 0
      body.observacao = String(p.os.getString('reclamacao_cliente') || '').slice(0, 500) || null

      let chave = 0
      let mensagemErro = ''
      let aviso = ''
      let orcamento = 0
      try {
        if (!alvo) {
          // O.S. nova, de passante, com os itens aprovados.
          const montado = montarSdtOficina(itens.servicos, {})
          if (montado.erro) {
            mensagemErro = montado.erro
          } else {
            const res = wf.chamar(cfg, 'ORDEMSERVICO', montado.corpo)
            const ret = res.ok ? wf.retorno(res.raiz) : { status: '', mensagem: res.erro, chave: 0 }
            if (ret.status === '1' && ret.chave > 0) chave = ret.chave
            else mensagemErro = ret.mensagem || 'O Dealernet não devolveu o número da O.S.'
          }
        } else {
          // O.S. aberta: o Dealernet só inclui itens numa O.S. pela conversão de um orçamento.
          // O orçamento é gerado ligado à O.S., com tudo autorizado (o cliente já aprovou), e
          // convertido nela.
          const validade = new Date(Date.now() - 3 * 3600 * 1000 + 7 * 86400000)
            .toISOString()
            .slice(0, 10)
          const montado = montarSdtOficina(itens.servicos, {
            dataValidade: validade + 'T23:59:59',
            diasPrazoEntrega: 1,
            osCodigo: alvo.chave,
          })
          if (montado.erro) {
            mensagemErro = montado.erro
          } else {
            const res = wf.chamar(cfg, 'ORCAMENTO', montado.corpo)
            const ret = res.ok ? wf.retorno(res.raiz) : { status: '', mensagem: res.erro, chave: 0 }
            if (ret.status === '1' && ret.chave > 0) {
              orcamento = ret.chave
              const lido = lerSdtOficina(orcamento, 'ORC')
              if (lido.erro) {
                mensagemErro = lido.erro
              } else {
                const decisoes = {}
                for (const s of lido.servicos) {
                  decisoes['S:' + s.chave] = 'AUT'
                  for (const pc of s.pecas) decisoes['P:' + pc.chave] = 'AUT'
                }
                const aut = gravarAutorizacao(orcamento, decisoes)
                if (aut.erro) {
                  mensagemErro = aut.erro
                } else {
                  const c = contarAutorizacao(aut.servicos)
                  const conv = converterOrcamento(orcamento, c.AUT, km, alvo.chave)
                  if (conv.ret.status === '1' && conv.ret.chave > 0) {
                    chave = conv.ret.chave
                    aviso = conv.aviso
                  } else {
                    mensagemErro =
                      'O orçamento ' +
                      orcamento +
                      ' foi gerado, mas o Dealernet não o incluiu na O.S.: ' +
                      (conv.ret.mensagem || 'sem resposta.')
                  }
                }
              }
            } else {
              mensagemErro = ret.mensagem || 'O Dealernet não gerou o orçamento.'
            }
          }
        }
      } finally {
        $app.store().remove(trava)
      }

      let numero = alvo ? alvo.numero : 0
      if (chave) {
        if (!numero) {
          try {
            const r = fs.consultarOS(cfg, fs.documentoDaLoja(cfg).documento, { chave: chave })
            if (r.ok && r.lista[0]) numero = r.lista[0].numero
          } catch (_) {}
        }
        // Sem hooks: a O.S. local não entra na fila de integração genérica.
        try {
          const rec = $app.findRecordById('ordens_servico', p.os.id)
          rec.set('os_dealernet', String(chave))
          if (numero) rec.set('os_numero', numero)
          $app.unsafeWithoutHooks().save(rec)
        } catch (err) {
          console.log('[dealernet] passante: falha ao gravar a O.S. ' + chave + ' na O.S. local: ' + err)
        }
      }
      const mensagem = chave
        ? (alvo
            ? 'Orçamento incluído na O.S. ' + (numero || chave) + ' do Dealernet.'
            : 'O.S. ' + (numero || chave) + ' aberta no Dealernet.') + (aviso ? ' ' + aviso : '')
        : 'O Dealernet não ' +
          (alvo ? 'incluiu o orçamento na O.S. ' + alvo.numero : 'abriu a O.S.') +
          ': ' +
          mensagemErro

      try {
        const log = new Record($app.findCollectionByNameOrId('integracoes_logs'))
        log.set('empresa_id', empresaId)
        log.set('direcao', 'envio')
        log.set('entidade', 'ordem_servico')
        log.set('registro_id', chave ? String(chave) : 'passante ' + p.os.id)
        log.set('status', chave ? 'sucesso' : 'erro')
        log.set('mensagem', mensagem.slice(0, 1000))
        log.set('payload_enviado', {
          operacao: alvo ? 'ORCAMENTO + OFICINAORCAMENTOCONFIRMA' : 'ORDEMSERVICO',
          passante: p.os.id,
          os_aberta: alvo ? alvo.chave : undefined,
          orcamento: orcamento || undefined,
          cliente: clienteCodigo,
          veiculo: erp.veiculo.codigo,
          placa: placa,
          km: km,
          tipo_os: tipoOs,
          consultor: inteiro(body.consultor_codigo),
          servicos: itens.servicos,
        })
        log.set('payload_recebido', { chave: chave, numero: numero, erro: mensagemErro })
        $app.save(log)
      } catch (_) {}

      const corrigirKm = !chave && erroDeKm(mensagemErro)
      return e.json(200, {
        success: !!chave,
        os_codigo: chave,
        os_numero: numero,
        orcamento_codigo: orcamento || undefined,
        aviso: aviso,
        corrigir: corrigirKm ? 'km' : undefined,
        km: km,
        mensagem: mensagem,
      })
    }

    // ------------------------------------------------------------------ enviar_vistoria
    // Reenvio manual da vistoria de um agendamento que já tem O.S. aberta.
    if (acao === 'enviar_vistoria') {
      let agLocal = null
      try {
        agLocal = $app.findFirstRecordByFilter(
          'agendamentos',
          'empresa_id = {:empresa} && codigo_externo = {:codigo}',
          {
            empresa: empresaId,
            codigo: String(inteiro(body.agendamento_codigo)),
          },
        )
      } catch (_) {}
      if (!agLocal || !agLocal.getString('os_dealernet')) {
        return e.json(200, {
          success: false,
          mensagem: 'A vistoria só é enviada depois que a O.S. do agendamento é aberta.',
        })
      }
      const r = enviarVistoria(
        agLocal,
        agLocal.getString('os_dealernet'),
        body.veiculo_codigo,
        body.placa || agLocal.getString('placa'),
      )
      return e.json(200, r)
    }

    return e.json(400, {
      success: false,
      mensagem: 'Ação desconhecida: ' + acao,
    })
  },
  $apis.requireAuth(),
)

/**
 * Cadastro de peças do Dealernet (com o Tipo de Produto, que diz se a peça é original),
 * renovado de madrugada: a exportação completa do CONSULTA_PRODUTO só é permitida fora do
 * expediente. Só leitura.
 */
cronAdd('produtos_catalogo', '30 2 * * *', () => {
  const wf = require(`${__hooks}/lib/dealernet.js`)
  let empresaId = ''
  try {
    empresaId = $app.findFirstRecordByFilter('empresas', "codigo_dms != ''").id
  } catch (_) {
    return
  }
  let cfg
  try {
    cfg = wf.carregarConfig(empresaId)
  } catch (_) {
    return
  }
  const visao = ($os.getenv('VISAO_URL') || 'http://visao:8000').replace(/\/+$/, '')
  try {
    $http.send({
      url: visao + '/produtos/sincronizar',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url_gateway: cfg.url.replace(/aws_oficina\.aspx/i, 'aws_gateway.aspx'),
        usuario: cfg.usuario,
        senha: cfg.senha,
        empresa: cfg.empresaWf,
      }),
      timeout: 30,
    })
  } catch (err) {
    console.log('[produtos_catalogo] ' + err)
  }
})
