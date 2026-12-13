/**
 * lib/perfis_modelos.js
 *
 * Medidas dos modelos mais comuns no mercado brasileiro, usadas para desenhar o
 * croqui 2D com as proporções do modelo (um Mobi sai curto, uma Toro sai longa,
 * um Renegade sai alto). Valores em milímetros, das fichas técnicas de fábrica,
 * arredondados: diferenças de alguns centímetros entre versões não mudam o desenho.
 *
 * Campos: [comprimento, entre-eixos, altura, largura, portas, aro, carroceria, ...apelidos]
 * O primeiro nome é o principal; os apelidos são outros jeitos de o modelo aparecer
 * no cadastro do Dealernet.
 */

const CATALOGO = {
  FIAT: {
    MOBI: [3566, 2305, 1490, 1633, 4, 14, 'hatch'],
    ARGO: [3998, 2521, 1503, 1724, 4, 15, 'hatch'],
    CRONOS: [4364, 2521, 1508, 1726, 4, 15, 'seda'],
    PULSE: [4099, 2532, 1580, 1774, 4, 16, 'suv'],
    FASTBACK: [4427, 2533, 1545, 1774, 4, 16, 'suv'],
    STRADA: [4480, 2737, 1600, 1732, 4, 15, 'picape_cd'],
    TORO: [4945, 2990, 1740, 1844, 4, 17, 'picape_cd'],
    TITANO: [5330, 3180, 1815, 1850, 4, 17, 'picape_cd'],
    FIORINO: [4384, 2718, 1900, 1643, 2, 14, 'furgao'],
    DOBLO: [4255, 2583, 1845, 1722, 4, 15, 'furgao'],
    DUCATO: [5413, 3450, 2524, 2050, 2, 16, 'furgao'],
    SCUDO: [4956, 3275, 1940, 1920, 2, 16, 'furgao'],
    UNO: [3815, 2376, 1490, 1636, 4, 14, 'hatch'],
    PALIO: [3875, 2420, 1505, 1670, 4, 14, 'hatch'],
    SIENA: [4290, 2510, 1500, 1695, 4, 14, 'seda', 'GRAND SIENA'],
    500: [3571, 2300, 1488, 1627, 2, 15, 'hatch', '500E'],
  },
  JEEP: {
    RENEGADE: [4268, 2570, 1690, 1805, 4, 17, 'suv'],
    COMPASS: [4404, 2636, 1640, 1819, 4, 18, 'suv'],
    COMMANDER: [4769, 2794, 1679, 1859, 4, 18, 'suv'],
    WRANGLER: [4785, 3008, 1848, 1894, 4, 18, 'suv'],
    'GRAND CHEROKEE': [4914, 3091, 1792, 1979, 4, 20, 'suv'],
    GLADIATOR: [5591, 3488, 1907, 1894, 4, 17, 'picape_cd'],
  },
  CITROEN: {
    C3: [3981, 2540, 1577, 1733, 4, 15, 'hatch'],
    'C3 AIRCROSS': [4323, 2671, 1660, 1795, 4, 16, 'suv', 'AIRCROSS'],
    BASALT: [4349, 2643, 1593, 1765, 4, 16, 'suv'],
    'C4 CACTUS': [4170, 2600, 1530, 1714, 4, 16, 'suv', 'CACTUS'],
    JUMPY: [4956, 3275, 1940, 1920, 2, 16, 'furgao'],
    JUMPER: [5413, 3450, 2524, 2050, 2, 16, 'furgao'],
    BERLINGO: [4384, 2718, 1900, 1643, 2, 14, 'furgao'],
  },
  PEUGEOT: {
    208: [4055, 2540, 1451, 1745, 4, 16, 'hatch', 'NEW 208'],
    2008: [4300, 2605, 1550, 1770, 4, 17, 'suv'],
    3008: [4447, 2675, 1624, 1841, 4, 18, 'suv'],
    5008: [4641, 2840, 1646, 1844, 4, 18, 'suv'],
    308: [4253, 2620, 1460, 1804, 4, 16, 'hatch'],
    PARTNER: [4384, 2718, 1900, 1643, 2, 14, 'furgao', 'PARTNER RAPID'],
    EXPERT: [4956, 3275, 1940, 1920, 2, 16, 'furgao'],
    BOXER: [5413, 3450, 2524, 2050, 2, 16, 'furgao'],
  },
  VOLKSWAGEN: {
    POLO: [4074, 2566, 1474, 1751, 4, 15, 'hatch'],
    VIRTUS: [4561, 2651, 1479, 1751, 4, 16, 'seda'],
    NIVUS: [4266, 2566, 1493, 1757, 4, 16, 'suv'],
    'T CROSS': [4199, 2651, 1568, 1760, 4, 16, 'suv', 'TCROSS'],
    TERA: [4151, 2566, 1504, 1777, 4, 16, 'suv'],
    TAOS: [4461, 2681, 1626, 1841, 4, 17, 'suv'],
    TIGUAN: [4701, 2791, 1666, 1839, 4, 18, 'suv'],
    SAVEIRO: [4493, 2753, 1489, 1680, 2, 15, 'picape_cs'],
    AMAROK: [5254, 3097, 1834, 1954, 4, 18, 'picape_cd'],
    GOL: [3892, 2467, 1464, 1656, 4, 14, 'hatch'],
    VOYAGE: [4218, 2467, 1490, 1656, 4, 14, 'seda'],
    FOX: [3823, 2465, 1544, 1640, 4, 14, 'hatch'],
    UP: [3605, 2421, 1504, 1645, 4, 14, 'hatch'],
    JETTA: [4717, 2686, 1458, 1799, 4, 17, 'seda'],
    GOLF: [4258, 2637, 1452, 1790, 4, 17, 'hatch'],
  },
  BYD: {
    'DOLPHIN MINI': [3780, 2500, 1580, 1715, 4, 16, 'hatch'],
    DOLPHIN: [4290, 2700, 1570, 1770, 4, 17, 'hatch'],
    SEAL: [4800, 2920, 1460, 1875, 4, 19, 'seda'],
    KING: [4780, 2718, 1495, 1837, 4, 17, 'seda'],
    'SONG PLUS': [4775, 2765, 1670, 1890, 4, 19, 'suv', 'SONG'],
    'SONG PRO': [4738, 2712, 1710, 1860, 4, 18, 'suv'],
    'YUAN PLUS': [4455, 2720, 1615, 1875, 4, 18, 'suv', 'YUAN'],
    'YUAN PRO': [4310, 2620, 1675, 1830, 4, 18, 'suv'],
    TAN: [4970, 2820, 1750, 1950, 4, 20, 'suv'],
    SHARK: [5457, 3260, 1925, 1971, 4, 18, 'picape_cd'],
  },
  'LEAP MOTOR': {
    C10: [4739, 2825, 1680, 1900, 4, 18, 'suv'],
    C16: [4915, 2825, 1770, 1905, 4, 20, 'suv'],
    T03: [3620, 2400, 1577, 1652, 4, 15, 'hatch'],
  },
  CHEVROLET: {
    'ONIX PLUS': [4474, 2600, 1473, 1730, 4, 15, 'seda'],
    ONIX: [4163, 2551, 1476, 1730, 4, 15, 'hatch'],
    TRACKER: [4270, 2570, 1626, 1791, 4, 16, 'suv'],
    EQUINOX: [4652, 2730, 1661, 1843, 4, 18, 'suv'],
    S10: [5361, 3096, 1785, 1874, 4, 17, 'picape_cd'],
    MONTANA: [4720, 2800, 1660, 1800, 4, 16, 'picape_cd'],
    SPIN: [4404, 2620, 1696, 1735, 4, 15, 'suv'],
    CRUZE: [4666, 2700, 1484, 1807, 4, 17, 'seda'],
  },
  HYUNDAI: {
    HB20S: [4260, 2530, 1480, 1720, 4, 15, 'seda'],
    HB20: [4015, 2530, 1470, 1720, 4, 15, 'hatch'],
    CRETA: [4330, 2610, 1635, 1790, 4, 17, 'suv'],
    TUCSON: [4630, 2755, 1665, 1865, 4, 18, 'suv'],
  },
  TOYOTA: {
    'COROLLA CROSS': [4460, 2640, 1620, 1825, 4, 17, 'suv'],
    COROLLA: [4630, 2700, 1455, 1780, 4, 16, 'seda'],
    YARIS: [4145, 2550, 1490, 1730, 4, 15, 'hatch'],
    HILUX: [5325, 3085, 1815, 1855, 4, 17, 'picape_cd'],
    SW4: [4795, 2745, 1835, 1855, 4, 18, 'suv'],
    RAV4: [4600, 2690, 1685, 1855, 4, 18, 'suv'],
  },
  HONDA: {
    CITY: [4549, 2600, 1477, 1748, 4, 16, 'seda'],
    CIVIC: [4678, 2735, 1415, 1802, 4, 18, 'seda'],
    'HR V': [4330, 2610, 1590, 1790, 4, 17, 'suv', 'HRV'],
    'WR V': [4060, 2555, 1580, 1734, 4, 16, 'suv', 'WRV'],
    FIT: [3999, 2530, 1525, 1695, 4, 15, 'hatch'],
  },
  RENAULT: {
    KWID: [3680, 2423, 1474, 1579, 4, 14, 'hatch'],
    KARDIAN: [4119, 2604, 1544, 1747, 4, 17, 'suv'],
    DUSTER: [4376, 2676, 1693, 1832, 4, 16, 'suv'],
    OROCH: [4693, 2829, 1693, 1821, 4, 16, 'picape_cd'],
    SANDERO: [4068, 2589, 1531, 1733, 4, 15, 'hatch'],
    LOGAN: [4359, 2634, 1513, 1733, 4, 15, 'seda'],
    MASTER: [5575, 3682, 2488, 2070, 2, 16, 'furgao'],
  },
  NISSAN: {
    KICKS: [4295, 2620, 1590, 1760, 4, 17, 'suv'],
    VERSA: [4495, 2620, 1474, 1740, 4, 16, 'seda'],
    SENTRA: [4641, 2712, 1447, 1815, 4, 17, 'seda'],
    FRONTIER: [5260, 3150, 1850, 1850, 4, 18, 'picape_cd'],
  },
  FORD: {
    RANGER: [5370, 3270, 1884, 1918, 4, 18, 'picape_cd'],
    MAVERICK: [5072, 3076, 1745, 1844, 4, 17, 'picape_cd'],
    TERRITORY: [4630, 2726, 1674, 1935, 4, 19, 'suv'],
    BRONCO: [4389, 2665, 1700, 1887, 4, 18, 'suv', 'BRONCO SPORT'],
    KA: [3941, 2491, 1525, 1695, 4, 14, 'hatch'],
    ECOSPORT: [4096, 2519, 1715, 1765, 4, 16, 'suv'],
    TRANSIT: [5531, 3750, 2525, 2059, 2, 16, 'furgao'],
  },
}

