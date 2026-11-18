/**
 * aprovacao_publica.pb.js — página pública de aprovação do orçamento (/o/:id?token=), sem
 * login. As coleções não têm mais acesso público: só estas rotas, que conferem o
 * token_aprovacao no servidor e devolvem apenas aquela O.S.
 *
 *  Senha (lib/senha_link.js): 6 primeiros dígitos do CPF/CNPJ do cliente ou, sem documento,
 *  4 últimos do celular — em ?senha= ou { senha }. Sem ela: 401 { exige_senha, senha_tipo }.
 *
 *  GET  /backend/v1/aprovacao/{id}?token=&senha=
 *    { ordem, empresa, servicos, pecas } — só o que a página mostra.
 *  POST /backend/v1/aprovacao/{id}  { token, aprovados: [ids de serviços e peças], motivo? }
 *    O servidor marca cada item, calcula o valor aprovado e a situação (aprovado,
 *    parcialmente_aprovado ou recusado). Decisão já registrada não muda mais.
 */

routerAdd('GET', '/backend/v1/aprovacao/{id}', (e) => {
  const aprovacao = require(`${__hooks}/lib/aprovacao.js`)
  const os = aprovacao.ordemDoToken(e)
  if (!os) return e.json(404, { mensagem: 'Orçamento não encontrado ou token inválido.' })
  const recusa = aprovacao.exigirSenha(e, os)
  if (recusa) return e.json(recusa.status, recusa.corpo)

  const ler = (colecao, id) => {
    try {
      return id ? $app.findRecordById(colecao, id) : null
    } catch (_) {
      return null
    }
  }
  const cli = ler('clientes', os.getString('cliente_id'))
  const vei = ler('veiculos', os.getString('veiculo_id'))
  const emp = ler('empresas', os.getString('empresa_id'))
  const itens = (colecao, campoValor) =>
    $app
      .findRecordsByFilter(colecao, 'ordem_id = {:o}', 'created', 500, 0, { o: os.id })
      .map((r) => {
        const item = {
          id: r.id,
          descricao: r.getString('descricao'),
          quantidade: r.getFloat('quantidade') || 1,
          status: r.getString('status'),
        }
        item[campoValor] = r.getFloat(campoValor)
        return item
      })

  return e.json(200, {
    ordem: {
      id: os.id,
      status: os.getString('status'),
      valor_total: os.getFloat('valor_total'),
      valor_aprovado: os.getFloat('valor_aprovado'),
      data_entrada: os.getString('data_entrada'),
      expand: {
        // Só o primeiro nome e o telefone mascarado: o link pode ser repassado.
        cliente_id: cli
          ? {
              nome: cli.getString('nome').split(' ')[0],
              telefone: cli.getString('telefone').replace(/\d(?=\d{4})/g, '•'),
            }
          : null,
        veiculo_id: vei
          ? {
              marca: vei.getString('marca'),
              modelo: vei.getString('modelo'),
              placa: vei.getString('placa'),
              ano: vei.getInt('ano'),
              cor: vei.getString('cor'),
              quilometragem: vei.getInt('quilometragem'),
            }
          : null,
      },
    },
    empresa: emp
      ? { nome: emp.getString('nome'), telefone_whatsapp: emp.getString('telefone_whatsapp') }
      : null,
    servicos: itens('servicos_os', 'valor'),
    pecas: itens('pecas_os', 'valor_unitario'),
  })
})

routerAdd('POST', '/backend/v1/aprovacao/{id}', (e) => {
  const aprovacao = require(`${__hooks}/lib/aprovacao.js`)
  const os = aprovacao.ordemDoToken(e)
  if (!os) return e.json(404, { mensagem: 'Orçamento não encontrado ou token inválido.' })
  const recusa = aprovacao.exigirSenha(e, os)
  if (recusa) return e.json(recusa.status, recusa.corpo)
  if (aprovacao.DECIDIDA.indexOf(os.getString('status')) >= 0) {
    return e.json(409, { mensagem: 'A decisão sobre este orçamento já foi registrada.' })
  }

  const body = e.requestInfo().body || {}
  const aprovados = Array.isArray(body.aprovados) ? body.aprovados.map(String) : []
  let total = 0
  let valorAprovado = 0
  let quantos = 0

  $app.runInTransaction((tx) => {
    ;[
      ['servicos_os', 'valor'],
      ['pecas_os', 'valor_unitario'],
    ].forEach(([colecao, campoValor]) => {
      tx.findRecordsByFilter(colecao, 'ordem_id = {:o}', '', 500, 0, { o: os.id }).forEach((r) => {
        const valor = r.getFloat(campoValor) * (r.getFloat('quantidade') || 1)
        const aprovado = aprovados.indexOf(r.id) >= 0
        total++
        if (aprovado) {
          quantos++
          valorAprovado += valor
        }
        r.set('status', aprovado ? 'aprovado' : 'recusado')
        tx.save(r)
      })
    })

    const situacao =
      quantos === 0 ? 'recusado' : quantos < total ? 'parcialmente_aprovado' : 'aprovado'
    const ordem = tx.findRecordById('ordens_servico', os.id)
    ordem.set('status', situacao)
    ordem.set('valor_aprovado', Math.round(valorAprovado * 100) / 100)
    if (situacao !== 'recusado') ordem.set('status_envio_whatsapp', 'entregue')
    if (quantos < total) {
      ordem.set(
        'motivo_recusa',
        String(body.motivo || '')
          .trim()
          .slice(0, 1000) || 'Itens recusados pelo cliente na página web',
      )
    }
    tx.save(ordem)
  })

  // Quem fez o orçamento recebe o aviso (aprovação total ou parcial).
  require(`${__hooks}/lib/notificacoes.js`).ordemAprovada(os.id)

  const final = $app.findRecordById('ordens_servico', os.id)
  return e.json(200, {
    status: final.getString('status'),
    valor_aprovado: final.getFloat('valor_aprovado'),
  })
})
