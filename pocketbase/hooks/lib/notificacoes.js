/**
 * lib/notificacoes.js — notificações para a equipe (coleção notificacoes).
 *
 * Hoje: o cliente aprovou o orçamento (principal ou complementar) e quem fez o orçamento é
 * avisado, no sistema web e no app. Quem decide o destinatário é quem chama; aqui só se grava,
 * conferindo que o usuário ainda tem acesso à loja e sem repetir o aviso do mesmo fato.
 *
 * Nada aqui pode atrapalhar a aprovação: os erros só vão para o log.
 */

/** 1234.5 -> "R$ 1.234,50" */
function moeda(valor) {
  const n = Math.round((Number(valor) || 0) * 100) / 100
  const [inteiro, centavos] = Math.abs(n).toFixed(2).split('.')
  const milhar = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return (n < 0 ? '-' : '') + 'R$ ' + milhar + ',' + centavos
}

/**
 * Título e texto do aviso de orçamento aprovado (lib pura).
 * o: { complementar, numero, cliente, placa, aprovados, total, valor }
 */
function textoOrcamentoAprovado(o) {
  const parcial = o.total > 0 && o.aprovados < o.total
  const tipo = o.complementar ? 'Orçamento complementar' : 'Orçamento'
  const titulo = tipo + (parcial ? ' aprovado em parte' : ' aprovado')
  const quem = String(o.cliente || '').trim() || 'O cliente'
  const placa = String(o.placa || '').trim()
  const doc =
    (o.complementar ? 'o orçamento complementar' : 'o orçamento') + (o.numero ? ' ' + o.numero : '')
  let mensagem = quem + (placa ? ' (' + placa + ')' : '') + ' aprovou ' + doc
  if (parcial) mensagem += ': ' + o.aprovados + ' de ' + o.total + ' itens'
  if (o.valor > 0) mensagem += (parcial ? ', ' : ': ') + moeda(o.valor)
  return { titulo: titulo, mensagem: mensagem + '.' }
}

/** Usuário pelo id ou pelo e-mail (assinaturas.criado_por guarda o e-mail). */
function usuarioPor(ref) {
  const r = String(ref || '').trim()
  if (!r) return null
  try {
    return r.indexOf('@') >= 0
      ? $app.findAuthRecordByEmail('users', r)
      : $app.findRecordById('users', r)
  } catch (_) {
    return null
  }
}

/**
 * Grava a notificação. n: { usuario (registro ou id/e-mail), empresaId, tipo, titulo,
 * mensagem, dados, chave }. Devolve o registro, ou null quando não avisou.
 */
function notificar(n) {
  try {
    const usuario = n.usuario && typeof n.usuario === 'object' ? n.usuario : usuarioPor(n.usuario)
    if (!usuario || !n.empresaId) return null
    const acesso = require(`${__hooks}/lib/acesso.js`)
    if (!acesso.temAcesso(usuario, n.empresaId)) return null
    const chave = String(n.chave || '').slice(0, 200)
    if (chave) {
      try {
        $app.findFirstRecordByFilter('notificacoes', 'usuario_id = {:u} && chave = {:c}', {
          u: usuario.id,
          c: chave,
        })
        return null // já avisou sobre este fato
      } catch (_) {}
    }
    const rec = new Record($app.findCollectionByNameOrId('notificacoes'))
    rec.set('usuario_id', usuario.id)
    rec.set('empresa_id', n.empresaId)
    rec.set('tipo', String(n.tipo || 'aviso').slice(0, 60))
    rec.set('titulo', String(n.titulo || '').slice(0, 200))
    rec.set('mensagem', String(n.mensagem || '').slice(0, 1000))
    rec.set('dados', n.dados || {})
    rec.set('chave', chave)
    $app.save(rec)
    return rec
  } catch (err) {
    console.log('[notificacoes] não foi possível gravar a notificação: ' + err)
    return null
  }
}

/**
 * Orçamento do Dealernet assinado pelo cliente (assinaturas, tipo orcamento): avisa quem fez o
 * orçamento (gravado na lista do agendamento) ou, em orçamentos antigos, quem pediu a
 * assinatura. Na assinatura presencial colhida por quem fez o orçamento não há o que avisar.
 */
