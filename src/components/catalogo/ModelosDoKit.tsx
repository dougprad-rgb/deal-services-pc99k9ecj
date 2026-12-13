import { useMemo, useState } from 'react'
import { cardapioService, type ModeloCardapio } from '@/services/cardapio'
import type { ModeloKit } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Car, Check, ChevronDown, Plus, X } from 'lucide-react'

const normal = (t: string) =>
  (t || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/**
 * Modelos do veículo a que o kit se aplica (Catálogo › Kits): o mesmo kit pode valer para
 * vários modelos específicos e/ou famílias inteiras do ERP. Usa só o que o cardápio já traz
 * do Dealernet (marca da loja + família + modelo). Vazio = kit vale para qualquer veículo.
 */
export function ModelosDoKit({
  empresaId,
  modelos,
  onChange,
}: {
  empresaId: string
  modelos: ModeloKit[]
  onChange: (m: ModeloKit[]) => void
}) {
  const [listaAberta, setListaAberta] = useState(false)
  const [escolhendo, setEscolhendo] = useState(false)
  const [lista, setLista] = useState<ModeloCardapio[]>([])
  const [marca, setMarca] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [familiaFiltro, setFamiliaFiltro] = useState('')
  const [termo, setTermo] = useState('')

  const carregar = async () => {
    setCarregando(true)
    setErro('')
    try {
      const r = await cardapioService.modelos(empresaId)
      setMarca(r.marca || '')
      setLista(r.modelos || [])
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível carregar os modelos.')
    } finally {
      setCarregando(false)
    }
  }
  const abrir = () => {
    setEscolhendo(true)
    setTermo('')
    if (!lista.length && !carregando) void carregar()
  }

  const familiaDoModelo = (m: ModeloCardapio) => m.versoes.find((v) => v.familia)?.familia || ''
  const familias = useMemo(() => {
    const vistas = new Set<string>()
    lista.forEach((m) => {
      const f = familiaDoModelo(m)
      if (f) vistas.add(f)
    })
    return Array.from(vistas).sort((a, b) => a.localeCompare(b))
  }, [lista])
  const modelosFiltrados = useMemo(() => {
    const t = normal(termo)
    return lista
      .filter((m) => {
        if (familiaFiltro && familiaDoModelo(m) !== familiaFiltro) return false
        return !t || normal(`${m.nome} ${familiaDoModelo(m)}`).includes(t)
      })
      .slice(0, 200)
  }, [lista, familiaFiltro, termo])

  const familiaCodigoDaFamilia = (f: string) => {
    for (const m of lista) {
      const v = m.versoes.find((x) => x.familia === f && x.familia_codigo)
      if (v) return v.familia_codigo || 0
    }
    return 0
  }
  const temModelo = (chave: string) =>
    modelos.some((x) => x.tipo === 'modelo' && x.modelo_chave === chave)
  const temFamilia = (f: string) => modelos.some((x) => x.tipo === 'familia' && x.familia === f)
  const alternarModelo = (m: ModeloCardapio) => {
    if (temModelo(m.chave)) {
      onChange(modelos.filter((x) => !(x.tipo === 'modelo' && x.modelo_chave === m.chave)))
      return
    }
    const v = m.versoes.find((x) => x.familia) || m.versoes[0]
    onChange([
      ...modelos,
      {
        tipo: 'modelo',
        marca,
        familia: v?.familia || '',
        familia_codigo: v?.familia_codigo || 0,
        modelo_chave: m.chave,
        modelo_nome: m.nome,
      },
    ])
  }
  const alternarFamilia = (f: string) => {
    if (temFamilia(f)) {
      onChange(modelos.filter((x) => !(x.tipo === 'familia' && x.familia === f)))
      return
    }
    onChange([
      ...modelos,
      { tipo: 'familia', marca, familia: f, familia_codigo: familiaCodigoDaFamilia(f) },
    ])
  }
  const rotulo = (x: ModeloKit) =>
    x.tipo === 'familia'
      ? `Família: ${x.familia || '—'}`
      : x.modelo_nome || x.modelo_chave || 'Modelo'

  return (
    <div className="space-y-2">
      <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
        <Car className="w-3.5 h-3.5 text-[#2563EB]" />
        Modelos do veículo (opcional)
      </Label>

      {/* Lista de alvos, recolhida por padrão para não alongar a tela */}
      {modelos.length ? (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setListaAberta((v) => !v)}
            aria-expanded={listaAberta}
            className="w-full flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <span>
              {modelos.length} {modelos.length === 1 ? 'selecionado' : 'selecionados'}
            </span>
            <span className="flex items-center gap-1 text-[#2563EB]">
              {listaAberta ? 'Recolher' : 'Ver'}
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${listaAberta ? 'rotate-180' : ''}`}
              />
            </span>
          </button>
          {listaAberta
            ? modelos.map((x, k) => (
                <div
                  key={`${x.tipo}:${x.modelo_chave || x.familia || k}`}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <span className="block font-semibold text-slate-800 truncate">{rotulo(x)}</span>
                    <span className="text-[11px] text-slate-500">
                      {x.tipo === 'familia'
                        ? [x.marca, 'todos os modelos'].filter(Boolean).join(' · ')
                        : [x.marca, x.familia].filter(Boolean).join(' · ') || 'Modelo do kit'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChange(modelos.filter((_, j) => j !== k))}
                    className="shrink-0 text-red-600 hover:text-red-700"
                    aria-label={`Tirar ${rotulo(x)} do kit`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))
            : null}
        </div>
      ) : (
        <p className="text-[11px] text-slate-500">Sem modelo: o kit vale para qualquer veículo.</p>
      )}

      {!escolhendo ? (
        <Button type="button" variant="outline" size="sm" className="text-xs" onClick={abrir}>
          <Plus className="w-3.5 h-3.5 mr-1" />
          Adicionar modelo ou família
        </Button>
      ) : (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">
              {marca ? `Marca da loja: ${marca}` : 'Escolher modelos'}
            </span>
            <button
              type="button"
              onClick={() => setEscolhendo(false)}
              className="text-xs font-semibold text-[#2563EB]"
            >
              Concluir
            </button>
          </div>

          <Input
            placeholder="Buscar modelo"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            className="text-xs h-9"
          />

          {familias.length ? (
            <div className="flex flex-wrap gap-1.5">
              {['', ...familias].map((f) => (
                <button
                  key={f || '__todas'}
                  type="button"
                  onClick={() => setFamiliaFiltro(f)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    familiaFiltro === f
                      ? 'border-[#2563EB] bg-[#2563EB] text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {f || 'Todas as famílias'}
                </button>
              ))}
            </div>
          ) : null}

          {erro ? (
            <div className="flex items-center justify-between text-[11px] text-red-600">
              <span className="pr-2">{erro}</span>
              <button
                type="button"
                onClick={() => void carregar()}
                className="font-semibold underline"
              >
                Tentar de novo
              </button>
            </div>
          ) : null}

          <div className="max-h-56 space-y-1.5 overflow-y-auto">
            {familiaFiltro ? (
              <button
                type="button"
                onClick={() => alternarFamilia(familiaFiltro)}
                className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                  temFamilia(familiaFiltro)
                    ? 'border-[#2563EB] bg-blue-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <span className="min-w-0 flex-1 pr-2 text-left">
                  <span className="block font-semibold text-slate-800">
                    Toda a família «{familiaFiltro}»
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Vale para todos os modelos desta família
                  </span>
                </span>
                <span
                  className={`shrink-0 text-[11px] font-semibold ${
                    temFamilia(familiaFiltro) ? 'text-[#2563EB]' : 'text-slate-400'
                  }`}
                >
                  {temFamilia(familiaFiltro) ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    'Adicionar'
                  )}
                </span>
              </button>
            ) : null}

            {carregando ? (
              <p className="py-3 text-center text-xs text-slate-500">Carregando modelos…</p>
            ) : !erro && !modelosFiltrados.length ? (
              <p className="py-3 text-center text-xs text-slate-500">
                {lista.length ? 'Nenhum modelo encontrado.' : 'Sem modelos da marca da loja.'}
              </p>
            ) : (
              modelosFiltrados.map((m) => {
                const marcado = temModelo(m.chave)
                return (
                  <button
                    key={m.chave}
                    type="button"
                    onClick={() => alternarModelo(m)}
                    aria-pressed={marcado}
                    className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                      marcado ? 'border-[#2563EB] bg-blue-50' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <span className="min-w-0 flex-1 pr-2 text-left">
                      <span className="block font-semibold text-slate-800 truncate">{m.nome}</span>
                      {familiaDoModelo(m) ? (
                        <span className="text-[11px] text-slate-500">{familiaDoModelo(m)}</span>
                      ) : null}
                    </span>
                    <span
                      className={`shrink-0 text-[11px] font-semibold ${
                        marcado ? 'text-[#2563EB]' : 'text-slate-400'
                      }`}
                    >
                      {marcado ? <Check className="w-4 h-4" /> : 'Adicionar'}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
