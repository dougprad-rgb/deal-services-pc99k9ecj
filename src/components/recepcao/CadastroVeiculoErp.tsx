/**
 * Recepção: veículo que não está no ERP. Formulário com Marca, Modelo e Ano da tabela FIPE
 * (Brasil API e FIPE API) e Cor do ERP; o modelo do ERP é associado sozinho (descrição igual
 * à da FIPE primeiro). Os valores vão para o formulário da Recepção. Grava no Dealernet só pelo
 * clique em "Cadastrar no ERP" (o cliente também é cadastrado lá se o CPF/CNPJ não existir).
 * O mesmo do app.
 */
import { useEffect, useMemo, useState } from 'react'
import { DatabaseZap, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CoresErp } from '@/components/recepcao/CoresErp'
import {
  buscarNaFipe,
  marcaNoErp,
  marcasComuns,
  modeloErpIgual,
  ordenarPorSemelhanca,
  semAcento,
  termoDoModelo,
  type OpcaoFipe,
} from '@/lib/fipe'
import { dealernetService, type ClienteErp, type VeiculoErp } from '@/services/dealernet'
import { normalizarPlaca } from '@/lib/formatters'

type Ano = { codigo: string; ano: number; nome: string }

export function CadastroVeiculoErp(p: {
  empresaId: string
  /** Marca da loja: os modelos dela entram primeiro na busca. */
  marcaLoja?: string
  placa: string
  chassi: string
  /** Ano e cor do formulário (este painel preenche). */
  ano: string
  cor: string
  km: string
  cliente: { nome: string; documento: string; telefone: string; email: string }
  onFipe: (marca: string, modelo: string) => void
  onAno: (ano: string) => void
  onCor: (cor: string) => void
  onCadastrado: (veiculo: VeiculoErp, cliente: ClienteErp, clienteNovo: boolean) => void
}) {
  const [marcas, setMarcas] = useState<OpcaoFipe[]>([])
  const [modelosPorMarca, setModelosPorMarca] = useState<Record<string, OpcaoFipe[]>>({})
  const [carregandoFipe, setCarregandoFipe] = useState(true)
  const [erroFipe, setErroFipe] = useState('')
  const [marca, setMarca] = useState<OpcaoFipe | null>(null)
  const [modelo, setModelo] = useState<OpcaoFipe | null>(null)
  const [buscaModelo, setBuscaModelo] = useState('')
  const [anos, setAnos] = useState<Ano[]>([])
  const [erroAnos, setErroAnos] = useState('')
  const [modelosErp, setModelosErp] = useState<{ codigo: number; descricao: string }[]>([])
  const [modeloErp, setModeloErp] = useState(0)
  const [buscandoErp, setBuscandoErp] = useState(false)
  const [cadastrando, setCadastrando] = useState(false)
  // Cor que o ERP não aceita para o modelo (mensagem do ERP): outra cor ou cadastrar sem.
  const [corRecusada, setCorRecusada] = useState('')

  const lerModelos = (lista: OpcaoFipe[]) =>
    Promise.all(
      lista.map((m) =>
        dealernetService
          .fipe(p.empresaId, m.codigo)
          .then((r) => [m.codigo, r.success ? r.itens : []] as const)
          .catch(() => [m.codigo, [] as OpcaoFipe[]] as const),
      ),
    ).then((lidos) => setModelosPorMarca((atual) => ({ ...atual, ...Object.fromEntries(lidos) })))

  // Marcas da FIPE e os modelos das marcas mais comuns (para buscar direto pelo modelo).
  useEffect(() => {
    let ativo = true
    dealernetService
      .fipe(p.empresaId)
      .then(async (r) => {
        if (!ativo) return
        if (!r.success) throw new Error(r.mensagem || 'Tabela FIPE indisponível.')
        setMarcas(r.itens)
        await lerModelos(marcasComuns(r.itens, p.marcaLoja))
      })
      .catch((err) => ativo && setErroFipe(err instanceof Error ? err.message : String(err)))
      .finally(() => ativo && setCarregandoFipe(false))
    return () => {
      ativo = false
    }
    // Só ao abrir o painel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.empresaId, p.marcaLoja])

  const marcasOrdenadas = useMemo(
    () => [...marcasComuns(marcas, p.marcaLoja), ...marcas].filter((m, i, l) => l.indexOf(m) === i),
    [marcas, p.marcaLoja],
  )

  const opcoesModelo = useMemo(() => {
    if (marca) {
      const t = semAcento(buscaModelo)
      const lista = modelosPorMarca[marca.codigo] || []
      return (t ? lista.filter((m) => semAcento(m.nome).includes(t)) : lista).map((mo) => ({
        marca,
        modelo: mo,
      }))
    }
    return buscarNaFipe(buscaModelo, marcas, modelosPorMarca, 60).modelos
  }, [marca, buscaModelo, marcas, modelosPorMarca])

  // Modelo escolhido: anos na FIPE e modelos do ERP (o igual ao da FIPE já escolhido).
  useEffect(() => {
    if (!marca || !modelo) return
    let ativo = true
    setBuscandoErp(true)
    setErroAnos('')
    void dealernetService
      .fipeAnos(p.empresaId, marca.codigo, modelo.codigo)
      .then((r) => {
        if (!ativo) return
        if (r.success) setAnos(r.anos)
        else setErroAnos(r.mensagem || '')
      })
      .catch((err) => ativo && setErroAnos(err instanceof Error ? err.message : String(err)))
    void dealernetService
      .erpModelos(p.empresaId, marcaNoErp(marca.nome), termoDoModelo(modelo.nome))
      .then((r) => {
        if (!ativo) return
        const lista = r.success ? r.modelos : []
        setModelosErp(ordenarPorSemelhanca(modelo.nome, lista))
        setModeloErp(
          modeloErpIgual(modelo.nome, lista) || (lista.length === 1 ? lista[0].codigo : 0),
        )
      })
      .finally(() => ativo && setBuscandoErp(false))
    return () => {
      ativo = false
    }
  }, [marca, modelo, p.empresaId])

  const escolherMarca = (m: OpcaoFipe | null) => {
    setMarca(m)
    setModelo(null)
    setAnos([])
    setModelosErp([])
    setModeloErp(0)
    setBuscaModelo('')
    if (m && !modelosPorMarca[m.codigo]) void lerModelos([m])
    p.onFipe(m ? marcaNoErp(m.nome) : '', '')
  }
  const escolherModelo = (m: OpcaoFipe, mo: OpcaoFipe) => {
    setMarca(m)
    setModelo(mo)
    setBuscaModelo('')
    p.onFipe(marcaNoErp(m.nome), mo.nome.toUpperCase())
  }

  const descricaoErp = modelosErp.find((m) => m.codigo === modeloErp)?.descricao || ''
  const faltas = useMemo(() => {
    const f: string[] = []
    if (!marca) f.push('marca')
    if (!modelo) f.push('modelo')
    else if (!modeloErp) f.push('modelo no ERP')
    if (!(parseInt(p.ano, 10) > 1900)) f.push('ano')
    if (p.placa.replace(/[^A-Za-z0-9]/g, '').length < 7 && p.chassi.trim().length < 17)
      f.push('placa ou chassi')
    // Placa brasileira: antiga (ABC1234) ou Mercosul (ABC1D23).
    const placaLimpa = p.placa.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (placaLimpa && !/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placaLimpa))
      f.push('placa válida (ABC1234 ou ABC1D23)')
    if (!p.cliente.nome.trim()) f.push('nome do cliente')
    if (![11, 14].includes(p.cliente.documento.replace(/\D/g, '').length)) f.push('CPF ou CNPJ')
    return f
  }, [marca, modelo, modeloErp, p.ano, p.placa, p.chassi, p.cliente])

  const cadastrar = async (semCor = false) => {
    setCadastrando(true)
    setCorRecusada('')
    try {
      const r = await dealernetService.erpCadastrarVeiculo(p.empresaId, {
        sem_cor: semCor,
        cliente: p.cliente,
        veiculo: {
          placa: normalizarPlaca(p.placa),
          chassi: p.chassi,
          modelo_codigo: modeloErp,
          ano_fabricacao: parseInt(p.ano, 10),
          ano_modelo: parseInt(p.ano, 10),
          cor: p.cor,
          km: parseInt(p.km, 10) || 0,
        },
      })
      if (!r.success && r.corrigir === 'cor' && !semCor) {
        setCorRecusada(r.mensagem || 'O ERP não aceita esta cor para o modelo.')
        return
      }
      if (!r.success || !r.veiculo || !r.cliente)
        throw new Error(r.mensagem || 'O ERP não cadastrou o veículo.')
      toast.success(
        `Cadastrado no ERP como ${r.situacao === 'U' ? 'usado' : 'novo'}: veículo ${r.veiculo.codigo}` +
          (r.cliente_novo ? ` e cliente ${r.cliente.codigo}.` : ` (cliente ${r.cliente.codigo}).`),
      )
      if (r.aviso) toast.warning(r.aviso, { duration: 10000 })
      p.onCadastrado(r.veiculo, r.cliente, !!r.cliente_novo)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    } finally {
      setCadastrando(false)
    }
  }

  const select = 'h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm'
  const anosUnicos = anos.filter((a, i, l) => l.findIndex((x) => x.ano === a.ano) === i)
  return (
    <section
      aria-labelledby="cadastro-erp-titulo"
      className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3"
    >
      <div>
        <h3 id="cadastro-erp-titulo" className="text-sm font-bold text-amber-900">
          Veículo não cadastrado no ERP
        </h3>
        <p className="text-xs text-amber-900">
          Escolha marca, modelo e ano na tabela FIPE e a cor do ERP. Confira o cliente e clique em
          “Cadastrar no ERP” (o cliente também é cadastrado lá se o CPF/CNPJ não existir).
        </p>
      </div>
      {erroFipe ? <p className="text-xs text-red-700">{erroFipe}</p> : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="fipe-marca" className="text-xs font-semibold">
            Marca *
          </Label>
          <select
            id="fipe-marca"
            className={select}
            value={marca?.codigo || ''}
            onChange={(e) => escolherMarca(marcas.find((m) => m.codigo === e.target.value) || null)}
          >
            <option value="">{carregandoFipe ? 'Carregando a FIPE…' : 'Escolha a marca'}</option>
            {marcasOrdenadas.map((m) => (
              <option key={m.codigo} value={m.codigo}>
                {m.nome}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="fipe-modelo" className="text-xs font-semibold">
            Modelo *
          </Label>
          {modelo ? (
            <div className="flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-2 text-sm">
              <span className="flex-1 truncate font-semibold" title={modelo.nome}>
                {modelo.nome}
              </span>
              <Button
                type="button"
                variant="link"
                className="h-auto px-0"
                onClick={() => setModelo(null)}
              >
                Trocar
              </Button>
            </div>
          ) : (
            <>
              <Input
                id="fipe-modelo"
                value={buscaModelo}
                onChange={(e) => setBuscaModelo(e.target.value)}
                placeholder={marca ? 'Filtrar o modelo' : 'Digite o modelo (ex.: parati)'}
                className="border-slate-300"
              />
              {opcoesModelo.length ? (
                <ul className="max-h-56 overflow-y-auto rounded-md border border-slate-200 bg-white p-1">
                  {opcoesModelo.slice(0, 80).map(({ marca: m, modelo: mo }) => (
                    <li key={`${m.codigo}-${mo.codigo}`}>
                      <button
                        type="button"
                        onClick={() => escolherModelo(m, mo)}
                        className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-amber-100"
                      >
                        {marca ? mo.nome : `${m.nome} · ${mo.nome}`}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : buscaModelo.trim().length >= 2 && !carregandoFipe ? (
                <p className="text-xs text-amber-900">
                  Nada na FIPE com “{buscaModelo.trim()}”
                  {marca ? ' nesta marca.' : '. Escolha a marca se for de outra.'}
                </p>
              ) : null}
            </>
          )}
        </div>

        <div className="space-y-1">
          <Label htmlFor="fipe-ano" className="text-xs font-semibold">
            Ano *
          </Label>
          {anosUnicos.length ? (
            <select
              id="fipe-ano"
              className={select}
              value={p.ano}
              onChange={(e) => p.onAno(e.target.value)}
            >
              <option value="">Escolha o ano</option>
              {anosUnicos.map((a) => (
                <option key={a.codigo} value={String(a.ano)}>
                  {a.ano}
                </option>
              ))}
            </select>
          ) : (
            <Input
              id="fipe-ano"
              inputMode="numeric"
              maxLength={4}
              value={p.ano}
              onChange={(e) => p.onAno(e.target.value.replace(/\D/g, ''))}
              placeholder={modelo ? 'Ano' : 'Escolha o modelo antes'}
              className="border-slate-300"
            />
          )}
          {erroAnos ? <p className="text-xs text-amber-900">{erroAnos}</p> : null}
        </div>

        <div className="space-y-1">
          <Label htmlFor="fipe-cor" className="text-xs font-semibold">
            Cor
          </Label>
          <Input
            id="fipe-cor"
            value={p.cor}
            onChange={(e) => p.onCor(e.target.value.toUpperCase())}
            placeholder="Digite ou escolha uma cor do ERP"
            className="border-slate-300"
          />
          <CoresErp
            empresaId={p.empresaId}
            cor={p.cor}
            modeloDescricao={descricaoErp}
            onEscolher={p.onCor}
          />
        </div>

        {modelo ? (
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="erp-modelo" className="text-xs font-semibold">
              Modelo no ERP *
            </Label>
            <select
              id="erp-modelo"
              className={select}
              value={modeloErp}
              onChange={(e) => setModeloErp(parseInt(e.target.value, 10) || 0)}
              disabled={!modelosErp.length}
            >
              <option value={0}>
                {buscandoErp
                  ? 'Buscando no ERP…'
                  : modelosErp.length
                    ? 'Escolha o modelo do ERP'
                    : 'Nenhum modelo no ERP com este nome para a marca'}
              </option>
              {modelosErp.map((m) => (
                <option key={m.codigo} value={m.codigo}>
                  {m.descricao}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {corRecusada ? (
        <div role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3">
          <p className="text-sm text-red-800">{corRecusada}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setCorRecusada('')
                document.getElementById('fipe-cor')?.focus()
              }}
            >
              Escolher outra cor
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={cadastrando}
              onClick={() => void cadastrar(true)}
            >
              Cadastrar sem cor
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          // Sempre responde: faltando algo, diz o quê (em vez de não fazer nada).
          onClick={() =>
            faltas.length ? toast.error(`Falta: ${faltas.join(', ')}.`) : void cadastrar()
          }
          disabled={cadastrando}
          className="gap-2 bg-[#0A2E5C] text-white hover:bg-[#123d75]"
        >
          {cadastrando ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <DatabaseZap className="h-4 w-4" />
          )}
          Cadastrar no ERP
        </Button>
        {faltas.length ? (
          <p className="text-xs text-amber-900">Falta: {faltas.join(', ')}.</p>
        ) : null}
      </div>
    </section>
  )
}
