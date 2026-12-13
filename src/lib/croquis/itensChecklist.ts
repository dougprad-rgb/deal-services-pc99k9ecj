/**
 * Liga a peça marcada no croqui ao item do checklist.
 *
 * O checklist vem do Dealernet (walkaround), do modelo configurado para a loja ou do
 * padrão da tela, e os nomes variam: num é "Porta dianteira esquerda", noutro "Laterais, portas e
 * retrovisores". Por isso a ligação é por palavras, da mais específica para a mais
 * genérica: vale o primeiro item cujo nome contém todas as palavras da expressão.
 */
import type { ChecklistItem } from '@/types'

/** Item criado quando nenhuma linha do checklist corresponde à peça marcada. */
export const ITEM_OUTRAS_AVARIAS = 'Outras avarias de carroceria'

const normalizar = (texto: string) =>
  ` ${texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `

/** Expressões por peça; {lado} vira "esquerd" ou "direit" conforme a vista/peça. */
const EXPRESSOES: Record<string, string[]> = {
  PARACHOQUE_D: ['para choque dianteiro', 'para choque', 'carroceria'],
  PARACHOQUE_D_SUP: ['para choque dianteiro', 'para choque', 'carroceria'],
  PARACHOQUE_T: [
    'para choque traseiro',
    'tampa traseira',
    'porta malas',
    'para choque',
    'carroceria',
  ],
  CAPO: ['capo', 'grade'],
  CAPO_SUP: ['capo', 'grade'],
  GRADE: ['grade', 'capo', 'carroceria'],
  FAROL_ESQ: ['farol {lado}', 'farois', 'luzes externas'],
  FAROL_DIR: ['farol {lado}', 'farois', 'luzes externas'],
  LANTERNA_ESQ: ['lanterna {lado}', 'lanternas', 'luzes externas', 'carroceria'],
  LANTERNA_DIR: ['lanterna {lado}', 'lanternas', 'luzes externas', 'carroceria'],
  PARABRISA: ['para brisa', 'vidros'],
  PARABRISA_SUP: ['para brisa', 'vidros'],
  VIGIA: ['vidro traseiro', 'vidros', 'para brisa'],
  VIGIA_SUP: ['vidro traseiro', 'vidros'],
  VIDROS_LAT: ['vidros'],
  TETO_LAT: ['teto', 'carroceria'],
  TETO_CENTRO: ['teto', 'carroceria'],
  TETO_FRENTE: ['teto', 'carroceria'],
  TETO_TRAS: ['teto', 'carroceria'],
  RETROVISOR: ['retrovisor {lado}', 'retrovisores', 'laterais', 'carroceria'],
  RETROVISOR_ESQ: ['retrovisor {lado}', 'retrovisores', 'laterais', 'carroceria'],
  RETROVISOR_DIR: ['retrovisor {lado}', 'retrovisores', 'laterais', 'carroceria'],
  PARALAMA_D: ['para lama dianteiro {lado}', 'para lama dianteiro', 'laterais', 'carroceria'],
  PARALAMA_T: [
    'para lama traseiro {lado}',
    'para lama traseiro',
    'lateral traseira',
    'laterais',
    'carroceria',
  ],
  PORTA_D: ['porta dianteira {lado}', 'laterais', 'portas', 'carroceria'],
  PORTA_T: ['porta traseira {lado}', 'laterais', 'portas', 'carroceria'],
  COLUNA_T: ['laterais', 'carroceria'],
  SOLEIRA: ['laterais', 'carroceria'],
  LATERAL_CARGA: ['laterais', 'carroceria'],
  CACAMBA: ['cacamba', 'laterais', 'carroceria'],
  CACAMBA_SUP: ['cacamba'],
  TAMPA: ['tampa traseira', 'porta malas', 'carroceria'],
  TAMPA_SUP: ['tampa traseira', 'porta malas', 'carroceria'],
  TAMPA_CACAMBA: ['tampa da cacamba', 'tampa traseira', 'cacamba', 'carroceria'],
  PLACA_T: ['placa', 'tampa traseira', 'porta malas', 'carroceria'],
  RODA_D: [
    'rodas de liga leve dianteira {l}',
    'calotas dianteira {l}',
    'pneus dianteiro {l}',
    'rodas',
    'pneus',
  ],
  RODA_T: [
    'rodas de liga leve traseira {l}',
    'calotas traseira {l}',
    'pneus traseiro {l}',
    'rodas',
    'pneus',
  ],
  PNEU_D: ['pneus {eixo} {l}', 'rodas', 'pneus'],
  PNEU_E: ['pneus {eixo} {l}', 'rodas', 'pneus'],
  PNEU_DE: ['pneus dianteiro {l}', 'rodas', 'pneus'],
  PNEU_DD: ['pneus dianteiro {l}', 'rodas', 'pneus'],
  PNEU_TE: ['pneus traseiro {l}', 'rodas', 'pneus'],
  PNEU_TD: ['pneus traseiro {l}', 'rodas', 'pneus'],
}

/** Lado da peça: pelo próprio código (FAROL_ESQ, PNEU_DD...) ou pela vista lateral. */
function lado(vista: string, codigo: string): string {
  if (/_ESQ$/.test(codigo) || ['PNEU_E', 'PNEU_DE', 'PNEU_TE'].includes(codigo)) return 'esquerd'
  if (/_DIR$/.test(codigo) || ['PNEU_D', 'PNEU_DD', 'PNEU_TD'].includes(codigo)) return 'direit'
  if (vista === 'LATERAL_ESQ') return 'esquerd'
  if (vista === 'LATERAL_DIR') return 'direit'
  return ''
}

/**
 * Índice do item do checklist que corresponde à peça marcada, ou -1.
 * Itens internos/mecânicos nunca recebem marca de carroceria.
 */
export function itemDaPeca(
  checklist: ChecklistItem[],
  vista: string,
  codigoRegiao?: string,
): number {
  const codigo = codigoRegiao || ''
  const expressoes = EXPRESSOES[codigo] ?? []
  const l = lado(vista, codigo)
  const nomes = checklist.map((i) => (i.categoria === 'Externas' ? normalizar(i.item) : ''))

  for (const bruta of expressoes) {
    if ((bruta.includes('{lado}') || bruta.includes('{l}')) && !l) continue
    // {l}: letra do lado ("PNEUS DIANTEIRO E"); {eixo}: dianteiro na frente, traseiro atrás.
    const eixo = vista === 'TRASEIRA' ? 'traseiro' : 'dianteiro'
    const expressao = bruta.replace('{lado}', l).replace('{l}', l.charAt(0)).replace('{eixo}', eixo)
    const palavras = normalizar(expressao).trim().split(' ')
    const indice = nomes.findIndex(
      (nome) => nome !== '' && palavras.every((p) => nome.includes(p.length > 5 ? p : ` ${p} `)),
    )
    if (indice >= 0) return indice
  }
  return checklist.findIndex((i) => i.item === ITEM_OUTRAS_AVARIAS)
}
