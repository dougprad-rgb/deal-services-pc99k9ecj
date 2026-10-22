/**
 * Croquis do veículo por tipo de carroceria, gerados a partir de poucas medidas.
 *
 * Um desenho por carroceria (e não por modelo) porque o consultor só precisa
 * apontar ONDE está a avaria: "porta traseira esquerda" é a mesma peça num Argo
 * ou num Polo. O que muda de verdade entre modelos é a silhueta — hatch, sedã,
 * SUV, picape, furgão — e isso as medidas abaixo cobrem.
 *
 * Desenho e regiões clicáveis saem das MESMAS medidas: se a porta mudar de
 * lugar no desenho, o polígono que nomeia a peça muda junto. As regiões saem em
 * percentual da imagem, como as do checklist (ver RegiaoVista).
 */
import type { RegiaoVista } from '@/types'

export type Carroceria = 'hatch' | 'seda' | 'suv' | 'picape_cs' | 'picape_cd' | 'furgao'

export const CARROCERIAS: { valor: Carroceria; nome: string }[] = [
  { valor: 'hatch', nome: 'Hatch' },
  { valor: 'seda', nome: 'Sedã' },
  { valor: 'suv', nome: 'SUV' },
  { valor: 'picape_cs', nome: 'Picape cabine simples' },
  { valor: 'picape_cd', nome: 'Picape cabine dupla' },
  { valor: 'furgao', nome: 'Furgão / van' },
]

export type CodigoVista = 'FRENTE' | 'LATERAL_ESQ' | 'TRASEIRA' | 'LATERAL_DIR' | 'TETO'

export type TipoTraco = 'carroceria' | 'vidro' | 'roda' | 'luz' | 'linha'

export interface CroquiVista {
  largura: number
  altura: number
  tracos: Array<{ tipo: TipoTraco; d: string }>
  /** Desenho a ser espelhado na horizontal ao exibir (lateral direita). */
  espelhado?: boolean
  /** Regiões em percentual da imagem; a primeira que contém o ponto vence. */
  regioes: RegiaoVista[]
}

type Ponto = [number, number]

/** Medidas da lateral esquerda (frente à esquerda), num quadro de 200 × 80. */
interface Medidas {
  frente: number // x do para-choque dianteiro
  fundo: number // x do para-choque traseiro
  soleira: number // y da base da carroceria
  bico: number // y do topo do para-choque dianteiro
  capo: number // y do capô
  baseParabrisa: number // x onde o capô encontra o para-brisa
  topoParabrisa: number // x onde o para-brisa encontra o teto
  teto: number // y do teto
  fimTeto: number // x onde o teto termina
  traseiraAlta: number // y da tampa traseira / porta-malas / caçamba
  fimCabine?: number // picape: x da parede traseira da cabine
  rodaD: number // x do centro da roda dianteira
  rodaT: number // x do centro da roda traseira
  raio: number
  portas: 2 | 4
  cargaLateral?: boolean // furgão: painel lateral de carga no lugar da porta traseira
  larguraPorta?: number // largura fixa da porta da cabine (furgão: a cabine é curta)
  /** Proporção da frente/traseira: largura e altura do quadro de 120 × 90. */
  larguraFrontal: number
  alturaTetoFrontal: number
}

