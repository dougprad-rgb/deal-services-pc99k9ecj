/**
 * croqui_classificar.js
 *
 * Endpoint POST /backend/v1/croqui/classificar
 * Diz qual croqui (tipo de carroceria) usar no checklist de avarias para um modelo.
 *
 *   { modelo, marca }                          -> classifica
 *   { modelo, marca, acao: 'corrigir', carroceria } -> grava a escolha do consultor
 *
 * Ordem: o que o consultor já decidiu para o modelo > regra (com ou sem certeza).
 */
routerAdd(
  'POST',
  '/backend/v1/croqui/classificar',
  (e) => {
    const cq = require(`${__hooks}/lib/croqui.js`)
    const body = e.requestInfo().body || {}
    const modelo = String(body.modelo || '').trim()
    const marca = String(body.marca || '').trim()
    const chave = cq.normalizar(modelo).trim()

    if (!chave) {
      return e.json(200, {
        carroceria: 'hatch',
        fonte: 'regra',
        certeza: 'baixa',
        motivo: 'Modelo não informado.',
      })
    }

    let registro = null
    try {
      registro = $app.findFirstRecordByData('croqui_modelos', 'modelo_normalizado', chave)
    } catch (_) {}

    const gravar = (carroceria, fonte, motivo) => {
      try {
        if (!registro) {
          registro = new Record($app.findCollectionByNameOrId('croqui_modelos'))
          registro.set('modelo_normalizado', chave)
        }
        registro.set('modelo', modelo)
        registro.set('marca', marca)
        registro.set('carroceria', carroceria)
        registro.set('fonte', fonte)
        registro.set('motivo', motivo)
        $app.save(registro)
      } catch (err) {
        console.log('[croqui] não foi possível gravar a classificação: ' + err)
      }
    }

    if (body.acao === 'corrigir') {
      if (cq.CARROCERIAS.indexOf(body.carroceria) < 0) {
        return e.json(400, { mensagem: 'Carroceria inválida.' })
      }
      gravar(body.carroceria, 'manual', 'Escolhido pelo consultor.')
      return e.json(200, {
        carroceria: body.carroceria,
        fonte: 'manual',
        certeza: 'alta',
        motivo: 'Escolhido pelo consultor.',
      })
    }

    // Decisão já gravada para este modelo (consultor) vale mais que a regra.
    if (registro && registro.getString('fonte') !== 'regra') {
      return e.json(200, {
        carroceria: registro.getString('carroceria'),
        fonte: registro.getString('fonte'),
        certeza: 'alta',
        motivo: registro.getString('motivo'),
      })
    }

    const regra = cq.classificarPorRegra(modelo, marca)
    if (regra.certeza === 'alta') {
      if (!registro) gravar(regra.carroceria, 'regra', regra.motivo)
      return e.json(200, {
        carroceria: regra.carroceria,
        fonte: 'regra',
        certeza: 'alta',
        motivo: regra.motivo,
      })
    }

    return e.json(200, {
      carroceria: regra.carroceria,
      fonte: 'regra',
      certeza: 'baixa',
      motivo: regra.motivo,
    })
  },
  $apis.requireAuth(),
)
