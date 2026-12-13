/**
 * Busca inicial dos kits do Dealernet: os kits são cadastrados pelo modelo do veículo. Fica com
 * a primeira palavra de 4+ letras que não é a marca (ex.: "CITROEN BASALT FEEL" → "BASALT").
 * Mesma regra do app (dealsys-mobile: src/lib/kits.ts).
 */
const MARCAS = ['CITROEN', 'CHEVROLET', 'VOLKSWAGEN', 'FIAT', 'PEUGEOT', 'RENAULT', 'TOYOTA']

export function termoDoModelo(modelo?: string) {
  const palavra = String(modelo || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Z0-9]+/)
    .find((p) => p.length >= 4 && !MARCAS.includes(p) && !/^\d+$/.test(p))
  return palavra || ''
}

/** Sem acento, caixa ou pontuação, para comparar textos de modelo. */
function normalizarModelo(texto?: string | null): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
}

/** Alvo de um kit do catálogo: um modelo específico ou uma família inteira do ERP. */
export interface AlvoKit {
  tipo: 'modelo' | 'familia'
  marca?: string
  familia?: string
  modelo_nome?: string
  modelo_chave?: string
}

/**
 * O kit (campo `modelos` do Catálogo) serve para o veículo? Casa por nome do modelo e, para
 * alvos de família inteira, pelo nome da família — tudo por palavras, sem acento nem caixa, como
 * o De/Para do Dealernet. A marca da loja no alvo é ignorada na comparação (o nome do veículo já
 * a traz). Lista de alvos vazia = kit genérico: tratado fora, aqui devolve false.
 */
export function kitCombinaComVeiculo(
  modelos: AlvoKit[] | null | undefined,
  veiculo: { marca?: string; modelo?: string },
): boolean {
  if (!modelos || !modelos.length) return false
  const modeloV = ` ${normalizarModelo(veiculo.modelo)} `
  if (modeloV.trim() === '') return false
  const marcaV = normalizarModelo(veiculo.marca)
  return modelos.some((m) => {
    if (m.marca && marcaV && normalizarModelo(m.marca) !== marcaV) return false
    const ignorar = new Set(normalizarModelo(m.marca).split(' ').filter(Boolean))
    const alvo = m.tipo === 'familia' ? m.familia : m.modelo_nome
    const palavras = normalizarModelo(alvo)
      .split(' ')
      .filter((p) => p && !ignorar.has(p))
    if (!palavras.length) return false
    return palavras.every((p) => modeloV.includes(` ${p} `))
  })
}

/**
 * Kits do catálogo para o veículo. Se houver kit casado pelo modelo/família, traz esses mais os
 * genéricos (sem modelo definido, valem para qualquer veículo). Se nenhum casar — ou se o veículo
 * não tem modelo —, traz todos (`filtrado=false`), para o usuário escolher.
 */
export function filtrarKitsCatalogo<T extends { ativo?: boolean; modelos?: AlvoKit[] | null }>(
  kits: T[],
  veiculo: { marca?: string; modelo?: string },
): { lista: T[]; filtrado: boolean } {
  const ativos = kits.filter((k) => k.ativo !== false)
  if (normalizarModelo(veiculo.modelo) === '') return { lista: ativos, filtrado: false }
  const especificos = ativos.filter(
    (k) => k.modelos && k.modelos.length && kitCombinaComVeiculo(k.modelos, veiculo),
  )
  if (!especificos.length) return { lista: ativos, filtrado: false }
  const incluir = new Set<T>([...especificos, ...ativos.filter((k) => !k.modelos?.length)])
  return { lista: ativos.filter((k) => incluir.has(k)), filtrado: true }
}