const MEDIDAS: Record<Carroceria, Medidas> = {
  hatch: {
    frente: 10,
    fundo: 186,
    soleira: 60,
    bico: 49,
    capo: 43,
    baseParabrisa: 64,
    topoParabrisa: 88,
    teto: 19,
    fimTeto: 152,
    traseiraAlta: 32,
    rodaD: 42,
    rodaT: 156,
    raio: 13,
    portas: 4,
    larguraFrontal: 92,
    alturaTetoFrontal: 20,
  },
  seda: {
    frente: 6,
    fundo: 194,
    soleira: 60,
    bico: 49,
    capo: 43,
    baseParabrisa: 66,
    topoParabrisa: 92,
    teto: 21,
    fimTeto: 140,
    traseiraAlta: 38,
    rodaD: 40,
    rodaT: 160,
    raio: 13,
    portas: 4,
    larguraFrontal: 94,
    alturaTetoFrontal: 22,
  },
  suv: {
    frente: 8,
    fundo: 190,
    soleira: 55,
    bico: 44,
    capo: 37,
    baseParabrisa: 64,
    topoParabrisa: 86,
    teto: 11,
    fimTeto: 168,
    traseiraAlta: 22,
    rodaD: 42,
    rodaT: 158,
    raio: 15,
    portas: 4,
    larguraFrontal: 98,
    alturaTetoFrontal: 12,
  },
  picape_cs: {
    frente: 6,
    fundo: 194,
    soleira: 56,
    bico: 45,
    capo: 38,
    baseParabrisa: 62,
    topoParabrisa: 82,
    teto: 14,
    fimTeto: 108,
    traseiraAlta: 36,
    fimCabine: 112,
    rodaD: 40,
    rodaT: 160,
    raio: 14,
    portas: 2,
    larguraFrontal: 96,
    alturaTetoFrontal: 14,
  },
  picape_cd: {
    frente: 6,
    fundo: 194,
    soleira: 56,
    bico: 45,
    capo: 38,
    baseParabrisa: 60,
    topoParabrisa: 80,
    teto: 13,
    fimTeto: 132,
    traseiraAlta: 36,
    fimCabine: 136,
    rodaD: 40,
    rodaT: 162,
    raio: 14,
    portas: 4,
    larguraFrontal: 98,
    alturaTetoFrontal: 13,
  },
  furgao: {
    frente: 8,
    fundo: 194,
    soleira: 58,
    bico: 46,
    capo: 40,
    baseParabrisa: 38,
    topoParabrisa: 54,
    teto: 7,
    fimTeto: 190,
    traseiraAlta: 9,
    rodaD: 36,
    rodaT: 164,
    raio: 13,
    portas: 2,
    cargaLateral: true,
    larguraPorta: 30,
    larguraFrontal: 100,
    alturaTetoFrontal: 8,
  },
}

const LARGURA_LATERAL = 200
const ALTURA_LATERAL = 80
const CHAO = 74

const caminho = (pontos: Ponto[], fechar = true) =>
  pontos.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ') +
  (fechar ? ' Z' : '')

