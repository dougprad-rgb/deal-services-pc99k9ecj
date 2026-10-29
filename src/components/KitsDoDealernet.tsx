/**
 * Kits cadastrados no Dealernet (ERP), pela descrição, com o preço no Tipo de O.S. (o mesmo
 * painel do app). O Dealernet pede ao menos 4 letras e devolve até 110 kits por busca: a
 * lista abre pelo modelo do veículo, porque os kits são cadastrados por modelo.
 */
import { useEffect, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { formatCurrency } from '@/lib/formatters'
import { dealernetService, type ContextoAtendimento, type KitWF } from '@/services/dealernet'

type Kit = KitWF & { grupo?: string }

interface Props {
  /** Contexto do atendimento; null enquanto não há Tipo de O.S. */
  ctx: ContextoAtendimento | null
  termoInicial: string
  incluidos: Set<string>
  ocupado: boolean
  onIncluir: (codigo: number) => void
}

export function KitsDoDealernet({ ctx, termoInicial, incluidos, ocupado, onIncluir }: Props) {
  const [termo, setTermo] = useState(termoInicial)
  const [buscado, setBuscado] = useState(termoInicial)
  const [kits, setKits] = useState<Kit[]>([])
  const [limitado, setLimitado] = useState(false)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')

  // Outro veículo no atendimento: recomeça pelo modelo dele.
  useEffect(() => {
    setTermo(termoInicial)
    setBuscado(termoInicial)
  }, [termoInicial])

  const chave = ctx ? `${ctx.empresa_id}|${ctx.tipo_os}|${ctx.veiculo_codigo}|${buscado}` : ''
  useEffect(() => {
    if (!ctx) return
    let cancelado = false
    setCarregando(true)
    setErro('')
    dealernetService
      .kitsDaLoja(ctx, buscado)
      .then((r) => {
        if (cancelado) return
        if (!r.success) {
          setKits([])
          setErro(r.mensagem || 'Não foi possível buscar os kits.')
          return
        }
        setKits(r.kits || [])
        setLimitado(!!r.limitado)
      })
      .catch(() => !cancelado && setErro('Não foi possível buscar os kits no Dealernet.'))
      .finally(() => !cancelado && setCarregando(false))
    return () => {
      cancelado = true
    }
    // chave já reúne loja, Tipo de O.S., veículo e termo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])

  const buscar = (e?: React.FormEvent) => {
    e?.preventDefault()
    const t = termo.trim()
    if (t && t.length < 4) {
      setErro('Digite ao menos 4 letras da descrição do kit.')
      return
    }
    setBuscado(t)
  }

  return (
    <div className="bg-slate-50 rounded-xl p-3 space-y-3">
      <div>
        <p className="text-xs font-bold text-slate-700">Kits cadastrados no Dealernet</p>
        <p className="text-xs text-slate-600">
          Busca pela descrição, com o preço no Tipo de O.S. do atendimento.
        </p>
      </div>
      {!ctx ? (
        <p className="text-xs text-slate-600">
          Escolha o Tipo de O.S. para ver os kits com o preço.
        </p>
      ) : (
        <>
          <form onSubmit={buscar} className="flex gap-2">
            <Input
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              placeholder="Ex.: revisão, limpeza ou o modelo do veículo"
              aria-label="Buscar kit do Dealernet pela descrição"
              className="h-8 text-xs bg-white"
            />
            <Button type="submit" size="sm" variant="outline" className="gap-1.5 shrink-0">
              <Search className="w-3.5 h-3.5" />
              Buscar
            </Button>
          </form>
          {carregando ? (
            <p className="text-xs text-slate-600 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Buscando kits no Dealernet…
            </p>
          ) : erro ? (
            <p role="alert" className="text-xs text-red-700">
              {erro}
            </p>
          ) : (
            <p className="text-xs text-slate-600">
              {kits.length
                ? `${kits.length} kit(s)${buscado ? ` com “${buscado}”` : ''}.`
                : `Nenhum kit${buscado ? ` com “${buscado}”` : ''}.`}
              {limitado ? ' O Dealernet mostra até 110 por busca: refine o termo.' : ''}
            </p>
          )}
          {!carregando && kits.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2 max-h-80 overflow-y-auto pr-1">
              {kits.map((k) => {
                const incluido = incluidos.has(String(k.codigo))
                const pecas = k.tmos.reduce((n, t) => n + t.pecas.length, 0)
                return (
                  <button
                    key={k.codigo}
                    type="button"
                    onClick={() => onIncluir(k.codigo)}
                    disabled={ocupado || incluido}
                    className="text-left rounded-lg border border-slate-200 hover:border-slate-300 px-3 py-2 bg-white disabled:opacity-50"
                  >
                    <span className="block text-xs font-bold text-slate-900">{k.descricao}</span>
                    <span className="block text-xs text-slate-600">
                      Kit {k.codigo}
                      {k.grupo ? ` · ${k.grupo}` : ''} · {k.tmos.length} TMO(s) · {pecas} peça(s)
                      {' · '}
                      <b className="text-slate-900">{formatCurrency(k.valor)}</b>
                      {incluido ? ' · já incluído' : ''}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
