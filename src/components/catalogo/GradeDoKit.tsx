import { CheckCircle2, Package, Wrench, XCircle } from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import {
  COLUNAS_KIT,
  NIVEIS_KIT,
  ROTULO_NIVEL,
  entraNoNivel,
  nivelDoItem,
  ordenarPorNivel,
  totaisDoKit,
  type NivelKit,
} from '@/lib/niveisKit'

const COR: Record<NivelKit, string> = {
  recomendado: 'bg-cyan-400 text-slate-900',
  intermediario: 'bg-lime-500 text-slate-900',
  basico: 'bg-amber-300 text-slate-900',
  fabrica: 'bg-slate-500 text-white',
}

export type LinhaKit = {
  /** Identifica o item na lista de origem (ex.: "servico:0", "peca:2"). */
  chave: string
  tipo: 'servico' | 'peca'
  nome: string
  preco: number
  quantidade: number
  nivel?: string
  /** Peça original pelo Tipo de Produto do Dealernet (null = não achada). */
  original?: boolean | null
  tipo_produto?: string
}

/**
 * Grade do kit como no balcão: os itens (fábrica primeiro) e os níveis Recomendado,
 * Intermediário, Básico e Fábrica lado a lado, com ✓/✗ e o total de cada nível. Com `onNivel`,
 * cada linha tem a escolha do nível do item.
 */
export function GradeDoKit(p: {
  itens: LinhaKit[]
  desconto?: number
  parcelas?: number
  onNivel?: (chave: string, nivel: NivelKit) => void
}) {
  const linhas = ordenarPorNivel(p.itens)
  const totais = totaisDoKit(p.itens, p.desconto)
  if (!linhas.length) return null
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="w-full min-w-[640px] border-collapse text-xs sm:text-sm">
        <caption className="sr-only">Itens do kit em cada nível</caption>
        <thead>
          <tr>
            <th scope="col" className="p-2 text-left align-bottom">
              <span className="sr-only">Item</span>
            </th>
            {p.onNivel ? (
              <th scope="col" className="p-2 text-left align-bottom text-xs text-slate-600">
                Nível do item
              </th>
            ) : null}
            {COLUNAS_KIT.map((n) => {
              const parcela =
                p.parcelas && p.parcelas > 1 && totais[n] > 0
                  ? Math.ceil((totais[n] / p.parcelas) * 100) / 100
                  : null
              return (
                <th
                  key={n}
                  scope="col"
                  className={`w-[13%] rounded-t-xl px-1 py-2 text-center ${COR[n]}`}
                >
                  <span className="block text-[11px] font-extrabold uppercase tracking-wide">
                    {ROTULO_NIVEL[n]}
                  </span>
                  <span className="block font-extrabold">
                    {parcela
                      ? `${p.parcelas} x ${formatCurrency(parcela)}`
                      : formatCurrency(totais[n])}
                  </span>
                  {parcela ? (
                    <span className="block text-[11px] font-semibold">
                      ou {formatCurrency(totais[n])}
                    </span>
                  ) : null}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => {
            const nivel = nivelDoItem(l)
            return (
              <tr key={l.chave} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>
                <th scope="row" className="px-2 py-2 text-left font-normal">
                  <span className="flex items-center gap-2">
                    {l.tipo === 'servico' ? (
                      <Wrench className="h-4 w-4 shrink-0 text-[#2563EB]" aria-label="Serviço" />
                    ) : (
                      <Package className="h-4 w-4 shrink-0 text-[#2563EB]" aria-label="Peça" />
                    )}
                    <span className="min-w-0">
                      <span className="block text-slate-900">
                        {l.quantidade > 1 ? `${l.quantidade}x ` : ''}
                        {l.nome}
                      </span>
                      <span className="block text-[11px] text-slate-600">
                        {formatCurrency((l.preco || 0) * (l.quantidade || 1))}
                      </span>
                    </span>
                    {l.tipo === 'peca' && typeof l.original === 'boolean' ? (
                      <span
                        title={l.tipo_produto || undefined}
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          l.original
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {l.original ? 'Original' : 'Não original'}
                      </span>
                    ) : null}
                    {nivel === 'fabrica' ? (
                      <span className="ml-auto shrink-0 rounded bg-[#0A2E5C] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                        Fábrica
                      </span>
                    ) : null}
                  </span>
                </th>
                {p.onNivel ? (
                  <td className="px-2 py-2">
                    <select
                      aria-label={`Nível de ${l.nome}`}
                      value={nivel}
                      onChange={(e) => p.onNivel!(l.chave, e.target.value as NivelKit)}
                      className="h-9 w-full min-w-[130px] rounded-md border border-slate-300 bg-white px-2 text-xs"
                    >
                      {NIVEIS_KIT.map((n) => (
                        <option key={n} value={n}>
                          {ROTULO_NIVEL[n]}
                        </option>
                      ))}
                    </select>
                  </td>
                ) : null}
                {COLUNAS_KIT.map((n) => (
                  <td key={n} className="px-1 py-2 text-center">
                    {entraNoNivel(l, n) ? (
                      <CheckCircle2
                        className="mx-auto h-5 w-5 text-emerald-500"
                        aria-label="Incluído"
                      />
                    ) : (
                      <XCircle className="mx-auto h-5 w-5 text-red-500" aria-label="Não incluído" />
                    )}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Linhas da grade a partir dos serviços e peças do kit. */
export function linhasDoKit(
  servicos: { nome: string; preco: number; quantidade: number; nivel?: string }[],
  pecas: {
    nome: string
    preco: number
    quantidade: number
    nivel?: string
    original?: boolean | null
    tipo_produto?: string
  }[],
): LinhaKit[] {
  return [
    ...servicos.map((s, i) => ({ ...s, chave: `servico:${i}`, tipo: 'servico' as const })),
    ...pecas.map((s, i) => ({ ...s, chave: `peca:${i}`, tipo: 'peca' as const })),
  ]
}
