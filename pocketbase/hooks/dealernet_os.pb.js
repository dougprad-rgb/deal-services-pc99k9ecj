/**
 * O.S. do Dealernet no Dealsys: POST /backend/v1/dealernet/os, com `acao`:
 *
 *   listar       O.S. da loja (período de até 31 dias, placa ou número) — consulta
 *   detalhe      uma O.S. (pela chave) com notas e apontamentos — consulta
 *   apoio        mecânicos (PRD) da loja, motivos de parada e condições de pagamento — consulta
 *   impressao    PDF da O.S. no modelo de impressão do Dealernet (SOLICITACAOIMPRESSAOOS) — consulta
 *   iniciar      começa o apontamento: abre a marcação no Dealernet (OFICINAMARCACAO sem fim)
 *   parar        pausa ou finaliza: o período completo vai ao Dealernet (OFICINAMARCACAO)
 *   reenviar     tenta de novo um apontamento que deu erro
 *   descartar    tira um apontamento com erro (ex.: mecânico que o Dealernet não aceita)
 *   encerrar     encerra a O.S. num Tipo de O.S. (OFICINAENCERRA) — gestão
 *   emitir_nota  nota fiscal da O.S. (NFOFICINA) — gestão
 *   faturar      faturamento da O.S. pelo aws_faturamento (OSFATURAR) — gestão
 *   cancelar     cancela a O.S. num Tipo de O.S. (OSCANCELA) — gestão
 *   reabrir      reabre a O.S. num Tipo de O.S. (OSREABRIR) — gestão
 *
 * O Tipo de O.S. só é encerrado com a O.S. assinada pelo cliente (assinaturas, tipo "os",
 * referência = chave da O.S.).
 *
 * Consultas e apontamento: todos os perfis; encerrar, nota, faturar, cancelar e reabrir:
 * administrador e gerente. As três do aws_faturamento só respondem com o webservice ligado na
 * Integração Dealernet (eventos_habilitados.ws_faturamento).
 * Toda gravação no Dealernet fica em integracoes_logs (entidade "os").
 */