// Apelidos de marca como aparecem no Dealernet.
const MARCAS = {
  VW: 'VOLKSWAGEN',
  VOLKSWAGEN: 'VOLKSWAGEN',
  GM: 'CHEVROLET',
  CHEVROLET: 'CHEVROLET',
  LEAPMOTOR: 'LEAP MOTOR',
  'LEAP MOTOR': 'LEAP MOTOR',
  LEAP: 'LEAP MOTOR',
  CITROËN: 'CITROEN',
}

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

function montar(marca, nome, v) {
  return {
    marca: marca,
    modelo: nome,
    comprimento: v[0],
    entre_eixos: v[1],
    altura: v[2],
    largura: v[3],
    portas: v[4],
    aro: v[5],
    carroceria: v[6],
  }
}

/**
 * Acha o modelo no catálogo pelo nome do cadastro ("STRADA RANCH CD 1.0T CVT FX").
 * Vale o nome mais longo que aparece inteiro no texto (assim "C3 AIRCROSS" ganha de
 * "C3" e "ONIX PLUS" ganha de "ONIX"). A marca, quando informada, restringe a busca.
 * Devolve null se nenhum modelo conhecido aparece.
 */
function perfilDoModelo(modelo, marca) {
  const nome = normalizar(modelo)
  const marcaNorm = normalizar(marca).trim()
  const marcaCatalogo = MARCAS[marcaNorm] || (CATALOGO[marcaNorm] ? marcaNorm : null)
  const marcas = marcaCatalogo ? [marcaCatalogo] : Object.keys(CATALOGO)

  let melhor = null
  let tamanho = 0
  for (let i = 0; i < marcas.length; i++) {
    const tabela = CATALOGO[marcas[i]]
    const nomes = Object.keys(tabela)
    for (let j = 0; j < nomes.length; j++) {
      const v = tabela[nomes[j]]
      const chaves = [nomes[j]].concat(v.slice(7))
      for (let k = 0; k < chaves.length; k++) {
        const chave = normalizar(chaves[k]).trim()
        if (chave.length > tamanho && nome.indexOf(' ' + chave + ' ') >= 0) {
          melhor = montar(marcas[i], nomes[j], v)
          tamanho = chave.length
        }
      }
    }
  }
  // Modelo de nome curto (só números, ex.: "208") sem a marca é arriscado: exige a marca.
  if (melhor && !marcaCatalogo && /^[0-9 ]+$/.test(melhor.modelo) && tamanho <= 4) return null
  return melhor
}

/** Marca do catálogo para o nome como vem do cadastro ("VW" -> "VOLKSWAGEN"), ou null. */
function marcaDoCatalogo(marca) {
  const marcaNorm = normalizar(marca).trim()
  return MARCAS[marcaNorm] || (CATALOGO[marcaNorm] ? marcaNorm : null)
}

/** Marcas do catálogo, em ordem alfabética. */
function marcas() {
  return Object.keys(CATALOGO).sort()
}

/** Modelos da marca (perfil de cada um), em ordem alfabética; [] se a marca não existe. */
function modelosDaMarca(marca) {
  const m = marcaDoCatalogo(marca)
  if (!m) return []
  return Object.keys(CATALOGO[m])
    .sort()
    .map((nome) => montar(m, nome, CATALOGO[m][nome]))
}

module.exports = {
  perfilDoModelo: perfilDoModelo,
  marcaDoCatalogo: marcaDoCatalogo,
  marcas: marcas,
  modelosDaMarca: modelosDaMarca,
}
