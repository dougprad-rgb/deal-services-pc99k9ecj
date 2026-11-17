import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  EyeOff,
  ImageOff,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatCurrency } from '@/lib/formatters'
import {
  filtrarModelos,
  filtrarVersoes,
  proximo,
  totalDoPacote,
  valorDaParcela,
} from '@/lib/cardapio'
import {
  cardapioService,
  type FotoCandidata,
  type ItemPacote,
  type ModeloCardapio,
  type PacoteCardapio,
} from '@/services/cardapio'
import { dealernetService } from '@/services/dealernet'

type Props = { empresaId: string; podeEditar: boolean }

const msg = (err: unknown) => (err instanceof Error ? err.message : String(err))

/**
 * Cardápio por modelo: modelos da marca da loja (cadastro mais recente no Dealernet primeiro),
 * com foto do Wikimedia Commons e pacotes em níveis montados com kits do Dealernet.
 * O gestor (administrador e gerente) confere a foto, ajusta o nome e monta os pacotes.
 */
export function CardapioModelos({ empresaId, podeEditar }: Props) {
  const [modelos, setModelos] = useState<ModeloCardapio[]>([])
  const [parcelas, setParcelas] = useState(0)
  const [semFoto, setSemFoto] = useState(0)
  const [aviso, setAviso] = useState('')
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [atualizando, setAtualizando] = useState(false)
  const [buscandoFotos, setBuscandoFotos] = useState(false)
  const [busca, setBusca] = useState('')
  const [verOcultos, setVerOcultos] = useState(false)
  const [aberto, setAberto] = useState<ModeloCardapio | null>(null)
  // Por padrão, só os modelos com versão cadastrada nos últimos 2 anos.
  const [todos, setTodos] = useState(false)
  const [antigos, setAntigos] = useState(0)
  const [corte, setCorte] = useState(0)

  const carregar = useCallback(
    async (atualizar = false) => {
      if (!empresaId) return
      if (atualizar) setAtualizando(true)
      else setCarregando(true)
      setErro('')
      try {
        const r = await cardapioService.modelos(empresaId, atualizar, todos)
        setModelos(r.modelos)
        setAntigos(r.antigos || 0)
        setCorte(r.corte || 0)
        setParcelas(r.parcelas_sem_juros || 0)
        setSemFoto(r.sem_foto || 0)
        setAviso(r.aviso || '')
      } catch (err) {
        setErro(msg(err))
      } finally {
        setCarregando(false)
        setAtualizando(false)
      }
    },
    [empresaId, todos],
  )

  useEffect(() => {
    void carregar()
  }, [carregar])

  const buscarFotos = async () => {
    setBuscandoFotos(true)
    try {
      let restantes = 1
      let feitas = 0
      // Parte por vez (cada chamada ~20 s), até acabar.
      while (restantes > 0) {
        const r = await cardapioService.buscarFotos(empresaId)
        feitas += r.feitas
        restantes = r.restantes
        if (!r.feitas) break
      }
      toast.success(`Fotos procuradas em ${feitas} modelo(s). Confira as automáticas.`)
      await carregar()
    } catch (err) {
      toast.error(msg(err))
    } finally {
      setBuscandoFotos(false)
    }
  }

  const visiveis = useMemo(
    () => filtrarModelos(modelos, busca).filter((m) => verOcultos || !m.oculto),
    [modelos, busca, verOcultos],
  )
  const trocar = (m: ModeloCardapio) => {
    setModelos((l) => l.map((x) => (x.chave === m.chave ? { ...x, ...m } : x)))
    setAberto((a) => (a && a.chave === m.chave ? { ...a, ...m } : a))
  }

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-b-2xl border border-t-0 border-[#E3E8EF] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-3" aria-hidden />
          <Input
            placeholder="Buscar modelo, versão ou código da montadora..."
            aria-label="Buscar modelo, versão ou código da montadora"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="pl-9 text-sm border-slate-200 rounded-xl"
          />
        </div>
        {podeEditar ? (
          <div className="flex flex-wrap items-center gap-2 justify-end">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={verOcultos}
                onChange={(e) => setVerOcultos(e.target.checked)}
              />
              Mostrar ocultos
            </label>
            <Button
              variant="outline"
              onClick={() => void buscarFotos()}
              disabled={buscandoFotos || !semFoto}
              className="rounded-xl"
            >
              {buscandoFotos ? (
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
              ) : (
                <ImageOff className="w-4 h-4 mr-1.5" />
              )}
              Buscar fotos{semFoto ? ` (${semFoto} sem foto)` : ''}
            </Button>
            <Button
              variant="outline"
              onClick={() => void carregar(true)}
              disabled={atualizando}
              className="rounded-xl"
            >
              <RefreshCw className={`w-4 h-4 mr-1.5 ${atualizando ? 'animate-spin' : ''}`} />
              Atualizar do Dealernet
            </Button>
          </div>
        ) : null}
      </div>

      {aviso ? (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
          {aviso}
        </p>
      ) : null}
      {erro ? (
        <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl p-3">
          {erro}
        </p>
      ) : null}
      {carregando ? (
        <p className="p-8 text-center text-sm text-slate-600">
          Carregando os modelos do Dealernet. Na primeira vez pode levar até meio minuto.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-slate-600">
              {visiveis.length} modelo(s){corte ? ' dos últimos 2 anos' : ''} · cadastrados mais
              recentemente no Dealernet primeiro
            </p>
            {antigos || todos ? (
              <Button variant="link" className="px-0 h-auto" onClick={() => setTodos((t) => !t)}>
                {todos
                  ? 'Mostrar só os dos últimos 2 anos'
                  : `Mostrar também os antigos (${antigos})`}
              </Button>
            ) : null}
          </div>
          <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {visiveis.map((m) => (
              <li key={m.chave}>
                <button
                  type="button"
                  onClick={() => setAberto(m)}
                  className={`w-full text-left bg-white rounded-2xl border border-[#E3E8EF] shadow-sm overflow-hidden hover:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB] ${
                    m.oculto ? 'opacity-60' : ''
                  }`}
                >
                  <FotoDoModelo modelo={m} className="h-28" />
                  <div className="p-3 space-y-1">
                    <p className="font-bold text-sm text-[#1B2430] leading-tight">{m.nome}</p>
                    <p className="text-xs text-slate-600">
                      {m.versoes.length} versão(ões)
                      {m.pacotes ? ` · ${m.pacotes} pacote(s)` : ''}
                    </p>
                    {podeEditar && m.foto_situacao === 'automatica' ? (
                      <p className="text-xs font-semibold text-amber-800">
                        Foto automática: confira
                      </p>
                    ) : null}
                    {m.oculto ? (
                      <p className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                        <EyeOff className="w-3 h-3" aria-hidden /> Oculto no cardápio
                      </p>
                    ) : null}
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {!visiveis.length && !erro ? (
            <p className="p-8 text-center text-sm text-slate-600">Nenhum modelo encontrado.</p>
          ) : null}
        </>
      )}

      {aberto ? (
        <DetalheModelo
          modelo={aberto}
          empresaId={empresaId}
          podeEditar={podeEditar}
          parcelas={parcelas}
          buscaInicial={busca}
          onFechar={() => setAberto(null)}
          onModelo={trocar}
          onPacotes={(qtd) => trocar({ ...aberto, pacotes: qtd })}
        />
      ) : null}
    </div>
  )
}

function FotoDoModelo({ modelo, className }: { modelo: ModeloCardapio; className: string }) {
  const [falhou, setFalhou] = useState(false)
  if (!modelo.foto || falhou) {
    const inicial = modelo.nome.replace(/^\S+\s+/, '').charAt(0) || '?'
    return (
      <div
        className={`${className} w-full bg-slate-200 flex items-center justify-center text-4xl font-extrabold text-slate-600`}
        aria-label="Modelo sem foto"
        role="img"
      >
        {inicial}
      </div>
    )
  }
  return (
    <img
      src={modelo.foto.url}
      alt={`Foto do ${modelo.nome}`}
      loading="lazy"
      onError={() => setFalhou(true)}
      className={`${className} w-full object-cover bg-slate-200`}
    />
  )
}

function DetalheModelo(p: {
  modelo: ModeloCardapio
  empresaId: string
  podeEditar: boolean
  parcelas: number
  buscaInicial: string
  onFechar: () => void
  onModelo: (m: ModeloCardapio) => void
  onPacotes: (qtd: number) => void
}) {
  const { modelo, empresaId } = p
  const [pacotes, setPacotes] = useState<PacoteCardapio[]>([])
  const [precos, setPrecos] = useState<Record<string, number>>({})
  const [indice, setIndice] = useState(0)
  const [carregando, setCarregando] = useState(true)
  const [editando, setEditando] = useState<PacoteCardapio | 'novo' | null>(null)
  const [escolhendoFoto, setEscolhendoFoto] = useState(false)
  const [nome, setNome] = useState(modelo.nome)
  const [termo, setTermo] = useState(modelo.busca)
  const [buscaVersao, setBuscaVersao] = useState(
    filtrarVersoes(modelo.versoes, p.buscaInicial).length < modelo.versoes.length
      ? p.buscaInicial
      : '',
  )

  const carregarPacotes = useCallback(async () => {
    setCarregando(true)
    try {
      const lista = await cardapioService.pacotes(empresaId, modelo.chave)
      setPacotes(lista)
      setIndice((i) => Math.min(i, Math.max(0, lista.length - 1)))
      // Preço atual dos kits no Dealernet, no Tipo de O.S. de cada pacote.
      const porTipo = new Map<number, number[]>()
      lista.forEach((x) =>
        porTipo.set(x.tipo_os, [
          ...(porTipo.get(x.tipo_os) || []),
          ...x.itens.map((i) => i.codigo),
        ]),
      )
      const atuais: Record<string, number> = {}
      for (const [tipo, codigos] of porTipo) {
        if (!tipo) continue
        const r = await dealernetService.precosDeKits(
          {
            empresa_id: empresaId,
            tipo_os: tipo,
            cliente_codigo: 0,
            veiculo_codigo: 0,
            modelo_codigo: 0,
          },
          [...new Set(codigos)],
        )
        if (r.success) Object.assign(atuais, r.precos)
      }
      setPrecos(atuais)
    } catch (err) {
      toast.error(msg(err))
    } finally {
      setCarregando(false)
    }
  }, [empresaId, modelo.chave])

  useEffect(() => {
    void carregarPacotes()
  }, [carregarPacotes])

  const salvarModelo = async (dados: { nome?: string; busca?: string; oculto?: boolean }) => {
    try {
      p.onModelo(await cardapioService.salvarModelo(empresaId, modelo.chave, dados))
      toast.success('Modelo salvo.')
    } catch (err) {
      toast.error(msg(err))
    }
  }

  const excluir = async (pac: PacoteCardapio) => {
    if (!window.confirm(`Excluir o pacote "${pac.nome}"?`)) return
    try {
      await cardapioService.excluirPacote(empresaId, pac.id)
      const resto = pacotes.filter((x) => x.id !== pac.id)
      setPacotes(resto)
      setIndice(0)
      p.onPacotes(resto.length)
      toast.success('Pacote excluído.')
    } catch (err) {
      toast.error(msg(err))
    }
  }

  const pacote = pacotes[indice]
  const conta = pacote ? totalDoPacote(pacote.itens, precos) : null
  const parcela = conta ? valorDaParcela(conta.total, p.parcelas) : null
  const versoes = filtrarVersoes(modelo.versoes, buscaVersao)

  return (
    <Dialog open onOpenChange={(v) => !v && p.onFechar()}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto p-0">
        <FotoDoModelo modelo={modelo} className="h-56 sm:h-72" />
        <div className="p-5 space-y-5">
          <DialogHeader>
            <DialogTitle className="text-2xl">{modelo.nome}</DialogTitle>
            <DialogDescription>
              {modelo.foto ? (
                <a
                  href={modelo.foto.pagina}
                  target="_blank"
                  rel="noreferrer"
                  className="underline text-slate-700"
                >
                  Foto: {modelo.foto.autor || 'autor no Wikimedia Commons'} · {modelo.foto.licenca}{' '}
                  · Wikimedia Commons
                </a>
              ) : (
                'Sem foto.'
              )}
            </DialogDescription>
          </DialogHeader>

          {p.podeEditar ? (
            <section className="space-y-3 rounded-2xl border border-slate-200 p-4">
              <h3 className="font-bold text-[#1B2430]">Modelo e foto</h3>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setEscolhendoFoto(true)}>
                  {modelo.foto ? 'Trocar foto' : 'Escolher foto'}
                </Button>
                {modelo.foto ? (
                  <Button
                    variant="outline"
                    onClick={async () => {
                      try {
                        p.onModelo(await cardapioService.definirFoto(empresaId, modelo.chave, null))
                      } catch (err) {
                        toast.error(msg(err))
                      }
                    }}
                  >
                    Ficar sem foto
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  onClick={() => void salvarModelo({ oculto: !modelo.oculto })}
                >
                  {modelo.oculto ? 'Mostrar no cardápio' : 'Ocultar do cardápio'}
                </Button>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="cardapio-nome">Nome no cardápio</Label>
                  <Input
                    id="cardapio-nome"
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cardapio-busca">Termo para buscar a foto</Label>
                  <Input
                    id="cardapio-busca"
                    value={termo}
                    onChange={(e) => setTermo(e.target.value)}
                  />
                </div>
              </div>
              <Button
                onClick={() => void salvarModelo({ nome, busca: termo })}
                disabled={!nome.trim() || (nome === modelo.nome && termo === modelo.busca)}
              >
                Salvar nome e termo
              </Button>
            </section>
          ) : null}

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-[#1B2430]">Pacotes</h3>
              {p.podeEditar ? (
                <Button onClick={() => setEditando('novo')}>
                  <Plus className="w-4 h-4 mr-1.5" /> Novo pacote
                </Button>
              ) : null}
            </div>
            {carregando ? (
              <p className="text-sm text-slate-600">Carregando pacotes e preços…</p>
            ) : null}
            {!carregando && !pacotes.length ? (
              <p className="text-sm text-slate-600">
                Nenhum pacote para este modelo.
                {p.podeEditar
                  ? ' Monte níveis como Essencial, Recomendado e Completo com os kits do Dealernet.'
                  : ' O gestor cadastra os pacotes.'}
              </p>
            ) : null}
            {pacote && conta ? (
              <div className="rounded-2xl border-2 border-[#2563EB] p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Pacote anterior"
                    disabled={pacotes.length < 2}
                    onClick={() => setIndice((i) => proximo(i, pacotes.length, -1))}
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </Button>
                  <div className="flex-1 text-center">
                    <p className="text-xl font-extrabold text-[#2563EB]">{pacote.nome}</p>
                    <p className="text-xs text-slate-600">
                      {indice + 1} de {pacotes.length}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Próximo pacote"
                    disabled={pacotes.length < 2}
                    onClick={() => setIndice((i) => proximo(i, pacotes.length, 1))}
                  >
                    <ChevronRight className="w-5 h-5" />
                  </Button>
                </div>
                {pacote.descricao ? (
                  <p className="text-sm text-slate-700">{pacote.descricao}</p>
                ) : null}
                <ul className="divide-y divide-slate-200">
                  {pacote.itens.map((i) => {
                    const atual = precos[String(i.codigo)]
                    return (
                      <li key={i.codigo} className="flex justify-between gap-3 py-2 text-sm">
                        <span>{i.descricao}</span>
                        <span className="font-bold whitespace-nowrap">
                          {formatCurrency(typeof atual === 'number' && atual > 0 ? atual : i.valor)}
                        </span>
                      </li>
                    )
                  })}
                </ul>
                <div className="rounded-xl bg-blue-50 p-3 text-center">
                  {parcela ? (
                    <>
                      <p className="text-2xl font-extrabold text-[#1B2430]">
                        {p.parcelas}x de {formatCurrency(parcela)}{' '}
                        <span className="text-base font-semibold text-emerald-700">sem juros</span>
                      </p>
                      <p className="text-sm text-slate-700">
                        ou {formatCurrency(conta.total)} à vista
                      </p>
                    </>
                  ) : (
                    <p className="text-2xl font-extrabold text-[#1B2430]">
                      {formatCurrency(conta.total)}
                    </p>
                  )}
                </div>
                {conta.desatualizados ? (
                  <p className="text-xs text-amber-800">
                    {conta.desatualizados} kit(s) sem preço atual do Dealernet: mostrando o preço de
                    quando o pacote foi montado.
                  </p>
                ) : null}
                {p.podeEditar ? (
                  <div className="flex gap-2 justify-end">
                    <Button variant="outline" onClick={() => setEditando(pacote)}>
                      Editar
                    </Button>
                    <Button
                      variant="outline"
                      className="text-red-700"
                      onClick={() => void excluir(pacote)}
                    >
                      <Trash2 className="w-4 h-4 mr-1.5" /> Excluir
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className="space-y-2">
            <h3 className="font-bold text-[#1B2430]">Versões ({modelo.versoes.length})</h3>
            <Input
              placeholder="Buscar versão..."
              aria-label="Buscar versão"
              value={buscaVersao}
              onChange={(e) => setBuscaVersao(e.target.value)}
            />
            <ul className="max-h-60 overflow-y-auto divide-y divide-slate-200 rounded-xl border border-slate-200">
              {versoes.slice(0, 300).map((v) => (
                <li key={v.codigo} className="px-3 py-2 text-sm flex justify-between gap-3">
                  <span>{v.descricao}</span>
                  {v.codigo_montadora ? (
                    <span className="text-slate-600 whitespace-nowrap">{v.codigo_montadora}</span>
                  ) : null}
                </li>
              ))}
              {!versoes.length ? (
                <li className="px-3 py-2 text-sm text-slate-600">Nenhuma versão encontrada.</li>
              ) : null}
            </ul>
          </section>
        </div>

        {escolhendoFoto ? (
          <EscolherFoto
            modelo={modelo}
            empresaId={empresaId}
            onFechar={() => setEscolhendoFoto(false)}
            onEscolhida={(m) => {
              p.onModelo(m)
              setEscolhendoFoto(false)
            }}
          />
        ) : null}
        {editando ? (
          <EditarPacote
            empresaId={empresaId}
            modeloChave={modelo.chave}
            pacote={editando === 'novo' ? null : editando}
            ordemSugerida={pacotes.length + 1}
            onFechar={() => setEditando(null)}
            onSalvo={async () => {
              setEditando(null)
              await carregarPacotes()
              const lista = await cardapioService.pacotes(empresaId, modelo.chave)
              p.onPacotes(lista.length)
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function EscolherFoto(p: {
  modelo: ModeloCardapio
  empresaId: string
  onFechar: () => void
  onEscolhida: (m: ModeloCardapio) => void
}) {
  const [termo, setTermo] = useState(p.modelo.busca || p.modelo.nome)
  const [fotos, setFotos] = useState<FotoCandidata[]>([])
  const [carregando, setCarregando] = useState(false)

  const buscar = useCallback(
    async (t: string) => {
      setCarregando(true)
      try {
        const r = await cardapioService.fotoOpcoes(p.empresaId, p.modelo.chave, t)
        setFotos(r.fotos)
      } catch (err) {
        toast.error(msg(err))
      } finally {
        setCarregando(false)
      }
    },
    [p.empresaId, p.modelo.chave],
  )

  useEffect(() => {
    void buscar(p.modelo.busca || p.modelo.nome)
  }, [buscar, p.modelo.busca, p.modelo.nome])

  return (
    <Dialog open onOpenChange={(v) => !v && p.onFechar()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Foto do {p.modelo.nome}</DialogTitle>
          <DialogDescription>
            Fotos do Wikimedia Commons com licença livre para uso comercial. O crédito do autor
            aparece junto da foto.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void buscar(termo)
          }}
        >
          <Input
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            aria-label="Termo da busca de fotos"
          />
          <Button type="submit" disabled={carregando || !termo.trim()}>
            {carregando ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Buscar'}
          </Button>
        </form>
        {!carregando && !fotos.length ? (
          <p className="text-sm text-slate-600">
            Nenhuma foto encontrada. Tente outro termo, como "Fiat Toro 2022".
          </p>
        ) : null}
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {fotos.map((f) => (
            <li key={f.pagina} className="rounded-xl border border-slate-200 overflow-hidden">
              <img src={f.url} alt={f.titulo} loading="lazy" className="w-full h-40 object-cover" />
              <div className="p-2 space-y-2">
                <p className="text-xs text-slate-700">
                  {f.autor || 'Autor no Commons'} · {f.licenca}
                </p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={async () => {
                      try {
                        p.onEscolhida(
                          await cardapioService.definirFoto(p.empresaId, p.modelo.chave, f),
                        )
                        toast.success('Foto definida.')
                      } catch (err) {
                        toast.error(msg(err))
                      }
                    }}
                  >
                    Usar esta foto
                  </Button>
                  <a
                    href={f.pagina}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs underline text-slate-700 self-center"
                  >
                    Ver no Commons
                  </a>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

const NIVEIS = ['Essencial', 'Recomendado', 'Completo']

function EditarPacote(p: {
  empresaId: string
  modeloChave: string
  pacote: PacoteCardapio | null
  ordemSugerida: number
  onFechar: () => void
  onSalvo: () => void | Promise<void>
}) {
  const [nome, setNome] = useState(p.pacote?.nome || NIVEIS[p.ordemSugerida - 1] || '')
  const [descricao, setDescricao] = useState(p.pacote?.descricao || '')
  const [ordem, setOrdem] = useState(p.pacote?.ordem ?? p.ordemSugerida)
  const [tipoOs, setTipoOs] = useState(p.pacote?.tipo_os || 0)
  const [tipos, setTipos] = useState<{ codigo: number; descricao: string }[]>([])
  const [itens, setItens] = useState<ItemPacote[]>(p.pacote?.itens || [])
  const [termo, setTermo] = useState('')
  const [kits, setKits] = useState<{ codigo: number; descricao: string; valor: number }[]>([])
  const [buscando, setBuscando] = useState(false)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    void dealernetService.tiposOs(p.empresaId).then((r) => {
      if (!r.success) return
      setTipos(r.tipos)
      setTipoOs((t) => t || r.padrao || r.tipos[0]?.codigo || 0)
    })
  }, [p.empresaId])

  const buscarKits = async () => {
    if (!tipoOs) return toast.error('Escolha o Tipo de O.S.')
    setBuscando(true)
    try {
      const r = await dealernetService.kitsDaLoja(
        {
          empresa_id: p.empresaId,
          tipo_os: tipoOs,
          cliente_codigo: 0,
          veiculo_codigo: 0,
          modelo_codigo: 0,
        },
        termo.trim(),
      )
      if (!r.success) throw new Error(r.mensagem || 'O Dealernet não respondeu.')
      setKits(
        r.kits.map((k) => ({
          codigo: k.codigo,
          descricao: k.descricao,
          valor: k.preco_fechado ? k.valor : k.valor_somado || k.valor,
        })),
      )
    } catch (err) {
      toast.error(msg(err))
    } finally {
      setBuscando(false)
    }
  }

  const total = itens.reduce((n, i) => n + i.valor, 0)
  const salvar = async () => {
    setSalvando(true)
    try {
      await cardapioService.salvarPacote(p.empresaId, {
        id: p.pacote?.id,
        modelo_chave: p.modeloChave,
        nome,
        ordem,
        tipo_os: tipoOs,
        descricao,
        itens,
      })
      toast.success('Pacote salvo.')
      await p.onSalvo()
    } catch (err) {
      toast.error(msg(err))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && p.onFechar()}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{p.pacote ? 'Editar pacote' : 'Novo pacote'}</DialogTitle>
          <DialogDescription>
            Monte o pacote com kits do Dealernet. O preço mostrado ao cliente é sempre o atual do
            Dealernet.
          </DialogDescription>
        </DialogHeader>
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="pacote-nome">Nome</Label>
            <Input
              id="pacote-nome"
              value={nome}
              maxLength={40}
              onChange={(e) => setNome(e.target.value)}
            />
            <div className="flex gap-1 flex-wrap">
              {NIVEIS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setNome(n)}
                  className="px-2 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="pacote-ordem">Ordem</Label>
            <Input
              id="pacote-ordem"
              type="number"
              min={0}
              value={ordem}
              onChange={(e) => setOrdem(parseInt(e.target.value, 10) || 0)}
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="pacote-tipo">Tipo de O.S. (preço dos kits)</Label>
          <select
            id="pacote-tipo"
            value={tipoOs}
            onChange={(e) => setTipoOs(parseInt(e.target.value, 10) || 0)}
            className="w-full h-10 rounded-md border border-slate-200 px-3 text-sm bg-white"
          >
            {!tipos.length ? <option value={tipoOs}>Carregando…</option> : null}
            {tipos.map((t) => (
              <option key={t.codigo} value={t.codigo}>
                {t.descricao}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="pacote-descricao">Descrição para o cliente (opcional)</Label>
          <Textarea
            id="pacote-descricao"
            value={descricao}
            maxLength={300}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </div>

        <section className="space-y-2">
          <h3 className="font-bold text-[#1B2430]">Kits do pacote ({itens.length})</h3>
          {!itens.length ? <p className="text-sm text-slate-600">Nenhum kit ainda.</p> : null}
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
            {itens.map((i) => (
              <li key={i.codigo} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="flex-1">{i.descricao}</span>
                <span className="font-bold">{formatCurrency(i.valor)}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-red-700"
                  onClick={() => setItens((l) => l.filter((x) => x.codigo !== i.codigo))}
                >
                  Tirar
                </Button>
              </li>
            ))}
          </ul>
          <p className="text-right font-bold">Total: {formatCurrency(total)}</p>
        </section>

        <section className="space-y-2">
          <h3 className="font-bold text-[#1B2430]">Adicionar kit do Dealernet</h3>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void buscarKits()
            }}
          >
            <Input
              placeholder="Descrição do kit (ao menos 4 letras) ou vazio para a lista"
              aria-label="Buscar kit do Dealernet"
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
            />
            <Button
              type="submit"
              disabled={buscando || (!!termo.trim() && termo.trim().length < 4)}
            >
              {buscando ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Buscar'}
            </Button>
          </form>
          {buscando ? (
            <p className="text-sm text-slate-600">
              Consultando o Dealernet (a lista completa pode levar alguns segundos)…
            </p>
          ) : null}
          <ul className="max-h-64 overflow-y-auto divide-y divide-slate-200 rounded-xl border border-slate-200">
            {kits.map((k) => {
              const ja = itens.some((i) => i.codigo === k.codigo)
              return (
                <li key={k.codigo} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="flex-1">{k.descricao}</span>
                  <span className="font-bold">{formatCurrency(k.valor)}</span>
                  <Button
                    size="sm"
                    variant={ja ? 'outline' : 'default'}
                    disabled={ja || itens.length >= 30}
                    onClick={() =>
                      setItens((l) => [
                        ...l,
                        {
                          tipo: 'kit',
                          codigo: k.codigo,
                          descricao: k.descricao,
                          valor: k.valor,
                        },
                      ])
                    }
                  >
                    {ja ? 'Incluído' : 'Incluir'}
                  </Button>
                </li>
              )
            })}
          </ul>
        </section>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={p.onFechar}>
            Cancelar
          </Button>
          <Button
            onClick={() => void salvar()}
            disabled={salvando || !nome.trim() || !itens.length}
          >
            {salvando ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
            Salvar pacote
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
