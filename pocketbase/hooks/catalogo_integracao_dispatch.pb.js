/**
 * catalogo_integracao_dispatch.pb.js
 *
 * Dispara enfileiramento na coleção `integracoes_fila` quando Peças, Serviços ou Kits
 * do catálogo são criados ou atualizados — tanto pelo cadastro manual quanto pela
 * importação via IA (PDF/Excel) em src/services/catalogoImport.ts.
 *
 * Duas pegadinhas do PocketBase JSVM que valem o registro:
 *
 * 1. Cada callback de hook roda isolado como um "programa" próprio — funções
 *    top-level deste arquivo NÃO são visíveis de dentro do callback (dá
 *    ReferenceError: "xxx is not defined"). Por isso a lógica fica inline em cada
 *    handler, em vez de chamar uma função auxiliar compartilhada.
 *
 * 2. `record.get('algumCampoJson')` devolve os BYTES BRUTOS do JSON (um array de
 *    character codes), não o objeto parseado — acessar `.algumaChave` nisso sempre
 *    dá `undefined`, sem erro nenhum. O jeito certo é `record.getString(campo)`
 *    (que retorna a string JSON) + `JSON.parse(...)`.
 *
 * Mapeamento de campos (Dealsys Services -> Dealernet Workflow DMS):
 *
 * 1. Peça (pecas_catalogo):
 *    - id, nome, codigo, fabricante, unidade, preco
 *      -> codigo_peca_externo, descricao, codigo_fabricante, fabricante, unidade_medida, valor_unitario
 *
 * 2. Serviço (servicos_catalogo):
 *    - id, nome, categoria, preco
 *      -> codigo_servico_externo, descricao, categoria_servico, valor_mao_de_obra
 *
 * Peça e serviço com origem = 'erp' vieram do Dealernet (Cadastro › Serviços/Peças): não
 * entram na fila (nada volta para o ERP).
 *
 * 3. Kit (kits_catalogo):
 *    - id, nome, categoria, itens_servicos[], itens_pecas[], preco_total
 *      -> codigo_kit_externo, descricao, categoria_kit, itens[], valor_total
 */

onRecordAfterCreateSuccess((e) => {
  const peca = e.record
  const empresaId = peca.getString('empresa_id')
  // Item trazido do ERP (Cadastro › Serviços/Peças) não volta para o Dealernet.
  if (empresaId && e.record.getString('origem') !== 'erp') {
    try {
      const config = require(`${__hooks}/lib/dealernet.js`).configDaIntegracao()
      const eventos = config ? JSON.parse(config.getString('eventos_habilitados') || '{}') : {}
      if (
        config &&
        config.getBool('ativo') &&
        config.getString('direcao') !== 'recebimento' &&
        eventos.catalogo_peca_sync
      ) {
        const filaCol = $app.findCollectionByNameOrId('integracoes_fila')
        const itemFila = new Record(filaCol)
        itemFila.set('empresa_id', empresaId)
        itemFila.set('entidade', 'peca_catalogo')
        itemFila.set('registro_id', peca.id)
        itemFila.set('operacao', 'criar')
        itemFila.set('payload', {
          evento: 'peca_catalogo_criar',
          entidade: 'peca_catalogo',
          dados: {
            codigo_peca_externo: peca.id,
            descricao: peca.getString('nome'),
            codigo_fabricante: peca.getString('codigo'),
            fabricante: peca.getString('fabricante'),
            unidade_medida: peca.getString('unidade'),
            valor_unitario: peca.getFloat('preco'),
          },
        })
        itemFila.set('status', 'pendente')
        itemFila.set('tentativas', 0)
        itemFila.set('ultimo_erro', '')
        $app.save(itemFila)
      }
    } catch (err) {
      console.error('Erro no dispatch integracao peca_catalogo (criar):', err)
    }
  }
  e.next()
}, 'pecas_catalogo')