const circulo = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${r * 2} 0 a${r} ${r} 0 1 0 ${-r * 2} 0`

const retangulo = (x0: number, y0: number, x1: number, y1: number): Ponto[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

/** Converte um polígono do quadro para percentual (o formato das regiões do checklist). */
const emPercentual = (pontos: Ponto[], largura: number, altura: number): Array<[number, number]> =>
  pontos.map(([x, y]) => [
    Number(((x / largura) * 100).toFixed(1)),
    Number(((y / altura) * 100).toFixed(1)),
  ])

// ----------------------------------------------------------------- lateral

function lateralEsquerda(m: Medidas): CroquiVista {
  const yRoda = CHAO - m.raio
  const picape = m.fimCabine !== undefined
  const fimCabine = m.fimCabine ?? m.fimTeto

  // Silhueta, da frente (esquerda) para trás.
  const silhueta: Ponto[] = [
    [m.frente, m.soleira + 4],
    [m.frente, m.bico],
    [m.frente + 7, m.capo + 1],
    [m.baseParabrisa, m.capo - 2],
    [m.topoParabrisa, m.teto],
    [m.fimTeto, m.teto],
  ]
  if (picape) {
    silhueta.push([fimCabine, m.teto + 3], [fimCabine, m.traseiraAlta], [m.fundo, m.traseiraAlta])
  } else {
    silhueta.push([m.fundo - 6, m.traseiraAlta], [m.fundo, m.traseiraAlta + 6])
  }
  silhueta.push([m.fundo, m.soleira + 4])

  // Portas: a dianteira começa logo atrás do para-brisa.
  const inicioPortaD = m.baseParabrisa - 2
  const vaoPortas = m.larguraPorta ?? (fimCabine - 4 - inicioPortaD) / (m.portas === 4 ? 2 : 1)
  const fimPortaD = inicioPortaD + vaoPortas
  const fimPortaT = m.portas === 4 ? fimPortaD + vaoPortas : fimPortaD
  const cintura = m.capo + 1
  const topoVidro = m.teto + 3

  const tracos: CroquiVista['tracos'] = [{ tipo: 'carroceria', d: caminho(silhueta) }]

  // Vidros laterais (acompanham a inclinação do para-brisa na frente).
  const inclinacao = (m.topoParabrisa - m.baseParabrisa) / (m.capo - 2 - m.teto)
  const xVidroFrente = m.baseParabrisa + (m.capo - 2 - cintura) * inclinacao + 2
  // Furgão: só a janela da porta da cabine; o resto da lateral é chapa de carga.
  const fimVidros = picape
    ? fimCabine - 3
    : m.cargaLateral
      ? fimPortaD - 2
      : Math.min(m.fimTeto + 4, m.fundo - 12)
  tracos.push({
    tipo: 'vidro',
    d: caminho([
      [xVidroFrente, cintura - 1],
      [m.topoParabrisa + 3, topoVidro],
      [Math.min(fimVidros, m.fimTeto - 2), topoVidro],
      [fimVidros, cintura - 1],
    ]),
  })
  if (m.portas === 4) {
    tracos.push({
      tipo: 'linha',
      d: caminho(
        [
          [fimPortaD, topoVidro],
          [fimPortaD, m.soleira],
        ],
        false,
      ),
    })
  }
  tracos.push(
    {
      tipo: 'linha',
      d: caminho(
        [
          [inicioPortaD, cintura],
          [inicioPortaD, m.soleira],
        ],
        false,
      ),
    },
    {
      tipo: 'linha',
      d: caminho(
        [
          [fimPortaT, cintura - 4],
          [fimPortaT, m.soleira],
        ],
        false,
      ),
    },
    {
      tipo: 'linha',
      d: caminho(
        [
          [m.frente + 2, cintura + 6],
          [m.fundo - 2, cintura + 6],
        ],
        false,
      ),
    },
    // Retrovisor e maçanetas.
    {
      tipo: 'linha',
      d: caminho(retangulo(inicioPortaD + 1, cintura - 5, inicioPortaD + 6, cintura - 1)),
    },
    {
      tipo: 'linha',
      d: caminho(
        [
          [fimPortaD - 8, cintura + 3],
          [fimPortaD - 4, cintura + 3],
        ],
        false,
      ),
    },
    // Farol e lanterna.
    {
      tipo: 'luz',
      d: caminho([
        [m.frente, m.bico - 1],
        [m.frente + 6, m.capo + 2],
        [m.frente + 10, m.capo + 3],
        [m.frente + 2, m.bico + 1],
      ]),
    },
    {
      tipo: 'luz',
      d: caminho(
        picape
          ? retangulo(m.fundo - 3, m.traseiraAlta + 2, m.fundo, m.traseiraAlta + 10)
          : retangulo(m.fundo - 5, m.traseiraAlta + 4, m.fundo, m.traseiraAlta + 12),
      ),
    },
  )
  if (picape) {
    tracos.push({
      tipo: 'linha',
      d: caminho(
        [
          [fimCabine + 4, m.traseiraAlta + 3],
          [m.fundo - 4, m.traseiraAlta + 3],
        ],
        false,
      ),
    })
  }
  if (m.cargaLateral) {
    tracos.push({
      tipo: 'linha',
      d: caminho(retangulo(fimPortaD + 6, m.teto + 6, m.fundo - 16, m.soleira - 2)),
    })
  }
  for (const xr of [m.rodaD, m.rodaT]) {
    tracos.push({ tipo: 'carroceria', d: circulo(xr, yRoda, m.raio + 2) })
    tracos.push({ tipo: 'roda', d: circulo(xr, yRoda, m.raio) })
    tracos.push({ tipo: 'linha', d: circulo(xr, yRoda, m.raio * 0.55) })
  }

  // Regiões: rodas primeiro (ficam por cima dos para-lamas), depois o resto.
  const r = (codigo: string, nome: string, pontos: Ponto[]): RegiaoVista => ({
    codigo,
    nome,
    poligono: emPercentual(pontos, LARGURA_LATERAL, ALTURA_LATERAL),
  })
  const regioes: RegiaoVista[] = [
    r(
      'RODA_D',
      'Roda e pneu dianteiro',
      retangulo(m.rodaD - m.raio, yRoda - m.raio, m.rodaD + m.raio, CHAO),
    ),
    r(
      'RODA_T',
      'Roda e pneu traseiro',
      retangulo(m.rodaT - m.raio, yRoda - m.raio, m.rodaT + m.raio, CHAO),
    ),
    r(
      'RETROVISOR',
      'Retrovisor',
      retangulo(inicioPortaD - 1, cintura - 7, inicioPortaD + 8, cintura + 1),
    ),
    r('VIDROS_LAT', 'Vidros laterais', [
      [xVidroFrente, cintura - 1],
      [m.topoParabrisa + 3, topoVidro],
      [Math.min(fimVidros, m.fimTeto - 2), topoVidro],
      [fimVidros, cintura - 1],
    ]),
    r('TETO_LAT', 'Teto', retangulo(m.topoParabrisa, m.teto - 3, m.fimTeto, topoVidro)),
    r(
      'PARACHOQUE_D',
      'Para-choque dianteiro',
      retangulo(m.frente - 2, m.bico, m.frente + 12, m.soleira + 6),
    ),
    r(
      'PARALAMA_D',
      'Para-lama dianteiro',
      retangulo(m.frente + 4, m.capo - 2, inicioPortaD, m.soleira + 4),
    ),
    r('PORTA_D', 'Porta dianteira', retangulo(inicioPortaD, cintura - 1, fimPortaD, m.soleira + 4)),
  ]
  if (m.portas === 4) {
    regioes.push(
      r('PORTA_T', 'Porta traseira', retangulo(fimPortaD, cintura - 1, fimPortaT, m.soleira + 4)),
    )
  }
  if (picape) {
    regioes.push(
      r(
        'COLUNA_T',
        'Coluna traseira da cabine',
        retangulo(fimPortaT, m.teto, fimCabine + 2, m.soleira + 4),
      ),
      r(
        'CACAMBA',
        'Lateral da caçamba',
        retangulo(fimCabine + 2, m.traseiraAlta - 2, m.fundo - 6, m.soleira + 4),
      ),
      r(
        'PARACHOQUE_T',
        'Para-choque traseiro',
        retangulo(m.fundo - 6, m.traseiraAlta, m.fundo + 2, m.soleira + 6),
      ),
    )
  } else {
    if (m.cargaLateral) {
      // Para-lama antes da chapa de carga: a primeira região que contém o ponto vence.
      regioes.push(
        r(
          'PARALAMA_T',
          'Para-lama traseiro',
          retangulo(m.rodaT - m.raio - 6, m.soleira - 16, m.rodaT + m.raio + 6, m.soleira + 4),
        ),
        r(
          'LATERAL_CARGA',
          'Lateral do compartimento de carga',
          retangulo(fimPortaT, m.teto, m.fundo - 12, m.soleira + 4),
        ),
      )
    } else {
      regioes.push(
        r(
          'PARALAMA_T',
          'Para-lama / lateral traseira',
          retangulo(fimPortaT, m.traseiraAlta - 4, m.fundo - 12, m.soleira + 4),
        ),
      )
    }
    regioes.push(
      r(
        'PARACHOQUE_T',
        'Para-choque traseiro',
        retangulo(m.fundo - 12, m.traseiraAlta + 2, m.fundo + 2, m.soleira + 6),
      ),
    )
  }
  regioes.push(
    r(
      'SOLEIRA',
      'Soleira / caixa de ar',
      retangulo(m.rodaD + m.raio, m.soleira, m.rodaT - m.raio, CHAO - 4),
    ),
  )

  return { largura: LARGURA_LATERAL, altura: ALTURA_LATERAL, tracos, regioes }
}

/** Lateral direita: o mesmo desenho espelhado (frente à direita). */
function espelhar(v: CroquiVista): CroquiVista {
  return {
    ...v,
    espelhado: true,
    regioes: v.regioes.map((rg) => ({
      ...rg,
      poligono: rg.poligono.map(([x, y]) => [Number((100 - x).toFixed(1)), y] as [number, number]),
    })),
  }
}

// ----------------------------------------------------------- frente e traseira

const LARGURA_FRONTAL = 120
const ALTURA_FRONTAL = 90

function frenteOuTraseira(
  m: Medidas,
  carroceria: Carroceria,
  lado: 'FRENTE' | 'TRASEIRA',
): CroquiVista {
  const meio = LARGURA_FRONTAL / 2
  const meiaLargura = m.larguraFrontal / 2
  const esq = meio - meiaLargura
  const dir = meio + meiaLargura
  const chao = 84
  const soleira = chao - 14
  const cintura = 42
  const teto = m.alturaTetoFrontal
  const recuoTeto = meiaLargura * 0.22
  const picape = carroceria === 'picape_cs' || carroceria === 'picape_cd'

  const corpo: Ponto[] = [
    [esq, soleira],
    [esq, cintura],
    [esq + recuoTeto, teto + 2],
    [dir - recuoTeto, teto + 2],
    [dir, cintura],
    [dir, soleira],
  ]
  const vidro: Ponto[] = [
    [esq + recuoTeto + 3, teto + 5],
    [dir - recuoTeto - 3, teto + 5],
    [dir - 7, cintura - 4],
    [esq + 7, cintura - 4],
  ]
  const tracos: CroquiVista['tracos'] = [
    { tipo: 'carroceria', d: caminho(corpo) },
    { tipo: 'vidro', d: caminho(vidro) },
    // Pneus aparecendo por baixo.
    { tipo: 'roda', d: caminho(retangulo(esq + 3, soleira, esq + 15, chao)) },
    { tipo: 'roda', d: caminho(retangulo(dir - 15, soleira, dir - 3, chao)) },
    // Retrovisores.
    { tipo: 'linha', d: caminho(retangulo(esq - 7, cintura - 7, esq, cintura - 1)) },
    { tipo: 'linha', d: caminho(retangulo(dir, cintura - 7, dir + 7, cintura - 1)) },
  ]

  const r = (codigo: string, nome: string, pontos: Ponto[]): RegiaoVista => ({
    codigo,
    nome,
    poligono: emPercentual(pontos, LARGURA_FRONTAL, ALTURA_FRONTAL),
  })

  if (lado === 'FRENTE') {
    // Olhando de frente para o carro, o lado esquerdo DO VEÍCULO fica à direita da imagem.
    const farolDoCarroEsq = retangulo(dir - 22, cintura + 5, dir - 3, cintura + 12)
    const farolDoCarroDir = retangulo(esq + 3, cintura + 5, esq + 22, cintura + 12)
    tracos.push(
      {
        tipo: 'linha',
        d: caminho(
          [
            [esq + 2, cintura + 3],
            [dir - 2, cintura + 3],
          ],
          false,
        ),
      },
      { tipo: 'luz', d: caminho(farolDoCarroEsq) },
      { tipo: 'luz', d: caminho(farolDoCarroDir) },
      { tipo: 'linha', d: caminho(retangulo(meio - 20, cintura + 6, meio + 20, cintura + 16)) },
      { tipo: 'linha', d: caminho(retangulo(meio - 9, soleira - 6, meio + 9, soleira - 1)) },
      {
        tipo: 'linha',
        d: caminho(
          [
            [esq, soleira - 9],
            [dir, soleira - 9],
          ],
          false,
        ),
      },
    )
    return {
      largura: LARGURA_FRONTAL,
      altura: ALTURA_FRONTAL,
      tracos,
      regioes: [
        r(
          'RETROVISOR_ESQ',
          'Retrovisor esquerdo',
          retangulo(dir, cintura - 9, dir + 9, cintura + 1),
        ),
        r(
          'RETROVISOR_DIR',
          'Retrovisor direito',
          retangulo(esq - 9, cintura - 9, esq, cintura + 1),
        ),
        r('FAROL_ESQ', 'Farol esquerdo', farolDoCarroEsq),
        r('FAROL_DIR', 'Farol direito', farolDoCarroDir),
        r('PLACA_D', 'Placa dianteira', retangulo(meio - 10, soleira - 7, meio + 10, soleira)),
        r('PARABRISA', 'Para-brisa', vidro),
        r('TETO_FRENTE', 'Teto', retangulo(esq + recuoTeto, teto - 2, dir - recuoTeto, teto + 5)),
        r('GRADE', 'Grade dianteira', retangulo(meio - 22, cintura + 4, meio + 22, cintura + 18)),
        r('CAPO', 'Capô', retangulo(esq + 4, cintura - 4, dir - 4, cintura + 4)),
        r('PARACHOQUE_D', 'Para-choque dianteiro', retangulo(esq, cintura + 18, dir, soleira + 2)),
        r('PNEU_DE', 'Pneu dianteiro esquerdo', retangulo(dir - 16, soleira, dir - 2, chao)),
        r('PNEU_DD', 'Pneu dianteiro direito', retangulo(esq + 2, soleira, esq + 16, chao)),
      ],
    }
  }

  // Traseira: olhando de trás, o lado esquerdo do veículo fica à esquerda da imagem.
  const lanternaEsq = retangulo(esq + 3, cintura + 2, esq + 15, cintura + 14)
  const lanternaDir = retangulo(dir - 15, cintura + 2, dir - 3, cintura + 14)
  const tampa = picape
    ? retangulo(esq + 16, cintura, dir - 16, soleira - 9)
    : retangulo(esq + 16, cintura - 4, dir - 16, soleira - 9)
  tracos.push(
    { tipo: 'luz', d: caminho(lanternaEsq) },
    { tipo: 'luz', d: caminho(lanternaDir) },
    { tipo: 'linha', d: caminho(tampa) },
    { tipo: 'linha', d: caminho(retangulo(meio - 9, soleira - 16, meio + 9, soleira - 11)) },
    {
      tipo: 'linha',
      d: caminho(
        [
          [esq, soleira - 9],
          [dir, soleira - 9],
        ],
        false,
      ),
    },
  )
  const regioes: RegiaoVista[] = [
    r('LANTERNA_ESQ', 'Lanterna esquerda', lanternaEsq),
    r('LANTERNA_DIR', 'Lanterna direita', lanternaDir),
    r('PLACA_T', 'Placa e suporte', retangulo(meio - 10, soleira - 17, meio + 10, soleira - 10)),
    r('VIGIA', picape ? 'Vidro traseiro da cabine' : 'Vidro traseiro', vidro),
    r(
      picape ? 'TAMPA_CACAMBA' : 'TAMPA',
      picape ? 'Tampa da caçamba' : carroceria === 'furgao' ? 'Portas traseiras' : 'Tampa traseira',
      tampa,
    ),
    r('PARACHOQUE_T', 'Para-choque traseiro', retangulo(esq, soleira - 9, dir, soleira + 2)),
    r('PNEU_TE', 'Pneu traseiro esquerdo', retangulo(esq + 2, soleira, esq + 16, chao)),
    r('PNEU_TD', 'Pneu traseiro direito', retangulo(dir - 16, soleira, dir - 2, chao)),
  ]
  return { largura: LARGURA_FRONTAL, altura: ALTURA_FRONTAL, tracos, regioes }
}

// --------------------------------------------------------------------- teto

function teto(m: Medidas): CroquiVista {
  const topo = 10
  const base = 70
  const picape = m.fimCabine !== undefined
  const fimCabine = m.fimCabine ?? m.fimTeto
  const contorno: Ponto[] = [
    [m.frente + 6, topo + 4],
    [m.fundo - 4, topo + 2],
    [m.fundo, topo + 8],
    [m.fundo, base - 8],
    [m.fundo - 4, base - 2],
    [m.frente + 6, base - 4],
    [m.frente, base - 14],
    [m.frente, topo + 14],
  ]
  const parabrisa: Ponto[] = [
    [m.baseParabrisa, topo + 8],
    [m.topoParabrisa, topo + 11],
    [m.topoParabrisa, base - 11],
    [m.baseParabrisa, base - 8],
  ]
  const tetoCentro = retangulo(m.topoParabrisa, topo + 11, m.fimTeto - 4, base - 11)
  const vigia: Ponto[] = picape
    ? retangulo(fimCabine - 6, topo + 11, fimCabine, base - 11)
    : [
        [m.fimTeto - 4, topo + 11],
        [m.fimTeto + 10, topo + 8],
        [m.fimTeto + 10, base - 8],
        [m.fimTeto - 4, base - 11],
      ]
  const tracos: CroquiVista['tracos'] = [
    { tipo: 'carroceria', d: caminho(contorno) },
    { tipo: 'vidro', d: caminho(parabrisa) },
    { tipo: 'vidro', d: caminho(vigia) },
    { tipo: 'linha', d: caminho(tetoCentro) },
    {
      tipo: 'linha',
      d: caminho(retangulo(m.baseParabrisa - 4, topo - 2, m.baseParabrisa + 2, topo + 4)),
    },
    {
      tipo: 'linha',
      d: caminho(retangulo(m.baseParabrisa - 4, base - 4, m.baseParabrisa + 2, base + 2)),
    },
  ]
  if (picape) {
    tracos.push({
      tipo: 'linha',
      d: caminho(retangulo(fimCabine + 4, topo + 7, m.fundo - 4, base - 7)),
    })
  }
  const r = (codigo: string, nome: string, pontos: Ponto[]): RegiaoVista => ({
    codigo,
    nome,
    poligono: emPercentual(pontos, LARGURA_LATERAL, ALTURA_LATERAL),
  })
  const regioes: RegiaoVista[] = [
    r('PARABRISA_SUP', 'Para-brisa', parabrisa),
    r('TETO_CENTRO', 'Teto', tetoCentro),
    r('VIGIA_SUP', 'Vidro traseiro', vigia),
    r('CAPO_SUP', 'Capô', retangulo(m.frente + 8, topo + 4, m.baseParabrisa, base - 4)),
    r(
      'PARACHOQUE_D_SUP',
      'Para-choque dianteiro',
      retangulo(m.frente - 2, topo + 8, m.frente + 8, base - 8),
    ),
  ]
  if (picape) {
    regioes.push(
      r('CACAMBA_SUP', 'Caçamba', retangulo(fimCabine + 2, topo + 2, m.fundo - 2, base - 2)),
    )
  } else {
    regioes.push(
      r(
        'TAMPA_SUP',
        m.fimTeto > 170 ? 'Teto traseiro' : 'Tampa traseira',
        retangulo(m.fimTeto + 10, topo + 2, m.fundo - 2, base - 2),
      ),
    )
  }
  return { largura: LARGURA_LATERAL, altura: ALTURA_LATERAL, tracos, regioes }
}

// --------------------------------------------------------------------- API

const CACHE = new Map<string, CroquiVista>()

/** Croqui de uma vista para a carroceria; null para vistas que não sabemos desenhar. */
export function croquiDaVista(carroceria: Carroceria, vista: string): CroquiVista | null {
  const chave = `${carroceria}:${vista}`
  const guardado = CACHE.get(chave)
  if (guardado) return guardado

  const m = MEDIDAS[carroceria]
  let croqui: CroquiVista | null = null
  if (vista === 'LATERAL_ESQ') croqui = lateralEsquerda(m)
  else if (vista === 'LATERAL_DIR') croqui = espelhar(lateralEsquerda(m))
  else if (vista === 'FRENTE') croqui = frenteOuTraseira(m, carroceria, 'FRENTE')
  else if (vista === 'TRASEIRA') croqui = frenteOuTraseira(m, carroceria, 'TRASEIRA')
  else if (vista === 'TETO') croqui = teto(m)

  if (croqui) CACHE.set(chave, croqui)
  return croqui
}

export const nomeCarroceria = (c: Carroceria | null | undefined) =>
  CARROCERIAS.find((x) => x.valor === c)?.nome ?? 'Não identificada'
