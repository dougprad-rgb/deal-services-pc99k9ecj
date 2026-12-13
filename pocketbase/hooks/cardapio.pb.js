/**
 * Cardápio por modelo (Catálogo): POST /backend/v1/cardapio, com `acao`:
 *
 *   modelos        modelos da marca da loja (versões do Dealernet agrupadas) com foto e
 *                  pacotes; atualiza do Dealernet (MODELOVEICULO) se a lista tiver mais de
 *                  7 dias ou se o gestor pedir — consulta
 *   pacotes        pacotes de um modelo — consulta
 *   fotos          busca no Wikimedia Commons a foto dos modelos ainda sem foto — gestão
 *   foto_opcoes    fotos candidatas de um modelo, para o gestor escolher — gestão
 *   foto_definir   grava a foto escolhida (só do Commons) ou "sem foto" — gestão
 *   modelo_salvar  nome, termo de busca da foto e "ocultar" do modelo — gestão
 *   pacote_salvar  cria ou altera um pacote (até 30 kits) — gestão
 *   pacote_excluir apaga um pacote — gestão
 *   cardapios        cardápios da loja (vários modelos com os mesmos pacotes) — gestão
 *   cardapio_salvar  cria ou altera um cardápio (nome, modelos/versões, pacotes, preços,
 *                    revisões e itens da montadora por modelo) — gestão
 *   cardapio_excluir apaga um cardápio — gestão
 *
 * Modelo que está num cardápio ativo usa os pacotes dele (com o preço do modelo); os pacotes
 * por modelo valem para os modelos fora de qualquer cardápio.
 *
 * Consultas: todos os perfis. Gestão: administrador e gerente ("cadastros").
 * Nada é gravado no Dealernet nem no Commons. O nome do modelo e a escolha da foto seguem
 * regras locais (lib/cardapio_nomes.js), sem IA paga.
 */
