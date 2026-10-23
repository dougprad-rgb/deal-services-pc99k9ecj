/**
 * Autorização do cliente, item a item, sobre o orçamento gravado no Dealernet.
 *
 * Os itens e a situação de cada um (pendente, autorizado, não autorizado) vêm do próprio
 * orçamento no Dealernet; o consultor registra a resposta do cliente e grava lá. Na
 * abertura da O.S. o orçamento é convertido e só os itens autorizados entram.
 */
import { useCallback, useEffect, useState } from 'react'
import {
  dealernetService,
  type ItensOrcamentoWF,
  type StatusAutorizacao,
} from '@/services/dealernet'
import { formatCurrency } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { CheckCircle2, Loader2, RefreshCw, XCircle } from 'lucide-react'
import { toast } from 'sonner'

interface Props {
  empresaId: string
  agendamentoCodigo: number
  orcamentoCodigo: string
  /** Situação gravada no Dealernet (é ela que vale na conversão em O.S.). */
  onSituacao: (contagem: ItensOrcamentoWF['contagem'] | null) => void
  /** Resposta do cliente na assinatura digital: entra pré-marcada para o consultor gravar. */
  assinatura?: {
    nome: string
    em: string
    decisoes: Array<{ tipo: 'S' | 'P'; chave: number; autorizado: boolean }>
  } | null
}

type Chave = string // 'S:<chave>' | 'P:<chave>'

const ROTULO: Record<string, string> = {
  PEN: 'pendente',
  AUT: 'autorizado',
  CAN: 'não autorizado',
}

