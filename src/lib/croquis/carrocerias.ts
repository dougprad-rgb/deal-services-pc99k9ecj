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
import type { RegiaoVista, VistaChecklist } from '@/types'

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
  /**
   * Desenho de traço do próprio modelo (PNG em data URL), gerado da foto ou da folha de
   * vistoria. Quando existe, é ele que aparece; os traços ficam só de reserva.
   */
  imagem?: string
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
    larguraFrontal: 88,
    alturaTetoFrontal: 10,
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
    larguraFrontal: 90,
    alturaTetoFrontal: 12,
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
    larguraFrontal: 90,
    alturaTetoFrontal: 6,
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
    larguraFrontal: 90,
    alturaTetoFrontal: 5,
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
    larguraFrontal: 90,
    alturaTetoFrontal: 4,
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
    larguraFrontal: 70,
    alturaTetoFrontal: 2,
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

  // Cantos arredondados: tira o aspecto de caixa do desenho lateral.
  const tracos: CroquiVista['tracos'] = [{ tipo: 'carroceria', d: arredondado(silhueta, 4) }]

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
    d: arredondado(
      [
        [xVidroFrente, cintura - 1],
        [m.topoParabrisa + 3, topoVidro],
        [Math.min(fimVidros, m.fimTeto - 2), topoVidro],
        [fimVidros, cintura - 1],
      ],
      1.5,
    ),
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

/** Polígono com cantos arredondados (curva quadrática em cada vértice). */
function arredondado(pontos: Ponto[], raio: number): string {
  const n = pontos.length
  let d = ''
  for (let i = 0; i < n; i++) {
    const [x, y] = pontos[i]
    const [xa, ya] = pontos[(i - 1 + n) % n]
    const [xb, yb] = pontos[(i + 1) % n]
    const da = Math.hypot(xa - x, ya - y) || 1
    const db = Math.hypot(xb - x, yb - y) || 1
    const ra = Math.min(raio, da / 2)
    const rb = Math.min(raio, db / 2)
    const p1: Ponto = [x + ((xa - x) / da) * ra, y + ((ya - y) / da) * ra]
    const p2: Ponto = [x + ((xb - x) / db) * rb, y + ((yb - y) / db) * rb]
    d += `${i === 0 ? 'M' : 'L'}${p1[0].toFixed(1)} ${p1[1].toFixed(1)} Q${x.toFixed(1)} ${y.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)} `
  }
  return d + 'Z'
}

/** Cintura (base dos vidros) e largura do teto, como fração da altura/largura, por carroceria. */
const PROPORCAO_FRONTAL: Record<Carroceria, { cintura: number; teto: number }> = {
  hatch: { cintura: 0.57, teto: 0.7 },
  seda: { cintura: 0.56, teto: 0.7 },
  suv: { cintura: 0.6, teto: 0.74 },
  picape_cs: { cintura: 0.6, teto: 0.74 },
  picape_cd: { cintura: 0.6, teto: 0.74 },
  furgao: { cintura: 0.52, teto: 0.9 },
}