onRecordAfterUpdateSuccess((e) => {
  const peca = e.record
  const empresaId = peca.getString('empresa_id')
  // Item trazido do ERP (Cadastro › Serviços/Peças) não volta para o Dealernet.
  if (empresaId && e.record.getString('origem') !== 'erp') {
    try {
      const config = require(`${__hooks}/lib/dealernet.js`).configDaIntegracao()
      const eventos = config ? JSON.parse(config.getString('eventos_habilitados') || '{}') : {}
      if (
        config &&
        config.getBool('ativo') &&
        config.getString('direcao') !== 'recebimento' &&
        eventos.catalogo_peca_sync
      ) {
        const filaCol = $app.findCollectionByNameOrId('integracoes_fila')
        const itemFila = new Record(filaCol)
        itemFila.set('empresa_id', empresaId)
        itemFila.set('entidade', 'peca_catalogo')
        itemFila.set('registro_id', peca.id)
        itemFila.set('operacao', 'atualizar')
        itemFila.set('payload', {
          evento: 'peca_catalogo_atualizar',
          entidade: 'peca_catalogo',
          dados: {
            codigo_peca_externo: peca.id,
            descricao: peca.getString('nome'),
            codigo_fabricante: peca.getString('codigo'),
            fabricante: peca.getString('fabricante'),
            unidade_medida: peca.getString('unidade'),
            valor_unitario: peca.getFloat('preco'),
          },
        })
        itemFila.set('status', 'pendente')
        itemFila.set('tentativas', 0)
        itemFila.set('ultimo_erro', '')
        $app.save(itemFila)
      }
    } catch (err) {
      console.error('Erro no dispatch integracao peca_catalogo (atualizar):', err)
    }
  }
  e.next()
}, 'pecas_catalogo')

onRecordAfterCreateSuccess((e) => {
  const servico = e.record
  const empresaId = servico.getString('empresa_id')
  // Item trazido do ERP (Cadastro › Serviços/Peças) não volta para o Dealernet.
  if (empresaId && e.record.getString('origem') !== 'erp') {
    try {
      const config = require(`${__hooks}/lib/dealernet.js`).configDaIntegracao()
      const eventos = config ? JSON.parse(config.getString('eventos_habilitados') || '{}') : {}
      if (
        config &&
        config.getBool('ativo') &&
        config.getString('direcao') !== 'recebimento' &&
        eventos.catalogo_servico_sync
      ) {
        const filaCol = $app.findCollectionByNameOrId('integracoes_fila')
        const itemFila = new Record(filaCol)
        itemFila.set('empresa_id', empresaId)
        itemFila.set('entidade', 'servico_catalogo')
        itemFila.set('registro_id', servico.id)
        itemFila.set('operacao', 'criar')
        itemFila.set('payload', {
          evento: 'servico_catalogo_criar',
          entidade: 'servico_catalogo',
          dados: {
            codigo_servico_externo: servico.id,
            descricao: servico.getString('nome'),
            categoria_servico: servico.getString('categoria'),
            valor_mao_de_obra: servico.getFloat('preco'),
          },
        })
        itemFila.set('status', 'pendente')
        itemFila.set('tentativas', 0)
        itemFila.set('ultimo_erro', '')
        $app.save(itemFila)
      }
    } catch (err) {
      console.error('Erro no dispatch integracao servico_catalogo (criar):', err)
    }
  }
  e.next()
}, 'servicos_catalogo')

onRecordAfterUpdateSuccess((e) => {
  const servico = e.record
  const empresaId = servico.getString('empresa_id')
  // Item trazido do ERP (Cadastro › Serviços/Peças) não volta para o Dealernet.
  if (empresaId && e.record.getString('origem') !== 'erp') {
    try {
      const config = require(`${__hooks}/lib/dealernet.js`).configDaIntegracao()
      const eventos = config ? JSON.parse(config.getString('eventos_habilitados') || '{}') : {}
      if (
        config &&
        config.getBool('ativo') &&
        config.getString('direcao') !== 'recebimento' &&
        eventos.catalogo_servico_sync
      ) {
        const filaCol = $app.findCollectionByNameOrId('integracoes_fila')
        const itemFila = new Record(filaCol)
        itemFila.set('empresa_id', empresaId)
        itemFila.set('entidade', 'servico_catalogo')
        itemFila.set('registro_id', servico.id)
        itemFila.set('operacao', 'atualizar')
        itemFila.set('payload', {
          evento: 'servico_catalogo_atualizar',
          entidade: 'servico_catalogo',
          dados: {
            codigo_servico_externo: servico.id,
            descricao: servico.getString('nome'),
            categoria_servico: servico.getString('categoria'),
            valor_mao_de_obra: servico.getFloat('preco'),
          },
        })
        itemFila.set('status', 'pendente')
        itemFila.set('tentativas', 0)
        itemFila.set('ultimo_erro', '')
        $app.save(itemFila)
      }
    } catch (err) {
      console.error('Erro no dispatch integracao servico_catalogo (atualizar):', err)
    }
  }
  e.next()
}, 'servicos_catalogo')

