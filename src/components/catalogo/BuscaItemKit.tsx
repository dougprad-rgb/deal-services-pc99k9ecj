import { useEffect, useMemo, useState } from 'react'
import { Download, Loader2, Search } from 'lucide-react'
import { toast } from 'sonner'
import { formatCurrency } from '@/lib/formatters'
import { dealernetService, type PecaErp, type ServicoErp } from '@/services/dealernet'

type Local = { id: string; nome: string; preco: number; codigo?: string; ativo?: boolean }

const sem = (t: string) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Busca do item do kit: no catálogo da loja e no ERP (Dealernet). Item do ERP escolhido é
 * trazido para o catálogo da loja (com o preço do ERP e a ligação no De/Para) e entra no kit.
 * Nada é gravado no Dealernet.
 */
export function BuscaItemKit(p: {
  tipo: 'servico' | 'peca'
  empresaId: string
  locais: Local[]
  onLocal: (id: string) => void
  onErp: (
    registro: { id: string; nome: string; preco: number },
    origem: { original: boolean | null; tipo: string },
  ) => void
}) {
  const [termo, setTermo] = useState('')
  const [erp, setErp] = useState<(ServicoErp | PecaErp)[]>([])
  const [buscando, setBuscando] = useState(false)
  const [erroErp, setErroErp] = useState('')
  const [trazendo, setTrazendo] = useState('')
  const [tipos, setTipos] = useState<{ codigo: number; descricao: string }[]>([])
  const [tipoOs, setTipoOs] = useState(0)
  const q = termo.trim()

  // Serviço: o preço do TMO no ERP depende do Tipo de O.S.
  useEffect(() => {
    if (p.tipo !== 'servico' || !p.empresaId) return
    void dealernetService.tiposOs(p.empresaId).then((r) => {
      if (!r.success) return
      setTipos(r.tipos)
      setTipoOs((t) => t || r.padrao || 0)
    })
  }, [p.tipo, p.empresaId])

  const locais = useMemo(() => {
    if (q.length < 2) return []
    const termos = sem(q).split(/\s+/).filter(Boolean)
    return p.locais
      .filter((l) => l.ativo !== false)
      .filter((l) => termos.every((t) => sem(`${l.nome} ${l.codigo || ''}`).includes(t)))
      .slice(0, 8)
  }, [p.locais, q])

  useEffect(() => {
    if (q.length < 2 || !p.empresaId) {
      setErp([])
      setErroErp('')
      return
    }
    let cancelado = false
    const timer = setTimeout(async () => {
      setBuscando(true)
      setErroErp('')
      try {
        const r =
          p.tipo === 'servico'
            ? await dealernetService.erpServicos(p.empresaId, q, tipoOs)
            : await dealernetService.erpPecas(p.empresaId, q)
        if (cancelado) return
        if (!r.success) throw new Error(r.mensagem || 'O ERP não respondeu.')
        setErp(r.itens.slice(0, 20))
      } catch (err) {
        if (!cancelado) {
          setErp([])
          setErroErp(err instanceof Error ? err.message : String(err))
        }
      } finally {
        if (!cancelado) setBuscando(false)
      }
    }, 450)
    return () => {
      cancelado = true
      clearTimeout(timer)
    }
  }, [q, p.empresaId, p.tipo, tipoOs])

  const precoErp = (i: ServicoErp | PecaErp) =>
    p.tipo === 'servico'
      ? (i as ServicoErp).valor
      : (i as PecaErp).publico || (i as PecaErp).sugerido

  const escolherErp = async (i: ServicoErp | PecaErp) => {
    setTrazendo(i.referencia)
    try {
      const r = await dealernetService.erpTrazer(p.empresaId, p.tipo, i.referencia, tipoOs)
      if (!r.success) throw new Error(r.mensagem || 'Não foi possível trazer do ERP.')
      const peca = i as PecaErp
      p.onErp(r.registro, {
        original: p.tipo === 'peca' ? (peca.original ?? null) : null,
        tipo: p.tipo === 'peca' ? peca.tipo || '' : '',
      })
      setTermo('')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    } finally {
      setTrazendo('')
    }
  }

  const rotulo = p.tipo === 'servico' ? 'serviço' : 'peça'
  return (
    <div className="space-y-2">
      <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-2">
        <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
        <span className="sr-only">Buscar {rotulo} no catálogo da loja e no ERP</span>
        <input
          type="search"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder={`+ Incluir ${rotulo}: descrição ou referência`}
          className="w-full min-w-0 bg-transparent text-xs focus:outline-none"
        />
      </label>
      {p.tipo === 'servico' ? (
        <label className="flex items-center gap-2 text-[11px] text-slate-700">
          Tipo de O.S. (preço do ERP)
          <select
            value={tipoOs}
            onChange={(e) => setTipoOs(parseInt(e.target.value, 10) || 0)}
            className="h-7 min-w-0 flex-1 rounded border border-slate-300 bg-white px-1 text-[11px]"
          >
            <option value={0}>Escolha</option>
            {tipos.map((t) => (
              <option key={t.codigo} value={t.codigo}>
                {t.descricao}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {q.length >= 2 ? (
        <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 text-xs">
          <p className="font-bold uppercase tracking-wide text-slate-600">Catálogo da loja</p>
          {locais.length ? (
            <ul className="space-y-1">
              {locais.map((l) => (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => {
                      p.onLocal(l.id)
                      setTermo('')
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left hover:bg-slate-100"
                  >
                    <span className="min-w-0 truncate">
                      {l.codigo ? <span className="font-mono">{l.codigo} · </span> : null}
                      {l.nome}
                    </span>
                    <span className="shrink-0 font-semibold">{formatCurrency(l.preco)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-slate-600">Nada no catálogo da loja.</p>
          )}

          <p className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-slate-600">
            ERP (Dealernet)
            {buscando ? <Loader2 className="h-3 w-3 animate-spin" aria-label="Buscando" /> : null}
          </p>
          {erroErp ? <p className="text-red-700">{erroErp}</p> : null}
          {!buscando && !erroErp && !erp.length ? (
            <p className="text-slate-600">Nada no ERP.</p>
          ) : null}
          <ul className="space-y-1">
            {erp.map((i) => {
              const preco = precoErp(i)
              const semPreco = !(preco > 0)
              const peca = i as PecaErp
              return (
                <li key={i.codigo}>
                  <button
                    type="button"
                    disabled={semPreco || trazendo === i.referencia}
                    onClick={() => void escolherErp(i)}
                    title={
                      semPreco
                        ? p.tipo === 'servico'
                          ? 'Sem preço no ERP neste Tipo de O.S.'
                          : 'Peça sem preço no ERP'
                        : 'Traz para o catálogo da loja e inclui no kit'
                    }
                    className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="min-w-0">
                      <span className="block truncate">
                        <span className="font-mono">{i.referencia}</span> · {i.descricao}
                      </span>
                      {p.tipo === 'peca' && typeof peca.original === 'boolean' ? (
                        <span
                          className={`mt-0.5 inline-block rounded px-1 text-[10px] font-bold uppercase ${
                            peca.original
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {peca.original ? 'Original' : 'Não original'}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 font-semibold">
                      {trazendo === i.referencia ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" aria-hidden />
                      )}
                      {semPreco ? 'sem preço' : formatCurrency(preco)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
