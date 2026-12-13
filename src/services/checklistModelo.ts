/**
 * Resolve qual modelo de checklist a recepção deve usar, a partir do que a
 * empresa já tem configurado no Dealernet.
 *
 * Ordem de decisão — a primeira que resolver, vence:
 *   1. de-para do modelo de checklist (FCA, JEP, 007 → código do layout)
 *   2. de-para do modelo de vistoria, para instalações em que ela diferencia
 *   3. layout cujo código é igual ao valor do DMS (de-para implícito)
 *   4. layout marcado como padrão
 *
 * O de-para existe porque cada instalação do Workflow grava esse parâmetro com
 * valores próprios. Sem tradução cadastrada, caímos no padrão e devolvemos o
 * motivo — a tela mostra isso, em vez de o operador descobrir pela ausência de
 * um item no checklist.
 */
import pb from '@/lib/pocketbase/client'
import type { ChecklistModelo, ChecklistDeParaItem, Empresa, ResolucaoModelo } from '@/types'

const CACHE_MS = 5 * 60 * 1000

let cache: { chave: string; em: number; valor: ResolucaoModelo } | null = null

async function carregarModelos(empresaId: string): Promise<ChecklistModelo[]> {
  // empresa_id vazio = layout do espaço inteiro; preenchido = layout só daquela loja.
  return await pb.collection('checklist_modelos').getFullList<ChecklistModelo>({
    filter: `ativo = true && (empresa_id = "" || empresa_id = "${empresaId}")`,
    sort: 'codigo',
  })
}

async function carregarDePara(empresaId: string): Promise<ChecklistDeParaItem[]> {
  try {
    return await pb.collection('checklist_depara').getFullList<ChecklistDeParaItem>({
      filter: `empresa_id = "" || empresa_id = "${empresaId}"`,
    })
  } catch {
    return []
  }
}

function acharPorCodigo(modelos: ChecklistModelo[], codigo: string): ChecklistModelo | undefined {
  return modelos.find((m) => m.codigo.toUpperCase() === codigo.toUpperCase())
}

export const checklistModeloService = {
  limparCache() {
    cache = null
  },

  async resolver(empresa: Empresa | null): Promise<ResolucaoModelo> {
    if (!empresa) {
      return { modelo: null, origem: 'sem empresa ativa', pendencias: [] }
    }

    const chave = `${empresa.id}|${empresa.modelo_checklist_dms ?? ''}|${empresa.modelo_vistoria_dms ?? ''}`
    if (cache && cache.chave === chave && Date.now() - cache.em < CACHE_MS) {
      return cache.valor
    }

    const [modelos, depara] = await Promise.all([
      carregarModelos(empresa.id),
      carregarDePara(empresa.id),
    ])

    const pendencias: string[] = []

    const tentativas: Array<{ parametro: string; valor: string }> = []
    if (empresa.modelo_checklist_dms) {
      tentativas.push({ parametro: 'modelo_checklist', valor: empresa.modelo_checklist_dms })
    }
    if (empresa.modelo_vistoria_dms) {
      tentativas.push({ parametro: 'modelo_vistoria', valor: empresa.modelo_vistoria_dms })
    }

    for (const tentativa of tentativas) {
      const traducao = depara.find(
        (d) =>
          d.parametro === tentativa.parametro &&
          d.valor_dms.toUpperCase() === tentativa.valor.toUpperCase(),
      )

      if (traducao) {
        const modelo = acharPorCodigo(modelos, traducao.modelo_codigo)
        if (modelo) {
          const resultado: ResolucaoModelo = {
            modelo,
            origem: `de-para de ${tentativa.parametro} "${tentativa.valor}"`,
            pendencias: [],
          }
          cache = { chave, em: Date.now(), valor: resultado }
          return resultado
        }

        // De-para aponta para um layout que ninguém criou: erro de cadastro.
        pendencias.push(
          `o de-para de "${tentativa.valor}" aponta para o modelo "${traducao.modelo_codigo}", que não existe`,
        )
        continue
      }

      // De-para implícito: o valor do DMS é o próprio código do layout.
      const direto = acharPorCodigo(modelos, tentativa.valor)
      if (direto) {
        const resultado: ResolucaoModelo = {
          modelo: direto,
          origem: `código "${tentativa.valor}" do DMS`,
          pendencias: [],
        }
        cache = { chave, em: Date.now(), valor: resultado }
        return resultado
      }

      pendencias.push(`sem de-para cadastrado para ${tentativa.parametro} "${tentativa.valor}"`)
    }

    const padrao = modelos.find((m) => m.padrao) ?? modelos[0] ?? null

    const resultado: ResolucaoModelo = {
      modelo: padrao,
      origem: tentativas.length === 0 ? 'modelo não lido do DMS' : 'modelo padrão (fallback)',
      pendencias,
    }

    cache = { chave, em: Date.now(), valor: resultado }
    return resultado
  },
}
