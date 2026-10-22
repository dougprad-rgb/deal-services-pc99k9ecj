/**
 * lib/croqui.js
 *
 * Identifica o tipo de carroceria a partir do nome do modelo, para a Recepção
 * mostrar o croqui certo no checklist de avarias.
 *
 * O nome do modelo no Dealernet costuma trazer o modelo e a cabine ("STRADA
 * RANCH CD 1.0T CVT FX"), e isso resolve a imensa maioria. Quando a regra não
 * tem certeza, o consultor confirma o desenho e a escolha fica guardada por
 * modelo. Nada aqui depende de serviço externo ou pago.
 */

const CARROCERIAS = ['hatch', 'seda', 'suv', 'picape_cs', 'picape_cd', 'furgao']

function normalizar(texto) {
  return (
    ' ' +
    String(texto || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, ' ')
      .trim() +
    ' '
  )
}

/** true se alguma das palavras/expressões aparece inteira no nome. */
function tem(nome, lista) {
  for (let i = 0; i < lista.length; i++) {
    if (nome.indexOf(' ' + lista[i] + ' ') >= 0) return true
  }
  return false
}

// Expressões de carroceria escritas no próprio nome valem mais que o modelo.
const EXPLICITO_FURGAO = ['FURGAO', 'VAN', 'CARGO', 'PANEL', 'MINIBUS', 'CHASSI']
const EXPLICITO_CD = [
  'CD',
  'CABINE DUPLA',
  'CAB DUPLA',
  'CABDUPLA',
  'DUPLA',
  'CD4',
  'DC',
  'DOUBLE CAB',
]
const EXPLICITO_CS = [
  'CS',
  'CABINE SIMPLES',
  'CAB SIMPLES',
  'CE',
  'CABINE ESTENDIDA',
  'SC',
  'SINGLE CAB',
]
const EXPLICITO_SEDA = ['SEDAN', 'SEDA']
const EXPLICITO_HATCH = ['HATCH', 'HATCHBACK']

const FURGOES = [
  'DUCATO',
  'MASTER',
  'SPRINTER',
  'JUMPER',
  'BOXER',
  'EXPERT',
  'JUMPY',
  'SCUDO',
  'FIORINO',
  'KANGOO',
  'PARTNER',
  'BERLINGO',
  'TRANSIT',
  'EXPRESS',
  'DAILY',
  'E DELIVERY',
  'HR',
  'BONGO',
  'TOWNER',
  'EJS',
  'E JS',
  'ETECH',
  'E TECH',
]

// Picapes e a cabine mais comum de cada uma quando o nome não diz.
const PICAPES_CD = [
  'TORO',
  'RAMPAGE',
  'S10',
  'HILUX',
  'RANGER',
  'AMAROK',
  'OROCH',
  'FRONTIER',
  'L200',
  'TITANO',
  'MAVERICK',
  'RAM',
  'GLADIATOR',
  'TRITON',
  'SHARK',
  'MONTANA',
  'TACOMA',
  'NAVARA',
  'ALASKAN',
  'TUNLAND',
  'POER',
]
const PICAPES_CS = ['SAVEIRO', 'STRADA', 'COURIER', 'D20', 'A20', 'C20']

const SUVS = [
  'RENEGADE',
  'COMPASS',
  'COMMANDER',
  'WRANGLER',
  'CHEROKEE',
  'GRAND CHEROKEE',
  'PULSE',
  'FASTBACK',
  '2008',
  '3008',
  '5008',
  'AIRCROSS',
  'C3 AIRCROSS',
  'CACTUS',
  'C4 CACTUS',
  'BASALT',
  'T CROSS',
  'TCROSS',
  'NIVUS',
  'TAOS',
  'TIGUAN',
  'TOUAREG',
  'TERA',
  'CRETA',
  'TUCSON',
  'IX35',
  'SANTA FE',
  'KICKS',
  'DUSTER',
  'CAPTUR',
  'KARDIAN',
  'KOLEOS',
  'ECOSPORT',
  'TERRITORY',
  'BRONCO',
  'EDGE',
  'TRACKER',
  'EQUINOX',
  'TRAILBLAZER',
  'BLAZER',
  'HR V',
  'HRV',
  'WR V',
  'WRV',
  'ZR V',
  'CR V',
  'CRV',
  'COROLLA CROSS',
  'YARIS CROSS',
  'RAV4',
  'SW4',
  'SONG',
  'YUAN',
  'TANG',
  'TAN',
  'C10',
  'C16',
  'B10',
  'OUTLANDER',
  'ECLIPSE CROSS',
  'ASX',
  'PAJERO',
  'JIMNY',
  'VITARA',
  'SPORTAGE',
  'SORENTO',
  'STONIC',
  'SELTOS',
  'X1',
  'X2',
  'X3',
  'X4',
  'X5',
  'X6',
  'Q3',
  'Q5',
  'Q7',
  'Q8',
  'GLA',
  'GLB',
  'GLC',
  'GLE',
  'XC40',
  'XC60',
  'XC90',
  'EVOQUE',
  'DISCOVERY',
  'DEFENDER',
  'TIGGO',
  'HAVAL',
  'H6',
  'JOLION',
  'ID 4',
  'ID4',
  'PEUGEOT 2008',
  'C5 AIRCROSS',
]

