/**
 * Cadastro › Cardápios — vários modelos da loja com os mesmos pacotes (ex.: Pacote 1, 2, 3 e
 * Checkup). Em cada cardápio: preços ($), versões atendidas de cada modelo, kits de cada
 * pacote, editar e excluir. O Catálogo mostra os pacotes do cardápio para esses modelos; os
 * pacotes por modelo continuam valendo para os modelos fora de qualquer cardápio.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  DollarSign,
  Factory,
  Layers,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useConfirmacao } from '@/components/Confirmacao'
import { EditarPacote, type DadosPacote } from '@/components/catalogo/CardapioModelos'
import { formatCurrency } from '@/lib/formatters'
import { filtrarModelos, planoDeRevisoes } from '@/lib/cardapio'
import { KitsDoDealernet } from '@/components/catalogo/KitsDoDealernet'
import {
  cardapioService,
  type Cardapio,
  type ItemPacote,
  type ModeloParaCardapio,
  type PacoteDoCardapio,
  type RevisaoCardapio,
} from '@/services/cardapio'

const msg = (err: unknown) => (err instanceof Error ? err.message : String(err))
const PACOTES_PADRAO = ['Pacote 1', 'Pacote 2', 'Pacote 3', 'Checkup']
/** Níveis do balcão: do mais completo ao só da montadora (vale para qualquer marca). */
const NIVEIS_BALCAO = ['Recomendado', 'Intermediário', 'Básico', 'Fábrica']
const SERVICOS_PADRAO = ['Manutenção', 'Funilaria', 'Diagnóstico', 'Garantia']
const TODOS = '*'
const novoPacote = (nome: string, ordem: number): PacoteDoCardapio => ({
  nome,
  ordem,
  tipo_os: 0,
  descricao: '',
  itens: [],
  preco: 0,
})
const ordenados = (l: PacoteDoCardapio[]) => [...l].sort((a, b) => a.ordem - b.ordem)

/** "1.234,56" ou "1234.56" → número (vazio = 0). */
const lerValor = (t: string) => {
  const limpo = t.trim()
  if (!limpo) return 0
  const n = Number(limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo)
  return n > 0 ? Math.round(n * 100) / 100 : 0
}
const mostrarValor = (n?: number) => (n ? n.toFixed(2).replace('.', ',') : '')

type Janela =
  | { tipo: 'editar'; cardapio: Cardapio | null }
  | { tipo: 'precos' | 'versoes' | 'itens' | 'revisoes' | 'montadora'; cardapio: Cardapio }