routerAdd(
  'POST',
  '/backend/v1/dealernet/os',
  (e) => {
    const wf = require(`${__hooks}/lib/dealernet.js`)
    const fs = require(`${__hooks}/lib/fastservice.js`)
    const acesso = require(`${__hooks}/lib/acesso.js`)
    const body = e.requestInfo().body || {}
    const acao = String(body.acao || '')
    const empresaId = String(body.empresa_id || '')

    if (!acesso.temAcesso(e.auth, empresaId)) {
      return e.json(403, { success: false, mensagem: 'Você não tem acesso a esta empresa.' })
    }
    const PERMISSAO = {
      encerrar: 'vendas',
      emitir_nota: 'vendas',
      faturar: 'vendas',
      cancelar: 'vendas',
      reabrir: 'vendas',
    }
    const permissao = PERMISSAO[acao] || 'operacao'
    if (!acesso.pode(e.auth, empresaId, permissao)) return acesso.semPermissao(e, permissao)
    const semLic = require(`${__hooks}/lib/licenca.js`).exigirLicenca(e, empresaId)
    if (semLic) return semLic

    let cfg
    try {
      cfg = wf.carregarConfig(empresaId)
    } catch (err) {
      return e.json(200, { success: false, mensagem: err.message || String(err) })
    }
    cfg.forcar = !!body.forcar
    const inteiro = (v) => parseInt(v, 10) || 0

    const loja = fs.documentoDaLoja(cfg)
    if (!loja.documento) return e.json(200, { success: false, mensagem: loja.erro })

    const log = (sucesso, registro, mensagem, enviado, recebido) => {
      try {
        const l = new Record($app.findCollectionByNameOrId('integracoes_logs'))
        l.set('empresa_id', empresaId)
        l.set('direcao', 'envio')
        l.set('entidade', 'os')
        l.set('registro_id', String(registro))
        l.set('status', sucesso ? 'sucesso' : 'erro')
        l.set('mensagem', String(mensagem || '').slice(0, 1000))
        l.set('payload_enviado', enviado)
        l.set('payload_recebido', recebido)
        $app.save(l)
      } catch (_) {}
    }

    const apontamentosDa = (osChave) => {
      let lista = []
      try {
        lista = $app.findRecordsByFilter(
          'os_apontamentos',
          'empresa_id = {:e} && os_chave = {:o}',
          '-inicio',
          200,
          0,
          { e: empresaId, o: inteiro(osChave) },
        )
      } catch (_) {}
      return lista.map((a) => ({
        id: a.id,
        servico_chave: a.getInt('servico_chave'),
        produtivo_codigo: a.getInt('produtivo_codigo'),
        produtivo_nome: a.getString('produtivo_nome'),
        inicio: a.getString('inicio'),
        fim: a.getString('fim'),
        motivo_descricao: a.getString('motivo_descricao'),
        motivo_tipo: a.getString('motivo_tipo'),
        situacao: a.getString('situacao'),
        mensagem: a.getString('mensagem'),
      }))
    }

    /** O.S. assinada pelo cliente no Dealsys (exigida para encerrar o Tipo de O.S.). */
    const osAssinada = (osChave) => {
      try {
        $app.findFirstRecordByFilter(
          'assinaturas',
          "empresa_id = {:e} && tipo = 'os' && referencia = {:r} && status = 'assinado'",
          { e: empresaId, r: String(inteiro(osChave)) },
        )
        return true
      } catch (_) {
        return false
      }
    }

    // ------------------------------------------------------------------ consultas
    if (acao === 'listar') {
      const hoje = new Date().toISOString().slice(0, 10)
      const filtro = {
        numero: inteiro(body.numero) || 0,
        placa: String(body.placa || '')
          .replace(/[^A-Za-z0-9]/g, '')
          .toUpperCase(),
        de: String(body.de || ''),
        ate: String(body.ate || hoje),
      }
      if (!filtro.numero && !filtro.placa) {
        if (!filtro.de) {
          filtro.de = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)
        }
        const dias = (new Date(filtro.ate) - new Date(filtro.de)) / 86400000
        if (!(dias >= 0) || dias > 31) {
          return e.json(200, { success: false, mensagem: 'Escolha um período de até 31 dias.' })
        }
      }
      let r
      if ((filtro.numero || filtro.placa) && !filtro.de) {
        // O Dealernet exige data inicial e aceita no máximo 2 meses: busca por número ou
        // placa sem período percorre janelas de 60 dias para trás (até 1 ano) até achar.
        const dia = 86400000
        let fim = new Date(filtro.ate + 'T12:00:00Z').getTime()
        for (let i = 0; i < 6; i++) {
          const ini = fim - 59 * dia
          r = fs.consultarOS(cfg, loja.documento, {
            numero: filtro.numero,
            placa: filtro.placa,
            de: new Date(ini).toISOString().slice(0, 10),
            ate: new Date(fim).toISOString().slice(0, 10),
          })
          if (!r.ok || r.lista.length) break
          fim = ini - dia
        }
      } else {
        r = fs.consultarOS(cfg, loja.documento, filtro)
      }
      if (!r.ok) return e.json(200, { success: false, mensagem: r.erro, ordens: [] })
      // Apontamentos em andamento no Dealsys aparecem junto da O.S.
      const ordens = r.lista
        .map((o) => {
          const abertos = apontamentosDa(o.chave).filter((a) => a.situacao === 'em_andamento')
          // Com o tipo encerrado, a nota é emitida no Dealernet: a lista mostra se já saiu.
          const notas = o.tipos.some((t) => t.encerrada_em)
            ? fs.notasDaOS(cfg, loja.documento, o).notas
            : []
          return Object.assign(o, {
            notas: notas,
            assinada: osAssinada(o.chave),
            em_andamento: abertos.length,
            mecanicos: abertos
              .map((a) => a.produtivo_nome)
              .filter((n, i, l) => n && l.indexOf(n) === i),
          })
        })
        .sort((a, b) => (b.data || '').localeCompare(a.data || ''))
      return e.json(200, { success: true, ordens: ordens, aviso: ordens.length ? '' : r.erro })
    }

    if (acao === 'detalhe') {
      const r = fs.consultarOS(cfg, loja.documento, { chave: inteiro(body.chave) })
      const os = r.ok ? r.lista[0] : null
      if (!os) {
        return e.json(200, {
          success: false,
          mensagem: r.erro || 'O.S. não encontrada no Dealernet.',
        })
      }
      const notas = fs.notasDaOS(cfg, loja.documento, os)
      os.assinada = osAssinada(os.chave)
      return e.json(200, {
        success: true,
        os: os,
        notas: notas.notas,
        apontamentos: apontamentosDa(os.chave),
      })
    }

    // PDF da O.S. no modelo de impressão do Dealernet (FastService). Pela chave (descobre o
    // número e o Tipo de O.S.) ou pelo número + sigla. Consulta: não grava nada.
    if (acao === 'impressao') {
      let numero = inteiro(body.numero)
      let sigla = String(body.tipo_os_sigla || '').trim()
      if (!numero || !sigla) {
        const r = fs.consultarOS(cfg, loja.documento, { chave: inteiro(body.chave) })
        const os = r.ok ? r.lista[0] : null
        if (!os) {
          return e.json(200, { success: false, mensagem: r.erro || 'O.S. não encontrada.' })
        }
        numero = numero || os.numero
        sigla = sigla || ((os.tipos || [])[0] || {}).sigla || ''
      }
      const p = fs.impressaoOS(cfg, loja.documento, numero, sigla)
      // App: o PDF abre no navegador do aparelho, que não leva o login. Fica guardado por 5
      // minutos atrás de um link de uso único (GET /backend/v1/dealernet/os-pdf?chave=).
      if (p.ok && body.link) {
        const chave = $security.randomString(40)
        $app
          .store()
          .set(
            'ospdf:' + chave,
            JSON.stringify({ nome: p.nome, pdf: p.pdf, expira: Date.now() + 300000 }),
          )
        return e.json(200, {
          success: true,
          mensagem: '',
          nome: p.nome,
          url: '/backend/v1/dealernet/os-pdf?chave=' + chave,
        })
      }
      return e.json(200, {
        success: p.ok,
        mensagem: p.ok ? '' : p.erro,
        nome: p.nome,
        pdf: p.pdf,
      })
    }

    if (acao === 'apoio') {
      const p = fs.produtivos(cfg, loja.documento)
      const m = fs.motivosParada(cfg)
      const pode = acesso.pode(e.auth, empresaId, 'vendas')
      const c = pode ? fs.condicoesPagamento(cfg, loja.documento) : { lista: [] }
      return e.json(200, {
        success: true,
        produtivos: p.lista,
        motivos: m.lista,
        condicoes: c.lista,
        faturamento_ws: pode && cfg.wsFaturamento,
        aviso: p.erro || m.erro || p.aviso || '',
      })
    }

    // ------------------------------------------------------------------ apontamento
    if (acao === 'iniciar') {
      const osChave = inteiro(body.os_chave)
      const servico = inteiro(body.servico_chave)
      const produtivo = inteiro(body.produtivo_codigo)
      if (!osChave || !servico || !produtivo) {
        return e.json(400, {
          success: false,
          mensagem: 'Informe a O.S., o serviço e o mecânico.',
        })
      }
      let aberto = null
      try {
        aberto = $app.findFirstRecordByFilter(
          'os_apontamentos',
          "empresa_id = {:e} && produtivo_codigo = {:p} && situacao = 'em_andamento'",
          { e: empresaId, p: produtivo },
        )
      } catch (_) {}
      if (aberto) {
        return e.json(200, {
          success: false,
          mensagem:
            'Este mecânico já está com um serviço em andamento (O.S. ' +
            aberto.getInt('os_numero') +
            ' — ' +
            aberto.getString('servico_descricao') +
            '). Pause ou finalize antes.',
        })
      }
      // O início vai ao Dealernet na hora: a marcação fica aberta lá, e um mecânico que o
      // Dealernet não aceita nesta loja é recusado antes de começar.
      const inicio = new Date().toISOString()
      const nome = String(body.produtivo_nome || '').slice(0, 200)
      const r = fs.apontar(cfg, {
        os_chave: osChave,
        servico_chave: servico,
        inicio: inicio,
        fim: '',
        motivo: 0,
        produtivo_codigo: produtivo,
        produtivo_identificador: String(body.produtivo_identificador || ''),
      })
      log(
        r.ok,
        inteiro(body.os_numero) || osChave,
        r.ok ? 'Início do apontamento enviado' : r.erro,
        {
          operacao: 'OFICINAMARCACAO',
          servico: servico,
          produtivo: produtivo,
          inicio: inicio,
          fim: '',
        },
        { mensagem: r.mensagem || r.erro },
      )
      if (!r.ok) {
        return e.json(200, {
          success: false,
          mensagem:
            'O Dealernet não iniciou o serviço para ' + (nome || 'este mecânico') + ': ' + r.erro,
          apontamentos: apontamentosDa(osChave),
        })
      }

      const a = new Record($app.findCollectionByNameOrId('os_apontamentos'))
      a.set('empresa_id', empresaId)
      a.set('os_chave', osChave)
      a.set('os_numero', inteiro(body.os_numero))
      a.set('servico_chave', servico)
      a.set('servico_descricao', String(body.servico_descricao || '').slice(0, 300))
      a.set('produtivo_codigo', produtivo)
      a.set('produtivo_nome', nome)
      a.set('produtivo_identificador', String(body.produtivo_identificador || '').slice(0, 100))
      if (e.auth && e.auth.collection().name === 'users') a.set('usuario_id', e.auth.id)
      a.set('inicio', inicio)
      a.set('situacao', 'em_andamento')
      $app.save(a)
      return e.json(200, { success: true, apontamentos: apontamentosDa(osChave) })
    }

    /** Envia o período ao Dealernet e guarda o resultado no apontamento. */
    const enviarApontamento = (a) => {
      const dados = {
        os_chave: a.getInt('os_chave'),
        servico_chave: a.getInt('servico_chave'),
        inicio: a.getString('inicio'),
        fim: a.getString('fim'),
        motivo: a.getInt('motivo_codigo'),
        produtivo_codigo: a.getInt('produtivo_codigo'),
        produtivo_identificador: a.getString('produtivo_identificador'),
      }
      const r = fs.apontar(cfg, dados)
      a.set('situacao', r.ok ? 'enviado' : 'erro')
      a.set('mensagem', String(r.ok ? r.mensagem || '' : r.erro).slice(0, 1000))
      $app.save(a)
      log(
        r.ok,
        a.getInt('os_numero') || a.getInt('os_chave'),
        r.ok ? 'Apontamento enviado' : r.erro,
        {
          operacao: 'OFICINAMARCACAO',
          apontamento: a.id,
          servico: dados.servico_chave,
          produtivo: dados.produtivo_codigo,
          inicio: dados.inicio,
          fim: dados.fim,
          motivo: dados.motivo,
        },
        { mensagem: r.mensagem || r.erro },
      )
      return r
    }

    if (acao === 'parar' || acao === 'reenviar' || acao === 'descartar') {
      let a
      try {
        a = $app.findRecordById('os_apontamentos', String(body.apontamento_id || ''))
      } catch (_) {
        return e.json(404, { success: false, mensagem: 'Apontamento não encontrado.' })
      }
      if (a.getString('empresa_id') !== empresaId) {
        return e.json(404, { success: false, mensagem: 'Apontamento não encontrado.' })
      }
      if (acao === 'descartar') {
        if (a.getString('situacao') !== 'erro') {
          return e.json(200, {
            success: false,
            mensagem: 'Só apontamentos com erro podem ser descartados.',
          })
        }
        const osChave = a.getInt('os_chave')
        log(
          true,
          a.getInt('os_numero') || osChave,
          'Apontamento com erro descartado',
          {
            operacao: 'descartar',
            apontamento: a.id,
            produtivo: a.getInt('produtivo_codigo'),
            inicio: a.getString('inicio'),
            fim: a.getString('fim'),
          },
          { mensagem: a.getString('mensagem') },
        )
        $app.delete(a)
        return e.json(200, {
          success: true,
          mensagem: 'Apontamento descartado.',
          apontamentos: apontamentosDa(osChave),
        })
      }
      if (acao === 'parar') {
        if (a.getString('situacao') !== 'em_andamento') {
          return e.json(200, { success: false, mensagem: 'Este apontamento já foi encerrado.' })
        }
        if (!inteiro(body.motivo_codigo)) {
          return e.json(400, { success: false, mensagem: 'Escolha o motivo (pausa ou fim).' })
        }
        a.set('fim', new Date().toISOString())
        a.set('motivo_codigo', inteiro(body.motivo_codigo))
        a.set('motivo_descricao', String(body.motivo_descricao || '').slice(0, 200))
        a.set(
          'motivo_tipo',
          ['FIM', 'TMP', 'PAR'].indexOf(body.motivo_tipo) >= 0 ? body.motivo_tipo : '',
        )
      } else if (a.getString('situacao') !== 'erro') {
        return e.json(200, { success: false, mensagem: 'Só apontamentos com erro são reenviados.' })
      }
      const r = enviarApontamento(a)
      return e.json(200, {
        success: r.ok,
        mensagem: r.ok ? 'Apontamento registrado no Dealernet.' : r.erro,
        apontamentos: apontamentosDa(a.getInt('os_chave')),
      })
    }

    // ------------------------------------------------------------------ encerramento e nota
    const GESTAO = {
      encerrar: {
        operacao: 'OFICINAENCERRA',
        nome: 'encerramento do Tipo de O.S.',
        ok: 'O.S. encerrada.',
        fazer: fs.encerrar,
      },
      emitir_nota: {
        operacao: 'NFOFICINA',
        nome: 'emissão da nota fiscal da O.S.',
        ok: 'Nota emitida.',
        fazer: fs.emitirNota,
      },
      faturar: {
        operacao: 'OSFATURAR',
        nome: 'faturamento da O.S.',
        ok: 'O.S. faturada.',
        fazer: fs.faturar,
        ws: true,
      },
      cancelar: {
        operacao: 'OSCANCELA',
        nome: 'cancelamento da O.S.',
        ok: 'O.S. cancelada.',
        fazer: fs.cancelar,
        ws: true,
      },
      reabrir: {
        operacao: 'OSREABRIR',
        nome: 'reabertura da O.S.',
        ok: 'O.S. reaberta.',
        fazer: fs.reabrir,
        ws: true,
      },
    }
    const gestao = GESTAO[acao]
    if (gestao) {
      if (gestao.ws && !cfg.wsFaturamento) {
        return e.json(403, {
          success: false,
          mensagem:
            'O webservice de faturamento (aws_faturamento) está desligado: ligue-o na Integração Dealernet depois de testar no HML.',
        })
      }
      const osChave = inteiro(body.os_chave)
      const tipo = inteiro(body.tipo_os)
      const condicao = inteiro(body.condicao_pagamento)
      if (!osChave || !tipo || !condicao) {
        return e.json(400, {
          success: false,
          mensagem: 'Informe a O.S., o Tipo de O.S. e a condição de pagamento.',
        })
      }
      if (acao === 'encerrar' && !osAssinada(osChave)) {
        return e.json(200, {
          success: false,
          assinatura_pendente: true,
          mensagem:
            'A O.S. precisa estar assinada pelo cliente antes de encerrar o Tipo de O.S. Colete a assinatura da O.S. e tente de novo.',
        })
      }
      const enviado = {
        operacao: gestao.operacao,
        os: osChave,
        tipo_os: tipo,
        condicao_pagamento: condicao,
      }
      // Nota e faturamento precisam do cliente da O.S. (quem recebe a nota) e da classificação
      // do Tipo de O.S.: vêm da O.S. no Dealernet.
      let dados = null
      let sigla = String(body.tipo_sigla || '')
      if (acao === 'emitir_nota' || acao === 'faturar') {
        const lida = fs.consultarOS(Object.assign({}, cfg, { forcar: true }), loja.documento, {
          chave: osChave,
        })
        const os = lida.ok ? lida.lista[0] : null
        // O FastService devolve o ClienteCodigo zerado: vem do aws_oficina.
        if (os && !os.cliente_codigo) os.cliente_codigo = fs.clienteDaOS(cfg, osChave)
        if (!os || !os.cliente_codigo) {
          return e.json(200, {
            success: false,
            mensagem:
              'Não foi possível ler o cliente da O.S. no Dealernet' +
              (lida.erro ? ': ' + lida.erro : '.'),
          })
        }
        const t = os.tipos.find((x) => x.tipo === tipo)
        if (t && t.sigla) sigla = t.sigla
        dados = { cliente_codigo: os.cliente_codigo, classificacao: t ? t.classificacao : '' }
        enviado.cliente = os.cliente_codigo
      }
      const r = gestao.fazer(cfg, osChave, tipo, condicao, dados)
      log(r.ok, inteiro(body.os_numero) || osChave, r.ok ? r.mensagem || 'OK' : r.erro, enviado, r)
      const resposta = {
        success: r.ok,
        mensagem: r.ok ? r.mensagem || gestao.ok : r.erro,
        valores: r.valores || null,
        pendencias: r.pendencias || [],
      }
      if (!r.ok) {
        // Recusa do Dealernet: explica o que conferir e monta o texto para o suporte da
        // concessionária (o ajuste costuma ser no cadastro do Dealernet).
        let nomeLoja = ''
        try {
          nomeLoja = $app.findRecordById('empresas', empresaId).getString('nome')
        } catch (_) {}
        const tipoTexto = (sigla ? sigla + ' ' : '') + '(código ' + tipo + ')'
        const lojaTexto = (nomeLoja || 'loja') + ' (empresa ' + cfg.empresaWf + ' no Dealernet)'
        const original = String(r.erro || '').trim()
        let explicacao = ''
        if (/natureza de opera/i.test(original)) {
          explicacao =
            'A natureza de operação do Tipo de O.S. ' +
            tipoTexto +
            ' não está configurada para a ' +
            lojaTexto +
            '. Peça ao suporte para conferir, no cadastro do Tipo de O.S. por empresa, a natureza de operação de serviço e de peças.'
        } else if (/encontrar o cliente/i.test(original)) {
          explicacao =
            'O Dealernet não achou o cliente que recebe a nota. Confira o cadastro do cliente da O.S. e a configuração de faturamento do Tipo de O.S. ' +
            tipoTexto +
            '.'
        }
        resposta.mensagem = explicacao ? explicacao + ' (Dealernet: ' + original + ')' : original
        resposta.suporte = [
          'Dealsys Services: o Dealernet recusou a ' + gestao.nome + '.',
          'Loja: ' + lojaTexto,
          'O.S.: ' + (inteiro(body.os_numero) || '-') + ' (chave ' + osChave + ')',
          'Tipo de O.S.: ' + tipoTexto,
          'Condição de pagamento: ' + condicao,
          dados ? 'Cliente: ' + dados.cliente_codigo : '',
          'Operação do webservice: ' + gestao.operacao,
          'Mensagem do Dealernet: ' + original,
          explicacao ? 'O que conferir: ' + explicacao : '',
        ]
          .filter((l) => l)
          .join('\n')
      }
      if (acao === 'emitir_nota' || acao === 'faturar') {
        resposta.notas = fs.notasDaOS(Object.assign({}, cfg, { forcar: true }), loja.documento, {
          chave: osChave,
          numero: inteiro(body.os_numero),
        }).notas
      }
      return e.json(200, resposta)
    }

    return e.json(400, { success: false, mensagem: 'Ação inválida.' })
  },
  $apis.requireAuth(),
)

