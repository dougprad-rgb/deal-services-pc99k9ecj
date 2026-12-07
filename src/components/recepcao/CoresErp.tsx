/**
 * Sugestões de cor do ERP no campo Cor da Recepção (cadastro do veículo no ERP): as cores que
 * vêm na descrição do modelo do ERP e as da tabela de cores do ERP que batem com o digitado.
 * Nenhum webservice do Dealernet liga cor a modelo.
 */
import { useEffect, useState } from 'react'
import { dealernetService } from '@/services/dealernet'

type Cor = { codigo: number; descricao: string; tipo: string }

export function CoresErp(p: {
  empresaId: string
  cor: string
  modeloDescricao: string
  onEscolher: (cor: string) => void
}) {
  const [doModelo, setDoModelo] = useState<Cor[]>([])
  const [cores, setCores] = useState<Cor[]>([])
  const termo = p.cor.trim()

  useEffect(() => {
    let ativo = true
    const timer = setTimeout(() => {
      void dealernetService
        .erpCores(p.empresaId, termo.length >= 2 ? termo : '', p.modeloDescricao)
        .then((r) => {
          if (!ativo || !r.success) return
          setDoModelo(r.do_modelo)
          setCores(r.cores)
        })
        .catch(() => {})
    }, 400)
    return () => {
      ativo = false
      clearTimeout(timer)
    }
  }, [p.empresaId, termo, p.modeloDescricao])

  const igual = (c: Cor) => c.descricao.toUpperCase() === termo.toUpperCase()
  const sugestoes = cores.filter((c) => !doModelo.some((d) => d.codigo === c.codigo)).slice(0, 12)
  if (!doModelo.length && !sugestoes.length) return null
  const chip = (c: Cor) => (
    <button
      key={c.codigo}
      type="button"
      onClick={() => p.onEscolher(c.descricao)}
      aria-pressed={igual(c)}
      title={c.tipo}
      className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
        igual(c)
          ? 'border-[#0A2E5C] bg-[#0A2E5C] text-white'
          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
      }`}
    >
      {c.descricao}
    </button>
  )
  return (
    <div className="space-y-1">
      {doModelo.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-600">Cores do modelo no ERP:</span>
          {doModelo.map(chip)}
        </div>
      ) : null}
      {sugestoes.length ? (
        <div className="flex max-h-24 flex-wrap items-center gap-1.5 overflow-y-auto">
          <span className="text-[11px] font-semibold text-slate-600">Cores do ERP:</span>
          {sugestoes.map(chip)}
        </div>
      ) : null}
    </div>
  )
}
