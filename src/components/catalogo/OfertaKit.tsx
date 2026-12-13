/**
 * Oferta de um kit do catálogo: o Recomendado em destaque (é o que se oferece ao cliente) e os
 * outros níveis em abas. Trocar a aba recalcula os itens e o total daquele nível.
 */
import { useState, type ReactNode } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import {
  COLUNAS_KIT,
  LIMITE_ITENS_KIT,
  NIVEL_PRINCIPAL,
  ROTULO_NIVEL,
  contagemItensKit,
  itensDoNivel,
  ordenarPorNivel,
  totaisDoKit,
  type NivelKit,
} from '@/lib/niveisKit'

type Item = { nome: string; preco: number; quantidade: number; nivel?: string }

const COR: Record<NivelKit, string> = {
  recomendado: 'bg-cyan-400 text-slate-900',
  intermediario: 'bg-lime-500 text-slate-900',
  basico: 'bg-amber-300 text-slate-900',
  fabrica: 'bg-slate-500 text-white',
}

export function OfertaKit(p: {
  kit: {
    nome: string
    descricao?: string
    itens_servicos?: Item[]
    itens_pecas?: Item[]
    desconto_percentual?: number
  }
  /** Botão de ação para o nível aberto (ex.: "Incluir na O.S."). */
  acao?: (nivel: NivelKit) => ReactNode
}) {
  const [nivel, setNivel] = useState<NivelKit>(NIVEL_PRINCIPAL)
  const servicos = p.kit.itens_servicos || []
  const pecas = p.kit.itens_pecas || []

  // Kit corrompido (milhares de itens): não renderiza a lista, que travaria a tela.
  if (contagemItensKit(p.kit) > LIMITE_ITENS_KIT) {
    return (
      <div className="space-y-2">
        <h4 className="text-sm font-bold text-slate-900">{p.kit.nome}</h4>
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          Este kit tem {contagemItensKit(p.kit)} itens e parece corrompido. Corrija-o no menu{' '}
          <strong>Catálogo</strong> antes de usar.
        </p>
      </div>
    )
  }

  const todos = [...servicos, ...pecas]
  const totais = totaisDoKit(todos, p.kit.desconto_percentual || 0)
  const dentro = ordenarPorNivel([
    ...itensDoNivel(servicos, nivel).map((i) => ({ ...i, tipo: 'Serviço' })),
    ...itensDoNivel(pecas, nivel).map((i) => ({ ...i, tipo: 'Peça' })),
  ])
  const fora = todos.length - dentro.length

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900">{p.kit.nome}</h4>
          {p.kit.descricao ? <p className="text-xs text-slate-600">{p.kit.descricao}</p> : null}
        </div>
      </div>

      {/* Os outros níveis ficam nas abas; o Recomendado abre primeiro. */}
      <div
        role="tablist"
        aria-label={`Níveis do kit ${p.kit.nome}`}
        className="flex flex-wrap gap-1.5"
      >
        {COLUNAS_KIT.map((n) => (
          <button
            key={n}
            type="button"
            role="tab"
            aria-selected={n === nivel}
            onClick={() => setNivel(n)}
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              n === nivel
                ? COR[n]
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {ROTULO_NIVEL[n]}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className={`flex items-center justify-between px-3 py-2 ${COR[nivel]}`}>
          <span className="text-xs font-extrabold uppercase tracking-wide">
            {ROTULO_NIVEL[nivel]}
            {nivel === NIVEL_PRINCIPAL ? ' · oferecer ao cliente' : ''}
          </span>
          <span className="text-lg font-extrabold">{formatCurrency(totais[nivel])}</span>
        </div>
        <ul className="divide-y divide-slate-100 text-xs">
          {dentro.map((i, n) => (
            <li key={n} className="flex items-center gap-2 px-3 py-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden />
              <span className="flex-1 text-slate-800">
                {i.quantidade > 1 ? `${i.quantidade}x ` : ''}
                {i.nome}
                <span className="text-slate-500"> · {i.tipo}</span>
              </span>
              <span className="font-semibold text-slate-700">
                {formatCurrency((i.preco || 0) * (i.quantidade || 1))}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-2">
          <span className="text-xs text-slate-600">
            {fora ? `${fora} item(ns) fora deste nível` : 'Todos os itens do kit'}
            {p.kit.desconto_percentual ? ` · desconto de ${p.kit.desconto_percentual}%` : ''}
          </span>
          {p.acao ? p.acao(nivel) : null}
        </div>
      </div>
    </div>
  )
}