routerAdd(
  'POST',
  '/backend/v1/cardapio',
  (e) => {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    const body = e.requestInfo().body || {}
    const acao = String(body.acao || '')
    const empresaId = String(body.empresa_id || '')

    if (!acesso.temAcesso(e.auth, empresaId)) {
      return e.json(403, {
        success: false,
        mensagem: 'Você não tem acesso a esta empresa.',
      })
    }
    const CONSULTAS = ['modelos', 'pacotes']
    const GESTAO = [
      'fotos',
      'foto_opcoes',
      'foto_definir',
      'modelo_salvar',
      'pacote_salvar',
      'pacote_excluir',
      'cardapios',
      'cardapio_salvar',
      'cardapio_excluir',
    ]
    if (CONSULTAS.indexOf(acao) < 0 && GESTAO.indexOf(acao) < 0) {
      return e.json(400, { success: false, mensagem: 'Ação inválida.' })
    }
    const permissao = GESTAO.indexOf(acao) >= 0 ? 'cadastros' : 'operacao'
    if (!acesso.pode(e.auth, empresaId, permissao)) return acesso.semPermissao(e, permissao)

    const cardapio = require(`${__hooks}/lib/cardapio.js`)
    const inteiro = (v) => parseInt(v, 10) || 0
    const texto = (v, max) =>
      String(v || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    const empresa = $app.findRecordById('empresas', empresaId)
    const marca = empresa.getString('marca').trim()

    const lerJson = (r, campo, padrao) => {
      try {
        const v = JSON.parse(r.getString(campo) || 'null')
        return v === null ? padrao : v
      } catch (_) {
        return padrao
      }
    }
    const modelosDaLoja = () =>
      $app.findRecordsByFilter('cardapio_modelos', 'empresa_id = {:e}', 'nome', 2000, 0, {
        e: empresaId,
      })
    const modeloPelaChave = (chave) => {
      try {
        return $app.findFirstRecordByFilter(
          'cardapio_modelos',
          'empresa_id = {:e} && chave = {:c}',
          { e: empresaId, c: String(chave || '') },
        )
      } catch (_) {
        return null
      }
    }
    const pacotesDa = (filtro, params) =>
      $app.findRecordsByFilter('cardapio_pacotes', filtro, 'ordem,nome', 500, 0, params)
    const pacoteJson = (p) => ({
      id: p.id,
      modelo_chave: p.getString('modelo_chave'),
      nome: p.getString('nome'),
      ordem: p.getInt('ordem'),
      tipo_os: p.getInt('tipo_os'),
      descricao: p.getString('descricao'),
      itens: lerJson(p, 'itens', []),
    })
    const nomes = require(`${__hooks}/lib/cardapio_nomes.js`)
    const modeloJson = (m, qtdPacotes) => ({
      chave: m.getString('chave'),
      mais_recente: nomes.maisRecente(lerJson(m, 'versoes', [])),
      nome: m.getString('nome'),
      busca: m.getString('busca'),
      oculto: m.getBool('oculto'),
      versoes: lerJson(m, 'versoes', []),
      foto: m.getString('foto_url')
        ? {
            url: m.getString('foto_url'),
            pagina: m.getString('foto_pagina'),
            autor: m.getString('foto_autor'),
            licenca: m.getString('foto_licenca'),
          }
        : null,
      foto_situacao: m.getString('foto_situacao') || 'pendente',
      pacotes: qtdPacotes || 0,
    })

    const sincronizar = () => cardapio.sincronizarLoja(empresaId, marca, 25000)

    // Cardápios (vários modelos com os mesmos pacotes).
    const grupos = require(`${__hooks}/lib/cardapio_grupos.js`)
    const cardapioJson = (r) => ({
      id: r.id,
      nome: r.getString('nome'),
      ativo: r.getBool('ativo'),
      modelos: lerJson(r, 'modelos', []),
      pacotes: lerJson(r, 'pacotes', []),
      precos: lerJson(r, 'precos', {}),
      revisoes: lerJson(r, 'revisoes', []),
      fabrica: lerJson(r, 'fabrica', {}),
    })
    const cardapiosDaLoja = () =>
      $app
        .findRecordsByFilter('cardapios', 'empresa_id = {:e}', 'nome', 200, 0, { e: empresaId })
        .map(cardapioJson)
    /**
     * Pacotes e revisões (com os itens da montadora do modelo) do cardápio que atende o modelo
     * (e a versão, se informada), ou null.
     */
    const pacotesDoCardapio = (lista, chave, versao) => {
      for (const c of lista) {
        const p = grupos.paraModelo(c, chave, versao)
        if (p) return { pacotes: p, revisoes: grupos.revisoesParaModelo(c, chave) }
      }
      return null
    }

    // ------------------------------------------------------------------ modelos
    if (acao === 'modelos') {
      if (!marca) {
        return e.json(200, {
          success: false,
          mensagem: 'Informe a marca da loja no cadastro da empresa para montar o cardápio.',
          modelos: [],
        })
      }
      // A lista vem do banco; do Dealernet só na primeira vez ou quando o gestor pede
      // (a atualização semanal é do cron, de madrugada).
      let lista = modelosDaLoja()
      const pediu = !!body.atualizar && acesso.pode(e.auth, empresaId, 'cadastros')
      let aviso = ''
      if (!lista.length || pediu) {
        const s = sincronizar()
        if (!s.ok) {
          if (!lista.length)
            return e.json(200, {
              success: false,
              mensagem: s.erro,
              modelos: [],
            })
          aviso =
            'Não foi possível atualizar do Dealernet (' + s.erro + '). Mostrando a última lista.'
        } else if (!s.completa) {
          aviso =
            'O Dealernet demorou: o restante dos modelos chega em alguns minutos (atualize a tela).'
          cardapio.marcarIncompleta(empresaId, true)
        } else cardapio.marcarIncompleta(empresaId, false)
        lista = modelosDaLoja()
      }
      const contagem = {}
      pacotesDa('empresa_id = {:e}', { e: empresaId }).forEach((p) => {
        const c = p.getString('modelo_chave')
        contagem[c] = (contagem[c] || 0) + 1
      })
      // Modelo num cardápio: conta os pacotes do cardápio (são os que valem para ele).
      const noCardapio = {}
      cardapiosDaLoja().forEach((c) => {
        if (!c.ativo) return
        c.modelos.forEach((m) => {
          if (noCardapio[m.chave]) return
          noCardapio[m.chave] = { id: c.id, nome: c.nome }
          contagem[m.chave] = c.pacotes.length
        })
      })
      const gestor = acesso.pode(e.auth, empresaId, 'cadastros')
      // Só os modelos com versão cadastrada nos últimos 2 anos (corte em código do Dealernet),
      // a não ser que peçam todos; modelo com pacote aparece sempre.
      let marcos = []
      try {
        marcos = JSON.parse(empresa.getString('cardapio_marcos') || '[]') || []
      } catch (_) {}
      const corte = body.todos
        ? 0
        : nomes.corteRecente(
            marcos,
            empresa.getInt('cardapio_codigo_inicial'),
            new Date().toISOString(),
            2,
          )
      let antigos = 0
      const modelos = lista
        .filter((m) => gestor || !m.getBool('oculto'))
        .map((m) => {
          const j = modeloJson(m, contagem[m.getString('chave')])
          j.cardapio = noCardapio[j.chave] || null
          if (corte) j.versoes = j.versoes.filter((v) => v.codigo >= corte)
          return j
        })
        .filter((j) => {
          if (j.versoes.length || j.pacotes) return true
          if (corte && j.mais_recente) antigos++
          return false
        })
        // Cadastro mais recente no Dealernet primeiro (ver lib/cardapio_nomes.js).
        .sort((a, b) => b.mais_recente - a.mais_recente || a.nome.localeCompare(b.nome))
      return e.json(200, {
        success: true,
        marca: marca,
        parcelas_sem_juros: empresa.getInt('parcelas_sem_juros'),
        modelos: modelos,
        sem_foto: modelos.filter((m) => m.foto_situacao === 'pendente').length,
        // Corte de "recente" usado (0 = todos) e quantos modelos antigos ficaram de fora.
        corte: corte,
        antigos: antigos,
        aviso: aviso,
      })
    }

    // ------------------------------------------------------------------ pacotes
    if (acao === 'pacotes') {
      if (body.modelo_chave) {
        const doCardapio = pacotesDoCardapio(
          cardapiosDaLoja(),
          String(body.modelo_chave),
          body.versao_codigo,
        )
        if (doCardapio)
          return e.json(200, {
            success: true,
            pacotes: doCardapio.pacotes,
            revisoes: doCardapio.revisoes,
          })
      }
      const filtro = body.modelo_chave
        ? 'empresa_id = {:e} && modelo_chave = {:c}'
        : 'empresa_id = {:e}'
      return e.json(200, {
        success: true,
        pacotes: pacotesDa(filtro, {
          e: empresaId,
          c: String(body.modelo_chave || ''),
        }).map(pacoteJson),
        revisoes: [],
      })
    }

    // ------------------------------------------------------------------ fotos
    if (acao === 'fotos') {
      const inicio = Date.now()
      // Modelos mais recentes primeiro (são os que aparecem no cardápio).
      const pendentes = modelosDaLoja()
        .filter(
          (m) =>
            (m.getString('foto_situacao') || 'pendente') === 'pendente' && !m.getBool('oculto'),
        )
        .sort(
          (a, b) =>
            nomes.maisRecente(lerJson(b, 'versoes', [])) -
            nomes.maisRecente(lerJson(a, 'versoes', [])),
        )
      let feitas = 0
      for (const m of pendentes) {
        // Cada busca leva ~1 s; a tela não fica presa mais de ~20 s (o resto fica para o cron).
        if (Date.now() - inicio > 20000) break
        const r = cardapio.fotosNoCommons(m.getString('busca') || m.getString('nome'), 1)
        if (!r.ok) {
          return e.json(200, {
            success: false,
            mensagem: r.erro,
            feitas: feitas,
          })
        }
        const f = r.fotos[0]
        m.set('foto_situacao', f ? 'automatica' : 'sem_foto')
        m.set('foto_url', f ? f.url : '')
        m.set('foto_pagina', f ? f.pagina : '')
        m.set('foto_autor', f ? f.autor.slice(0, 300) : '')
        m.set('foto_licenca', f ? f.licenca.slice(0, 100) : '')
        m.set('foto_mensagem', f ? '' : 'Nenhuma foto encontrada no Wikimedia Commons.')
        $app.save(m)
        feitas++
      }
      return e.json(200, {
        success: true,
        feitas: feitas,
        restantes: Math.max(0, pendentes.length - feitas),
      })
    }

    // ------------------------------------------------------------------ cardápios
    if (acao === 'cardapios') {
      const nomesModelos = {}
      modelosDaLoja().forEach((m) => {
        nomesModelos[m.getString('chave')] = {
          nome: m.getString('nome'),
          versoes: lerJson(m, 'versoes', []),
        }
      })
      return e.json(200, {
        success: true,
        marca: marca,
        loja: empresa.getString('nome'),
        cardapios: cardapiosDaLoja(),
        modelos: Object.keys(nomesModelos)
          .map((k) => ({
            chave: k,
            nome: nomesModelos[k].nome,
            versoes: nomesModelos[k].versoes,
            mais_recente: nomes.maisRecente(nomesModelos[k].versoes),
          }))
          .sort((a, b) => a.nome.localeCompare(b.nome)),
      })
    }

    if (acao === 'cardapio_salvar' || acao === 'cardapio_excluir') {
      let rec = null
      if (body.id) {
        try {
          rec = $app.findRecordById('cardapios', String(body.id))
        } catch (_) {}
        if (!rec || rec.getString('empresa_id') !== empresaId) {
          return e.json(404, { success: false, mensagem: 'Cardápio não encontrado.' })
        }
      }
      if (acao === 'cardapio_excluir') {
        if (!rec) return e.json(404, { success: false, mensagem: 'Cardápio não encontrado.' })
        $app.delete(rec)
        return e.json(200, { success: true })
      }
      const validos = {}
      modelosDaLoja().forEach((m) => {
        validos[m.getString('chave')] = lerJson(m, 'versoes', []).map((v) => inteiro(v.codigo))
      })
      const ocupados = {}
      cardapiosDaLoja().forEach((c) => {
        if (rec && c.id === rec.id) return
        c.modelos.forEach((m) => (ocupados[m.chave] = c.nome))
      })
      const r = grupos.normalizar(body, rec ? cardapioJson(rec) : null, {
        modelos: validos,
        ocupados: ocupados,
        novaChave: () => $security.randomString(8),
      })
      if (r.erro) return e.json(400, { success: false, mensagem: r.erro })
      if (!rec) {
        rec = new Record($app.findCollectionByNameOrId('cardapios'))
        rec.set('empresa_id', empresaId)
      }
      rec.set('nome', r.cardapio.nome)
      rec.set('ativo', r.cardapio.ativo)
      rec.set('modelos', r.cardapio.modelos)
      rec.set('pacotes', r.cardapio.pacotes)
      rec.set('precos', r.cardapio.precos)
      rec.set('revisoes', r.cardapio.revisoes)
      rec.set('fabrica', r.cardapio.fabrica)
      $app.save(rec)
      return e.json(200, { success: true, cardapio: cardapioJson(rec) })
    }

    const modelo = modeloPelaChave(body.modelo_chave)

    if (acao === 'foto_opcoes') {
      if (!modelo)
        return e.json(404, {
          success: false,
          mensagem: 'Modelo não encontrado.',
        })
      const busca = texto(body.busca, 120) || modelo.getString('busca') || modelo.getString('nome')
      const r = cardapio.fotosNoCommons(busca, 8)
      return e.json(200, {
        success: r.ok,
        mensagem: r.erro,
        busca: busca,
        fotos: r.fotos,
      })
    }

    if (acao === 'foto_definir') {
      if (!modelo)
        return e.json(404, {
          success: false,
          mensagem: 'Modelo não encontrado.',
        })
      if (body.sem_foto) {
        ;['foto_url', 'foto_pagina', 'foto_autor', 'foto_licenca'].forEach((c) => modelo.set(c, ''))
        modelo.set('foto_situacao', 'sem_foto')
        modelo.set('foto_mensagem', 'O gestor escolheu ficar sem foto.')
        $app.save(modelo)
        return e.json(200, { success: true, modelo: modeloJson(modelo) })
      }
      const f = body.foto || {}
      const url = String(f.url || '')
      const pagina = String(f.pagina || '')
      // Só fotos do Commons: a licença e o autor vêm de lá.
      if (
        !/^https:\/\/upload\.wikimedia\.org\//.test(url) ||
        !/^https:\/\/commons\.wikimedia\.org\//.test(pagina)
      ) {
        return e.json(400, {
          success: false,
          mensagem: 'Escolha uma das fotos do Wikimedia Commons sugeridas.',
        })
      }
      modelo.set('foto_url', url)
      modelo.set('foto_pagina', pagina)
      // Crédito sem HTML (vem do Commons, mas passa pelo navegador).
      modelo.set('foto_autor', texto(nomes.textoSimples(f.autor), 300))
      modelo.set('foto_licenca', texto(nomes.textoSimples(f.licenca), 100))
      modelo.set('foto_situacao', 'confirmada')
      modelo.set('foto_mensagem', '')
      $app.save(modelo)
      return e.json(200, { success: true, modelo: modeloJson(modelo) })
    }

    if (acao === 'modelo_salvar') {
      if (!modelo)
        return e.json(404, {
          success: false,
          mensagem: 'Modelo não encontrado.',
        })
      if (body.nome !== undefined) {
        const nome = texto(body.nome, 120)
        if (!nome)
          return e.json(400, {
            success: false,
            mensagem: 'Informe o nome do modelo.',
          })
        modelo.set('nome', nome)
        modelo.set('nome_manual', true)
      }
      if (body.busca !== undefined) {
        const busca = texto(body.busca, 120)
        if (busca && busca !== modelo.getString('busca')) {
          modelo.set('busca', busca)
          modelo.set('nome_manual', true)
          // Novo termo: a foto automática é refeita (a confirmada fica).
          if (modelo.getString('foto_situacao') !== 'confirmada') {
            modelo.set('foto_situacao', 'pendente')
          }
        }
      }
      if (body.oculto !== undefined) modelo.set('oculto', !!body.oculto)
      $app.save(modelo)
      return e.json(200, { success: true, modelo: modeloJson(modelo) })
    }

    if (acao === 'pacote_salvar') {
      const nome = texto(body.nome, 40)
      if (!nome)
        return e.json(400, {
          success: false,
          mensagem: 'Informe o nome do pacote.',
        })
      const chave = String(body.modelo_chave || '')
      if (!modeloPelaChave(chave)) {
        return e.json(404, {
          success: false,
          mensagem: 'Modelo não encontrado.',
        })
      }
      const itens = (Array.isArray(body.itens) ? body.itens : [])
        .map((i) => ({
          tipo: 'kit',
          codigo: inteiro(i.codigo),
          descricao: texto(i.descricao, 200),
          valor: Math.max(0, Math.round((Number(i.valor) || 0) * 100) / 100),
        }))
        .filter((i) => i.codigo > 0)
      if (!itens.length) {
        return e.json(400, {
          success: false,
          mensagem: 'Inclua ao menos um kit no pacote.',
        })
      }
      if (itens.length > 30) {
        return e.json(400, {
          success: false,
          mensagem: 'Um pacote pode ter até 30 kits.',
        })
      }
      let rec
      if (body.id) {
        try {
          rec = $app.findRecordById('cardapio_pacotes', String(body.id))
        } catch (_) {}
        if (!rec || rec.getString('empresa_id') !== empresaId) {
          return e.json(404, {
            success: false,
            mensagem: 'Pacote não encontrado.',
          })
        }
      } else {
        rec = new Record($app.findCollectionByNameOrId('cardapio_pacotes'))
        rec.set('empresa_id', empresaId)
      }
      rec.set('modelo_chave', chave)
      rec.set('nome', nome)
      rec.set('ordem', inteiro(body.ordem))
      rec.set('tipo_os', inteiro(body.tipo_os))
      rec.set('descricao', texto(body.descricao, 300))
      rec.set('itens', itens)
      $app.save(rec)
      return e.json(200, { success: true, pacote: pacoteJson(rec) })
    }

    if (acao === 'pacote_excluir') {
      let rec
      try {
        rec = $app.findRecordById('cardapio_pacotes', String(body.id || ''))
      } catch (_) {}
      if (!rec || rec.getString('empresa_id') !== empresaId) {
        return e.json(404, {
          success: false,
          mensagem: 'Pacote não encontrado.',
        })
      }
      $app.delete(rec)
      return e.json(200, { success: true })
    }

    return e.json(400, { success: false, mensagem: 'Ação inválida.' })
  },
  $apis.requireAuth(),
)

// Fotos que faltam: a cada 20 min, até 15 modelos (o Commons pede uso moderado).
cronAdd('cardapio_fotos', '*/20 * * * *', () => {
  const cardapio = require(`${__hooks}/lib/cardapio.js`)
  let pendentes = []
  try {
    const nomes = require(`${__hooks}/lib/cardapio_nomes.js`)
    const versoes = (m) => {
      try {
        return JSON.parse(m.getString('versoes') || '[]') || []
      } catch (_) {
        return []
      }
    }
    // Modelos mais recentes primeiro (são os que aparecem no cardápio).
    pendentes = $app
      .findRecordsByFilter(
        'cardapio_modelos',
        "foto_situacao = 'pendente' && oculto = false",
        '',
        500,
        0,
      )
      .sort((a, b) => nomes.maisRecente(versoes(b)) - nomes.maisRecente(versoes(a)))
      .slice(0, 15)
  } catch (_) {
    return
  }
  for (const m of pendentes) {
    const r = cardapio.fotosNoCommons(m.getString('busca') || m.getString('nome'), 1)
    if (!r.ok) return
    const f = r.fotos[0]
    m.set('foto_situacao', f ? 'automatica' : 'sem_foto')
    m.set('foto_url', f ? f.url : '')
    m.set('foto_pagina', f ? f.pagina : '')
    m.set('foto_autor', f ? f.autor.slice(0, 300) : '')
    m.set('foto_licenca', f ? f.licenca.slice(0, 100) : '')
    m.set('foto_mensagem', f ? '' : 'Nenhuma foto encontrada no Wikimedia Commons.')
    try {
      $app.save(m)
    } catch (_) {}
  }
})

// Atualização semanal dos modelos (versões novas no Dealernet), de madrugada, só das lojas que
// já usam o cardápio.
cronAdd('cardapio_modelos', '30 3 * * 1', () => {
  const cardapio = require(`${__hooks}/lib/cardapio.js`)
  const lojas = {}
  try {
    $app
      .findRecordsByFilter('cardapio_modelos', "chave != ''", '', 5000, 0)
      .forEach((m) => (lojas[m.getString('empresa_id')] = true))
  } catch (_) {
    return
  }
  Object.keys(lojas).forEach((empresaId) => {
    try {
      const marca = $app.findRecordById('empresas', empresaId).getString('marca').trim()
      if (marca) cardapio.sincronizarLoja(empresaId, marca, 120000)
    } catch (_) {}
  })
})

// Varredura que não terminou na tela (Dealernet lento): termina aqui, sem ninguém esperar.
cronAdd('cardapio_completar', '*/5 * * * *', () => {
  const cardapio = require(`${__hooks}/lib/cardapio.js`)
  cardapio.lojasIncompletas().forEach((empresaId) => {
    try {
      const marca = $app.findRecordById('empresas', empresaId).getString('marca').trim()
      const r = marca
        ? cardapio.sincronizarLoja(empresaId, marca, 240000)
        : { ok: true, completa: true }
      if (r.ok && r.completa) cardapio.marcarIncompleta(empresaId, false)
      $app
        .logger()
        .info(
          'cardapio: varredura de modelos',
          'empresa',
          empresaId,
          'ok',
          r.ok,
          'completa',
          !!r.completa,
          'versoes',
          r.total_versoes || 0,
          'consultas',
          r.consultas || 0,
          'erro',
          r.erro || '',
        )
    } catch (_) {
      cardapio.marcarIncompleta(empresaId, false)
    }
  })
})
