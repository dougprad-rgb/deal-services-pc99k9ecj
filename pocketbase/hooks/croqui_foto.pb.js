/**
 * croqui_foto.js
 *
 * POST /backend/v1/croqui/modelo  { modelo }
 *   -> croquis já gerados para o modelo, por vista. Se só uma lateral foi
 *      fotografada, a outra sai espelhada dela.
 *
 * POST /backend/v1/croqui/foto    { modelo, marca, carroceria, vista, imagem, placa, frente_a_direita }
 *   -> manda a foto ao serviço de visão (container "visao", IA própria e local),
 *      grava o croqui do modelo para aquela vista e devolve.
 */
routerAdd(
  'POST',
  '/backend/v1/croqui/modelo',
  (e) => {
    const cq = require(`${__hooks}/lib/croqui.js`)
    const body = e.requestInfo().body || {}
    const chave = cq.normalizar(body.modelo).trim()
    const croquis = {}
    const origem = {}
    if (!chave) return e.json(200, { croquis: croquis, origem: origem })

    let registros = []
    try {
      registros = $app.findRecordsByFilter(
        'croquis_modelo',
        'modelo_normalizado = {:m}',
        '',
        10,
        0,
        {
          m: chave,
        },
      )
    } catch (_) {}
    for (let i = 0; i < registros.length; i++) {
      const vista = registros[i].getString('vista')
      croquis[vista] = JSON.parse(registros[i].getString('croqui') || 'null')
      origem[vista] = 'foto'
    }

    // Lateral que falta = a outra espelhada (o carro é simétrico de lado).
    const espelhar = (c) => ({
      largura: c.largura,
      altura: c.altura,
      tracos: c.tracos,
      imagem: c.imagem,
      espelhado: !c.espelhado,
      regioes: c.regioes.map((r) => ({
        codigo: r.codigo,
        nome: r.nome,
        poligono: r.poligono.map((p) => [Math.round((100 - p[0]) * 10) / 10, p[1]]),
      })),
    })
    if (croquis.LATERAL_ESQ && !croquis.LATERAL_DIR) {
      croquis.LATERAL_DIR = espelhar(croquis.LATERAL_ESQ)
      origem.LATERAL_DIR = 'espelhado'
    } else if (croquis.LATERAL_DIR && !croquis.LATERAL_ESQ) {
      croquis.LATERAL_ESQ = espelhar(croquis.LATERAL_DIR)
      origem.LATERAL_ESQ = 'espelhado'
    }
    return e.json(200, { croquis: croquis, origem: origem })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/croqui/foto',
  (e) => {
    const cq = require(`${__hooks}/lib/croqui.js`)
    const body = e.requestInfo().body || {}
    const modelo = String(body.modelo || '').trim()
    const chave = cq.normalizar(modelo).trim()
    const vistas = ['LATERAL_ESQ', 'LATERAL_DIR', 'FRENTE', 'TRASEIRA']

    if (!chave)
      return e.json(400, { mensagem: 'Informe o modelo do veículo antes de gerar o croqui.' })
    if (vistas.indexOf(body.vista) < 0) return e.json(400, { mensagem: 'Vista inválida.' })
    if (!body.imagem) return e.json(400, { mensagem: 'Foto não enviada.' })

    const url = ($os.getenv('VISAO_URL') || 'http://visao:8000').replace(/\/+$/, '')
    let res
    try {
      res = $http.send({
        url: url + '/croqui',
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          imagem: body.imagem,
          vista: body.vista,
          carroceria: body.carroceria || null,
          frente_a_direita:
            typeof body.frente_a_direita === 'boolean' ? body.frente_a_direita : null,
        }),
        timeout: 120,
      })
    } catch (err) {
      return e.json(503, { mensagem: 'Serviço de visão indisponível: ' + err })
    }

    const resposta = res.json || {}
    if (res.statusCode !== 200) {
      // 422 do serviço = foto inadequada; a mensagem já vem pronta para o consultor.
      return e.json(res.statusCode === 422 ? 422 : 502, {
        mensagem: resposta.detail || 'O serviço de visão não conseguiu gerar o croqui.',
      })
    }

    let registro = null
    try {
      registro = $app.findFirstRecordByFilter(
        'croquis_modelo',
        'modelo_normalizado = {:m} && vista = {:v}',
        { m: chave, v: body.vista },
      )
    } catch (_) {}
    if (!registro) {
      registro = new Record($app.findCollectionByNameOrId('croquis_modelo'))
      registro.set('modelo_normalizado', chave)
      registro.set('vista', body.vista)
    }
    registro.set('modelo', modelo)
    registro.set('marca', String(body.marca || ''))
    registro.set('carroceria', String(body.carroceria || ''))
    registro.set('croqui', resposta.croqui)
    registro.set('placa_origem', String(body.placa || ''))
    registro.set('avisos', resposta.avisos || [])
    $app.save(registro)

    return e.json(200, { croqui: resposta.croqui, avisos: resposta.avisos || [] })
  },
  $apis.requireAuth(),
)