export default function CardapiosPage() {
  const { empresaAtiva, pode } = useAuth()
  const empresaId = empresaAtiva?.id || ''
  const podeEditar = pode('cadastros')
  const [cardapios, setCardapios] = useState<Cardapio[]>([])
  const [modelos, setModelos] = useState<ModeloParaCardapio[]>([])
  const [marca, setMarca] = useState('')
  const [loja, setLoja] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [janela, setJanela] = useState<Janela | null>(null)
  const [confirmar, dialogo] = useConfirmacao()

  const carregar = useCallback(async () => {
    if (!empresaId) return
    setCarregando(true)
    setErro('')
    try {
      const r = await cardapioService.cardapios(empresaId)
      setCardapios(r.cardapios)
      setModelos(r.modelos)
      setMarca(r.marca)
      setLoja(r.loja)
    } catch (err) {
      setErro(msg(err))
    } finally {
      setCarregando(false)
    }
  }, [empresaId])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const nomeDo = useMemo(() => {
    const m = new Map(modelos.map((x) => [x.chave, x.nome]))
    return (chave: string) => m.get(chave) || chave
  }, [modelos])

  /** Grava e atualiza a lista; devolve o cardápio salvo. */
  const salvar = async (dados: Partial<Cardapio> & { id?: string }) => {
    const salvo = await cardapioService.salvarCardapio(empresaId, dados)
    setCardapios((l) => {
      const resto = l.filter((c) => c.id !== salvo.id)
      return [...resto, salvo].sort((a, b) => a.nome.localeCompare(b.nome))
    })
    return salvo
  }

  const excluir = async (c: Cardapio) => {
    const ok = await confirmar({
      titulo: 'Excluir o cardápio?',
      texto: `O cardápio "${c.nome}" e os pacotes dele serão apagados. Os modelos voltam a usar os pacotes cadastrados em cada modelo no Catálogo.`,
      resumo: [`${c.modelos.length} modelo(s)`, `${c.pacotes.length} pacote(s)`],
      confirmar: 'Excluir',
    })
    if (!ok) return
    try {
      await cardapioService.excluirCardapio(empresaId, c.id)
      setCardapios((l) => l.filter((x) => x.id !== c.id))
      toast.success('Cardápio excluído.')
    } catch (err) {
      toast.error(msg(err))
    }
  }

  const acoes = (c: Cardapio) => [
    {
      rotulo: 'Preços',
      icone: DollarSign,
      cor: 'bg-amber-500 hover:bg-amber-600',
      onClick: () => setJanela({ tipo: 'precos', cardapio: c }),
    },
    {
      rotulo: 'Versões dos modelos',
      icone: Layers,
      cor: 'bg-sky-600 hover:bg-sky-700',
      onClick: () => setJanela({ tipo: 'versoes', cardapio: c }),
    },
    {
      rotulo: 'Itens dos pacotes',
      icone: ListChecks,
      cor: 'bg-[#2563EB] hover:bg-[#1d4ed8]',
      onClick: () => setJanela({ tipo: 'itens', cardapio: c }),
    },
    {
      rotulo: 'Revisões',
      icone: CalendarClock,
      cor: 'bg-violet-600 hover:bg-violet-700',
      onClick: () => setJanela({ tipo: 'revisoes', cardapio: c }),
    },
    {
      rotulo: 'Itens da montadora',
      icone: Factory,
      cor: 'bg-[#0A2E5C] hover:bg-[#123d75]',
      onClick: () => setJanela({ tipo: 'montadora', cardapio: c }),
    },
    {
      rotulo: 'Editar',
      icone: Pencil,
      cor: 'bg-emerald-600 hover:bg-emerald-700',
      onClick: () => setJanela({ tipo: 'editar', cardapio: c }),
    },
    {
      rotulo: 'Excluir',
      icone: X,
      cor: 'bg-red-600 hover:bg-red-700',
      onClick: () => void excluir(c),
    },
  ]

  const Acoes = ({ c }: { c: Cardapio }) =>
    podeEditar ? (
      <div className="flex flex-wrap gap-1.5">
        {acoes(c).map((a) => (
          <button
            key={a.rotulo}
            type="button"
            title={a.rotulo}
            aria-label={`${a.rotulo} — ${c.nome}`}
            onClick={a.onClick}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-lg text-white shadow-sm ${a.cor}`}
          >
            <a.icone className="h-5 w-5" />
          </button>
        ))}
      </div>
    ) : null

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Cardápios</h1>
          <p className="text-base text-slate-700 mt-1">
            Junte modelos que têm os mesmos pacotes de serviço. O Catálogo mostra esses pacotes, com
            os preços daqui, para os modelos do cardápio.
          </p>
        </div>
        {podeEditar ? (
          <Button
            onClick={() => setJanela({ tipo: 'editar', cardapio: null })}
            className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white gap-2"
          >
            <Plus className="w-4 h-4" />
            Novo cardápio
          </Button>
        ) : null}
      </div>

      {podeEditar ? (
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700">
          {acoes({} as Cardapio).map((a) => (
            <span key={a.rotulo} className="inline-flex items-center gap-1.5">
              <span
                className={`inline-flex h-6 w-6 items-center justify-center rounded text-white ${a.cor}`}
              >
                <a.icone className="h-3.5 w-3.5" />
              </span>
              {a.rotulo}
            </span>
          ))}
        </div>
      ) : null}

      {carregando ? (
        <p className="text-sm text-slate-600">Carregando cardápios…</p>
      ) : erro ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-red-800">
          {erro}{' '}
          <Button variant="outline" size="sm" onClick={() => void carregar()}>
            Tentar de novo
          </Button>
        </div>
      ) : !cardapios.length ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <p className="text-base text-slate-700">Nenhum cardápio cadastrado.</p>
          {!modelos.length ? (
            <p className="text-sm text-slate-600">
              Abra o Catálogo uma vez para carregar os modelos da marca da loja do Dealernet.
            </p>
          ) : null}
        </div>
      ) : (
        <>
          {/* Computador: tabela como no cadastro antigo. */}
          <div className="hidden lg:block overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-4 py-3">Marca</th>
                  <th className="px-4 py-3">Loja</th>
                  <th className="px-4 py-3">Cardápio e modelos</th>
                  <th className="px-4 py-3">Pacotes</th>
                  <th className="px-4 py-3">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 align-top">
                {cardapios.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-4 font-semibold">{marca || '—'}</td>
                    <td className="px-4 py-4">{loja}</td>
                    <td className="px-4 py-4">
                      <p className="font-bold text-slate-900">
                        {c.nome}
                        {!c.ativo ? (
                          <span className="ml-2 text-xs font-semibold text-amber-800">inativo</span>
                        ) : null}
                      </p>
                      <ul className="mt-2 space-y-1">
                        {c.modelos.map((m) => (
                          <li key={m.chave} className="rounded-md bg-slate-100 px-3 py-1.5">
                            {nomeDo(m.chave)}
                            {m.versoes.length ? (
                              <span className="ml-1 text-xs text-slate-600">
                                ({m.versoes.length} versão(ões))
                              </span>
                            ) : null}
                          </li>
                        ))}
                        {!c.modelos.length ? (
                          <li className="text-slate-600">Nenhum modelo.</li>
                        ) : null}
                      </ul>
                    </td>
                    <td className="px-4 py-4">
                      <ul className="space-y-1">
                        {ordenados(c.pacotes).map((p) => (
                          <li
                            key={p.chave}
                            className="flex justify-between gap-3 rounded-md bg-slate-100 px-3 py-1.5"
                          >
                            <span>{p.nome}</span>
                            <span className="text-slate-600 whitespace-nowrap">
                              {p.itens.length} kit(s)
                              {p.preco ? ` · ${formatCurrency(p.preco)}` : ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-xs text-slate-600">
                        {c.revisoes?.length
                          ? `${c.revisoes.length} revisão(ões) ou serviço(s)`
                          : 'Sem revisões (um pacote por vez)'}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      <Acoes c={c} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Celular e tablet: um cartão por cardápio. */}
          <div className="grid grid-cols-1 gap-3 lg:hidden">
            {cardapios.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
              >
                <div>
                  <p className="text-lg font-bold text-slate-900">
                    {c.nome}
                    {!c.ativo ? (
                      <span className="ml-2 text-xs font-semibold text-amber-800">inativo</span>
                    ) : null}
                  </p>
                  <p className="text-sm text-slate-600">
                    {marca || '—'} · {loja}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Modelos
                  </p>
                  <p className="text-sm text-slate-900">
                    {c.modelos.map((m) => nomeDo(m.chave)).join(', ') || 'Nenhum modelo.'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Pacotes
                  </p>
                  <p className="text-sm text-slate-900">
                    {ordenados(c.pacotes)
                      .map((p) => p.nome)
                      .join(', ')}
                  </p>
                  <p className="text-xs text-slate-600">
                    {c.revisoes?.length
                      ? `${c.revisoes.length} revisão(ões) ou serviço(s)`
                      : 'Sem revisões'}
                  </p>
                </div>
                <Acoes c={c} />
              </div>
            ))}
          </div>
        </>
      )}

      {janela?.tipo === 'editar' ? (
        <EditarCardapio
          cardapio={janela.cardapio}
          modelos={modelos}
          ocupados={Object.fromEntries(
            cardapios
              .filter((c) => c.id !== janela.cardapio?.id)
              .flatMap((c) => c.modelos.map((m) => [m.chave, c.nome])),
          )}
          onFechar={() => setJanela(null)}
          onSalvar={async (dados) => {
            await salvar({ id: janela.cardapio?.id, ...dados })
            toast.success('Cardápio salvo.')
            setJanela(null)
          }}
        />
      ) : null}
      {janela?.tipo === 'precos' ? (
        <Precos
          cardapio={janela.cardapio}
          nomeDo={nomeDo}
          onFechar={() => setJanela(null)}
          onSalvar={async (pacotes, precos) => {
            await salvar({ id: janela.cardapio.id, pacotes, precos })
            toast.success('Preços salvos.')
            setJanela(null)
          }}
        />
      ) : null}
      {janela?.tipo === 'versoes' ? (
        <Versoes
          cardapio={janela.cardapio}
          modelos={modelos}
          onFechar={() => setJanela(null)}
          onSalvar={async (lista) => {
            await salvar({ id: janela.cardapio.id, modelos: lista })
            toast.success('Versões salvas.')
            setJanela(null)
          }}
        />
      ) : null}
      {janela?.tipo === 'itens' ? (
        <ItensDosPacotes
          empresaId={empresaId}
          cardapio={janela.cardapio}
          onFechar={() => setJanela(null)}
          onSalvar={async (pacotes) => {
            const salvo = await salvar({ id: janela.cardapio.id, pacotes })
            setJanela({ tipo: 'itens', cardapio: salvo })
          }}
        />
      ) : null}
      {janela?.tipo === 'revisoes' ? (
        <Revisoes
          cardapio={janela.cardapio}
          onFechar={() => setJanela(null)}
          onSalvar={async (revisoes) => {
            await salvar({ id: janela.cardapio.id, revisoes })
            toast.success('Revisões salvas.')
            setJanela(null)
          }}
        />
      ) : null}
      {janela?.tipo === 'montadora' ? (
        <ItensDaMontadora
          empresaId={empresaId}
          cardapio={janela.cardapio}
          nomeDo={nomeDo}
          onFechar={() => setJanela(null)}
          onSalvar={async (fabrica) => {
            const salvo = await salvar({ id: janela.cardapio.id, fabrica })
            setJanela({ tipo: 'montadora', cardapio: salvo })
          }}
        />
      ) : null}
      {dialogo}
    </div>
  )
}

/** Nome, ativo, modelos e nomes dos pacotes. */
function EditarCardapio(p: {
  cardapio: Cardapio | null
  modelos: ModeloParaCardapio[]
  ocupados: Record<string, string>
  onFechar: () => void
  onSalvar: (d: Pick<Cardapio, 'nome' | 'ativo' | 'modelos' | 'pacotes'>) => Promise<void>
}) {
  const [nome, setNome] = useState(p.cardapio?.nome || '')
  const [ativo, setAtivo] = useState(p.cardapio?.ativo ?? true)
  const [escolhidos, setEscolhidos] = useState<Cardapio['modelos']>(p.cardapio?.modelos || [])
  const [pacotes, setPacotes] = useState<PacoteDoCardapio[]>(
    p.cardapio ? ordenados(p.cardapio.pacotes) : PACOTES_PADRAO.map((n, i) => novoPacote(n, i + 1)),
  )
  const [busca, setBusca] = useState('')
  const [salvando, setSalvando] = useState(false)
  const lista = filtrarModelos(p.modelos, busca)
  const marcado = (chave: string) => escolhidos.some((m) => m.chave === chave)

  const alternar = (chave: string) =>
    setEscolhidos((l) =>
      marcado(chave) ? l.filter((m) => m.chave !== chave) : [...l, { chave, versoes: [] }],
    )

  const salvar = async () => {
    setSalvando(true)
    try {
      await p.onSalvar({
        nome,
        ativo,
        modelos: escolhidos,
        pacotes: pacotes.map((x, i) => ({ ...x, ordem: i + 1 })),
      })
    } catch (err) {
      toast.error(msg(err))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && p.onFechar()}>
      <DialogContent className="bg-white max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{p.cardapio ? 'Editar cardápio' : 'Novo cardápio'}</DialogTitle>
          <DialogDescription>
            Escolha os modelos que usam os mesmos pacotes e dê nome aos pacotes. Os kits e os preços
            ficam nos botões da lista.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
          <div className="space-y-1.5">
            <Label htmlFor="cardapio-nome">Nome do cardápio</Label>
            <Input
              id="cardapio-nome"
              value={nome}
              maxLength={80}
              placeholder="Ex.: Linha leve"
              onChange={(e) => setNome(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 h-11 text-sm font-semibold text-slate-800">
            <Switch checked={ativo} onCheckedChange={setAtivo} aria-label="Cardápio ativo" />
            Ativo
          </label>
        </div>

        <section className="space-y-2">
          <h3 className="font-bold text-slate-900">Pacotes ({pacotes.length})</h3>
          <ul className="space-y-2">
            {pacotes.map((x, i) => (
              <li key={x.chave || `novo-${i}`} className="flex items-center gap-2">
                <span className="w-6 text-right text-sm text-slate-600">{i + 1}.</span>
                <Input
                  aria-label={`Nome do pacote ${i + 1}`}
                  value={x.nome}
                  maxLength={40}
                  onChange={(e) =>
                    setPacotes((l) =>
                      l.map((y, j) => (j === i ? { ...y, nome: e.target.value } : y)),
                    )
                  }
                />
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`Tirar o pacote ${x.nome || i + 1}`}
                  onClick={() => setPacotes((l) => l.filter((_, j) => j !== i))}
                >
                  <Trash2 className="w-4 h-4 text-red-700" />
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={pacotes.length >= 10}
              onClick={() =>
                setPacotes((l) => [...l, novoPacote(`Pacote ${l.length + 1}`, l.length + 1)])
              }
            >
              <Plus className="w-4 h-4 mr-1.5" /> Incluir pacote
            </Button>
            {!pacotes.some((x) => x.itens.length) ? (
              <Button
                variant="outline"
                onClick={() => setPacotes(NIVEIS_BALCAO.map((n, i) => novoPacote(n, i + 1)))}
              >
                Usar níveis {NIVEIS_BALCAO.join(', ')}
              </Button>
            ) : null}
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="font-bold text-slate-900">Modelos ({escolhidos.length} escolhidos)</h3>
          <Input
            placeholder="Buscar modelo…"
            aria-label="Buscar modelo"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <ul className="max-h-72 overflow-y-auto divide-y divide-slate-200 rounded-xl border border-slate-200">
            {lista.map((m) => {
              const outro = p.ocupados[m.chave]
              return (
                <li key={m.chave}>
                  <label
                    className={`flex items-center gap-3 px-3 py-2.5 text-sm ${
                      outro ? 'opacity-60' : 'cursor-pointer hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={marcado(m.chave)}
                      disabled={!!outro}
                      onChange={() => alternar(m.chave)}
                    />
                    <span className="flex-1 font-medium">{m.nome}</span>
                    <span className="text-xs text-slate-600">
                      {outro ? `no cardápio ${outro}` : `${m.versoes.length} versão(ões)`}
                    </span>
                  </label>
                </li>
              )
            })}
            {!lista.length ? (
              <li className="px-3 py-2 text-sm text-slate-600">Nenhum modelo encontrado.</li>
            ) : null}
          </ul>
        </section>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={p.onFechar}>
            Cancelar
          </Button>
          <Button
            onClick={() => void salvar()}
            disabled={salvando || !nome.trim() || pacotes.some((x) => !x.nome.trim())}
          >
            {salvando ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
            Salvar cardápio
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Preço de cada pacote e, se for diferente, por modelo. */
function Precos(p: {
  cardapio: Cardapio
  nomeDo: (chave: string) => string
  onFechar: () => void
  onSalvar: (pacotes: PacoteDoCardapio[], precos: Cardapio['precos']) => Promise<void>
}) {
  const pacotes = ordenados(p.cardapio.pacotes)
  const [padrao, setPadrao] = useState<Record<string, string>>(
    Object.fromEntries(pacotes.map((x) => [x.chave || '', mostrarValor(x.preco)])),
  )
  const [porModelo, setPorModelo] = useState<Record<string, Record<string, string>>>(
    Object.fromEntries(
      p.cardapio.modelos.map((m) => [
        m.chave,
        Object.fromEntries(
          pacotes.map((x) => [
            x.chave || '',
            mostrarValor(p.cardapio.precos[m.chave]?.[x.chave || '']),
          ]),
        ),
      ]),
    ),
  )
  const [salvando, setSalvando] = useState(false)

  const salvar = async () => {
    setSalvando(true)
    try {
      const precos: Cardapio['precos'] = {}
      for (const [modelo, linha] of Object.entries(porModelo)) {
        for (const [pacote, valor] of Object.entries(linha)) {
          const n = lerValor(valor)
          if (n) (precos[modelo] ||= {})[pacote] = n
        }
      }
      await p.onSalvar(
        pacotes.map((x) => ({ ...x, preco: lerValor(padrao[x.chave || ''] || '') })),
        precos,
      )
    } catch (err) {
      toast.error(msg(err))
    } finally {
      setSalvando(false)
    }
  }

  const campo = (valor: string, mudar: (v: string) => void, rotulo: string, dica: string) => (
    <Input
      inputMode="decimal"
      aria-label={rotulo}
      placeholder={dica}
      value={valor}
      onChange={(e) => mudar(e.target.value.replace(/[^\d.,]/g, ''))}
      className="min-w-[7rem] text-right"
    />
  )

  return (
    <Dialog open onOpenChange={(v) => !v && p.onFechar()}>
      <DialogContent className="bg-white max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Preços — {p.cardapio.nome}</DialogTitle>
          <DialogDescription>
            O preço do pacote vale para todos os modelos. Preencha um modelo só se o preço dele for
            diferente. Pacote sem preço mostra a soma dos kits no Dealernet.
          </DialogDescription>
        </DialogHeader>
        {!pacotes.length ? (
          <p className="text-sm text-slate-600">Inclua pacotes em “Editar” primeiro.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left">
                <tr>
                  <th className="px-3 py-2">Modelo</th>
                  {pacotes.map((x) => (
                    <th key={x.chave} className="px-3 py-2 whitespace-nowrap">
                      {x.nome}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr className="bg-blue-50/60">
                  <td className="px-3 py-2 font-bold">Todos os modelos</td>
                  {pacotes.map((x) => (
                    <td key={x.chave} className="px-3 py-2">
                      {campo(
                        padrao[x.chave || ''] || '',
                        (v) => setPadrao((s) => ({ ...s, [x.chave || '']: v })),
                        `Preço do ${x.nome} para todos os modelos`,
                        'soma dos kits',
                      )}
                    </td>
                  ))}
                </tr>
                {p.cardapio.modelos.map((m) => (
                  <tr key={m.chave}>
                    <td className="px-3 py-2">{p.nomeDo(m.chave)}</td>
                    {pacotes.map((x) => (
                      <td key={x.chave} className="px-3 py-2">
                        {campo(
                          porModelo[m.chave]?.[x.chave || ''] || '',
                          (v) =>
                            setPorModelo((s) => ({
                              ...s,
                              [m.chave]: { ...s[m.chave], [x.chave || '']: v },
                            })),
                          `Preço do ${x.nome} para ${p.nomeDo(m.chave)}`,
                          padrao[x.chave || ''] || 'igual',
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={p.onFechar}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} disabled={salvando || !pacotes.length}>
            {salvando ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
            Salvar preços
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Versões de cada modelo que o cardápio atende (nenhuma marcada = todas). */
function Versoes(p: {
  cardapio: Cardapio
  modelos: ModeloParaCardapio[]
  onFechar: () => void
  onSalvar: (modelos: Cardapio['modelos']) => Promise<void>
}) {
  const [lista, setLista] = useState(p.cardapio.modelos)
  const [aberto, setAberto] = useState(p.cardapio.modelos[0]?.chave || '')
  const [salvando, setSalvando] = useState(false)
  const dados = (chave: string) => p.modelos.find((m) => m.chave === chave)

  const alternar = (chave: string, codigo: number) =>
    setLista((l) =>
      l.map((m) =>
        m.chave !== chave
          ? m
          : {
              ...m,
              versoes: m.versoes.includes(codigo)
                ? m.versoes.filter((v) => v !== codigo)
                : [...m.versoes, codigo],
            },
      ),
    )

  const salvar = async () => {
    setSalvando(true)
    try {
      await p.onSalvar(lista)
    } catch (err) {
      toast.error(msg(err))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && p.onFechar()}>
      <DialogContent className="bg-white max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Versões — {p.cardapio.nome}</DialogTitle>
          <DialogDescription>
            Marque as versões (ano, motor, acabamento) que este cardápio atende. Sem nenhuma
            marcada, vale para todas as versões do modelo.
          </DialogDescription>
        </DialogHeader>
        {!lista.length ? (
          <p className="text-sm text-slate-600">Inclua modelos em “Editar” primeiro.</p>
        ) : null}
        <div className="space-y-2">
          {lista.map((m) => {
            const d = dados(m.chave)
            const versoes = d?.versoes || []
            const abertoAqui = aberto === m.chave
            return (
              <div key={m.chave} className="rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setAberto(abertoAqui ? '' : m.chave)}
                  aria-expanded={abertoAqui}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                >
                  <span className="font-bold text-slate-900">{d?.nome || m.chave}</span>
                  <span className="text-sm text-slate-600">
                    {m.versoes.length ? `${m.versoes.length} de ${versoes.length}` : 'todas'}
                  </span>
                </button>
                {abertoAqui ? (
                  <div className="border-t border-slate-200 p-3 space-y-2">
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setLista((l) =>
                            l.map((x) => (x.chave === m.chave ? { ...x, versoes: [] } : x)),
                          )
                        }
                      >
                        Todas as versões
                      </Button>
                    </div>
                    <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                      {versoes.map((v) => (
                        <li key={v.codigo}>
                          <label className="flex items-center gap-3 py-2 text-sm cursor-pointer">
                            <input
                              type="checkbox"
                              className="h-5 w-5"
                              checked={m.versoes.includes(v.codigo)}
                              onChange={() => alternar(m.chave, v.codigo)}
                            />
                            <span className="flex-1">{v.descricao}</span>
                            {v.codigo_montadora ? (
                              <span className="text-xs text-slate-600">{v.codigo_montadora}</span>
                            ) : null}
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={p.onFechar}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} disabled={salvando || !lista.length}>
            {salvando ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
            Salvar versões
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Kits de cada pacote (o mesmo editor do Catálogo). */
function ItensDosPacotes(p: {
  empresaId: string
  cardapio: Cardapio
  onFechar: () => void
  onSalvar: (pacotes: PacoteDoCardapio[]) => Promise<void>
}) {
  const pacotes = ordenados(p.cardapio.pacotes)
  const [editando, setEditando] = useState<number | null>(null)

  return (
    <Dialog open onOpenChange={(v) => !v && p.onFechar()}>
      <DialogContent className="bg-white max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Itens dos pacotes — {p.cardapio.nome}</DialogTitle>
          <DialogDescription>
            Os kits extras de cada pacote (nível). Os itens da montadora de cada revisão ficam no
            botão “Itens da montadora” e entram em todos os níveis.
          </DialogDescription>
        </DialogHeader>
        {!pacotes.length ? (
          <p className="text-sm text-slate-600">Inclua pacotes em “Editar” primeiro.</p>
        ) : null}
        <ul className="space-y-2">
          {pacotes.map((x, i) => (
            <li key={x.chave} className="rounded-xl border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900">{x.nome}</p>
                  <p className="text-sm text-slate-600">
                    {x.itens.length} kit(s)
                    {x.preco ? ` · preço ${formatCurrency(x.preco)}` : ''}
                  </p>
                </div>
                <Button onClick={() => setEditando(i)} className="gap-1.5">
                  <ListChecks className="w-4 h-4" /> Editar itens
                </Button>
              </div>
              {x.itens.length ? (
                <ul className="text-sm text-slate-700 list-disc pl-5">
                  {x.itens.map((k) => (
                    <li key={k.codigo}>{k.descricao}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <Button variant="outline" onClick={p.onFechar}>
            Fechar
          </Button>
        </div>
        {editando !== null && pacotes[editando] ? (
          <EditarPacote
            empresaId={p.empresaId}
            pacote={pacotes[editando]}
            ordemSugerida={editando + 1}
            niveis={[...NIVEIS_BALCAO, ...PACOTES_PADRAO]}
            nivel
            onFechar={() => setEditando(null)}
            aoSalvar={async (dados: DadosPacote) => {
              await p.onSalvar(pacotes.map((x, j) => (j === editando ? { ...x, ...dados } : x)))
            }}
            onSalvo={() => setEditando(null)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/**
 * Abas do cardápio: serviços (Manutenção, Funilaria…) e revisões por km/tempo, com o intervalo
 * da montadora de cada marca (ex.: 10.000 km ou 12 meses; 20.000 km ou 12 meses).
 */
function Revisoes(p: {
  cardapio: Cardapio
  onFechar: () => void
  onSalvar: (revisoes: RevisaoCardapio[]) => Promise<void>
}) {
  const [lista, setLista] = useState<RevisaoCardapio[]>(
    [...(p.cardapio.revisoes || [])].sort((a, b) => a.ordem - b.ordem),
  )
  const [km, setKm] = useState('10000')
  const [meses, setMeses] = useState('12')
  const [quantidade, setQuantidade] = useState('10')
  const [servicos, setServicos] = useState<string[]>(SERVICOS_PADRAO)
  const [salvando, setSalvando] = useState(false)
  const numero = (t: string) => parseInt(t.replace(/\D/g, ''), 10) || 0

  const gerar = () => {
    const nomes = planoDeRevisoes({
      km: numero(km),
      meses: numero(meses),
      quantidade: numero(quantidade),
      servicos,
    })
    // Mantém a chave das que já existem (e com ela os itens da montadora).
    setLista((atual) =>
      nomes.map(
        (nome, i) =>
          atual.find((x) => x.nome.trim().toUpperCase() === nome.toUpperCase()) || {
            nome,
            ordem: i + 1,
          },
      ),
    )
  }
  const mover = (i: number, passo: -1 | 1) =>
    setLista((l) => {
      const j = i + passo
      if (j < 0 || j >= l.length) return l
      const c = [...l]
      ;[c[i], c[j]] = [c[j], c[i]]
      return c
    })
  const salvar = async () => {
    setSalvando(true)
    try {
      await p.onSalvar(lista.map((x, i) => ({ ...x, nome: x.nome.trim(), ordem: i + 1 })))
    } catch (err) {
      toast.error(msg(err))
    } finally {
      setSalvando(false)
    }
  }
  const tirados = (p.cardapio.revisoes || []).filter(
    (r) => !lista.some((x) => x.chave && x.chave === r.chave),
  ).length

  return (
    <Dialog open onOpenChange={(v) => !v && p.onFechar()}>
      <DialogContent className="bg-white max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Revisões — {p.cardapio.nome}</DialogTitle>
          <DialogDescription>
            As abas do cardápio no Catálogo. Gere o plano com o intervalo da montadora ou digite os
            nomes; cada revisão recebe os itens da montadora no botão “Itens da montadora”.
          </DialogDescription>
        </DialogHeader>

        <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3">
          <legend className="px-1 text-sm font-bold text-slate-900">Gerar plano</legend>
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="plano-km">A cada (km)</Label>
              <Input
                id="plano-km"
                inputMode="numeric"
                value={km}
                onChange={(e) => setKm(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="plano-meses">ou a cada (meses)</Label>
              <Input
                id="plano-meses"
                inputMode="numeric"
                value={meses}
                onChange={(e) => setMeses(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="plano-qtd">Revisões</Label>
              <Input
                id="plano-qtd"
                inputMode="numeric"
                value={quantidade}
                onChange={(e) => setQuantidade(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {SERVICOS_PADRAO.map((s) => (
              <label key={s} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={servicos.includes(s)}
                  onChange={() =>
                    setServicos((l) =>
                      l.includes(s)
                        ? l.filter((x) => x !== s)
                        : SERVICOS_PADRAO.filter((x) => x === s || l.includes(x)),
                    )
                  }
                />
                {s}
              </label>
            ))}
          </div>
          <Button variant="outline" onClick={gerar}>
            <CalendarClock className="w-4 h-4 mr-1.5" /> Gerar plano
          </Button>
        </fieldset>

        <section className="space-y-2">
          <h3 className="font-bold text-slate-900">Abas ({lista.length})</h3>
          {!lista.length ? (
            <p className="text-sm text-slate-600">
              Sem revisões: o Catálogo mostra os pacotes sem abas, como antes.
            </p>
          ) : null}
          <ul className="space-y-2">
            {lista.map((x, i) => (
              <li key={x.chave || `nova-${i}`} className="flex items-center gap-1.5">
                <span className="w-6 text-right text-sm text-slate-600">{i + 1}.</span>
                <Input
                  aria-label={`Nome da revisão ${i + 1}`}
                  value={x.nome}
                  maxLength={60}
                  onChange={(e) =>
                    setLista((l) => l.map((y, j) => (j === i ? { ...y, nome: e.target.value } : y)))
                  }
                />
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`Subir ${x.nome}`}
                  disabled={i === 0}
                  onClick={() => mover(i, -1)}
                >
                  <ArrowUp className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`Descer ${x.nome}`}
                  disabled={i === lista.length - 1}
                  onClick={() => mover(i, 1)}
                >
                  <ArrowDown className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`Tirar ${x.nome || `a revisão ${i + 1}`}`}
                  onClick={() => setLista((l) => l.filter((_, j) => j !== i))}
                >
                  <Trash2 className="w-4 h-4 text-red-700" />
                </Button>
              </li>
            ))}
          </ul>
          <Button
            variant="outline"
            disabled={lista.length >= 30}
            onClick={() => setLista((l) => [...l, { nome: '', ordem: l.length + 1 }])}
          >
            <Plus className="w-4 h-4 mr-1.5" /> Incluir revisão ou serviço
          </Button>
          {tirados ? (
            <p className="text-sm text-amber-800">
              {tirados} revisão(ões) sai(em) da lista: os itens da montadora dela(s) serão apagados
              ao salvar.
            </p>
          ) : null}
        </section>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={p.onFechar}>
            Cancelar
          </Button>
          <Button
            onClick={() => void salvar()}
            disabled={salvando || lista.some((x) => !x.nome.trim())}
          >
            {salvando ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
            Salvar revisões
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Itens da montadora de cada revisão (mão de obra e peças do plano da fábrica), que entram em
 * todos os níveis. "Todos os modelos" vale para quem não tem lista própria; cada modelo pode
 * ter a sua (o plano muda de um modelo para outro, em qualquer marca).
 */
function ItensDaMontadora(p: {
  empresaId: string
  cardapio: Cardapio
  nomeDo: (chave: string) => string
  onFechar: () => void
  onSalvar: (fabrica: Cardapio['fabrica']) => Promise<void>
}) {
  const revisoes = [...(p.cardapio.revisoes || [])].sort((a, b) => a.ordem - b.ordem)
  const fabrica = p.cardapio.fabrica || {}
  const [modelo, setModelo] = useState(TODOS)
  const [editando, setEditando] = useState<RevisaoCardapio | null>(null)
  const [itens, setItens] = useState<ItemPacote[]>([])
  const [tipoOs, setTipoOs] = useState(0)
  const [salvando, setSalvando] = useState(false)

  const proprios = (m: string, r: string) => fabrica[m]?.[r] || []
  const abrir = (r: RevisaoCardapio) => {
    const meus = proprios(modelo, r.chave || '')
    // Modelo sem lista própria começa com a de todos os modelos.
    setItens(meus.length || modelo === TODOS ? meus : proprios(TODOS, r.chave || ''))
    setEditando(r)
  }
  const gravar = async (m: string, r: string, lista: ItemPacote[]) => {
    const nova: Cardapio['fabrica'] = JSON.parse(JSON.stringify(fabrica))
    nova[m] = { ...(nova[m] || {}), [r]: lista }
    if (!lista.length) delete nova[m][r]
    if (!Object.keys(nova[m]).length) delete nova[m]
    setSalvando(true)
    try {
      await p.onSalvar(nova)
      toast.success('Itens da montadora salvos.')
      return true
    } catch (err) {
      toast.error(msg(err))
      return false
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && p.onFechar()}>
      <DialogContent className="bg-white max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Itens da montadora — {p.cardapio.nome}</DialogTitle>
          <DialogDescription>
            Os kits do Dealernet de cada revisão (mão de obra e peças do plano da fábrica). Entram
            em todos os níveis e o consultor não tira.
          </DialogDescription>
        </DialogHeader>
        {!revisoes.length ? (
          <p className="text-sm text-slate-600">
            Cadastre as revisões no botão “Revisões” primeiro.
          </p>
        ) : (
          <>
            <div className="space-y-1">
              <Label htmlFor="montadora-modelo">Modelo</Label>
              <select
                id="montadora-modelo"
                value={modelo}
                onChange={(e) => setModelo(e.target.value)}
                className="w-full h-11 rounded-md border border-slate-200 px-3 text-sm bg-white"
              >
                <option value={TODOS}>Todos os modelos (padrão)</option>
                {p.cardapio.modelos.map((m) => (
                  <option key={m.chave} value={m.chave}>
                    {p.nomeDo(m.chave)}
                    {Object.keys(fabrica[m.chave] || {}).length ? ' · lista própria' : ''}
                  </option>
                ))}
              </select>
            </div>
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
              {revisoes.map((r) => {
                const meus = proprios(modelo, r.chave || '')
                const padrao = modelo === TODOS ? [] : proprios(TODOS, r.chave || '')
                const usados = meus.length ? meus : padrao
                const total = usados.reduce((n, k) => n + k.valor, 0)
                return (
                  <li key={r.chave} className="flex flex-wrap items-center gap-3 px-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900">{r.nome}</p>
                      <p className="text-sm text-slate-600">
                        {usados.length
                          ? `${usados.length} item(ns) · ${formatCurrency(total)}`
                          : 'Nenhum item'}
                        {!meus.length && padrao.length ? ' (de todos os modelos)' : ''}
                      </p>
                    </div>
                    {modelo !== TODOS && meus.length ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={salvando}
                        onClick={() => void gravar(modelo, r.chave || '', [])}
                      >
                        Usar os de todos
                      </Button>
                    ) : null}
                    <Button size="sm" onClick={() => abrir(r)} className="gap-1.5">
                      <Factory className="w-4 h-4" /> Editar itens
                    </Button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
        <div className="flex justify-end">
          <Button variant="outline" onClick={p.onFechar}>
            Fechar
          </Button>
        </div>

        {editando ? (
          <Dialog open onOpenChange={(v) => !v && setEditando(null)}>
            <DialogContent className="bg-white max-w-3xl max-h-[92vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>
                  {editando.nome} — {modelo === TODOS ? 'todos os modelos' : p.nomeDo(modelo)}
                </DialogTitle>
                <DialogDescription>
                  Escolha os kits da revisão no Dealernet (ex.: “REVISÃO 10.000 KM”). O preço
                  mostrado ao cliente é sempre o atual do Dealernet.
                </DialogDescription>
              </DialogHeader>
              <KitsDoDealernet
                empresaId={p.empresaId}
                tipoOs={tipoOs}
                onTipoOs={setTipoOs}
                itens={itens}
                onItens={setItens}
                titulo="Itens da montadora"
                idBase="montadora"
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setEditando(null)}>
                  Cancelar
                </Button>
                <Button
                  disabled={salvando}
                  onClick={async () => {
                    if (await gravar(modelo, editando.chave || '', itens)) setEditando(null)
                  }}
                >
                  {salvando ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
                  Salvar itens
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
