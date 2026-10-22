/**
 * integracao_dispatch.js
 *
 * Dispara enfileiramento na coleção `integracoes_fila` quando O.S., Cliente ou Veículo
 * são criados ou atualizados no sistema Dealsys Services.
 *
 * Mapeamento de campos (Dealsys Services -> Dealernet Workflow DMS):
 *
 * 1. Ordem de Serviço (ordens_servico):
 *    - id                      -> codigo_os / numero_os_externo
 *    - status                  -> status_os (ex.: "ABERTA", "APROVADA", "EM_EXECUCAO", "CONCLUIDA", "CANCELADA")
 *    - data_entrada            -> data_abertura
 *    - data_saida              -> data_prometida / data_conclusao
 *    - valor_total             -> valor_total_os
 *    - veiculo.placa           -> placa
 *    - veiculo.modelo          -> modelo_veiculo
 *    - veiculo.chassi          -> chassi
 *    - veiculo.quilometragem   -> km_atual
 *    - cliente.nome            -> nome_cliente
 *    - cliente.telefone        -> telefone_cliente
 *    - cliente.email           -> email_cliente
 *    - servicos[] / pecas[]    -> itens_os (codigo, descricao, quantidade, valor_unitario)
 *
 * 2. Cliente (clientes):
 *    - id                      -> codigo_cliente_externo
 *    - nome                    -> nome_razao_social
 *    - telefone                -> telefone_principal / celular
 *    - email                   -> email_contato
 *
 * 3. Veículo (veiculos):
 *    - id                      -> codigo_veiculo_externo
 *    - placa                   -> placa
 *    - marca                   -> marca
 *    - modelo                  -> modelo
 *    - ano                     -> ano_fabricacao_modelo
 *    - cor                     -> cor
 *    - quilometragem           -> quilometragem_atual
 *    - cliente_id              -> codigo_proprietario
 */

// Hook ao CRIAR Ordem de Serviço
onRecordAfterCreateSuccess((e) => {
  const os = e.record
  const empresaId = os.getString('empresa_id')
  if (!empresaId) {
    e.next()
    return
  }

  try {
    const config = $app.findFirstRecordByData('integracoes_config', 'empresa_id', empresaId)
    if (!config || !config.getBool('ativo')) {
      e.next()
      return
    }

    const direcao = config.getString('direcao')
    if (direcao === 'recebimento') {
      e.next()
      return
    }

    const eventos = JSON.parse(config.getString('eventos_habilitados') || '{}')
    if (!eventos.os_criada) {
      e.next()
      return
    }

    // Carregar veículo e cliente associados para enriquecer o payload
    let veiculoData = {}
    try {
      const vId = os.getString('veiculo_id')
      if (vId) {
        const v = $app.findRecordById('veiculos', vId)
        veiculoData = {
          id: v.id,
          placa: v.getString('placa'),
          marca: v.getString('marca'),
          modelo: v.getString('modelo'),
          ano: v.getInt('ano'),
          cor: v.getString('cor'),
          quilometragem: v.getInt('quilometragem'),
        }
      }
    } catch (_) {}

    let clienteData = {}
    try {
      const cId = os.getString('cliente_id')
      if (cId) {
        const c = $app.findRecordById('clientes', cId)
        clienteData = {
          id: c.id,
          nome: c.getString('nome'),
          telefone: c.getString('telefone'),
          email: c.getString('email'),
        }
      }
    } catch (_) {}

    const payload = {
      evento: 'os_criada',
      entidade: 'ordem_servico',
      codigo_concessionaria: require(`${__hooks}/lib/dealernet.js`).codigoEmpresaDms(
        empresaId,
        config,
      ),
      dados: {
        codigo_os_externo: os.id,
        status_os: os.getString('status'),
        data_abertura: os.getString('data_entrada'),
        data_prometida: os.getString('data_saida'),
        valor_total: os.getFloat('valor_total'),
        veiculo: {
          placa: veiculoData.placa || '',
          marca: veiculoData.marca || '',
          modelo: veiculoData.modelo || '',
          ano: veiculoData.ano || null,
          cor: veiculoData.cor || '',
          km: veiculoData.quilometragem || null,
        },
        cliente: {
          codigo_cliente: clienteData.id || '',
          nome: clienteData.nome || '',
          telefone: clienteData.telefone || '',
          email: clienteData.email || '',
        },
        token_aprovacao: os.getString('token_aprovacao'),
      },
    }

    const filaCol = $app.findCollectionByNameOrId('integracoes_fila')
    const itemFila = new Record(filaCol)
    itemFila.set('empresa_id', empresaId)
    itemFila.set('entidade', 'ordem_servico')
    itemFila.set('registro_id', os.id)
    itemFila.set('operacao', 'criar')
    itemFila.set('payload', payload)
    itemFila.set('status', 'pendente')
    itemFila.set('tentativas', 0)
    itemFila.set('ultimo_erro', '')
    $app.save(itemFila)
  } catch (err) {
    console.error('Erro no dispatch integracao os_criada:', err)
  }

  e.next()
}, 'ordens_servico')

