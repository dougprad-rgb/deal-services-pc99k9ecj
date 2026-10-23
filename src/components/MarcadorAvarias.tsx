/**
 * Marcação de avarias sobre a FOTO do veículo ou, sem foto, sobre o croqui do modelo.
 *
 * Por que foto e não croqui: o croqui prova que alguém marcou um ponto; a foto
 * prova o estado do carro na entrada. Em contestação de avaria, é a foto que
 * resolve. Enquanto a vista não foi fotografada, o croqui da carroceria do
 * veículo (hatch, sedã, SUV, picape, furgão) recebe as marcas, com as peças já
 * mapeadas no próprio desenho.
 *
 * O ponto tocado cai dentro de um polígono da vista e o sistema nomeia a peça
 * sozinho — ninguém digita "porta dianteira esquerda" com a mão suja, em pé, na
 * porta da oficina. Coordenadas em percentual, nunca em pixel.
 */
import React, { useMemo, useRef, useState } from 'react'
import type { AvariaMarcada, RegiaoVista, SeveridadeAvaria, VistaChecklist } from '@/types'
import {
  croquiDaVista,
  nomeCarroceria,
  VISTAS_PADRAO,
  type Carroceria,
  type CroquiVista,
  type PerfilModelo,
} from '@/lib/croquis/carrocerias'
import { caixaDasRegioes, regiaoEm } from '@/lib/croquis/regioes'
import { fotoService, useTokenArquivos } from '@/services/fotos'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Camera, Trash2, X } from 'lucide-react'

const TIPOS = ['Risco', 'Amassado', 'Descascado', 'Trinca', 'Quebrado', 'Faltando', 'Oxidação']

const SEVERIDADES: Array<{ valor: SeveridadeAvaria; nome: string; classe: string }> = [
  { valor: 'leve', nome: 'Leve', classe: 'bg-amber-500' },
  { valor: 'media', nome: 'Média', classe: 'bg-orange-600' },
  { valor: 'grave', nome: 'Grave', classe: 'bg-red-600' },
]

const COR_PINO: Record<SeveridadeAvaria, string> = {
  leve: 'bg-amber-500',
  media: 'bg-orange-600',
  grave: 'bg-red-600',
}

interface Props {
  vistas: VistaChecklist[]
  fotos: string[]
  /** Vista de cada foto (mesmo índice de `fotos`). Foto sem vista aparece em todas. */
  fotosVistas?: string[]
  marcacoes: AvariaMarcada[]
  onChange: (marcacoes: AvariaMarcada[]) => void
  onAdicionarFoto: (arquivo: File, vista: string) => void | Promise<void>
  onRemoverFoto: (index: number) => void
  maxFotos?: number
  /** Carroceria do veículo: escolhe o croqui exibido enquanto a vista não tem foto. */
  carroceria?: Carroceria | null
  /** Croquis gerados pela foto do modelo; quando existem, valem no lugar do genérico. */
  croquisDoModelo?: Partial<Record<string, CroquiVista>>
  /** false = só croqui (mapa geral de avarias do veículo), sem anexar fotos. */
  permitirFotos?: boolean
  /** Medidas do modelo reconhecido: o croqui sai nas proporções dele. */
  perfil?: PerfilModelo | null
  /** false = sem croqui: a vista sem foto só pede a foto (o croqui é o do Dealernet). */
  mostrarCroqui?: boolean
}

const ESTILO_TRACO: Record<
  CroquiVista['tracos'][number]['tipo'],
  React.SVGProps<SVGPathElement>
> = {
  carroceria: { fill: '#ffffff', stroke: '#334155', strokeWidth: 0.8 },
  vidro: { fill: '#dbeafe', stroke: '#64748b', strokeWidth: 0.6 },
  roda: { fill: '#1e293b', stroke: '#0f172a', strokeWidth: 0.6 },
  luz: { fill: '#fef3c7', stroke: '#b45309', strokeWidth: 0.5 },
  linha: { fill: 'none', stroke: '#94a3b8', strokeWidth: 0.5 },
}

