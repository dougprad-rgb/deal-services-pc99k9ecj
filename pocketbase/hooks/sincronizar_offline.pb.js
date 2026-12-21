routerAdd(
  'POST',
  '/backend/v1/sincronizar',
  (e) => {
    const body = e.requestInfo().body || {}
    const operacoes = body.operacoes || []

    if (!Array.isArray(operacoes)) {
      return e.json(400, { error: "Formato inválido: 'operacoes' deve ser uma lista de ações" })
    }

    const resultados = []

    for (let i = 0; i < operacoes.length; i++) {
      const op = operacoes[i]
      // op structure: { localId: string, tipo: 'recepcao' | 'update_os_status' | 'adicionar_peca' | 'adicionar_servico', dados: { ... } }
      try {
        // Multiempresa: cada operação só vale para empresa a que o usuário tem acesso.
        const empOp = (op.dados || {}).empresa_id
        if (empOp && !require(`${__hooks}/lib/acesso.js`).temAcesso(e.auth, empOp)) {
          throw new Error('Sem acesso a esta empresa.')
        }
        if (empOp && !require(`${__hooks}/lib/licenca.js`).empresaLicenciada(empOp)) {
          throw new Error('Empresa sem licença ativa. Fale com o comercial: (16) 99101-2787.')
        }
        if (op.tipo === 'recepcao') {
          const d = op.dados || {}
          let clienteId = d.cliente_id
          const empId = d.empresa_id

          if (!clienteId && d.cliente_nome) {
            // Criar ou localizar cliente
            const clientesCol = $app.findCollectionByNameOrId('clientes')
            const novoCliente = new Record(clientesCol)
            novoCliente.set('nome', d.cliente_nome)
            novoCliente.set('telefone', d.cliente_telefone || '')
            novoCliente.set('email', d.cliente_email || '')
            const documento = String(d.cliente_documento || '').replace(/\D/g, '')
            if (documento.length === 11 || documento.length === 14) {
              novoCliente.set('documento', documento)
            }
            novoCliente.set('empresa_id', empId)
            $app.save(novoCliente)
            clienteId = novoCliente.id
          }

          let veiculoId = d.veiculo_id
          if (!veiculoId && d.placa) {
            // Placa canônica (um veículo por placa no país): maiúsculas, sem hífen nem espaço.
            const placaNorm = String(d.placa).toUpperCase().replace(/[^A-Z0-9]/g, '')
            // Criar ou localizar veículo
            try {
              const vExistente = $app.findFirstRecordByData('veiculos', 'placa', placaNorm)
              veiculoId = vExistente.id
            } catch (_) {
              const veiculosCol = $app.findCollectionByNameOrId('veiculos')
              const novoVeiculo = new Record(veiculosCol)
              novoVeiculo.set('placa', placaNorm)
              novoVeiculo.set('marca', d.marca || '')
              novoVeiculo.set('modelo', d.modelo || '')
              novoVeiculo.set('ano', d.ano ? parseInt(d.ano, 10) : 0)
              novoVeiculo.set('cor', d.cor || '')
              novoVeiculo.set('quilometragem', d.quilometragem ? parseInt(d.quilometragem, 10) : 0)
              novoVeiculo.set('cliente_id', clienteId)
              novoVeiculo.set('empresa_id', empId)
              $app.save(novoVeiculo)
              veiculoId = novoVeiculo.id
            }
          }

          const ordensCol = $app.findCollectionByNameOrId('ordens_servico')
          const novaOrdem = new Record(ordensCol)
          novaOrdem.set('status', d.status || 'em_andamento')
          novaOrdem.set('veiculo_id', veiculoId)
          novaOrdem.set('cliente_id', clienteId)
          novaOrdem.set('empresa_id', empId)
          novaOrdem.set('data_entrada', d.data_entrada || new Date().toISOString())
          novaOrdem.set('itens_checklist', d.itens_checklist || [])
          novaOrdem.set('valor_total', d.valor_total || 0)
          novaOrdem.set('token_aprovacao', $security.randomString(32))
          novaOrdem.set('status_envio_whatsapp', 'pendente')
          require(`${__hooks}/lib/notificacoes.js`).marcarAutor(novaOrdem, e.auth, 'criado_por')
          $app.save(novaOrdem)

          resultados.push({
            localId: op.localId,
            serverId: novaOrdem.id,
            tipo: op.tipo,
            status: 'sucesso',
          })
        } else if (op.tipo === 'update_os_status') {
          const d = op.dados || {}
          if (d.ordemId && d.status) {
            const ordem = $app.findRecordById('ordens_servico', d.ordemId)
            const antes = ordem.getString('status')
            ordem.set('status', d.status)
            if (antes !== d.status) {
              require(`${__hooks}/lib/notificacoes.js`).marcarAutor(ordem, e.auth, 'orcamento_por')
            }
            $app.save(ordem)
            resultados.push({
              localId: op.localId,
              serverId: ordem.id,
              tipo: op.tipo,
              status: 'sucesso',
            })
          }
        } else if (op.tipo === 'adicionar_peca') {
          const d = op.dados || {}
          const pecasCol = $app.findCollectionByNameOrId('pecas_os')
          const peca = new Record(pecasCol)
          peca.set('ordem_id', d.ordemId)
          peca.set('descricao', d.descricao)
          peca.set('quantidade', d.quantidade || 1)
          peca.set('valor_unitario', d.valor_unitario || 0)
          peca.set('empresa_id', d.empresa_id)
          $app.save(peca)
          resultados.push({
            localId: op.localId,
            serverId: peca.id,
            tipo: op.tipo,
            status: 'sucesso',
          })
        } else if (op.tipo === 'adicionar_servico') {
          const d = op.dados || {}
          const servicosCol = $app.findCollectionByNameOrId('servicos_os')
          const serv = new Record(servicosCol)
          serv.set('ordem_id', d.ordemId)
          serv.set('descricao', d.descricao)
          serv.set('valor', d.valor || 0)
          serv.set('quantidade', d.quantidade || 1)
          serv.set('empresa_id', d.empresa_id)
          $app.save(serv)
          resultados.push({
            localId: op.localId,
            serverId: serv.id,
            tipo: op.tipo,
            status: 'sucesso',
          })
        }
      } catch (err) {
        resultados.push({
          localId: op.localId,
          tipo: op.tipo,
          status: 'erro',
          erro: err.toString(),
        })
      }
    }

    return e.json(200, {
      totalProcessadas: operacoes.length,
      resultados: resultados,
    })
  },
  $apis.requireAuth(),
)
