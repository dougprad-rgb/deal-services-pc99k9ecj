import { useMemo, useState } from 'react'
import { CheckCircle2, RotateCcw, Trash2, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatCurrency } from '@/lib/formatters'
import { montarOferta, valorDaParcela } from '@/lib/cardapio'
import type { CorNivel, PacoteCardapio, RevisaoDoModelo } from '@/services/cardapio'

/** Cor da coluna de cada nível; sem cor escolhida, vai pela posição. */
export const COR_NIVEL: Record<CorNivel, string> = {
  ciano: 'bg-cyan-400 text-slate-900',
  verde: 'bg-lime-500 text-slate-900',
  amarelo: 'bg-amber-300 text-slate-900',
  laranja: 'bg-orange-400 text-slate-900',
  roxo: 'bg-violet-600 text-white',
  cinza: 'bg-slate-600 text-white',
}
const PADRAO: CorNivel[] = ['ciano', 'verde', 'amarelo', 'cinza', 'laranja', 'roxo']
export const corDoNivel = (cor: string | undefined, i: number) =>
  COR_NIVEL[(cor as CorNivel) || PADRAO[i % PADRAO.length]] || COR_NIVEL.ciano

/**
 * Oferta do modelo como no balcão: abas das revisões (Manutenção, 10.000 km…) e um nível por
 * vez, começando pelo Recomendado (o oferecido ao cliente); os outros níveis (Intermediário,
 * Básico, Fábrica) ficam em abas com o total, e cada item mostra ✓/✗ no nível aberto. Os itens da montadora entram em todos os níveis; os extras podem ir para a lixeira
 * (só nesta tela, para mostrar ao cliente). Vale para qualquer marca.
 */
