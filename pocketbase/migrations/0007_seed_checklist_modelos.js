/**
 * 0007 — Layouts de checklist e o de-para dos valores reais do Dealernet.
 *
 * Valores levantados na base: ParametroEmpresaOfc_ModeloChecklist assume
 * NULL, '007', 'FCA' e 'JEP'. Já é por montadora — por isso FCA e JEP viram
 * layouts próprios. NULL cai no layout marcado como padrão.
 *
 * ParametroEmpresaOfc_ModeloVistoria só assume '1' e NULL nessa base, ou seja,
 * não diferencia nada. Por isso o layout é escolhido pelo modelo de checklist.
 * A coluna de vistoria continua sendo lida, para o caso de outra instalação
 * do Workflow usá-la de verdade.
 *
 * As regiões são polígonos em PERCENTUAL da imagem: o toque do operador cai
 * dentro de um polígono e o sistema nomeia a peça sozinho. Percentual e não
 * pixel porque a mesma marca precisa valer na silhueta, na foto do celular e
 * na tela do gestor.
 */
migrate(
  (app) => {
    const colModelos = app.findCollectionByNameOrId('checklist_modelos')
    const colDepara = app.findCollectionByNameOrId('checklist_depara')

    // ------------------------------------------------------------- itens base
    const ITENS_PADRAO = [
      { categoria: 'Externas', item: 'Para-choque dianteiro', exige_foto: true },
      { categoria: 'Externas', item: 'Capô e grade frontal', exige_foto: true },
      { categoria: 'Externas', item: 'Para-lama dianteiro esquerdo', exige_foto: true },
      { categoria: 'Externas', item: 'Para-lama dianteiro direito', exige_foto: true },
      { categoria: 'Externas', item: 'Porta dianteira esquerda', exige_foto: true },
      { categoria: 'Externas', item: 'Porta dianteira direita', exige_foto: true },
      { categoria: 'Externas', item: 'Porta traseira esquerda', exige_foto: true },
      { categoria: 'Externas', item: 'Porta traseira direita', exige_foto: true },
      { categoria: 'Externas', item: 'Teto', exige_foto: true },
      { categoria: 'Externas', item: 'Tampa traseira e para-choque', exige_foto: true },
      { categoria: 'Externas', item: 'Faróis e lanternas', exige_foto: true },
      { categoria: 'Externas', item: 'Vidros e para-brisa', exige_foto: true },
      { categoria: 'Externas', item: 'Rodas e calotas', exige_foto: true },
      { categoria: 'Internas', item: 'Bancos e estofamento', exige_foto: false },
      { categoria: 'Internas', item: 'Painel e acabamentos', exige_foto: false },
      { categoria: 'Internas', item: 'Ar-condicionado', exige_foto: false },
      { categoria: 'Internas', item: 'Multimídia e som', exige_foto: false },
      { categoria: 'Internas', item: 'Tapetes e porta-malas', exige_foto: false },
      { categoria: 'Internas', item: 'Estepe, macaco e chave de roda', exige_foto: false },
      { categoria: 'Mecânicas', item: 'Nível de óleo do motor', exige_foto: false },
      { categoria: 'Mecânicas', item: 'Fluido de freio', exige_foto: false },
      { categoria: 'Mecânicas', item: 'Aditivo do radiador', exige_foto: false },
      { categoria: 'Mecânicas', item: 'Pastilhas e discos de freio', exige_foto: true },
      { categoria: 'Mecânicas', item: 'Pneus e sulcos', exige_foto: true },
      { categoria: 'Mecânicas', item: 'Amortecedores e suspensão', exige_foto: true },
      { categoria: 'Mecânicas', item: 'Bateria e luzes externas', exige_foto: false },
    ]

    // Retângulos generosos de propósito: o operador marca com o dedo, em pé,
    // na porta da oficina. Precisão cirúrgica aqui só atrapalha.
    const VISTAS_CARRO = [
      {
        codigo: 'FRENTE',
        nome: 'Frente',
        ordem: 1,
        foto_obrigatoria: true,
        regioes: [
          { codigo: 'PARABRISA', nome: 'Para-brisa', poligono: [[30, 24], [70, 24], [70, 45], [30, 45]] },
          { codigo: 'CAPO', nome: 'Capô', poligono: [[25, 45], [75, 45], [75, 52], [25, 52]] },
          { codigo: 'FAROL_ESQ', nome: 'Farol esquerdo', poligono: [[21, 50], [31, 50], [31, 62], [21, 62]] },
          { codigo: 'FAROL_DIR', nome: 'Farol direito', poligono: [[69, 50], [79, 50], [79, 62], [69, 62]] },
          { codigo: 'GRADE', nome: 'Grade dianteira', poligono: [[25, 52], [75, 52], [75, 66], [25, 66]] },
          { codigo: 'PARACHOQUE_D', nome: 'Para-choque dianteiro', poligono: [[18, 66], [82, 66], [82, 84], [18, 84]] },
        ],
      },
      {
        codigo: 'LATERAL_ESQ',
        nome: 'Lateral esquerda',
        ordem: 2,
        foto_obrigatoria: true,
        regioes: [
          { codigo: 'TETO_LAT', nome: 'Teto', poligono: [[33, 15], [70, 15], [70, 21], [33, 21]] },
          { codigo: 'PARALAMA_D', nome: 'Para-lama dianteiro', poligono: [[6, 38], [30, 38], [30, 75], [6, 75]] },
          { codigo: 'PORTA_D', nome: 'Porta dianteira', poligono: [[30, 19], [49, 19], [49, 75], [30, 75]] },
          { codigo: 'PORTA_T', nome: 'Porta traseira', poligono: [[49, 19], [72, 19], [72, 75], [49, 75]] },
          { codigo: 'PARALAMA_T', nome: 'Para-lama traseiro', poligono: [[72, 38], [94, 38], [94, 75], [72, 75]] },
          { codigo: 'RODA_D', nome: 'Roda dianteira', poligono: [[12, 60], [38, 60], [38, 92], [12, 92]] },
          { codigo: 'RODA_T', nome: 'Roda traseira', poligono: [[64, 60], [90, 60], [90, 92], [64, 92]] },
        ],
      },
      {
        codigo: 'TRASEIRA',
        nome: 'Traseira',
        ordem: 3,
        foto_obrigatoria: true,
        regioes: [
          { codigo: 'VIGIA', nome: 'Vidro traseiro', poligono: [[30, 25], [70, 25], [70, 46], [30, 46]] },
          { codigo: 'TAMPA', nome: 'Tampa traseira', poligono: [[25, 52], [75, 52], [75, 70], [25, 70]] },
          { codigo: 'LANTERNA_ESQ', nome: 'Lanterna esquerda', poligono: [[20, 50], [30, 50], [30, 65], [20, 65]] },
          { codigo: 'LANTERNA_DIR', nome: 'Lanterna direita', poligono: [[70, 50], [80, 50], [80, 65], [70, 65]] },
          { codigo: 'PLACA_T', nome: 'Placa e suporte', poligono: [[43, 55], [57, 55], [57, 65], [43, 65]] },
          { codigo: 'PARACHOQUE_T', nome: 'Para-choque traseiro', poligono: [[25, 71], [75, 71], [75, 85], [25, 85]] },
        ],
      },
      {
        codigo: 'LATERAL_DIR',
        nome: 'Lateral direita',
        ordem: 4,
        foto_obrigatoria: true,
        regioes: [
          { codigo: 'TETO_LAT', nome: 'Teto', poligono: [[33, 15], [70, 15], [70, 21], [33, 21]] },
          { codigo: 'PARALAMA_D', nome: 'Para-lama dianteiro', poligono: [[6, 38], [30, 38], [30, 75], [6, 75]] },
          { codigo: 'PORTA_D', nome: 'Porta dianteira', poligono: [[30, 19], [49, 19], [49, 75], [30, 75]] },
          { codigo: 'PORTA_T', nome: 'Porta traseira', poligono: [[49, 19], [72, 19], [72, 75], [49, 75]] },
          { codigo: 'PARALAMA_T', nome: 'Para-lama traseiro', poligono: [[72, 38], [94, 38], [94, 75], [72, 75]] },
          { codigo: 'RODA_D', nome: 'Roda dianteira', poligono: [[12, 60], [38, 60], [38, 92], [12, 92]] },
          { codigo: 'RODA_T', nome: 'Roda traseira', poligono: [[64, 60], [90, 60], [90, 92], [64, 92]] },
        ],
      },
      {
        codigo: 'TETO',
        nome: 'Teto',
        ordem: 5,
        foto_obrigatoria: false,
        regioes: [
          { codigo: 'TETO_CENTRO', nome: 'Teto', poligono: [[38, 30], [64, 30], [64, 70], [38, 70]] },
          { codigo: 'CAPO_SUP', nome: 'Capô', poligono: [[10, 24], [24, 24], [24, 78], [10, 78]] },
          { codigo: 'TAMPA_SUP', nome: 'Tampa traseira', poligono: [[76, 24], [90, 24], [90, 78], [76, 78]] },
        ],
      },
    ]

    const salvarModelo = (codigo, nome, montadora, padrao) => {
      try {
        app.findFirstRecordByFilter('checklist_modelos', `codigo = "${codigo}"`)
        return
      } catch (_) {
        /* não existe, cria abaixo */
      }

      const registro = new Record(colModelos)
      registro.set('codigo', codigo)
      registro.set('nome', nome)
      registro.set('montadora', montadora)
      registro.set('itens', ITENS_PADRAO)
      registro.set('vistas', VISTAS_CARRO)
      registro.set('padrao', !!padrao)
      registro.set('ativo', true)
      app.save(registro)
    }

    salvarModelo('PADRAO', 'Veículo de passeio', '', true)
    salvarModelo('FCA', 'FCA — Fiat / Chrysler', 'Fiat', false)
    salvarModelo('JEP', 'Jeep', 'Jeep', false)

    // ---------------------------------------------------------------- de-para
    const salvarDepara = (valorDms, modeloCodigo, descricao) => {
      try {
        app.findFirstRecordByFilter(
          'checklist_depara',
          `provedor = "dealernet_workflow" && parametro = "modelo_checklist" && valor_dms = "${valorDms}"`,
        )
        return
      } catch (_) {
        /* não existe, cria abaixo */
      }

      const registro = new Record(colDepara)
      registro.set('provedor', 'dealernet_workflow')
      registro.set('parametro', 'modelo_checklist')
      registro.set('valor_dms', valorDms)
      registro.set('modelo_codigo', modeloCodigo)
      registro.set('descricao', descricao)
      app.save(registro)
    }

    salvarDepara('FCA', 'FCA', 'FCA — Fiat / Chrysler')
    salvarDepara('JEP', 'JEP', 'Jeep')
    salvarDepara('007', 'PADRAO', 'Modelo 007 — veículo de passeio')
  },

  (app) => {
    for (const filtro of ['codigo = "PADRAO"', 'codigo = "FCA"', 'codigo = "JEP"']) {
      try {
        app.delete(app.findFirstRecordByFilter('checklist_modelos', filtro))
      } catch (_) {
        /* já removido */
      }
    }

    try {
      const registros = app.findRecordsByFilter('checklist_depara', 'parametro = "modelo_checklist"')
      for (const r of registros) {
        app.delete(r)
      }
    } catch (_) {
      /* já removido */
    }
  },
)
