/**
 * Mapa de avarias sobre o desenho padrão de vistoria do Dealernet.
 *
 * O consultor toca no desenho; o ponto vira a vista correspondente (lateral, teto,
 * frente, traseira) e a peça é identificada pelo croqui interno do modelo, que não é
 * exibido. A marca guarda o ponto exato no desenho do Dealernet, que é o que vai no
 * Vistoria_JSON na abertura da O.S.
 */
import { useRef, useState } from 'react'
import type { AvariaMarcada } from '@/types'
import {
  croquiDaVista,
  type Carroceria,
  type CroquiVista,
  type PerfilModelo,
} from '@/lib/croquis/carrocerias'
import {
  DESENHO_DEALERNET,
  LEGENDA_DEALERNET,
  posicaoNoDesenhoDealernet,
  tipoNoDealernet,
  vistaNoDesenhoDealernet,
} from '@/lib/croquis/dealernet'
import { caixaDasRegioes, regiaoEm } from '@/lib/croquis/regioes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { X } from 'lucide-react'

const NOME_VISTA: Record<string, string> = {
  FRENTE: 'Frente',
  TRASEIRA: 'Traseira',
  LATERAL_ESQ: 'Lateral esquerda',
  LATERAL_DIR: 'Lateral direita',
  TETO: 'Teto',
}

interface Props {
  /** Marcas exibidas; as feitas sobre foto aparecem, mas só se removem na foto. */
  marcacoes: AvariaMarcada[]
  onChange?: (marcacoes: AvariaMarcada[]) => void
  carroceria?: Carroceria | null
  perfil?: PerfilModelo | null
  croquisDoModelo?: Partial<Record<string, CroquiVista>>
}

interface Pendente {
  ponto: [number, number]
  vista: string
  x: number
  y: number
  caixa?: [number, number, number, number]
  regiao: { codigo: string; nome: string } | null
}