function orcamentoDealernetAssinado(ass) {
  try {
    if (ass.getString('tipo') !== 'orcamento' || ass.getString('status') !== 'assinado') return
    const empresaId = ass.getString('empresa_id')
    const numero = ass.getString('referencia')
    const codigo = ass.getString('agendamento_codigo')

    let ag = null
    let orc = null
    if (codigo) {
      try {
        ag = $app.findFirstRecordByFilter(
          'agendamentos',
          'empresa_id = {:e} && codigo_externo = {:c}',
          { e: empresaId, c: codigo },
        )
        const lista = JSON.parse(ag.getString('orcamentos') || '[]') || []
        orc = (Array.isArray(lista) ? lista : []).find((o) => String(o.codigo) === numero) || null
      } catch (_) {}
    }
    const complementar = orc
      ? !!orc.complementar
      : !!ag &&
        !!ag.getString('orcamento_dealernet') &&
        ag.getString('orcamento_dealernet') !== numero

    const autor = usuarioPor(orc && orc.criado_por) || usuarioPor(ass.getString('criado_por'))
    if (!autor) return
    const pediu = usuarioPor(ass.getString('criado_por'))
    if (ass.getString('modo') === 'presencial' && pediu && pediu.id === autor.id) return

    let itens = []
    let decisoes = []
    try {
      itens = JSON.parse(ass.getString('itens') || '[]') || []
      decisoes = JSON.parse(ass.getString('decisoes') || '[]') || []
    } catch (_) {}
    const autorizado = (i) =>
      decisoes.some((d) => d.tipo === i.tipo && String(d.chave) === String(i.chave) && d.autorizado)
    const aprovados = itens.filter(autorizado)
    const valor = aprovados.reduce((s, i) => s + (Number(i.valor) || 0), 0)

    const texto = textoOrcamentoAprovado({
      complementar: complementar,
      numero: numero,
      cliente: ass.getString('signatario_nome').split(' ')[0],
      placa: ag ? ag.getString('placa') : '',
      aprovados: aprovados.length,
      total: itens.length,
      valor: valor,
    })
    notificar({
      usuario: autor,
      empresaId: empresaId,
      tipo: 'orcamento_aprovado',
      titulo: texto.titulo,
      mensagem: texto.mensagem,
      chave: 'assinatura:' + ass.id,
      dados: {
        origem: 'dealernet',
        orcamento: numero,
        complementar: complementar,
        agendamento_codigo: codigo,
        dia: ag ? String(ag.getString('data_agendada') || '').slice(0, 10) : '',
        placa: ag ? ag.getString('placa') : '',
      },
    })
  } catch (err) {
    console.log('[notificacoes] aviso de orçamento assinado: ' + err)
  }
}

/**
 * O.S. do Dealsys aprovada pelo cliente (página /o/:id ou resposta no WhatsApp): avisa quem
 * enviou o orçamento ou, sem esse registro, quem criou a O.S.
 */
function ordemAprovada(osId) {
  try {
    const os = $app.findRecordById('ordens_servico', osId)
    const status = os.getString('status')
    if (status !== 'aprovado' && status !== 'parcialmente_aprovado') return
    const autor =
      usuarioPor(os.getString('orcamento_por')) || usuarioPor(os.getString('criado_por'))
    if (!autor) return

    let cliente = ''
    let placa = ''
    try {
      cliente = $app
        .findRecordById('clientes', os.getString('cliente_id'))
        .getString('nome')
        .split(' ')[0]
    } catch (_) {}
    try {
      placa = $app.findRecordById('veiculos', os.getString('veiculo_id')).getString('placa')
    } catch (_) {}
    let total = 0
    let aprovados = 0
    ;['servicos_os', 'pecas_os'].forEach((colecao) => {
      $app
        .findRecordsByFilter(colecao, 'ordem_id = {:o}', '', 500, 0, { o: os.id })
        .forEach((r) => {
          total++
          if (r.getString('status') === 'aprovado') aprovados++
        })
    })
    // A O.S. do Dealsys tem um orçamento só (o complementar existe no fluxo do Dealernet).
    const texto = textoOrcamentoAprovado({
      complementar: false,
      numero: '',
      cliente: cliente,
      placa: placa,
      aprovados: status === 'aprovado' ? total : aprovados,
      total: total,
      valor: os.getFloat('valor_aprovado'),
    })
    notificar({
      usuario: autor,
      empresaId: os.getString('empresa_id'),
      tipo: 'orcamento_aprovado',
      titulo: texto.titulo,
      mensagem: texto.mensagem,
      chave: 'os:' + os.id + ':' + status,
      dados: { origem: 'dealsys', os_id: os.id, placa: placa },
    })
  } catch (err) {
    console.log('[notificacoes] aviso de O.S. aprovada: ' + err)
  }
}

/**
 * Guarda na O.S. do Dealsys o usuário logado: criado_por na criação; orcamento_por quando o
 * orçamento vai para o cliente aprovar (status aguardando_aprovacao).
 */
function marcarAutor(os, auth, campo) {
  try {
    if (!auth || auth.collection().name !== 'users') return
    if (campo === 'criado_por' && os.getString('criado_por')) return
    if (campo === 'orcamento_por' && os.getString('status') !== 'aguardando_aprovacao') return
    os.set(campo, auth.id)
  } catch (_) {}
}

module.exports = {
  marcarAutor,
  moeda,
  textoOrcamentoAprovado,
  usuarioPor,
  notificar,
  orcamentoDealernetAssinado,
  ordemAprovada,
}
