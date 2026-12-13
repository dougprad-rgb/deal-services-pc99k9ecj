import pb from '@/lib/pocketbase/client'
import type { DePara, TipoDePara } from '@/types'

/** Compara texto sem acento, caixa ou pontuação ("Strada 1.3" casa com "STRADA ENDURANCE CS 1.3"). */
export function normalizar(texto: string | undefined | null): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
}

export interface VeiculoParaKit {
  marca?: string
  modelo?: string
  ano?: number
  km?: number
}

export interface KitSugerido {
  kit: DePara
  /** Kit de revisão mais próximo da quilometragem do veículo. */
  sugerido: boolean
}

/**
 * Kits que servem para o veículo. Marca, modelo e ano eliminam; a km só ordena, porque
 * quem decide a revisão é o consultor. Critério em branco no kit não restringe.
 * Sem modelo conhecido (veículo sem cadastro), sobra o filtro por marca.
 */
export function filtrarKits(kits: DePara[], veiculo: VeiculoParaKit): KitSugerido[] {
  const marca = normalizar(veiculo.marca)
  const modelo = ` ${normalizar(veiculo.modelo)} `

  const servem = kits.filter((k) => {
    if (!k.ativo) return false
    if (marca && k.marca && normalizar(k.marca) !== marca) return false
    if (veiculo.modelo && k.modelo) {
      // Todas as palavras do modelo do kit precisam aparecer no modelo do veículo.
      const palavras = normalizar(k.modelo).split(' ').filter(Boolean)
      if (!palavras.every((p) => modelo.includes(` ${p} `))) return false
    }
    if (veiculo.ano) {
      if (k.ano_inicial && veiculo.ano < k.ano_inicial) return false
      if (k.ano_final && veiculo.ano > k.ano_final) return false
    }
    return true
  })

  const km = veiculo.km || 0
  const distancia = (k: DePara) => (km && k.km ? Math.abs(k.km - km) : Number.MAX_SAFE_INTEGER)
  servem.sort((a, b) => distancia(a) - distancia(b) || (a.km || 0) - (b.km || 0))

  return servem.map((kit, i) => ({ kit, sugerido: i === 0 && !!km && !!kit.km }))
}

/**
 * Kit obrigatório (revisão programada) ou opcional (serviço adicional). Sem escolha no
 * cadastro, vale a km: kit com km de revisão é obrigatório.
 */
export function tipoDoKit(kit: DePara): 'obrigatorio' | 'opcional' {
  if (kit.kit_tipo === 'obrigatorio' || kit.kit_tipo === 'opcional') return kit.kit_tipo
  return kit.km ? 'obrigatorio' : 'opcional'
}

export const deParaService = {
  async listar(empresaId: string, tipo?: TipoDePara): Promise<DePara[]> {
    let filter = `empresa_id = "${empresaId}"`
    if (tipo) filter += ` && tipo = "${tipo}"`
    return await pb.collection('de_para').getFullList<DePara>({ filter, sort: 'tipo,descricao' })
  },

  async salvar(id: string | undefined, dados: Partial<DePara>): Promise<DePara> {
    if (id) return await pb.collection('de_para').update<DePara>(id, dados)
    return await pb.collection('de_para').create<DePara>(dados)
  },

  async excluir(id: string): Promise<void> {
    await pb.collection('de_para').delete(id)
  },
}