/** Desenho do croqui com as peças clicáveis realçadas ao passar o dedo/mouse. */
function DesenhoCroqui({ croqui }: { croqui: CroquiVista }) {
  const { largura, altura } = croqui
  return (
    <svg
      viewBox={`0 0 ${largura} ${altura}`}
      className="w-full h-full block"
      role="img"
      aria-label="Croqui do veículo"
    >
      <g transform={croqui.espelhado ? `translate(${largura} 0) scale(-1 1)` : undefined}>
        {croqui.imagem ? (
          <image
            href={croqui.imagem}
            x={0}
            y={0}
            width={largura}
            height={altura}
            preserveAspectRatio="none"
          />
        ) : (
          croqui.tracos.map((t, i) => (
            <path key={i} d={t.d} {...ESTILO_TRACO[t.tipo]} strokeLinejoin="round" />
          ))
        )}
      </g>
      {/* Regiões já vêm em percentual (e espelhadas): voltam para o quadro do desenho. */}
      {[...croqui.regioes].reverse().map((r) => (
        <polygon
          key={r.codigo}
          points={r.poligono
            .map(([x, y]) => `${(x * largura) / 100},${(y * altura) / 100}`)
            .join(' ')}
          className="fill-transparent hover:fill-blue-500/15 transition-colors"
        >
          <title>{r.nome}</title>
        </polygon>
      ))}
    </svg>
  )
}

