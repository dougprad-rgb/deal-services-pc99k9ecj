/**
 * Campo de texto com lista de sugestões: aceita código ou descrição. Setas escolhem,
 * Enter confirma a sugestão marcada (ou o texto digitado, se nenhuma estiver marcada),
 * Esc fecha a lista.
 */
import { useEffect, useRef, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Loader2 } from 'lucide-react'

export interface OpcaoBusca {
  chave: string
  titulo: string
  subtitulo?: string
  /** Selo ao lado (ex.: peça original ou não). */
  selo?: { texto: string; tom: 'verde' | 'ambar' }
}

interface Props {
  id: string
  value: string
  onChange: (valor: string) => void
  opcoes: OpcaoBusca[]
  onEscolher: (opcao: OpcaoBusca) => void
  /** Enter sem sugestão marcada: usa o que foi digitado. */
  onConfirmarTexto: () => void
  carregando?: boolean
  placeholder?: string
  /** Texto quando a busca não acha nada. */
  vazio?: string
}

export default function CampoBusca({
  id,
  value,
  onChange,
  opcoes,
  onEscolher,
  onConfirmarTexto,
  carregando,
  placeholder,
  vazio,
}: Props) {
  const [aberto, setAberto] = useState(false)
  const [marcada, setMarcada] = useState(-1)
  const caixa = useRef<HTMLDivElement | null>(null)

  useEffect(() => setMarcada(-1), [opcoes])

  useEffect(() => {
    const fechar = (ev: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(ev.target as Node)) setAberto(false)
    }
    document.addEventListener('mousedown', fechar)
    return () => document.removeEventListener('mousedown', fechar)
  }, [])

  const escolher = (o: OpcaoBusca) => {
    setAberto(false)
    onEscolher(o)
  }

  const mostrarLista = aberto && value.trim().length >= 2

  return (
    <div ref={caixa} className="relative">
      <Input
        id={id}
        value={value}
        autoComplete="off"
        onChange={(e) => {
          onChange(e.target.value)
          setAberto(true)
        }}
        onFocus={() => setAberto(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setAberto(true)
            setMarcada((i) => Math.min(i + 1, opcoes.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setMarcada((i) => Math.max(i - 1, -1))
          } else if (e.key === 'Escape') {
            setAberto(false)
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (mostrarLista && marcada >= 0 && opcoes[marcada]) escolher(opcoes[marcada])
            else {
              setAberto(false)
              onConfirmarTexto()
            }
          }
        }}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={mostrarLista}
        aria-controls={`${id}-lista`}
      />
      {mostrarLista && (
        <div
          id={`${id}-lista`}
          role="listbox"
          className="absolute z-30 mt-1 w-full max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg"
        >
          {carregando && opcoes.length === 0 ? (
            <p className="px-3 py-2 text-xs text-slate-600 flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Buscando...
            </p>
          ) : opcoes.length === 0 ? (
            <p className="px-3 py-2 text-xs text-slate-600">{vazio ?? 'Nada encontrado.'}</p>
          ) : (
            opcoes.map((o, i) => (
              <button
                key={o.chave}
                type="button"
                role="option"
                aria-selected={i === marcada}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => escolher(o)}
                onMouseEnter={() => setMarcada(i)}
                className={`w-full text-left px-3 py-1.5 text-xs ${
                  i === marcada ? 'bg-blue-50' : 'hover:bg-slate-50'
                }`}
              >
                <span className="font-mono font-bold text-slate-800">{o.titulo}</span>
                {o.subtitulo && <span className="text-slate-600"> · {o.subtitulo}</span>}
                {o.selo ? (
                  <span
                    className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      o.selo.tom === 'verde'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {o.selo.texto}
                  </span>
                ) : null}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