// PDF da O.S. no modelo do Dealernet, pelo link de uso único da ação `impressao` (link: true).
routerAdd('GET', '/backend/v1/dealernet/os-pdf', (e) => {
  const chave = String(e.requestInfo().query.chave || '')
  let guardado = null
  try {
    guardado = JSON.parse($app.store().get('ospdf:' + chave) || 'null')
  } catch (_) {}
  $app.store().remove('ospdf:' + chave)
  if (!chave || !guardado || Date.now() > guardado.expira) {
    return e.html(410, '<p>Link expirado. Abra o PDF de novo pelo sistema.</p>')
  }
  e.response.header().set('Content-Type', 'application/pdf')
  e.response
    .header()
    .set(
      'Content-Disposition',
      'inline; filename="' + String(guardado.nome || 'OS.pdf').replace(/"/g, '') + '"',
    )
  e.response.header().set('Cache-Control', 'no-store')
  // Base64 -> bytes (o JSVM não tem atob).
  const tabela = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const txt = String(guardado.pdf || '').replace(/[^A-Za-z0-9+/]/g, '')
  const bytes = []
  for (let i = 0; i + 1 < txt.length; i += 4) {
    const n =
      (tabela.indexOf(txt[i]) << 18) |
      (tabela.indexOf(txt[i + 1]) << 12) |
      ((i + 2 < txt.length ? tabela.indexOf(txt[i + 2]) : 0) << 6) |
      (i + 3 < txt.length ? tabela.indexOf(txt[i + 3]) : 0)
    bytes.push((n >> 16) & 255)
    if (i + 2 < txt.length) bytes.push((n >> 8) & 255)
    if (i + 3 < txt.length) bytes.push(n & 255)
  }
  return e.blob(200, 'application/pdf', bytes)
})
