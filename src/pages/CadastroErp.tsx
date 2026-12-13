/**
 * Cadastro › Serviços e Cadastro › Peças: o que está no ERP (Dealernet, pelo FastService),
 * só leitura. Serviço: referência do TMO, tempo, valor da hora e preço. Peça: estoque, preços
 * e se é original (Tipo de Produto). A gestão traz o item para o catálogo da loja (para usar
 * nos kits); nada é gravado no Dealernet.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Download, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { FaixaLista } from '@/components/FaixaLista'
import { formatCurrency } from '@/lib/formatters'
import { dealernetService, type PecaErp, type ServicoErp } from '@/services/dealernet'

type Tipo = 'servico' | 'peca'
type Item = ServicoErp | PecaErp

const TEXTOS: Record<Tipo, { titulo: string; texto: string; busca: string }> = {
  servico: {
    titulo: 'Serviços',
    texto:
      'Serviços (TMO) do ERP, com o tempo, o valor da hora no Tipo de O.S. padrão e o preço. Traga para o catálogo da loja os que entram nos kits.',
    busca: 'Descrição ou referência do serviço (ex.: revisão, 0010C21)',
  },
  peca: {
    titulo: 'Peças',
    texto:
      'Peças do ERP, com estoque, preços e se é original (Tipo de Produto). Traga para o catálogo da loja as que entram nos kits.',
    busca: 'Descrição ou referência da peça (ex.: filtro de óleo, 7713352)',
  },
}

const horas = (h: number) => (h ? `${String(Math.round(h * 100) / 100).replace('.', ',')} h` : '—')

export default function CadastroErp({ tipo }: { tipo: Tipo }) {
  const { empresaAtiva, pode } = useAuth()
  const empresaId = empresaAtiva?.id || ''
  const podeTrazer = pode('cadastros')
  const t = TEXTOS[tipo]
  const [termo, setTermo] = useState('')
  const [itens, setItens] = useState<Item[]>([])
  const [buscando, setBuscando] = useState(false)
  const [erro, setErro] = useState('')
  const [buscou, setBuscou] = useState('')
  const [trazendo, setTrazendo] = useState('')
  // Serviço: o preço do TMO depende do Tipo de O.S. (o padrão da Integração, se houver).
  const [tipos, setTipos] = useState<{ codigo: number; descricao: string }[]>([])
  const [tipoOs, setTipoOs] = useState(0)

  useEffect(() => {
    if (tipo !== 'servico' || !empresaId) return
    void dealernetService.tiposOs(empresaId).then((r) => {
      if (!r.success) return
      setTipos(r.tipos)
      setTipoOs((t) => t || r.padrao || 0)
    })
  }, [tipo, empresaId])

  // Busca no ERP ao parar de digitar (ao menos 2 letras).
  useEffect(() => {
    const q = termo.trim()
    if (!empresaId || q.length < 2) {
      setItens([])
      setBuscou('')
      return
    }
    let cancelado = false
    const timer = setTimeout(async () => {
      setBuscando(true)
      setErro('')
      try {
        const r =
          tipo === 'servico'
            ? await dealernetService.erpServicos(empresaId, q, tipoOs)
            : await dealernetService.erpPecas(empresaId, q)
        if (cancelado) return
        if (!r.success) throw new Error(r.mensagem || 'O ERP não respondeu.')
        setItens(r.itens)
        setBuscou(q)
      } catch (err) {
        if (!cancelado) {
          setItens([])
          setErro(err instanceof Error ? err.message : String(err))
        }
      } finally {
        if (!cancelado) setBuscando(false)
      }
    }, 450)
    return () => {
      cancelado = true
      clearTimeout(timer)
    }
  }, [termo, empresaId, tipo, tipoOs])

  const trazer = async (i: Item) => {
    setTrazendo(i.referencia)
    try {
      const r = await dealernetService.erpTrazer(empresaId, tipo, i.referencia, tipoOs)
      if (!r.success) throw new Error(r.mensagem || 'Não foi possível trazer do ERP.')
      setItens((l) =>
        l.map((x) =>
          x.referencia === i.referencia
            ? { ...x, catalogo: { id: r.registro.id, nome: r.registro.nome } }
            : x,
        ),
      )
      toast.success(
        `${r.registro.nome} ${r.novo ? 'entrou no' : 'atualizado no'} catálogo da loja (${formatCurrency(r.registro.preco)}).`,
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    } finally {
      setTrazendo('')
    }
  }

  const noCatalogo = (i: Item) =>
    i.catalogo ? (
      <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700">
        <CheckCircle2 className="h-4 w-4" aria-hidden /> No catálogo
      </span>
    ) : podeTrazer ? (
      <Button
        size="sm"
        variant="outline"
        disabled={
          trazendo === i.referencia || (tipo === 'servico' && !((i as ServicoErp).valor > 0))
        }
        title={
          tipo === 'servico' && !((i as ServicoErp).valor > 0)
            ? 'Sem preço no ERP: escolha o Tipo de O.S.'
            : undefined
        }
        onClick={() => void trazer(i)}
        aria-label={`Trazer ${i.descricao} para o catálogo da loja`}
      >
        {trazendo === i.referencia ? (
          <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
        ) : (
          <Download className="mr-1.5 h-4 w-4" />
        )}
        Trazer
      </Button>
    ) : (
      <span className="text-sm text-slate-600">—</span>
    )

  const selo = (p: PecaErp) =>
    typeof p.original === 'boolean' ? (
      <span
        title={p.tipo || undefined}
        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
          p.original ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
        }`}
      >
        {p.original ? 'Original' : 'Não original'}
      </span>
    ) : null

  const resumo = buscando
    ? 'Consultando o ERP…'
    : buscou
      ? `${itens.length} ${tipo === 'servico' ? 'serviço(s)' : 'peça(s)'} no ERP para “${buscou}”`
      : 'Digite ao menos 2 letras para buscar no ERP'

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{t.titulo}</h1>
        <p className="mt-1 text-base text-slate-700">
          {t.texto} Os itens trazidos ficam no{' '}
          <Link to="/catalogo" className="font-semibold text-[#2563EB] underline">
            Catálogo da loja
          </Link>
          .
        </p>
      </div>

      <FaixaLista
        busca={{
          valor: termo,
          mudar: setTermo,
          placeholder: t.busca,
          rotulo: `Buscar ${t.titulo.toLowerCase()} no ERP`,
        }}
        resumo={resumo}
      >
        {tipo === 'servico' ? (
          <label className="flex items-center gap-2 text-sm font-semibold text-white">
            Tipo de O.S.
            <select
              value={tipoOs}
              onChange={(e) => setTipoOs(parseInt(e.target.value, 10) || 0)}
              className="h-10 max-w-[16rem] rounded-md border border-white/30 bg-white px-2 text-sm text-slate-900"
            >
              <option value={0}>Escolha para ver o preço</option>
              {tipos.map((x) => (
                <option key={x.codigo} value={x.codigo}>
                  {x.descricao}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </FaixaLista>

      {tipo === 'servico' && itens.some((i) => !(i as ServicoErp).valor) ? (
        <p className="text-sm text-amber-800">
          “Sem preço”: o ERP não tem preço para o serviço no Tipo de O.S. escolhido (ou nenhum foi
          escolhido). O tempo de alguns TMOs também depende do modelo do veículo.
        </p>
      ) : null}

      {erro ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-red-800">{erro}</div>
      ) : null}

      {itens.length ? (
        <>
          {/* Computador: tabela. */}
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white lg:block">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-600">
                {tipo === 'servico' ? (
                  <tr>
                    <th className="px-4 py-3">Referência</th>
                    <th className="px-4 py-3">Descrição</th>
                    <th className="px-4 py-3 text-right">Tempo</th>
                    <th className="px-4 py-3 text-right">Valor da hora</th>
                    <th className="px-4 py-3 text-right">Preço</th>
                    <th className="px-4 py-3">Catálogo da loja</th>
                  </tr>
                ) : (
                  <tr>
                    <th className="px-4 py-3">Referência</th>
                    <th className="px-4 py-3">Descrição</th>
                    <th className="px-4 py-3 text-right">Estoque</th>
                    <th className="px-4 py-3 text-right">Público</th>
                    <th className="px-4 py-3 text-right">Sugerido</th>
                    <th className="px-4 py-3 text-right">Garantia</th>
                    <th className="px-4 py-3 text-right">Reposição</th>
                    <th className="px-4 py-3">Catálogo da loja</th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-slate-200">
                {itens.map((i) =>
                  tipo === 'servico' ? (
                    <tr key={i.codigo}>
                      <td className="px-4 py-3 font-mono font-semibold">{i.referencia}</td>
                      <td className="px-4 py-3">{i.descricao}</td>
                      <td className="px-4 py-3 text-right">{horas((i as ServicoErp).tempo)}</td>
                      <td className="px-4 py-3 text-right">
                        {formatCurrency((i as ServicoErp).valor_hora)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold">
                        {(i as ServicoErp).valor > 0
                          ? formatCurrency((i as ServicoErp).valor)
                          : 'Sem preço'}
                      </td>
                      <td className="px-4 py-3">{noCatalogo(i)}</td>
                    </tr>
                  ) : (
                    <tr key={i.codigo}>
                      <td className="px-4 py-3 font-mono font-semibold">{i.referencia}</td>
                      <td className="px-4 py-3">
                        <span className="flex flex-wrap items-center gap-2">
                          {i.descricao} {selo(i as PecaErp)}
                        </span>
                        <span className="text-xs text-slate-600">{(i as PecaErp).marca}</span>
                      </td>
                      <td className="px-4 py-3 text-right">{(i as PecaErp).estoque}</td>
                      <td className="px-4 py-3 text-right font-bold">
                        {formatCurrency((i as PecaErp).publico)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {formatCurrency((i as PecaErp).sugerido)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {formatCurrency((i as PecaErp).garantia)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {formatCurrency((i as PecaErp).reposicao)}
                      </td>
                      <td className="px-4 py-3">{noCatalogo(i)}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>

          {/* Celular e tablet: cartões. */}
          <ul className="grid grid-cols-1 gap-3 lg:hidden">
            {itens.map((i) => (
              <li
                key={i.codigo}
                className="space-y-2 rounded-2xl border border-l-4 border-slate-200 border-l-[#0A2E5C] bg-white p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-slate-900">{i.referencia}</span>
                  {tipo === 'peca' ? selo(i as PecaErp) : null}
                </div>
                <p className="text-base font-semibold text-slate-900">{i.descricao}</p>
                {tipo === 'servico' ? (
                  <p className="text-sm text-slate-700">
                    {horas((i as ServicoErp).tempo)} ×{' '}
                    {formatCurrency((i as ServicoErp).valor_hora)} ={' '}
                    <strong>
                      {(i as ServicoErp).valor > 0
                        ? formatCurrency((i as ServicoErp).valor)
                        : 'sem preço'}
                    </strong>
                  </p>
                ) : (
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm text-slate-700">
                    <dt>Estoque</dt>
                    <dd className="text-right">{(i as PecaErp).estoque}</dd>
                    <dt>Público</dt>
                    <dd className="text-right font-bold">
                      {formatCurrency((i as PecaErp).publico)}
                    </dd>
                    <dt>Sugerido</dt>
                    <dd className="text-right">{formatCurrency((i as PecaErp).sugerido)}</dd>
                    <dt>Garantia</dt>
                    <dd className="text-right">{formatCurrency((i as PecaErp).garantia)}</dd>
                    <dt>Reposição</dt>
                    <dd className="text-right">{formatCurrency((i as PecaErp).reposicao)}</dd>
                  </dl>
                )}
                <div>{noCatalogo(i)}</div>
              </li>
            ))}
          </ul>
        </>
      ) : buscou && !buscando && !erro ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-700">
          Nada encontrado no ERP para “{buscou}”.
        </p>
      ) : null}
    </div>
  )
}