const SEDAS = [
  'CRONOS',
  'SIENA',
  'GRAND SIENA',
  'LINEA',
  'VIRTUS',
  'VOYAGE',
  'JETTA',
  'PASSAT',
  'VERSA',
  'SENTRA',
  'COROLLA',
  'CIVIC',
  'HB20S',
  'ONIX PLUS',
  'PRISMA',
  'COBALT',
  'CRUZE',
  'LOGAN',
  'FLUENCE',
  'PALLAS',
  'C4 PALLAS',
  'C4 LOUNGE',
  'LOUNGE',
  'ACCORD',
  'CAMRY',
  'SEAL',
  'KING',
  'QIN',
  'HAN',
  'CERATO',
  'ELANTRA',
  'AZERA',
  'FUSION',
  'CITY',
  'YARIS SEDAN',
  'A4',
  'A6',
  '320I',
  '330E',
  'SERIE 3',
  'C180',
  'C200',
  'C300',
  'S60',
]

const HATCHES = [
  'MOBI',
  'UNO',
  'PALIO',
  'ARGO',
  'PUNTO',
  'BRAVO',
  '500',
  'KWID',
  'SANDERO',
  'CLIO',
  'GOL',
  'FOX',
  'POLO',
  'UP',
  'GOLF',
  'HB20',
  'ONIX',
  'CELTA',
  'CORSA',
  'AGILE',
  'KA',
  'FIESTA',
  'FOCUS',
  '208',
  '207',
  '206',
  'C3',
  'C4',
  'YARIS',
  'ETIOS',
  'FIT',
  'MARCH',
  'DOLPHIN',
  'DOLPHIN MINI',
  'ID 3',
  'T03',
  'I30',
  'IDEA',
  'SPIN',
  'DOBLO',
  'PICANTO',
  'SOUL',
  'MINI',
  'COOPER',
  'A1',
  'A3',
  '118I',
  'STILO',
  'TIPO',
  'PALIO WEEKEND',
  'WEEKEND',
]

/**
 * Classifica pelo nome. Devolve { carroceria, certeza: 'alta' | 'baixa', motivo }.
 * "baixa" quer dizer: chute razoável, mas vale perguntar à IA ou ao consultor.
 */
function classificarPorRegra(modelo, marca) {
  const nome = normalizar(modelo)
  const comMarca = normalizar(String(marca || '') + ' ' + String(modelo || ''))

  if (nome.trim() === '')
    return { carroceria: 'hatch', certeza: 'baixa', motivo: 'Modelo não informado.' }

  if (tem(nome, EXPLICITO_FURGAO) || tem(nome, FURGOES)) {
    return { carroceria: 'furgao', certeza: 'alta', motivo: 'Nome indica furgão/van.' }
  }

  const picapeCd = tem(nome, PICAPES_CD)
  const picapeCs = tem(nome, PICAPES_CS)
  if (picapeCd || picapeCs) {
    if (tem(nome, EXPLICITO_CD)) {
      return {
        carroceria: 'picape_cd',
        certeza: 'alta',
        motivo: 'Picape com cabine dupla no nome.',
      }
    }
    if (tem(nome, EXPLICITO_CS)) {
      return {
        carroceria: 'picape_cs',
        certeza: 'alta',
        motivo: 'Picape com cabine simples no nome.',
      }
    }
    // Sem a cabine no nome: Toro, S10, Hilux... são cabine dupla; Strada e Saveiro variam.
    return picapeCd
      ? { carroceria: 'picape_cd', certeza: 'alta', motivo: 'Picape vendida como cabine dupla.' }
      : { carroceria: 'picape_cs', certeza: 'baixa', motivo: 'Picape sem a cabine no nome.' }
  }

  if (tem(nome, EXPLICITO_SEDA))
    return { carroceria: 'seda', certeza: 'alta', motivo: 'Sedã no nome.' }
  if (tem(nome, EXPLICITO_HATCH))
    return { carroceria: 'hatch', certeza: 'alta', motivo: 'Hatch no nome.' }
  // SUV antes de hatch: "C3 AIRCROSS" não pode cair em "C3".
  if (tem(comMarca, SUVS))
    return { carroceria: 'suv', certeza: 'alta', motivo: 'Modelo conhecido de SUV.' }
  if (tem(nome, SEDAS))
    return { carroceria: 'seda', certeza: 'alta', motivo: 'Modelo conhecido de sedã.' }
  if (tem(nome, HATCHES)) {
    return { carroceria: 'hatch', certeza: 'alta', motivo: 'Modelo conhecido de hatch.' }
  }

  return { carroceria: 'hatch', certeza: 'baixa', motivo: 'Modelo não reconhecido pelas regras.' }
}

module.exports = {
  CARROCERIAS: CARROCERIAS,
  normalizar: normalizar,
  classificarPorRegra: classificarPorRegra,
}
