/**
 * croqui_classificar.js
 *
 * Endpoint POST /backend/v1/croqui/classificar
 * Analisa o modelo do veículo e diz qual croqui 2D desenhar no checklist:
 *
 *   carroceria  hatch | seda | suv | picape_cs | picape_cd | furgao
 *   perfil      medidas reais do modelo (comprimento, entre-eixos, altura, largura,
 *               portas, aro), quando o modelo é reconhecido; o croqui sai com as
 *               proporções daquele modelo. Sem perfil, sai o desenho padrão da carroceria.
 *
 *   { modelo, marca }                               -> analisa
 *   { modelo, marca, acao: 'corrigir', carroceria } -> grava a escolha do consultor
 *
 * Carroceria: decisão já gravada do consultor > cabine escrita no nome (CD/CS) >
 * catálogo de modelos > regras pelo nome. Tudo local, sem serviço externo.
 */
routerAdd(
  'POST',
  '/backend/v1/croqui/classificar',
  (e) => {
    const cq = require(`${__hooks}/lib/croqui.js`)
    const catalogo = require(`${__hooks}/lib/perfis_modelos.js`)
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
        perfil: null,
      })
    }

    const perfil = catalogo.perfilDoModelo(modelo, marca)
    const responder = (carroceria, fonte, certeza, motivo) =>
      e.json(200, {
        carroceria: carroceria,
        fonte: fonte,
        certeza: certeza,
        motivo: motivo,
        // Picape com cabine diferente da do catálogo: as portas seguem a cabine.
        perfil: perfil
          ? Object.assign({}, perfil, {
              carroceria: carroceria,
              portas: carroceria === 'picape_cs' ? 2 : perfil.portas,
            })
          : null,
      })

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
      return responder(body.carroceria, 'manual', 'alta', 'Escolhido pelo consultor.')
    }

    // Decisão já gravada pelo consultor para este modelo vale mais que tudo.
    if (registro && registro.getString('fonte') === 'manual') {
      return responder(
        registro.getString('carroceria'),
        'manual',
        'alta',
        registro.getString('motivo'),
      )
    }

    const regra = cq.classificarPorRegra(modelo, marca)
    let carroceria = regra.carroceria
    let certeza = regra.certeza
    let motivo = regra.motivo
    let fonte = 'regra'
    if (perfil) {
      // Cabine escrita no nome ("STRADA ... CD") vale; senão, a carroceria do catálogo.
      const cabineNoNome =
        regra.certeza === 'alta' &&
        regra.carroceria.indexOf('picape') === 0 &&
        perfil.carroceria.indexOf('picape') === 0 &&
        /cabine .* no nome/i.test(regra.motivo)
      carroceria = cabineNoNome ? regra.carroceria : perfil.carroceria
      certeza = 'alta'
      fonte = 'catalogo'
      motivo =
        'Modelo reconhecido: ' + perfil.marca + ' ' + perfil.modelo + ' (medidas de fábrica).'
    }

    if (!registro && certeza === 'alta') gravar(carroceria, 'regra', motivo)
    return responder(carroceria, fonte, certeza, motivo)
  },
  $apis.requireAuth(),
)

/**
 * GET /backend/v1/croqui/modelos?marca=FIAT
 * Marcas conhecidas e os modelos da marca pedida (catálogo local de medidas), para a
 * Recepção sugerir o modelo conforme a marca da loja ou do veículo.
 */
routerAdd(
  'GET',
  '/backend/v1/croqui/modelos',
  (e) => {
    const catalogo = require(`${__hooks}/lib/perfis_modelos.js`)
    const marca = String(e.request.url.query().get('marca') || '').trim()
    return e.json(200, {
      marca: catalogo.marcaDoCatalogo(marca),
      marcas: catalogo.marcas(),
      modelos: catalogo.modelosDaMarca(marca),
    })
  },
  $apis.requireAuth(),
)
