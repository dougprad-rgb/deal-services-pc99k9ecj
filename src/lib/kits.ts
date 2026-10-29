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