export default function DesenhoDealernet({
  marcacoes,
  onChange,
  carroceria,
  perfil,
  croquisDoModelo,
}: Props) {
  const { largura, altura, url } = DESENHO_DEALERNET
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [pendente, setPendente] = useState<Pendente | null>(null)
  const [tipo, setTipo] = useState(LEGENDA_DEALERNET[1].nome)
  const [observacao, setObservacao] = useState('')

  const pontos = marcacoes.flatMap((m) => {
    const t = tipoNoDealernet(m.tipo)
    const p = t ? posicaoNoDesenhoDealernet(m) : null
    return t && p ? [{ m, tipo: t, x: p[0], y: p[1] }] : []
  })
  const semIcone = marcacoes.length - pontos.length

  const aoTocar = (ev: React.MouseEvent<SVGSVGElement>) => {
    if (!onChange || !svgRef.current) return
    if ((ev.target as Element).closest('[data-pino]')) return
    const r = svgRef.current.getBoundingClientRect()
    const px = ((ev.clientX - r.left) / r.width) * largura
    const py = ((ev.clientY - r.top) / r.height) * altura

    // Peça: pela posição equivalente no croqui interno da mesma vista.
    const { vista, u, v } = vistaNoDesenhoDealernet(px, py)
    const croqui = croquisDoModelo?.[vista] ?? croquiDaVista(carroceria ?? 'hatch', vista, perfil)
    const caixa = caixaDasRegioes(croqui?.regioes) ?? [0, 0, 100, 100]
    const x = caixa[0] + u * (caixa[2] - caixa[0])
    const y = caixa[1] + v * (caixa[3] - caixa[1])
    const regiao = regiaoEm(croqui?.regioes, x, y)

    setPendente({
      ponto: [Number(px.toFixed(1)), Number(py.toFixed(1))],
      vista,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      caixa,
      regiao: regiao ? { codigo: regiao.codigo, nome: regiao.nome } : null,
    })
    setTipo(LEGENDA_DEALERNET[1].nome)
    setObservacao('')
  }

  const confirmar = () => {
    if (!pendente || !onChange) return
    const nova: AvariaMarcada = {
      id:
        globalThis.crypto?.randomUUID?.() ??
        `avaria-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      vista: pendente.vista,
      regiao_codigo: pendente.regiao?.codigo,
      regiao: pendente.regiao?.nome ?? `${NOME_VISTA[pendente.vista] ?? pendente.vista}`,
      tipo,
      severidade: 'media',
      x: pendente.x,
      y: pendente.y,
      observacao: observacao.trim() || undefined,
      croqui: 'dealernet',
      caixa: pendente.caixa,
      dealernet: pendente.ponto,
    }
    onChange([...marcacoes.filter((m) => m.foto_index === undefined), nova])
    setPendente(null)
  }

  const remover = (id: string) =>
    onChange?.(marcacoes.filter((m) => m.foto_index === undefined && m.id !== id))

  return (
    <div className="space-y-2">
      <div className="relative w-full max-w-2xl mx-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${largura} ${altura}`}
          className={`w-full h-auto select-none ${onChange ? 'cursor-crosshair' : ''}`}
          onClick={aoTocar}
          role="img"
          aria-label="Croqui de vistoria"
        >
          <image href={url} width={largura} height={altura} />
          {pontos.map(({ m, tipo: t, x, y }) => {
            const leg = LEGENDA_DEALERNET[t]
            const daFoto = m.foto_index !== undefined
            return (
              <g
                key={m.id}
                data-pino
                className={onChange && !daFoto ? 'cursor-pointer' : undefined}
                onClick={(ev) => {
                  ev.stopPropagation()
                  if (!daFoto) remover(m.id)
                }}
              >
                <title>
                  {`${m.regiao}: ${leg.nome}${daFoto ? ' (marcada na foto)' : '. Toque para remover.'}`}
                </title>
                <rect
                  x={x - 9}
                  y={y - 9}
                  width={18}
                  height={18}
                  rx={3}
                  fill="white"
                  stroke={leg.cor}
                  strokeWidth={1.5}
                  strokeDasharray={daFoto ? '3 2' : undefined}
                />
                <text
                  x={x}
                  y={y + 4.5}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={700}
                  fill={leg.cor}
                >
                  {leg.letra}
                </text>
              </g>
            )
          })}
          {pendente && (
            <circle
              cx={pendente.ponto[0]}
              cy={pendente.ponto[1]}
              r={5}
              fill="#2563eb"
              stroke="white"
              strokeWidth={1.5}
            />
          )}
        </svg>
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 justify-center">
        {Object.values(LEGENDA_DEALERNET).map((l) => (
          <span key={l.nome}>
            <b style={{ color: l.cor }}>{l.letra}</b> = {l.nome}
          </span>
        ))}
      </div>

      {pendente && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-slate-700">
              <b>{pendente.regiao?.nome ?? NOME_VISTA[pendente.vista]}</b>
              {pendente.regiao && (
                <span className="text-slate-500"> · {NOME_VISTA[pendente.vista]}</span>
              )}
            </p>
            <button
              type="button"
              onClick={() => setPendente(null)}
              className="text-slate-400 hover:text-slate-600"
              aria-label="Cancelar marca"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.values(LEGENDA_DEALERNET).map((l) => (
              <button
                key={l.nome}
                type="button"
                onClick={() => setTipo(l.nome)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                  tipo === l.nome
                    ? 'bg-[#1B2430] text-white border-[#1B2430]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {l.nome}
              </button>
            ))}
          </div>
          <Input
            placeholder="Observação (opcional)"
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            className="h-8 text-xs bg-white"
          />
          <Button type="button" size="sm" onClick={confirmar} className="w-full">
            Marcar avaria
          </Button>
        </div>
      )}

      {semIcone > 0 && (
        <p className="text-[11px] text-slate-400 text-center">
          {semIcone} marca(s) sem ícone no Dealernet (ex.: faltando) vão só na observação do item.
        </p>
      )}
    </div>
  )
}
