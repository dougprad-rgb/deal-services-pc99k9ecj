/**
 * app_offline.pb.js — o que o app nativo grava sem internet e envia ao reconectar.
 *
 *  POST /backend/v1/app/checklist
 *    { id_local, empresa_id, agendamento_id?, placa, marca, modelo, ano, cor, km,
 *      cliente_nome, cliente_telefone, cliente_email, cliente_documento?, consultor_nome, status,
 *      data_entrada, itens_checklist, fotos_veiculo, reclamacao_cliente? }
 *  Cria (ou acha) cliente e veículo e abre a O.S. do checklist numa transação só; marca o
 *  agendamento como atendido. As fotos já chegam enviadas (refs pbfile:). Idempotente pelo
 *  id_local: o mesmo envio repetido devolve a O.S. já criada. Checklist revisto (outro id_local,
 *  mesmo agendamento) atualiza a O.S. do agendamento em vez de abrir outra; depois que o
 *  orçamento saiu de rascunho/em andamento, a revisão é recusada.
 */
routerAdd(
  'POST',
  '/backend/v1/app/checklist',
  (e) => {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    const b = e.requestInfo().body || {}
    const empresaId = String(b.empresa_id || '')
    const idLocal = String(b.id_local || '').trim()
    if (!empresaId || !idLocal) {
      return e.json(400, { success: false, mensagem: 'Empresa e identificador são obrigatórios.' })
    }
    if (!acesso.temAcesso(e.auth, empresaId)) {
      return e.json(403, { success: false, mensagem: 'Você não tem acesso a esta empresa.' })
    }
    if (!acesso.pode(e.auth, empresaId, 'operacao')) return acesso.semPermissao(e, 'operacao')
    const semLic = require(`${__hooks}/lib/licenca.js`).exigirLicenca(e, empresaId)
    if (semLic) return semLic

    let ja = null
    try {
      ja = $app.findFirstRecordByFilter('ordens_servico', 'id_local = {:id}', { id: idLocal })
    } catch (_) {}
    if (ja) {
      // Reenvio da mesma loja devolve a O.S.; de outra loja não revela nada.
      if (ja.getString('empresa_id') !== empresaId) {
        return e.json(409, { success: false, mensagem: 'Identificador do checklist já usado.' })
      }
      return e.json(200, { success: true, os_id: ja.id, repetido: true })
    }

    // Placa canônica (regra nacional: um veículo por placa): maiúsculas, sem hífen nem espaço,
    // igual ao web. Grava e busca sempre assim, para o índice único barrar duplicata.
    const placa = String(b.placa || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
    const nome = String(b.cliente_nome || '').trim()
    const telefone = String(b.cliente_telefone || '').trim()
    if (!placa || !nome || !telefone) {
      return e.json(400, {
        success: false,
        mensagem: 'Placa, nome do cliente e telefone são obrigatórios.',
      })
    }
    const itens = Array.isArray(b.itens_checklist) ? b.itens_checklist : []
    // Fotos ainda no aparelho não podem virar O.S.: o app envia as fotos antes.
    const texto = JSON.stringify(itens) + JSON.stringify(b.fotos_veiculo || [])
    if (texto.indexOf('file://') >= 0 || texto.indexOf('"ph://') >= 0) {
      return e.json(400, { success: false, mensagem: 'Há fotos que ainda não foram enviadas.' })
    }
    const inteiro = (v) => {
      const n = parseInt(v, 10)
      return isNaN(n) ? 0 : n
    }

    let osId = ''
    let revisto = false
    try {
      $app.runInTransaction((tx) => {
        let cliente = null
        try {
          cliente = tx.findFirstRecordByFilter('clientes', 'empresa_id = {:e} && telefone = {:t}', {
            e: empresaId,
            t: telefone,
          })
        } catch (_) {}
        if (!cliente) {
          cliente = new Record(tx.findCollectionByNameOrId('clientes'))
          cliente.set('empresa_id', empresaId)
          cliente.set('telefone', telefone)
        }
        cliente.set('nome', nome)
        if (b.cliente_email) cliente.set('email', String(b.cliente_email).trim())
        // CPF/CNPJ: senha dos links enviados ao cliente (6 primeiros dígitos).
        const documento = String(b.cliente_documento || '').replace(/\D/g, '')
        if (documento.length === 11 || documento.length === 14) cliente.set('documento', documento)
        tx.save(cliente)

        // Placa é um único veículo no país: busca pela placa (sem filtrar empresa) e reaproveita,
        // para nunca criar um segundo veículo com a mesma placa.
        let veiculo = null
        try {
          veiculo = tx.findFirstRecordByFilter('veiculos', 'placa = {:p}', { p: placa })
        } catch (_) {}
        if (!veiculo) {
          veiculo = new Record(tx.findCollectionByNameOrId('veiculos'))
          veiculo.set('empresa_id', empresaId)
          veiculo.set('placa', placa)
          veiculo.set('cliente_id', cliente.id)
        }
        if (b.marca) veiculo.set('marca', String(b.marca))
        if (b.modelo) veiculo.set('modelo', String(b.modelo))
        if (inteiro(b.ano)) veiculo.set('ano', inteiro(b.ano))
        if (b.cor) veiculo.set('cor', String(b.cor))
        if (inteiro(b.km)) veiculo.set('quilometragem', inteiro(b.km))
        tx.save(veiculo)

        let agendamento = null
        if (b.agendamento_id) {
          try {
            agendamento = tx.findRecordById('agendamentos', String(b.agendamento_id))
            if (agendamento.getString('empresa_id') !== empresaId) agendamento = null
          } catch (_) {}
        }

        // Um agendamento, uma O.S.: o checklist revisto atualiza a que já existe.
        let os = null
        if (agendamento) {
          try {
            os = tx.findFirstRecordByFilter(
              'ordens_servico',
              'empresa_id = {:e} && agendamento_id = {:a}',
              { e: empresaId, a: agendamento.id },
            )
          } catch (_) {}
        }
        if (os) {
          const st = os.getString('status')
          if (st !== 'rascunho' && st !== 'em_andamento') {
            throw new Error('REVISAO_RECUSADA')
          }
        } else {
          os = new Record(tx.findCollectionByNameOrId('ordens_servico'))
          os.set('id_local', idLocal)
          os.set('status', b.status === 'em_andamento' ? 'em_andamento' : 'rascunho')
          os.set('empresa_id', empresaId)
          os.set('data_entrada', b.data_entrada || new Date().toISOString())
          os.set('valor_total', 0)
          os.set('token_aprovacao', $security.randomString(32))
          os.set('status_envio_whatsapp', 'pendente')
          if (agendamento) os.set('agendamento_id', agendamento.id)
          require(`${__hooks}/lib/notificacoes.js`).marcarAutor(os, e.auth, 'criado_por')
        }
        os.set('cliente_id', cliente.id)
        os.set('veiculo_id', veiculo.id)
        os.set('itens_checklist', itens)
        os.set('fotos_veiculo', Array.isArray(b.fotos_veiculo) ? b.fotos_veiculo : [])
        if (b.consultor_nome) os.set('consultor_nome', String(b.consultor_nome))
        // O que o cliente relatou no balcão; a revisão do checklist pode corrigir ou apagar.
        if (b.reclamacao_cliente !== undefined) {
          os.set('reclamacao_cliente', String(b.reclamacao_cliente || '').trim().slice(0, 1000))
        }
        revisto = !os.isNew()
        tx.save(os)
        osId = os.id

        if (agendamento) {
          agendamento.set('status', 'atendido')
          tx.save(agendamento)
        }
      })
    } catch (err) {
      if (String(err).indexOf('REVISAO_RECUSADA') >= 0) {
        return e.json(409, {
          success: false,
          mensagem:
            'O orçamento deste agendamento já foi enviado: o checklist não pode mais ser alterado pelo app.',
        })
      }
      return e.json(500, {
        success: false,
        mensagem: 'Não foi possível gravar o checklist: ' + err,
      })
    }
    return e.json(200, { success: true, os_id: osId, revisto: revisto })
  },
  $apis.requireAuth(),
)

/**
 *  POST /backend/v1/app/oficina — uma operação feita na Oficina do app (com ou sem internet).
 *    { op: 'status', empresa_id, os_id, status }
 *    { op: 'item', empresa_id, os_id, tipo: 'servico'|'peca', id_local, descricao, valor, quantidade }
 *    { op: 'remover_item', empresa_id, os_id, tipo, id?, id_local? }
 *    { op: 'aprovar', empresa_id, os_id }
 *    { op: 'recusar', empresa_id, os_id, motivo_perda_consultor, motivo_recusa? }
 *  Itens são idempotentes pelo id_local; remover o que já não existe não é erro. Depois de
 *  mexer nos itens o total da O.S. é recalculado.
 */
routerAdd(
  'POST',
  '/backend/v1/app/oficina',
  (e) => {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    const b = e.requestInfo().body || {}
    const empresaId = String(b.empresa_id || '')
    if (!acesso.temAcesso(e.auth, empresaId)) {
      return e.json(403, { success: false, mensagem: 'Você não tem acesso a esta empresa.' })
    }
    if (!acesso.pode(e.auth, empresaId, 'operacao')) return acesso.semPermissao(e, 'operacao')
    const semLic = require(`${__hooks}/lib/licenca.js`).exigirLicenca(e, empresaId)
    if (semLic) return semLic

    let os
    try {
      os = $app.findRecordById('ordens_servico', String(b.os_id || ''))
    } catch (_) {
      return e.json(404, {
        success: false,
        mensagem: 'O.S. não encontrada (pode ter sido excluída).',
      })
    }
    if (os.getString('empresa_id') !== empresaId) {
      return e.json(403, { success: false, mensagem: 'A O.S. é de outra loja.' })
    }

    const STATUS = [
      'rascunho',
      'em_andamento',
      'aguardando_pecas',
      'pronto_para_orcamento',
      'aguardando_aprovacao',
      'aprovado',
      'recusado',
      'concluido',
      'parcialmente_aprovado',
    ]
    const colecao = b.tipo === 'peca' ? 'pecas_os' : 'servicos_os'
    const numero = (v, padrao) => {
      const n = parseFloat(String(v).replace(',', '.'))
      return isNaN(n) ? padrao : n
    }

    const recalcular = () => {
      let total = 0
      $app
        .findRecordsByFilter('servicos_os', 'ordem_id = {:o}', '', 1000, 0, { o: os.id })
        .forEach((s) => (total += s.getFloat('valor') * (s.getFloat('quantidade') || 1)))
      $app
        .findRecordsByFilter('pecas_os', 'ordem_id = {:o}', '', 1000, 0, { o: os.id })
        .forEach((p) => (total += p.getFloat('valor_unitario') * (p.getFloat('quantidade') || 1)))
      os.set('valor_total', Math.round(total * 100) / 100)
      $app.save(os)
      return os.getFloat('valor_total')
    }

    if (b.op === 'status') {
      if (STATUS.indexOf(b.status) < 0) {
        return e.json(400, { success: false, mensagem: 'Situação inválida: ' + b.status })
      }
      const antes = os.getString('status')
      os.set('status', b.status)
      if (antes !== b.status) {
        require(`${__hooks}/lib/notificacoes.js`).marcarAutor(os, e.auth, 'orcamento_por')
      }
      $app.save(os)
      return e.json(200, { success: true, status: b.status })
    }

    // Aprovar / recusar o orçamento inteiro: mesmas regras da tela Orçamentos do sistema web.
    if (b.op === 'aprovar' || b.op === 'recusar') {
      const MOTIVOS = [
        'preco_elevado',
        'concorrencia',
        'cliente_desistiu',
        'sem_prazo',
        'divergencia_diagnostico',
        'sem_peca_disponivel',
        'outro',
      ]
      const aprovar = b.op === 'aprovar'
      if (!aprovar && MOTIVOS.indexOf(b.motivo_perda_consultor) < 0) {
        return e.json(400, { success: false, mensagem: 'Selecione o motivo da venda perdida.' })
      }
      const situacao = aprovar ? 'aprovado' : 'recusado'
      ;['servicos_os', 'pecas_os'].forEach((c) =>
        $app.findRecordsByFilter(c, 'ordem_id = {:o}', '', 1000, 0, { o: os.id }).forEach((r) => {
          r.set('status', situacao)
          $app.save(r)
        }),
      )
      os.set('status', situacao)
      if (aprovar) {
        os.set('valor_aprovado', os.getFloat('valor_total'))
      } else {
        os.set('valor_aprovado', 0)
        os.set('motivo_recusa', String(b.motivo_recusa || '').trim() || 'Recusado pelo cliente')
        os.set('motivo_perda_consultor', b.motivo_perda_consultor)
      }
      $app.save(os)
      return e.json(200, { success: true, status: situacao })
    }

    if (b.op === 'item') {
      const idLocal = String(b.id_local || '').trim()
      const descricao = String(b.descricao || '').trim()
      if (!idLocal || !descricao) {
        return e.json(400, {
          success: false,
          mensagem: 'Descrição e identificador são obrigatórios.',
        })
      }
      let rec = null
      try {
        rec = $app.findFirstRecordByFilter(colecao, 'id_local = {:id}', { id: idLocal })
      } catch (_) {}
      if (rec && rec.getString('ordem_id') !== os.id) {
        return e.json(409, { success: false, mensagem: 'Identificador do item já usado.' })
      }
      if (!rec) {
        rec = new Record($app.findCollectionByNameOrId(colecao))
        rec.set('id_local', idLocal)
        rec.set('ordem_id', os.id)
        rec.set('empresa_id', empresaId)
        rec.set('descricao', descricao)
        rec.set('quantidade', numero(b.quantidade, 1) || 1)
        rec.set(colecao === 'pecas_os' ? 'valor_unitario' : 'valor', numero(b.valor, 0))
        rec.set('status', 'pendente')
        $app.save(rec)
      }
      return e.json(200, { success: true, id: rec.id, valor_total: recalcular() })
    }

    if (b.op === 'remover_item') {
      let rec = null
      try {
        rec = b.id
          ? $app.findRecordById(colecao, String(b.id))
          : $app.findFirstRecordByFilter(colecao, 'id_local = {:id}', {
              id: String(b.id_local || ''),
            })
      } catch (_) {}
      if (rec && rec.getString('ordem_id') === os.id) $app.delete(rec)
      return e.json(200, { success: true, valor_total: recalcular() })
    }

    return e.json(400, { success: false, mensagem: 'Operação desconhecida: ' + b.op })
  },
  $apis.requireAuth(),
)