function frenteOuTraseira(
  m: Medidas,
  carroceria: Carroceria,
  lado: 'FRENTE' | 'TRASEIRA',
): CroquiVista {
  const meio = LARGURA_FRONTAL / 2
  const W = m.larguraFrontal
  const chao = 86
  const topo = m.alturaTetoFrontal
  const H = chao - topo
  const esq = meio - W / 2
  const dir = meio + W / 2
  const prop = PROPORCAO_FRONTAL[carroceria]
  const picape = carroceria === 'picape_cs' || carroceria === 'picape_cd'

  // Faixas verticais, de cima para baixo.
  const cintura = chao - H * prop.cintura
  const baseCarroceria = chao - H * 0.075 // abaixo disso só aparecem os pneus
  const linhaParachoque = baseCarroceria - H * 0.2
  const tetoMeia = (W * prop.teto) / 2

  // Carroceria: ombros arredondados, estufa (colunas e teto) mais estreita.
  const corpo: Ponto[] = [
    [esq + W * 0.02, baseCarroceria],
    [esq, cintura + H * 0.06],
    [esq + W * 0.03, cintura],
    [meio - tetoMeia, topo + H * 0.02],
    [meio + tetoMeia, topo + H * 0.02],
    [dir - W * 0.03, cintura],
    [dir, cintura + H * 0.06],
    [dir - W * 0.02, baseCarroceria],
  ]
  const vidro: Ponto[] = [
    [meio - tetoMeia + W * 0.045, topo + H * 0.06],
    [meio + tetoMeia - W * 0.045, topo + H * 0.06],
    [dir - W * 0.1, cintura - H * 0.025],
    [esq + W * 0.1, cintura - H * 0.025],
  ]
  // Pneus: só a parte de baixo aparece, recuados das laterais.
  const larguraPneu = W * 0.13
  const pneuEsqImg = retangulo(
    esq + W * 0.06,
    baseCarroceria - H * 0.02,
    esq + W * 0.06 + larguraPneu,
    chao,
  )
  const pneuDirImg = retangulo(
    dir - W * 0.06 - larguraPneu,
    baseCarroceria - H * 0.02,
    dir - W * 0.06,
    chao,
  )
  // Retrovisores presos na base da coluna.
  const retroEsqImg = retangulo(
    esq - W * 0.075,
    cintura - H * 0.09,
    esq + W * 0.02,
    cintura - H * 0.015,
  )
  const retroDirImg = retangulo(
    dir - W * 0.02,
    cintura - H * 0.09,
    dir + W * 0.075,
    cintura - H * 0.015,
  )

  const tracos: CroquiVista['tracos'] = [
    { tipo: 'roda', d: arredondado(pneuEsqImg, 1.5) },
    { tipo: 'roda', d: arredondado(pneuDirImg, 1.5) },
    { tipo: 'carroceria', d: arredondado(retroEsqImg, 1.5) },
    { tipo: 'carroceria', d: arredondado(retroDirImg, 1.5) },
    { tipo: 'carroceria', d: arredondado(corpo, 3) },
    { tipo: 'vidro', d: arredondado(vidro, 1.5) },
    {
      tipo: 'linha',
      d: caminho(
        [
          [esq + W * 0.02, linhaParachoque],
          [dir - W * 0.02, linhaParachoque],
        ],
        false,
      ),
    },
  ]

  const r = (codigo: string, nome: string, pontos: Ponto[]): RegiaoVista => ({
    codigo,
    nome,
    poligono: emPercentual(pontos, LARGURA_FRONTAL, ALTURA_FRONTAL),
  })

  if (lado === 'FRENTE') {
    // Olhando de frente, o lado esquerdo DO VEÍCULO fica à direita da imagem.
    const yLuz0 = cintura + H * 0.07
    const yLuz1 = cintura + H * 0.15
    const farolImgEsq: Ponto[] = [
      [esq + W * 0.05, yLuz0 + H * 0.01],
      [esq + W * 0.29, yLuz0],
      [esq + W * 0.27, yLuz1],
      [esq + W * 0.06, yLuz1],
    ]
    const farolImgDir: Ponto[] = farolImgEsq.map(([x, y]) => [2 * meio - x, y])
    const grade = retangulo(meio - W * 0.2, yLuz0 + H * 0.005, meio + W * 0.2, yLuz1 + H * 0.02)
    const tomada = retangulo(
      meio - W * 0.24,
      linhaParachoque + H * 0.07,
      meio + W * 0.24,
      baseCarroceria - H * 0.035,
    )
    const placa = retangulo(
      meio - W * 0.12,
      linhaParachoque + H * 0.015,
      meio + W * 0.12,
      linhaParachoque + H * 0.065,
    )
    tracos.push(
      // Linha do capô.
      {
        tipo: 'linha',
        d: caminho(
          [
            [esq + W * 0.04, cintura + H * 0.035],
            [dir - W * 0.04, cintura + H * 0.035],
          ],
          false,
        ),
      },
      { tipo: 'luz', d: arredondado(farolImgEsq, 1.2) },
      { tipo: 'luz', d: arredondado(farolImgDir, 1.2) },
      { tipo: 'linha', d: arredondado(grade, 1.5) },
      { tipo: 'linha', d: arredondado(tomada, 2) },
      { tipo: 'linha', d: caminho(placa) },
    )
    return {
      largura: LARGURA_FRONTAL,
      altura: ALTURA_FRONTAL,
      tracos,
      regioes: [
        r('RETROVISOR_ESQ', 'Retrovisor esquerdo', retroDirImg),
        r('RETROVISOR_DIR', 'Retrovisor direito', retroEsqImg),
        r('FAROL_ESQ', 'Farol esquerdo', farolImgDir),
        r('FAROL_DIR', 'Farol direito', farolImgEsq),
        r('PLACA_D', 'Placa dianteira', placa),
        r('GRADE', 'Grade dianteira', grade),
        r('PARABRISA', 'Para-brisa', vidro),
        r(
          'TETO_FRENTE',
          'Teto',
          retangulo(meio - tetoMeia, topo - 1, meio + tetoMeia, topo + H * 0.06),
        ),
        r('CAPO', 'Capô', retangulo(esq + W * 0.03, cintura - H * 0.02, dir - W * 0.03, yLuz0)),
        r('PNEU_DE', 'Pneu dianteiro esquerdo', pneuDirImg),
        r('PNEU_DD', 'Pneu dianteiro direito', pneuEsqImg),
        r('PARACHOQUE_D', 'Para-choque dianteiro', retangulo(esq, yLuz1, dir, baseCarroceria)),
      ],
    }
  }

  // Traseira: olhando de trás, o lado esquerdo do veículo fica à esquerda da imagem.
  const yLuz0 = cintura + H * 0.03
  const yLuz1 = cintura + H * 0.15
  const lanternaEsq: Ponto[] = [
    [esq + W * 0.03, yLuz0],
    [esq + W * 0.2, yLuz0],
    [esq + W * 0.19, yLuz1],
    [esq + W * 0.04, yLuz1],
  ]
  const lanternaDir: Ponto[] = lanternaEsq.map(([x, y]) => [2 * meio - x, y])
  const tampa = picape
    ? retangulo(esq + W * 0.06, cintura + H * 0.005, dir - W * 0.06, linhaParachoque - H * 0.01)
    : retangulo(esq + W * 0.21, cintura - H * 0.01, dir - W * 0.21, linhaParachoque - H * 0.01)
  const placa = retangulo(meio - W * 0.12, yLuz1 - H * 0.03, meio + W * 0.12, yLuz1 + H * 0.02)
  tracos.push(
    { tipo: 'luz', d: arredondado(lanternaEsq, 1.2) },
    { tipo: 'luz', d: arredondado(lanternaDir, 1.2) },
    { tipo: 'linha', d: arredondado(tampa, 1.5) },
    { tipo: 'linha', d: caminho(placa) },
  )
  const regioes: RegiaoVista[] = [
    r('LANTERNA_ESQ', 'Lanterna esquerda', lanternaEsq),
    r('LANTERNA_DIR', 'Lanterna direita', lanternaDir),
    r('PLACA_T', 'Placa e suporte', placa),
    r('VIGIA', picape ? 'Vidro traseiro da cabine' : 'Vidro traseiro', vidro),
    r('TETO_TRAS', 'Teto', retangulo(meio - tetoMeia, topo - 1, meio + tetoMeia, topo + H * 0.06)),
    r(
      picape ? 'TAMPA_CACAMBA' : 'TAMPA',
      picape ? 'Tampa da caçamba' : carroceria === 'furgao' ? 'Portas traseiras' : 'Tampa traseira',
      tampa,
    ),
    r('PNEU_TE', 'Pneu traseiro esquerdo', pneuEsqImg),
    r('PNEU_TD', 'Pneu traseiro direito', pneuDirImg),
    r(
      'PARACHOQUE_T',
      'Para-choque traseiro',
      retangulo(esq, linhaParachoque - H * 0.01, dir, baseCarroceria),
    ),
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

// ------------------------------------------------------------ perfil do modelo

/** Medidas de fábrica do modelo (mm), vindas do reconhecimento do modelo no servidor. */
export interface PerfilModelo {
  marca: string
  modelo: string
  comprimento: number
  entre_eixos: number
  altura: number
  largura: number
  portas: number
  aro: number
  carroceria: Carroceria
}

/**
 * Ajusta o desenho da carroceria às medidas reais do modelo: comprimento, altura,
 * posição das rodas (entre-eixos), tamanho das rodas (aro) e largura na frente/traseira.
 * As linhas do desenho (capô, vidros, portas) acompanham proporcionalmente.
 */
function medidasDoPerfil(p: PerfilModelo, carroceria: Carroceria): Medidas {
  const t = MEDIDAS[carroceria]
  // Mesma escala na horizontal e na vertical, para não distorcer; furgão alto também cabe.
  const k = Math.min(184 / p.comprimento, 68 / p.altura)
  const L = p.comprimento * k
  const frente = (LARGURA_LATERAL - L) / 2
  const fundo = frente + L
  const proporcao = (x: number) => (x - t.frente) / (t.fundo - t.frente)
  const X = (x: number) => frente + proporcao(x) * L
  const Y = (y: number) => CHAO - ((CHAO - y) * (p.altura * k)) / (CHAO - t.teto)

  // Pneu: aro em polegadas + flancos (~115 mm cada).
  const raio = ((p.aro * 25.4 + 230) / 2) * k
  const rodaD = frente + proporcao(t.rodaD) * L
  const rodaT = Math.min(rodaD + p.entre_eixos * k, fundo - raio - 2)

  // Frente/traseira: cabe com folga para os retrovisores; chão em y=86.
  const kf = Math.min(92 / p.largura, 82 / p.altura)
  return {
    ...t,
    frente,
    fundo,
    soleira: Y(t.soleira),
    bico: Y(t.bico),
    capo: Y(t.capo),
    baseParabrisa: X(t.baseParabrisa),
    topoParabrisa: X(t.topoParabrisa),
    teto: Y(t.teto),
    fimTeto: X(t.fimTeto),
    traseiraAlta: Y(t.traseiraAlta),
    fimCabine: t.fimCabine !== undefined ? X(t.fimCabine) : undefined,
    rodaD,
    rodaT,
    raio,
    portas: carroceria === 'furgao' || carroceria === 'picape_cs' || p.portas < 4 ? 2 : 4,
    larguraPorta:
      t.larguraPorta !== undefined ? (t.larguraPorta * L) / (t.fundo - t.frente) : undefined,
    larguraFrontal: p.largura * kf,
    alturaTetoFrontal: 86 - p.altura * kf,
  }
}

// --------------------------------------------------------------------- API

const CACHE = new Map<string, CroquiVista>()

/**
 * Croqui de uma vista. Com o perfil do modelo, sai nas proporções daquele modelo;
 * sem ele, o desenho padrão da carroceria. null para vistas que não sabemos desenhar.
 */
export function croquiDaVista(
  carroceria: Carroceria,
  vista: string,
  perfil?: PerfilModelo | null,
): CroquiVista | null {
  const chave = perfil
    ? `${carroceria}:${vista}:${perfil.marca}:${perfil.modelo}`
    : `${carroceria}:${vista}`
  const guardado = CACHE.get(chave)
  if (guardado) return guardado

  const m = perfil ? medidasDoPerfil(perfil, carroceria) : MEDIDAS[carroceria]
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

/**
 * Vistas usadas quando a loja não tem modelo de checklist com vistas próprias.
 * As regiões vêm do croqui (genérico ou do modelo), por isso ficam vazias aqui.
 */
export const VISTAS_PADRAO: VistaChecklist[] = [
  { codigo: 'FRENTE', nome: 'Frente', ordem: 1, foto_obrigatoria: false, regioes: [] },
  {
    codigo: 'LATERAL_ESQ',
    nome: 'Lateral esquerda',
    ordem: 2,
    foto_obrigatoria: false,
    regioes: [],
  },
  { codigo: 'TRASEIRA', nome: 'Traseira', ordem: 3, foto_obrigatoria: false, regioes: [] },
  {
    codigo: 'LATERAL_DIR',
    nome: 'Lateral direita',
    ordem: 4,
    foto_obrigatoria: false,
    regioes: [],
  },
  { codigo: 'TETO', nome: 'Teto', ordem: 5, foto_obrigatoria: false, regioes: [] },
]