export default function AutorizacaoOrcamento({
  empresaId,
  agendamentoCodigo,
  orcamentoCodigo,
  onSituacao,
  assinatura,
}: Props) {
  const [itens, setItens] = useState<ItensOrcamentoWF | null>(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [gravando, setGravando] = useState(false)
  // Resposta do cliente ainda não gravada no Dealernet.
  const [decisoes, setDecisoes] = useState<Record<Chave, boolean>>({})

  // Itens que o cliente respondeu na assinatura e que ainda não estão assim no Dealernet.
  const decisoesDaAssinatura = (r: ItensOrcamentoWF): Record<Chave, boolean> => {
    const out: Record<Chave, boolean> = {}
    if (!assinatura) return out
    const atual = (status: StatusAutorizacao) =>
      status === 'AUT' ? true : status === 'CAN' ? false : null
    for (const d of assinatura.decisoes) {
      const sv = r.servicos.find((s) => s.chave === d.chave)
      const pc = r.servicos.flatMap((s) => s.pecas).find((p) => p.chave === d.chave)
      const status = d.tipo === 'S' ? sv?.status : pc?.status
      if (status !== undefined && atual(status) !== d.autorizado) {
        out[`${d.tipo}:${d.chave}`] = d.autorizado
      }
    }
    return out
  }

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    try {
      const r = await dealernetService.itensOrcamento(empresaId, agendamentoCodigo, orcamentoCodigo)
      if (!r.success) {
        setErro(r.mensagem || 'Não foi possível ler o orçamento no Dealernet.')
        setItens(null)
        onSituacao(null)
        return
      }
      setItens(r)
      setDecisoes(decisoesDaAssinatura(r))
      onSituacao(r.contagem)
    } catch (err) {
      console.error(err)
      setErro('Falha ao ler o orçamento no Dealernet.')
      onSituacao(null)
    } finally {
      setCarregando(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId, agendamentoCodigo, orcamentoCodigo, assinatura?.em])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const decisao = (chave: Chave, status: StatusAutorizacao): boolean | undefined =>
    chave in decisoes
      ? decisoes[chave]
      : status === 'AUT'
        ? true
        : status === 'CAN'
          ? false
          : undefined

  const marcar = (chave: Chave, autorizado: boolean) =>
    setDecisoes((atual) => ({ ...atual, [chave]: autorizado }))

  const todas = (autorizado: boolean) => {
    if (!itens) return
    const novas: Record<Chave, boolean> = {}
    for (const s of itens.servicos) {
      novas[`S:${s.chave}`] = autorizado
      for (const p of s.pecas) novas[`P:${p.chave}`] = autorizado
    }
    setDecisoes(novas)
  }

  // Só o que muda em relação ao que está gravado no Dealernet.
  const alteradas = itens
    ? itens.servicos.flatMap((s) => [
        ...(`S:${s.chave}` in decisoes &&
        decisoes[`S:${s.chave}`] !== (s.status === 'AUT' ? true : s.status === 'CAN' ? false : null)
          ? [{ tipo: 'S' as const, chave: s.chave, autorizado: decisoes[`S:${s.chave}`] }]
          : []),
        ...s.pecas
          .filter(
            (p) =>
              `P:${p.chave}` in decisoes &&
              decisoes[`P:${p.chave}`] !==
                (p.status === 'AUT' ? true : p.status === 'CAN' ? false : null),
          )
          .map((p) => ({
            tipo: 'P' as const,
            chave: p.chave,
            autorizado: decisoes[`P:${p.chave}`],
          })),
      ])
    : []

  const gravar = async () => {
    if (!alteradas.length) return
    setGravando(true)
    try {
      const r = await dealernetService.autorizarOrcamento(
        empresaId,
        agendamentoCodigo,
        orcamentoCodigo,
        alteradas,
      )
      if (!r.success) {
        toast.error('A autorização não foi gravada no Dealernet', { description: r.mensagem })
        return
      }
      setItens(r)
      setDecisoes({})
      onSituacao(r.contagem)
      toast.success(r.mensagem || 'Autorização gravada no Dealernet.')
      if (r.aviso) toast.warning('Confira o orçamento no Dealernet', { description: r.aviso })
    } catch (err) {
      console.error(err)
      toast.error('Falha ao gravar a autorização no Dealernet.')
    } finally {
      setGravando(false)
    }
  }

  const Botoes = ({ chave, status }: { chave: Chave; status: StatusAutorizacao }) => {
    const d = decisao(chave, status)
    return (
      <div className="flex shrink-0 gap-1">
        <button
          type="button"
          onClick={() => marcar(chave, true)}
          className={`px-2 py-1 rounded-md text-[11px] font-bold border ${
            d === true
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-emerald-50'
          }`}
        >
          Autorizado
        </button>
        <button
          type="button"
          onClick={() => marcar(chave, false)}
          className={`px-2 py-1 rounded-md text-[11px] font-bold border ${
            d === false
              ? 'bg-rose-600 text-white border-rose-600'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-rose-50'
          }`}
        >
          Não autorizado
        </button>
      </div>
    )
  }

  const Situacao = ({ status }: { status: StatusAutorizacao }) => (
    <span
      className={`text-[10px] font-semibold uppercase tracking-wide ${
        status === 'AUT'
          ? 'text-emerald-700'
          : status === 'CAN'
            ? 'text-rose-700'
            : 'text-amber-700'
      }`}
    >
      {ROTULO[status] ?? status} no Dealernet
    </span>
  )

  return (
    <div className="w-full rounded-xl border border-slate-200 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-slate-900">
            Autorização do cliente · orçamento {orcamentoCodigo}
          </p>
          <p className="text-xs text-slate-500">
            Na abertura da O.S. o orçamento é convertido e só entram os itens autorizados.
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void carregar()}
          disabled={carregando}
          className="gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
          Atualizar
        </Button>
      </div>

      {assinatura && (
        <p className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
          Assinado digitalmente por <b>{assinatura.nome}</b> em{' '}
          {new Date(assinatura.em).toLocaleString('pt-BR')}. A resposta do cliente já está marcada
          abaixo: confira e clique em <b>Gravar autorização</b> para levar ao Dealernet.
        </p>
      )}

      {carregando && !itens ? (
        <p className="text-xs text-slate-500 flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Lendo o orçamento no Dealernet...
        </p>
      ) : erro ? (
        <p className="text-xs text-rose-700">{erro}</p>
      ) : itens ? (
        <>
          <div className="space-y-2">
            {itens.servicos.map((s) => (
              <div key={s.chave} className="rounded-lg bg-slate-50 p-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">
                      <span className="font-mono">{s.referencia}</span> · {s.descricao}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {formatCurrency(s.valor * (s.quantidade || 1))} ·{' '}
                      <Situacao status={s.status} />
                    </p>
                  </div>
                  <Botoes chave={`S:${s.chave}`} status={s.status} />
                </div>
                {s.pecas.map((p) => (
                  <div
                    key={p.chave}
                    className="flex flex-wrap items-center justify-between gap-2 pl-4 border-l-2 border-slate-200"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-slate-700 truncate">
                        <span className="font-mono">{p.referencia}</span> · {p.descricao} ×{' '}
                        {p.quantidade}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatCurrency(p.valor * (p.quantidade || 1))} ·{' '}
                        <Situacao status={p.status} />
                      </p>
                    </div>
                    <Botoes chave={`P:${p.chave}`} status={p.status} />
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" /> {itens.contagem.AUT} autorizado(s)
              </span>
              <span className="flex items-center gap-1 text-rose-700">
                <XCircle className="w-3.5 h-3.5" /> {itens.contagem.CAN} não autorizado(s)
              </span>
              {itens.contagem.PEN > 0 && (
                <span className="text-amber-700">{itens.contagem.PEN} pendente(s)</span>
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => todas(true)}>
                Autorizar todos
              </Button>
              <Button
                size="sm"
                onClick={gravar}
                disabled={!alteradas.length || gravando}
                className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white"
              >
                {gravando
                  ? 'Gravando...'
                  : alteradas.length
                    ? `Gravar autorização (${alteradas.length})`
                    : 'Autorização gravada'}
              </Button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}
