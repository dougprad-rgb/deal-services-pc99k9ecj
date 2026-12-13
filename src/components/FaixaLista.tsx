import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'

/**
 * Faixa azul do alto das listas (Agendamentos, Recepção, Oficina, Orçamentos): busca larga
 * por placa e, embaixo, o resumo da lista, os filtros e as setas de dia anterior/próximo.
 */
export function FaixaLista(p: {
  busca?: { valor: string; mudar: (v: string) => void; placeholder: string; rotulo?: string }
  /** Resumo à esquerda (ex.: "Agendamentos do dia 20/11/2026 · 3 agendados"). */
  resumo?: ReactNode
  /** Filtros e botões (ficam à direita no computador). */
  children?: ReactNode
  anterior?: { onClick: () => void; rotulo: string }
  proximo?: { onClick: () => void; rotulo: string }
}) {
  return (
    <section className="overflow-hidden rounded-2xl shadow-sm">
      {p.busca ? (
        <div className="bg-[#0A2E5C] p-2.5">
          <label className="flex items-center gap-3 rounded-lg bg-white px-3 h-12">
            <Search className="w-5 h-5 text-slate-600 shrink-0" aria-hidden />
            <span className="sr-only">{p.busca.rotulo || p.busca.placeholder}</span>
            <input
              type="search"
              value={p.busca.valor}
              onChange={(e) => p.busca?.mudar(e.target.value)}
              placeholder={p.busca.placeholder}
              className="w-full min-w-0 bg-transparent text-base text-slate-900 placeholder:text-slate-500 focus:outline-none"
            />
          </label>
        </div>
      ) : null}
      <div className="bg-gradient-to-r from-[#0A2E5C] via-[#1D4E8F] to-[#0A2E5C] px-3 py-3 flex flex-wrap items-center gap-2">
        {p.resumo ? (
          <p className="rounded-lg bg-[#0A2E5C]/80 px-3 py-2 text-sm font-semibold text-white">
            {p.resumo}
          </p>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {p.children}
          {p.anterior ? (
            <button
              type="button"
              onClick={p.anterior.onClick}
              aria-label={p.anterior.rotulo}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#0A2E5C] text-white shadow hover:bg-[#0d3a75]"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          ) : null}
          {p.proximo ? (
            <button
              type="button"
              onClick={p.proximo.onClick}
              aria-label={p.proximo.rotulo}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#0A2E5C] text-white shadow hover:bg-[#0d3a75]"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          ) : null}
        </div>
      </div>
    </section>
  )
}
