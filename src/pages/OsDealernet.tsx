/**
 * O.S. do Dealernet: as ordens de serviço que estão no DMS, com situação por Tipo de O.S.,
 * serviços, apontamento dos mecânicos e, para a gestão, encerramento e nota fiscal.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { ClipboardList, Loader2, RefreshCw, Search } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { formatCurrency } from '@/lib/formatters'
import { dealernetOsService, type OSDealernet } from '@/services/dealernetOs'
import { DetalheOS } from '@/components/osDealernet/DetalheOS'
import { Placa } from '@/components/Placa'

const PERIODOS = [
  { dias: 7, rotulo: '7 dias' },
  { dias: 15, rotulo: '15 dias' },
  { dias: 31, rotulo: '31 dias' },
]

const corDaSituacao = (s: string) =>
  /encerr|fatur|fechad/i.test(s)
    ? 'bg-emerald-100 text-emerald-800'
    : /cancel/i.test(s)
      ? 'bg-slate-200 text-slate-700'
      : 'bg-blue-100 text-blue-800'

const dataCurta = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T?(\d{2})?:?(\d{2})?/.exec(iso || '')
  return m ? `${m[3]}/${m[2]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}` : '—'
}

export default function OsDealernet() {
  const { empresaAtiva, pode } = useAuth()
  const empresaId = empresaAtiva?.id || ''
  const [dias, setDias] = useState(7)
  const [busca, setBusca] = useState('')
  const [buscado, setBuscado] = useState('')
  const [ordens, setOrdens] = useState<OSDealernet[]>([])
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [aberta, setAberta] = useState<OSDealernet | null>(null)

  const carregar = useCallback(async () => {
    if (!empresaId) return
    setCarregando(true)
    setErro('')
    try {
      const termo = buscado.trim()
      const filtro = /^\d+$/.test(termo)
        ? { numero: termo }
        : termo
          ? { placa: termo }
          : {
              de: new Date(Date.now() - dias * 86400000).toISOString().slice(0, 10),
              ate: new Date().toISOString().slice(0, 10),
            }
      const r = await dealernetOsService.listar(empresaId, filtro)
      if (!r.success) {
        setOrdens([])
        setErro(r.mensagem || 'Não foi possível consultar as O.S. no Dealernet.')
        return
      }
      setOrdens(r.ordens)
    } catch {
      setErro('Não foi possível consultar as O.S. no Dealernet.')
    } finally {
      setCarregando(false)
    }
  }, [empresaId, dias, buscado])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const buscar = (e: React.FormEvent) => {
    e.preventDefault()
    setBuscado(busca)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <div className="w-10 h-10 shrink-0 rounded-xl bg-[#2563EB]/10 border border-[#2563EB]/20 flex items-center justify-center text-[#2563EB]">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">O.S. do Dealernet</h1>
            <p className="text-sm text-slate-600">
              Ordens de serviço da loja no DMS: andamento, apontamento dos mecânicos, encerramento e
              nota.
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          onClick={() => void carregar()}
          disabled={carregando}
          className="gap-2"
        >
          <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin' : ''}`} />
          Atualizar
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <form onSubmit={buscar} className="flex items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="busca-os" className="text-xs font-bold text-slate-700">
              Número da O.S. ou placa
            </Label>
            <Input
              id="busca-os"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Ex.: 105338 ou ABC1D23"
              className="w-56 bg-white"
            />
          </div>
          <Button type="submit" variant="outline" className="gap-1.5">
            <Search className="w-4 h-4" /> Buscar
          </Button>
          {buscado && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setBusca('')
                setBuscado('')
              }}
            >
              Limpar
            </Button>
          )}
        </form>
        {!buscado && (
          <div className="flex gap-1.5" role="group" aria-label="Período">
            {PERIODOS.map((p) => (
              <Button
                key={p.dias}
                type="button"
                size="sm"
                variant={dias === p.dias ? 'default' : 'outline'}
                onClick={() => setDias(p.dias)}
                aria-pressed={dias === p.dias}
              >
                {p.rotulo}
              </Button>
            ))}
          </div>
        )}
      </div>

      {carregando ? (
        <p className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin" /> Consultando o Dealernet…
        </p>
      ) : erro ? (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      ) : ordens.length === 0 ? (
        <p className="text-sm text-slate-600">
          Nenhuma O.S. {buscado ? `com “${buscado}”` : `abertas nos últimos ${dias} dias`}.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {ordens.map((o) => (
            <button
              key={o.chave}
              type="button"
              onClick={() => setAberta(o)}
              className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-[#2563EB] transition-colors space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Placa placa={o.placa} />
                  <p className="text-xs text-slate-600">
                    O.S. {o.numero} · {dataCurta(o.data)}
                  </p>
                </div>
                <span className="text-sm font-bold text-slate-900">{formatCurrency(o.total)}</span>
              </div>
              <p className="text-sm font-semibold text-slate-900 truncate">{o.cliente_nome}</p>
              <p className="text-xs text-slate-600 truncate">{o.modelo}</p>
              <div className="flex flex-wrap gap-1.5">
                {o.tipos.map((t) => (
                  <Badge
                    key={t.sigla}
                    className={`${corDaSituacao(t.situacao)} border-transparent shadow-none`}
                  >
                    {t.sigla} · {t.situacao || '—'}
                  </Badge>
                ))}
                {(o.em_andamento ?? 0) > 0 && (
                  <Badge className="bg-amber-100 text-amber-900 border-transparent shadow-none">
                    {o.em_andamento} serviço(s) em execução
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-600">
                {o.servicos.length} serviço(s)
                {o.tipos[0]?.consultor ? ` · Consultor: ${o.tipos[0].consultor}` : ''}
                {o.mecanicos?.length ? ` · Mecânico: ${o.mecanicos.join(', ')}` : ''}
              </p>
            </button>
          ))}
        </div>
      )}

      <DetalheOS
        empresaId={empresaId}
        os={aberta}
        gestao={pode('vendas')}
        onFechar={(mudou) => {
          setAberta(null)
          if (mudou) void carregar()
        }}
      />
    </div>
  )
}