export function OfertaComparada(p: {
  revisoes: RevisaoDoModelo[]
  pacotes: PacoteCardapio[]
  precos: Record<string, number>
  parcelasLoja: number
  acoes?: (pacote: PacoteCardapio) => React.ReactNode
}) {
  const { revisoes, pacotes } = p
  const [aba, setAba] = useState(0)
  const [removidos, setRemovidos] = useState<number[]>([])
  // O Recomendado abre primeiro (é o oferecido ao cliente); os outros níveis ficam nas abas.
  const indiceRecomendado = Math.max(
    0,
    pacotes.findIndex((x) => /recomend/i.test(x.nome)),
  )
  const [inicio, setInicio] = useState(indiceRecomendado)
  const revisao = revisoes[Math.min(aba, revisoes.length - 1)] || null
  const oferta = useMemo(
    () => montarOferta(revisao?.fabrica || [], pacotes, p.precos, removidos),
    [revisao, pacotes, p.precos, removidos],
  )
  const visiveis = Math.min(1, pacotes.length)
  const ini = Math.min(inicio, Math.max(0, pacotes.length - visiveis))
  const colunas = pacotes.map((x, i) => ({ x, i })).slice(ini, ini + visiveis)
  const desatualizados = Math.max(0, ...oferta.totais.map((t) => t.desatualizados))

  if (!pacotes.length) return null
  return (
    <div className="space-y-3">
      {revisoes.length ? (
        <div
          role="tablist"
          aria-label="Revisões e serviços"
          className="-mx-1 flex gap-2 overflow-x-auto rounded-xl bg-[#0A2E5C] p-2"
        >
          {revisoes.map((r, i) => (
            <button
              key={r.chave}
              type="button"
              role="tab"
              aria-selected={i === aba}
              onClick={() => setAba(i)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold uppercase tracking-wide shadow ${
                i === aba ? 'bg-rose-500 text-white' : 'bg-slate-700 text-white hover:bg-slate-600'
              }`}
            >
              {r.nome}
            </button>
          ))}
        </div>
      ) : null}

      {pacotes.length > 1 ? (
        <div role="tablist" aria-label="Níveis" className="flex flex-wrap gap-2">
          {pacotes.map((x, i) => {
            const ativo = i === ini
            return (
              <button
                key={x.id}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => setInicio(i)}
                className={`rounded-full px-4 py-1.5 text-sm font-bold ${
                  ativo
                    ? corDoNivel(x.cor, i)
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {x.nome} · {formatCurrency(oferta.totais[i]?.total || 0)}
              </button>
            )
          })}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full table-fixed border-collapse text-sm">
          <caption className="sr-only">
            Itens de cada nível{revisao ? ` na ${revisao.nome}` : ''}
          </caption>
          <thead>
            <tr>
              <th
                scope="col"
                className={`${visiveis === 1 ? 'w-[64%]' : 'w-[45%]'} bg-white p-2 text-left align-bottom`}
              >
                <span className="sr-only">Item</span>
              </th>
              {colunas.map(({ x, i }) => {
                const t = oferta.totais[i]
                const parcelas = x.parcelas || p.parcelasLoja
                const parcela = valorDaParcela(t.total, parcelas)
                return (
                  <th
                    key={x.id}
                    scope="col"
                    className={`rounded-t-2xl px-2 py-3 text-center align-top ${corDoNivel(x.cor, i)}`}
                  >
                    <span className="block text-xs font-extrabold uppercase tracking-wider">
                      {x.nome}
                    </span>
                    {parcela ? (
                      <>
                        <span className="block text-base font-extrabold">
                          {parcelas} x {formatCurrency(parcela)}
                        </span>
                        <span className="block text-xs font-semibold">
                          ou {formatCurrency(t.total)}
                        </span>
                      </>
                    ) : (
                      <span className="block text-base font-extrabold">
                        {formatCurrency(t.total)}
                      </span>
                    )}
                    {t.fechado ? (
                      <span className="block text-[11px] font-semibold">Preço fechado</span>
                    ) : null}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {oferta.linhas.map((l, n) => (
              <tr key={l.codigo} className={n % 2 ? 'bg-slate-50' : 'bg-white'}>
                <th scope="row" className="px-2 py-2 text-left font-normal">
                  <div className="flex items-center gap-2">
                    {l.fabrica ? (
                      <span className="shrink-0 rounded bg-[#0A2E5C] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                        Montadora
                      </span>
                    ) : (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0 text-red-600"
                        aria-label={`Tirar ${l.descricao}`}
                        onClick={() => setRemovidos((r) => [...r, l.codigo])}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                    <span className="min-w-0">
                      <span className="block break-words text-slate-900">{l.descricao}</span>
                      <span className="block text-xs text-slate-600">
                        {formatCurrency(l.valor)}
                      </span>
                    </span>
                  </div>
                </th>
                {colunas.map(({ x, i }) => (
                  <td key={x.id} className="px-2 py-2 text-center">
                    {l.em[i] ? (
                      <CheckCircle2
                        className="mx-auto h-6 w-6 text-emerald-500"
                        aria-label="Incluído"
                      />
                    ) : (
                      <XCircle className="mx-auto h-6 w-6 text-red-500" aria-label="Não incluído" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {!oferta.linhas.length ? (
              <tr>
                <td colSpan={colunas.length + 1} className="px-3 py-4 text-center text-slate-600">
                  Nenhum item nesta revisão.
                </td>
              </tr>
            ) : null}
            {p.acoes ? (
              <tr>
                <td />
                {colunas.map(({ x }) => (
                  <td key={x.id} className="px-1 py-2 text-center">
                    <div className="flex flex-wrap justify-center gap-1">{p.acoes!(x)}</div>
                  </td>
                ))}
              </tr>
            ) : null}
          </tbody>
        </table>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-3 py-2">
          {removidos.length ? (
            <Button variant="outline" size="sm" onClick={() => setRemovidos([])}>
              <RotateCcw className="mr-1.5 h-4 w-4" /> Voltar {removidos.length} item(ns)
            </Button>
          ) : null}
          <p className="order-last basis-full text-xs text-slate-600 empty:hidden">
            {desatualizados
              ? `${desatualizados} item(ns) sem preço atual do Dealernet: mostrando o preço salvo.`
              : ''}
          </p>
          <span className="flex-1" />
        </div>
      </div>
    </div>
  )
}