// Hook ao ATUALIZAR Ordem de Serviço
onRecordAfterUpdateSuccess((e) => {
  const os = e.record
  const empresaId = os.getString('empresa_id')
  if (!empresaId) {
    e.next()
    return
  }

  try {
    const config = $app.findFirstRecordByData('integracoes_config', 'empresa_id', empresaId)
    if (!config || !config.getBool('ativo')) {
      e.next()
      return
    }

    const direcao = config.getString('direcao')
    if (direcao === 'recebimento') {
      e.next()
      return
    }

    const statusNovo = os.getString('status')
    const statusAntigo = os.original().getString('status')
    const eventos = JSON.parse(config.getString('eventos_habilitados') || '{}')

    let eventoNome = 'os_atualizada'
    let habilitado = true

    if (statusNovo === 'aprovado' && statusAntigo !== 'aprovado') {
      eventoNome = 'os_aprovada'
      habilitado = !!eventos.os_aprovada
    } else {
      habilitado = !!eventos.os_criada || !!eventos.os_aprovada
    }

    if (!habilitado) {
      e.next()
      return
    }

    let veiculoData = {}
    try {
      const vId = os.getString('veiculo_id')
      if (vId) {
        const v = $app.findRecordById('veiculos', vId)
        veiculoData = {
          placa: v.getString('placa'),
          marca: v.getString('marca'),
          modelo: v.getString('modelo'),
        }
      }
    } catch (_) {}

    let clienteData = {}
    try {
      const cId = os.getString('cliente_id')
      if (cId) {
        const c = $app.findRecordById('clientes', cId)
        clienteData = {
          nome: c.getString('nome'),
          telefone: c.getString('telefone'),
        }
      }
    } catch (_) {}

    const payload = {
      evento: eventoNome,
      entidade: 'ordem_servico',
      codigo_concessionaria: require(`${__hooks}/lib/dealernet.js`).codigoEmpresaDms(
        empresaId,
        config,
      ),
      dados: {
        codigo_os_externo: os.id,
        status_os: statusNovo,
        status_anterior: statusAntigo,
        valor_total: os.getFloat('valor_total'),
        data_saida: os.getString('data_saida'),
        motivo_recusa: os.getString('motivo_recusa') || '',
        veiculo: veiculoData,
        cliente: clienteData,
      },
    }

    const filaCol = $app.findCollectionByNameOrId('integracoes_fila')
    const itemFila = new Record(filaCol)
    itemFila.set('empresa_id', empresaId)
    itemFila.set('entidade', 'ordem_servico')
    itemFila.set('registro_id', os.id)
    itemFila.set('operacao', 'atualizar')
    itemFila.set('payload', payload)
    itemFila.set('status', 'pendente')
    itemFila.set('tentativas', 0)
    itemFila.set('ultimo_erro', '')
    $app.save(itemFila)
  } catch (err) {
    console.error('Erro no dispatch integracao os_atualizada:', err)
  }

  e.next()
}, 'ordens_servico')