onRecordAfterCreateSuccess((e) => {
  const kit = e.record
  const empresaId = kit.getString('empresa_id')
  if (empresaId) {
    try {
      const config = require(`${__hooks}/lib/dealernet.js`).configDaIntegracao()
      const eventos = config ? JSON.parse(config.getString('eventos_habilitados') || '{}') : {}
      if (
        config &&
        config.getBool('ativo') &&
        config.getString('direcao') !== 'recebimento' &&
        eventos.catalogo_kit_sync
      ) {
        const itensServicos = JSON.parse(kit.getString('itens_servicos') || '[]')
        const itensPecas = JSON.parse(kit.getString('itens_pecas') || '[]')
        const itens = []
        for (let i = 0; i < itensServicos.length; i++) {
          itens.push({
            tipo: 'servico',
            nome: itensServicos[i].nome,
            preco: itensServicos[i].preco,
            quantidade: itensServicos[i].quantidade,
          })
        }
        for (let i = 0; i < itensPecas.length; i++) {
          itens.push({
            tipo: 'peca',
            nome: itensPecas[i].nome,
            preco: itensPecas[i].preco,
            quantidade: itensPecas[i].quantidade,
          })
        }

        const filaCol = $app.findCollectionByNameOrId('integracoes_fila')
        const itemFila = new Record(filaCol)
        itemFila.set('empresa_id', empresaId)
        itemFila.set('entidade', 'kit_catalogo')
        itemFila.set('registro_id', kit.id)
        itemFila.set('operacao', 'criar')
        itemFila.set('payload', {
          evento: 'kit_catalogo_criar',
          entidade: 'kit_catalogo',
          dados: {
            codigo_kit_externo: kit.id,
            descricao: kit.getString('nome'),
            categoria_kit: kit.getString('categoria'),
            itens: itens,
            valor_total: kit.getFloat('preco_total'),
          },
        })
        itemFila.set('status', 'pendente')
        itemFila.set('tentativas', 0)
        itemFila.set('ultimo_erro', '')
        $app.save(itemFila)
      }
    } catch (err) {
      console.error('Erro no dispatch integracao kit_catalogo (criar):', err)
    }
  }
  e.next()
}, 'kits_catalogo')

onRecordAfterUpdateSuccess((e) => {
  const kit = e.record
  const empresaId = kit.getString('empresa_id')
  if (empresaId) {
    try {
      const config = require(`${__hooks}/lib/dealernet.js`).configDaIntegracao()
      const eventos = config ? JSON.parse(config.getString('eventos_habilitados') || '{}') : {}
      if (
        config &&
        config.getBool('ativo') &&
        config.getString('direcao') !== 'recebimento' &&
        eventos.catalogo_kit_sync
      ) {
        const itensServicos = JSON.parse(kit.getString('itens_servicos') || '[]')
        const itensPecas = JSON.parse(kit.getString('itens_pecas') || '[]')
        const itens = []
        for (let i = 0; i < itensServicos.length; i++) {
          itens.push({
            tipo: 'servico',
            nome: itensServicos[i].nome,
            preco: itensServicos[i].preco,
            quantidade: itensServicos[i].quantidade,
          })
        }
        for (let i = 0; i < itensPecas.length; i++) {
          itens.push({
            tipo: 'peca',
            nome: itensPecas[i].nome,
            preco: itensPecas[i].preco,
            quantidade: itensPecas[i].quantidade,
          })
        }

        const filaCol = $app.findCollectionByNameOrId('integracoes_fila')
        const itemFila = new Record(filaCol)
        itemFila.set('empresa_id', empresaId)
        itemFila.set('entidade', 'kit_catalogo')
        itemFila.set('registro_id', kit.id)
        itemFila.set('operacao', 'atualizar')
        itemFila.set('payload', {
          evento: 'kit_catalogo_atualizar',
          entidade: 'kit_catalogo',
          dados: {
            codigo_kit_externo: kit.id,
            descricao: kit.getString('nome'),
            categoria_kit: kit.getString('categoria'),
            itens: itens,
            valor_total: kit.getFloat('preco_total'),
          },
        })
        itemFila.set('status', 'pendente')
        itemFila.set('tentativas', 0)
        itemFila.set('ultimo_erro', '')
        $app.save(itemFila)
      }
    } catch (err) {
      console.error('Erro no dispatch integracao kit_catalogo (atualizar):', err)
    }
  }
  e.next()
}, 'kits_catalogo')