export default function MarcadorAvarias({
  vistas,
  fotos,
  fotosVistas,
  marcacoes,
  onChange,
  onAdicionarFoto,
  onRemoverFoto,
  maxFotos = 5,
  carroceria,
  croquisDoModelo,
  permitirFotos = true,
  perfil,
  mostrarCroqui = true,
}: Props) {
  const vistasOrdenadas = useMemo(
    () => [...(vistas?.length ? vistas : VISTAS_PADRAO)].sort((a, b) => a.ordem - b.ordem),
    [vistas],
  )

  const [vistaAtual, setVistaAtual] = useState(vistasOrdenadas[0]?.codigo ?? '')
  const [fotoAtual, setFotoAtual] = useState(0)
  const [pendente, setPendente] = useState<{
    x: number
    y: number
    regiao: RegiaoVista | null
  } | null>(null)
  const [tipo, setTipo] = useState<string>(TIPOS[0])
  const [severidade, setSeveridade] = useState<SeveridadeAvaria>('leve')
  const [observacao, setObservacao] = useState('')

  const inputRef = useRef<HTMLInputElement>(null)
  const imagemRef = useRef<HTMLElement | null>(null)

  const vista = vistasOrdenadas.find((v) => v.codigo === vistaAtual)
  // Cada vista mostra as SUAS fotos; enquanto não houver nenhuma, mostra o croqui.
  // Ao incluir a foto da vista, ela substitui o croqui.
  const fotosDaVista = fotos
    .map((_, i) => i)
    .filter((i) => !fotosVistas?.[i] || fotosVistas[i] === vistaAtual)
  const indiceExibido = fotosDaVista.includes(fotoAtual) ? fotoAtual : fotosDaVista[0]
  const temFoto = indiceExibido !== undefined
  const fotoExibida = temFoto ? fotos[indiceExibido] : null
  // Fotos guardadas como arquivo protegido precisam do token de arquivo para abrir.
  const tokenArquivos = useTokenArquivos()
  // Sem foto, o croqui recebe a marca e nomeia a peça pelo próprio desenho: o do modelo
  // (gerado pela foto) se existir, senão o da carroceria; sem modelo informado, o de hatch.
  const croquiDoModelo = croquisDoModelo?.[vistaAtual] ?? null
  const carroceriaDoCroqui: Carroceria = carroceria ?? 'hatch'
  const croqui =
    fotoExibida || !mostrarCroqui
      ? null
      : (croquiDoModelo ?? croquiDaVista(carroceriaDoCroqui, vistaAtual, perfil))
  const regioesAtivas = croqui ? croqui.regioes : vista?.regioes

  // No palco só aparecem as marcas da superfície exibida: as feitas no croqui não caem
  // no mesmo ponto da foto (e vice-versa). A lista abaixo mostra todas.
  const marcasDaVista = marcacoes.filter(
    (m) =>
      m.vista === vistaAtual &&
      (temFoto ? m.foto_index === indiceExibido : m.foto_index === undefined),
  )
  const marcasNoCroquiOcultas = temFoto
    ? marcacoes.filter((m) => m.vista === vistaAtual && m.foto_index === undefined).length
    : 0

  const aoTocar = (ev: React.MouseEvent<HTMLDivElement>) => {
    if ((ev.target as HTMLElement).closest('[data-pino]')) return
    if (!imagemRef.current) return
    // Sem croqui, só se marca sobre a foto.
    if (!temFoto && !mostrarCroqui) return

    const r = imagemRef.current.getBoundingClientRect()
    const x = ((ev.clientX - r.left) / r.width) * 100
    const y = ((ev.clientY - r.top) / r.height) * 100
    if (x < 0 || x > 100 || y < 0 || y > 100) return

    setPendente({
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      regiao: regiaoEm(regioesAtivas, x, y),
    })
    setTipo(TIPOS[0])
    setSeveridade('leve')
    setObservacao('')
  }

  const confirmar = () => {
    if (!pendente) return

    const nova: AvariaMarcada = {
      id:
        globalThis.crypto?.randomUUID?.() ??
        `avaria-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      vista: vistaAtual,
      regiao_codigo: pendente.regiao?.codigo,
      regiao: pendente.regiao?.nome ?? `${vista?.nome ?? vistaAtual} (ponto livre)`,
      tipo,
      severidade,
      x: pendente.x,
      y: pendente.y,
      observacao: observacao.trim() || undefined,
      foto_index: temFoto ? indiceExibido : undefined,
      croqui: !temFoto && croqui ? (croquiDoModelo ? 'modelo' : carroceriaDoCroqui) : undefined,
      caixa: caixaDasRegioes(regioesAtivas),
    }

    onChange([...marcacoes, nova])
    setPendente(null)
  }

  const remover = (id: string) => onChange(marcacoes.filter((m) => m.id !== id))

  return (
    <div className="space-y-3">
      {/* ------------------------------------------------------------ vistas */}
      {vistasOrdenadas.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {vistasOrdenadas.map((v) => {
            const qtde = marcacoes.filter((m) => m.vista === v.codigo).length
            const ativa = v.codigo === vistaAtual
            return (
              <button
                key={v.codigo}
                type="button"
                onClick={() => setVistaAtual(v.codigo)}
                className={`shrink-0 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                  ativa
                    ? 'bg-[#1B2430] text-white border-[#1B2430]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {v.nome}
                {qtde > 0 && (
                  <span className="ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#2563EB] text-white text-xs">
                    {qtde}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}

      {/* ------------------------------------------------------------- palco */}
      <div
        onClick={aoTocar}
        className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50 cursor-crosshair select-none"
      >
        {fotoExibida ? (
          <img
            ref={(el) => {
              imagemRef.current = el
            }}
            src={fotoService.url(fotoExibida, tokenArquivos)}
            alt={`Foto da vista ${vista?.nome ?? ''}`}
            className="w-full block"
            draggable={false}
          />
        ) : croqui ? (
          <div
            ref={(el) => {
              imagemRef.current = el
            }}
            className="w-full bg-white"
            style={{ aspectRatio: `${croqui.largura} / ${croqui.altura}` }}
          >
            <DesenhoCroqui croqui={croqui} />
          </div>
        ) : (
          <div
            ref={(el) => {
              imagemRef.current = el
            }}
            className="w-full aspect-[5/2] flex items-center justify-center"
          >
            <p className="text-xs text-slate-600 text-center px-4">
              Fotografe esta vista. Enquanto não houver foto, a marca fica sem a prova que realmente
              vale em contestação.
            </p>
          </div>
        )}

        {/* marcas */}
        {marcasDaVista.map((m) => (
          <button
            key={m.id}
            type="button"
            data-pino
            data-compacto
            onClick={(ev) => {
              ev.stopPropagation()
              remover(m.id)
            }}
            title={`${m.regiao} — ${m.tipo}. Clique para remover.`}
            aria-label={`Avaria ${marcacoes.indexOf(m) + 1}: ${m.regiao}, ${m.tipo}. Remover`}
            style={{ left: `${m.x}%`, top: `${m.y}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full border-2 border-white text-white text-xs font-bold shadow-md flex items-center justify-center ${COR_PINO[m.severidade]}`}
          >
            {marcacoes.indexOf(m) + 1}
          </button>
        ))}
      </div>

      {marcasNoCroquiOcultas > 0 && (
        <p className="text-xs text-amber-700">
          {marcasNoCroquiOcultas} marca(s) feita(s) no croqui desta vista antes da foto continuam na
          lista abaixo. Se quiser a prova, marque de novo sobre a foto.
        </p>
      )}

      {croqui && (
        <p className="text-xs text-slate-600">
          {croquiDoModelo
            ? croquiDoModelo.imagem
              ? 'Desenho do próprio modelo (gerado da foto ou da folha de vistoria)'
              : 'Croqui gerado pela foto deste modelo'
            : perfil
              ? `Croqui 2D do ${perfil.marca} ${perfil.modelo} (proporções do modelo)`
              : carroceria
                ? `Croqui de ${nomeCarroceria(carroceria)}`
                : 'Croqui genérico (informe o modelo para o desenho certo)'}
          : toque no ponto da avaria e a peça é identificada pelo desenho. A foto da vista continua
          sendo a prova em caso de contestação.
        </p>
      )}

      {/* ------------------------------------------------------------- fotos */}
      <div className={`flex items-center gap-2 flex-wrap ${permitirFotos ? '' : 'hidden'}`}>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={async (ev) => {
            const arquivo = ev.target.files?.[0]
            if (arquivo) {
              await onAdicionarFoto(arquivo, vistaAtual)
              setFotoAtual(fotos.length)
            }
            ev.target.value = ''
          }}
        />

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={fotos.length >= maxFotos}
          onClick={() => inputRef.current?.click()}
          className="gap-1.5"
        >
          <Camera className="w-3.5 h-3.5" />
          {temFoto ? 'Mais uma foto desta vista' : 'Fotografar vista (substitui o croqui)'}
          <span className="text-slate-600">
            ({fotos.length}/{maxFotos})
          </span>
        </Button>

        {fotosDaVista.map((i) => (
          <div key={`${fotos[i]}-${i}`} className="relative">
            <button
              type="button"
              onClick={() => setFotoAtual(i)}
              className={`w-12 h-12 rounded-lg overflow-hidden border-2 ${
                i === indiceExibido ? 'border-[#2563EB]' : 'border-slate-200'
              }`}
            >
              <img
                src={fotoService.url(fotos[i], tokenArquivos, true)}
                alt={`Foto ${i + 1}`}
                className="w-full h-full object-cover"
              />
            </button>
            <button
              type="button"
              onClick={() => onRemoverFoto(i)}
              data-compacto
              aria-label="Remover foto"
              className="absolute -top-2.5 -right-2.5 w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center ring-2 ring-white"
              title="Remover foto"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>

      {/* ---------------------------------------------------- classificação */}
      {pendente && (
        <div className="rounded-xl border-2 border-[#1B2430] bg-white p-4 space-y-3">
          <div>
            <p className="font-bold text-slate-900">
              {pendente.regiao ? pendente.regiao.nome : 'Ponto fora das regiões mapeadas'}
            </p>
            <p className="text-xs text-slate-600">{vista?.nome}</p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {TIPOS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTipo(t)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  tipo === t
                    ? 'bg-[#1B2430] text-white border-[#1B2430]'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex gap-1.5">
            {SEVERIDADES.map((s) => (
              <button
                key={s.valor}
                type="button"
                onClick={() => setSeveridade(s.valor)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  severidade === s.valor
                    ? `${s.classe} text-white border-transparent`
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {s.nome}
              </button>
            ))}
          </div>

          <Input
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            placeholder="Observação (opcional)"
            maxLength={300}
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPendente(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={confirmar}
              className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white"
            >
              Registrar avaria
            </Button>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------- listagem */}
      {marcacoes.length > 0 && (
        <ul className="space-y-1.5">
          {marcacoes.map((m, i) => {
            const nomeVista = vistasOrdenadas.find((v) => v.codigo === m.vista)?.nome ?? m.vista
            return (
              <li
                key={m.id}
                className="flex items-center gap-2.5 text-sm bg-slate-50 rounded-lg px-3 py-2"
              >
                <span
                  className={`w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0 ${COR_PINO[m.severidade]}`}
                >
                  {i + 1}
                </span>
                <span className="flex-1 min-w-0">
                  <b className="text-slate-900">{m.regiao}</b>
                  <span className="text-slate-600"> — {m.tipo}</span>
                  <span className="block text-xs text-slate-600">
                    {nomeVista}
                    {m.foto_index !== undefined
                      ? ' · sobre a foto'
                      : m.croqui
                        ? ' · no croqui'
                        : ' · sem foto'}
                    {m.observacao ? ` · ${m.observacao}` : ''}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => remover(m.id)}
                  className="text-slate-600 hover:text-red-600 p-1 shrink-0"
                  title="Remover avaria"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