// Hook ao CRIAR Cliente
onRecordAfterCreateSuccess((e) => {
  const cliente = e.record
  const empresaId = cliente.getString('empresa_id')
  if (!empresaId) {
    e.next()
    return
  }

  try {
    const config = $app.findFirstRecordByData('integracoes_config', 'empresa_id', empresaId)
    if (!config || !config.getBool('ativo')) {
      e.next()
      return
    }

    const direcao = config.getString('direcao')
    if (direcao === 'recebimento') {
      e.next()
      return
    }

    const eventos = JSON.parse(config.getString('eventos_habilitados') || '{}')
    if (!eventos.cliente_criado) {
      e.next()
      return
    }

    const payload = {
      evento: 'cliente_criado',
      entidade: 'cliente',
      codigo_concessionaria: require(`${__hooks}/lib/dealernet.js`).codigoEmpresaDms(
        empresaId,
        config,
      ),
      dados: {
        codigo_cliente_externo: cliente.id,
        nome_razao_social: cliente.getString('nome'),
        telefone: cliente.getString('telefone'),
        email: cliente.getString('email'),
      },
    }

    const filaCol = $app.findCollectionByNameOrId('integracoes_fila')
    const itemFila = new Record(filaCol)
    itemFila.set('empresa_id', empresaId)
    itemFila.set('entidade', 'cliente')
    itemFila.set('registro_id', cliente.id)
    itemFila.set('operacao', 'criar')
    itemFila.set('payload', payload)
    itemFila.set('status', 'pendente')
    itemFila.set('tentativas', 0)
    itemFila.set('ultimo_erro', '')
    $app.save(itemFila)
  } catch (err) {
    console.error('Erro no dispatch integracao cliente_criado:', err)
  }

  e.next()
}, 'clientes')

// Hook ao CRIAR Veículo
onRecordAfterCreateSuccess((e) => {
  const veiculo = e.record
  const empresaId = veiculo.getString('empresa_id')
  if (!empresaId) {
    e.next()
    return
  }

  try {
    const config = $app.findFirstRecordByData('integracoes_config', 'empresa_id', empresaId)
    if (!config || !config.getBool('ativo')) {
      e.next()
      return
    }

    const direcao = config.getString('direcao')
    if (direcao === 'recebimento') {
      e.next()
      return
    }

    const eventos = JSON.parse(config.getString('eventos_habilitados') || '{}')
    if (!eventos.veiculo_criado) {
      e.next()
      return
    }

    const payload = {
      evento: 'veiculo_criado',
      entidade: 'veiculo',
      codigo_concessionaria: require(`${__hooks}/lib/dealernet.js`).codigoEmpresaDms(
        empresaId,
        config,
      ),
      dados: {
        codigo_veiculo_externo: veiculo.id,
        placa: veiculo.getString('placa'),
        marca: veiculo.getString('marca'),
        modelo: veiculo.getString('modelo'),
        ano: veiculo.getInt('ano'),
        cor: veiculo.getString('cor'),
        quilometragem: veiculo.getInt('quilometragem'),
        codigo_proprietario: veiculo.getString('cliente_id'),
      },
    }

    const filaCol = $app.findCollectionByNameOrId('integracoes_fila')
    const itemFila = new Record(filaCol)
    itemFila.set('empresa_id', empresaId)
    itemFila.set('entidade', 'veiculo')
    itemFila.set('registro_id', veiculo.id)
    itemFila.set('operacao', 'criar')
    itemFila.set('payload', payload)
    itemFila.set('status', 'pendente')
    itemFila.set('tentativas', 0)
    itemFila.set('ultimo_erro', '')
    $app.save(itemFila)
  } catch (err) {
    console.error('Erro no dispatch integracao veiculo_criado:', err)
  }

  e.next()
}, 'veiculos')
