/**
 * Agendamentos — a agenda do dia vinda do Dealernet Workflow.
 *
 * O consultor escolhe o atendimento, confere o cadastro do cliente, monta os itens
 * (kit, TMOs e peças pela referência) e abre a O.S. no Dealernet. Preço nenhum é
 * digitado aqui: tudo vem do DMS para o Tipo de O.S., o veículo e o cliente do atendimento.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import {
  dealernetService,
  type AgendamentoWF,
  type ClienteWF,
  type ContextoAtendimento,
  type DadosAtendimento,
  type ItensOrcamentoWF,
  type OrcamentoAgendamento,
  type KitDoTmo,
  type KitWF,
} from '@/services/dealernet'
import { deParaService, filtrarKits, normalizar, tipoDoKit } from '@/services/dePara'
import type { DePara } from '@/types'
import { formatCurrency } from '@/lib/formatters'
import { termoDoModelo } from '@/lib/kits'
import { Placa } from '@/components/Placa'
import { FaixaLista } from '@/components/FaixaLista'
import { KitsDoDealernet } from '@/components/KitsDoDealernet'
import {
  Select,
  SelectContent,
  SelectLabel,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FileText,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Trash2,
  Wrench,
} from 'lucide-react'
import { toast } from 'sonner'
import AutorizacaoOrcamento from '@/components/AutorizacaoOrcamento'
import CampoBusca, { type OpcaoBusca } from '@/components/CampoBusca'
import { BotaoFoto, MiniaturasFotos } from '@/components/FotosChecklist'
import { fotoService } from '@/services/fotos'
import BuscaPeca, { type PecaEscolhida } from '@/components/BuscaPeca'
import PreviaOrcamento from '@/components/PreviaOrcamento'
import PreviaOS from '@/components/PreviaOS'
import { useConfirmacao } from '@/components/Confirmacao'
import AcoesAssinatura from '@/components/AcoesAssinatura'
import EtapasAtendimento, { type Etapa } from '@/components/EtapasAtendimento'
import { assinaturaService, type Assinatura } from '@/services/assinaturas'

interface PecaItem {
  id: string
  referencia: string
  codigo?: number
  descricao: string
  quantidade: number
  valor: number
  estoque: number | null
  erro: string
}

interface ServicoItem {
  id: string
  referencia: string
  codigo?: number
  descricao: string
  quantidade: number
  tempo: number
  /** Valor da hora no Dealernet para o Tipo de O.S.; o preço do serviço é tempo × valor/hora. */
  valor_hora?: number
  /** Tempo digitado pelo consultor: não é sobrescrito quando os preços são atualizados. */
  tempo_editado?: boolean
  /** O que está no campo de tempo enquanto o consultor digita (aceita "1,5"). */
  tempo_texto?: string
  valor: number
  erro: string
  kit_codigo?: number
  kit_descricao?: string
  origem: 'agenda' | 'kit' | 'manual'
  pecas: PecaItem[]
}

const novoId = () => Math.random().toString(36).slice(2)

/** Outro dia a partir de AAAA-MM-DD (meio-dia: sem virar o dia pelo fuso). */
const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const hojeLocal = () => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const horaDe = (iso: string) => (iso.length >= 16 ? iso.slice(11, 16) : '')

/** Situação exibida: a O.S. aberta por aqui vale mais que o status da agenda do Workflow. */
const situacaoDoAgendamento = (a: AgendamentoWF) => {
  if (a.os_finalizada)
    return `O.S. ${a.os_numero || a.os_dealernet} finalizada${a.os_nota ? ` · NF ${a.os_nota}` : ''}`
  if (a.os_dealernet) return `O.S. ${a.os_numero || a.os_dealernet} aberta`
  if (a.status === 'CON') return 'Confirmado'
  if (a.status === 'AGE') return 'A confirmar'
  return a.status || 'Sem status'
}

const arredondar = (v: number) => Math.round(v * 100) / 100

/**
 * Aplica o preço do Dealernet ao serviço. Tempo digitado pelo consultor é mantido e o valor
 * passa a ser esse tempo × valor/hora; sem tempo digitado, vale o tempo padrão do TMO.
 */
function precoDoServico(
  s: ServicoItem,
  ps: { tempo: number; valor_hora: number; valor: number; erro: string },
): Partial<ServicoItem> {
  if (s.tempo_editado && s.tempo > 0 && ps.valor_hora) {
    return { valor_hora: ps.valor_hora, valor: arredondar(s.tempo * ps.valor_hora), erro: '' }
  }
  return {
    tempo: ps.tempo,
    tempo_editado: false,
    tempo_texto: undefined,
    valor_hora: ps.valor_hora,
    valor: ps.valor,
    erro: ps.erro,
  }
}

const mesmoTmo = (s: ServicoItem, t: { codigo: number; referencia: string }) =>
  (!!s.codigo && s.codigo === t.codigo) ||
  s.referencia.trim().toUpperCase() === t.referencia.trim().toUpperCase()

const totalDe = (lista: ServicoItem[]) =>
  lista.reduce(
    (soma, s) =>
      soma + s.valor * s.quantidade + s.pecas.reduce((n, p) => n + p.valor * p.quantidade, 0),
    0,
  )

/**
 * Junta o kit à lista do atendimento. TMO que já está na lista (veio da agenda ou foi
 * digitado) é mantido: recebe o preço do kit, se for diferente, e as peças do kit. O que
 * o kit tem a mais entra como item novo. Incluir de novo o mesmo kit não duplica nada.
 */
function mesclarKit(
  atual: ServicoItem[],
  kit: KitWF,
): { lista: ServicoItem[]; mantidos: number; precosAlterados: string[] } {
  const lista = atual.filter((s) => !(s.origem === 'kit' && s.kit_codigo === kit.codigo))
  const precosAlterados: string[] = []
  let mantidos = 0

  for (const t of kit.tmos) {
    const pecasDoKit = t.pecas.map((p): PecaItem => ({
      id: novoId(),
      referencia: p.referencia,
      codigo: p.codigo,
      descricao: p.descricao,
      quantidade: p.quantidade,
      valor: p.valor,
      estoque: null,
      erro: p.valor ? '' : 'Dealernet não precificou esta peça para o kit.',
    }))

    const i = lista.findIndex(
      (s) => (!s.kit_codigo || s.kit_codigo === kit.codigo) && mesmoTmo(s, t),
    )
    if (i >= 0) {
      const s = lista[i]
      mantidos++
      // Kit sem preço para o TMO (Dealernet não conseguiu precificar) não zera o que já havia.
      const valor = t.valor || s.valor
      if (Math.abs(valor - s.valor) >= 0.01) {
        precosAlterados.push(
          `${s.referencia}: ${formatCurrency(s.valor)} → ${formatCurrency(valor)}`,
        )
      }
      const refsDoKit = new Set(pecasDoKit.map((p) => p.referencia.toUpperCase()))
      lista[i] = {
        ...s,
        codigo: t.codigo || s.codigo,
        descricao: s.descricao || t.descricao,
        tempo: t.tempo || s.tempo,
        tempo_editado: false,
        tempo_texto: undefined,
        valor,
        erro: '',
        kit_codigo: kit.codigo,
        kit_descricao: kit.descricao,
        pecas: [
          ...s.pecas.filter((p) => !refsDoKit.has(p.referencia.toUpperCase())),
          ...pecasDoKit,
        ],
      }
    } else {
      lista.push({
        id: novoId(),
        referencia: t.referencia,
        codigo: t.codigo,
        descricao: t.descricao,
        quantidade: t.quantidade,
        tempo: t.tempo,
        valor: t.valor,
        erro: '',
        kit_codigo: kit.codigo,
        kit_descricao: kit.descricao,
        origem: 'kit',
        pecas: pecasDoKit,
      })
    }
  }

  return { lista, mantidos, precosAlterados }
}

export default function Agendamentos() {
  const { empresaAtiva } = useAuth()
  const empresaId = empresaAtiva?.id
  const navigate = useNavigate()
  // Volta da Recepção: ?data=AAAA-MM-DD&codigo=<agendamento> reabre o mesmo atendimento.
  const [params, setParams] = useSearchParams()
  const codigoParaReabrir = useRef(params.get('codigo'))

  const [data, setData] = useState(params.get('data') || hojeLocal())
  const [carregando, setCarregando] = useState(false)
  const [erroLista, setErroLista] = useState('')
  const [agendamentos, setAgendamentos] = useState<AgendamentoWF[]>([])
  // Busca na lista do dia: placa (com ou sem hífen) ou nome do cliente.
  const [busca, setBusca] = useState('')
  const [totalNoDia, setTotalNoDia] = useState(0)

  const [selecionado, setSelecionado] = useState<AgendamentoWF | null>(null)
  const [cliente, setCliente] = useState<ClienteWF | null>(null)
  const [pendencias, setPendencias] = useState<string[]>([])
  const [conferindoCliente, setConferindoCliente] = useState(false)
  const [erroCliente, setErroCliente] = useState('')

  const [tipoOs, setTipoOs] = useState('')
  const [servicos, setServicos] = useState<ServicoItem[]>([])
  const [precificando, setPrecificando] = useState(false)
  const [refTmo, setRefTmo] = useState('')
  const [codigoKit, setCodigoKit] = useState('')
  const [buscandoKit, setBuscandoKit] = useState(false)
  const [dePara, setDePara] = useState<DePara[]>([])
  const [kmVeiculo, setKmVeiculo] = useState('')
  const [marcaEscolhida, setMarcaEscolhida] = useState('')
  const [novaPeca, setNovaPeca] = useState<
    Record<string, { referencia: string; quantidade: string }>
  >({})

  const [confirmarOS, setConfirmarOS] = useState(false)
  const [confirmar, dialogoConfirmacao] = useConfirmacao()
  const [abrindoOS, setAbrindoOS] = useState(false)
  // Ações que não podem rodar duas vezes ao mesmo tempo (O.S., orçamento, inclusão).
  const emAndamento = useRef<Set<string>>(new Set())
  const [osAberta, setOsAberta] = useState<number | null>(null)
  // Kit cujo TMO não é o do agendamento: só entra depois de o consultor confirmar o novo preço.
  const [kitPendente, setKitPendente] = useState<{ kit: KitWF; aviso: string } | null>(null)

  const carregar = useCallback(async () => {
    if (!empresaId) return
    setCarregando(true)
    setErroLista('')
    try {
      const res = await dealernetService.listarAgendamentos(empresaId, data)
      if (!res.success) {
        setAgendamentos([])
        setErroLista(res.mensagem || 'Não foi possível consultar a agenda no Dealernet.')
        return
      }
      setAgendamentos(res.agendamentos)
      setTotalNoDia(res.total_no_dia)

      // A lista aparece na hora; nome do cliente e veículo chegam em paralelo, um pedido
      // por cliente, em vez de segurar a tela até o último responder.
      const pendentes = Array.from(
        new Set(
          res.agendamentos
            .filter((a) => a.cliente_codigo && !a.cliente_nome)
            .map((a) => a.cliente_codigo),
        ),
      )
      pendentes.forEach((codigo) => {
        dealernetService
          .conferirCliente(empresaId, codigo)
          .then((c) => {
            if (!c.success) return
            setAgendamentos((atual) =>
              atual.map((a) => {
                if (a.cliente_codigo !== codigo) return a
                const placa = normalizar(a.placa).replace(/ /g, '')
                const v = c.cliente.veiculos.find(
                  (x) => !!placa && normalizar(x.placa).replace(/ /g, '') === placa,
                )
                return {
                  ...a,
                  cliente_nome: c.cliente.nome,
                  cadastro_ok: c.cadastro_ok,
                  veiculo_codigo: a.veiculo_codigo || v?.codigo || 0,
                  veiculo_descricao:
                    a.veiculo_descricao || (v ? `${v.marca} ${v.modelo}`.trim() : ''),
                }
              }),
            )
            // O atendimento já aberto também recebe o código do veículo que acabou de chegar.
            setSelecionado((atual) => {
              if (!atual || atual.cliente_codigo !== codigo || atual.veiculo_codigo) return atual
              const placa = normalizar(atual.placa).replace(/ /g, '')
              const v = c.cliente.veiculos.find(
                (x) => !!placa && normalizar(x.placa).replace(/ /g, '') === placa,
              )
              return v
                ? {
                    ...atual,
                    cliente_nome: c.cliente.nome,
                    veiculo_codigo: v.codigo,
                    veiculo_descricao: atual.veiculo_descricao || `${v.marca} ${v.modelo}`.trim(),
                  }
                : atual
            })
          })
          .catch(() => {})
      })
      if (res.tipo_os_padrao) setTipoOs((atual) => atual || String(res.tipo_os_padrao))
    } catch (err) {
      console.error(err)
      setAgendamentos([])
      setErroLista('Falha ao falar com o Dealernet. Verifique a configuração da integração.')
    } finally {
      setCarregando(false)
    }
  }, [empresaId, data])

  useEffect(() => {
    setSelecionado(null)
    carregar()
  }, [carregar])

  // Reabre o atendimento de onde o consultor saiu para fazer o checklist.
  useEffect(() => {
    const codigo = codigoParaReabrir.current
    if (!codigo || carregando) return
    const alvo = agendamentos.find((a) => String(a.codigo) === codigo)
    if (!alvo) return
    codigoParaReabrir.current = null
    setParams({}, { replace: true })
    selecionar(alvo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agendamentos, carregando])

  /** Leva à Recepção com os dados do agendamento; ao salvar o checklist, volta para cá. */
  const fazerChecklist = (a: AgendamentoWF) => {
    if (!a.local_id) {
      toast.error('Atualize a agenda e tente de novo.')
      return
    }
    const celular = cliente?.contatos.find((t) => /cel/i.test(t.tipo)) ?? cliente?.contatos[0]
    const veiculo = cliente?.veiculos.find((v) => v.codigo === a.veiculo_codigo)
    const volta = `/agendamentos?data=${data}&codigo=${a.codigo}`
    navigate(`/recepcao?agendamento=${a.local_id}&volta=${encodeURIComponent(volta)}`, {
      state: {
        placa: a.placa,
        marca: veiculo?.marca ?? '',
        modelo: veiculo?.modelo ?? a.veiculo_descricao ?? '',
        ano: veiculo?.ano_modelo ? String(veiculo.ano_modelo) : '',
        cor: veiculo?.cor ?? '',
        km: a.km ? String(a.km) : veiculo?.km ? String(veiculo.km) : '',
        clienteNome: cliente?.nome ?? a.cliente_nome,
        clienteTelefone: celular ? `${celular.ddd}${celular.fone}`.replace(/\D/g, '') : '',
        clienteEmail: cliente?.email ?? '',
        consultorNome: a.consultor_nome,
      },
    })
  }

  // Tipos de O.S. e kits vêm do De/Para (Cadastro), já que o Dealernet não os lista.
  useEffect(() => {
    if (!empresaId) return
    deParaService
      .listar(empresaId)
      .then((itens) => {
        setDePara(itens)
        const padrao = itens.find((d) => d.tipo === 'tipo_os' && d.ativo && d.padrao)
        if (padrao) setTipoOs(padrao.codigo_dealernet)
      })
      .catch(() => setDePara([]))
      .finally(() => setDeParaCarregado(true))
  }, [empresaId])

  const tiposOs = useMemo(() => dePara.filter((d) => d.tipo === 'tipo_os' && d.ativo), [dePara])

  // Sem tipos no De/Para: a lista vem do Dealernet, para escolher pelo nome (e não pelo código).
  const [deParaCarregado, setDeParaCarregado] = useState(false)
  const [tiposDealernet, setTiposDealernet] = useState<
    { codigo: number; descricao: string; classificacao: string }[]
  >([])
  useEffect(() => {
    if (!empresaId || !deParaCarregado || tiposOs.length > 0) return
    let cancelado = false
    dealernetService
      .tiposOs(empresaId)
      .then((r) => {
        if (!cancelado && r.success) setTiposDealernet(r.tipos)
      })
      .catch(() => undefined)
    return () => {
      cancelado = true
    }
  }, [empresaId, deParaCarregado, tiposOs.length])
  const gruposTipos = useMemo(() => {
    const grupos = new Map<string, { codigo: number; descricao: string }[]>()
    for (const t of tiposDealernet) {
      const g = t.classificacao || 'Outros'
      grupos.set(g, [...(grupos.get(g) ?? []), t])
    }
    return [...grupos.entries()]
  }, [tiposDealernet])
  const kitsCadastrados = useMemo(() => dePara.filter((d) => d.tipo === 'kit'), [dePara])

  // Veículo do atendimento no cadastro do cliente (é de lá que vêm marca, modelo e ano).
  const veiculoCadastrado = useMemo(() => {
    if (!selecionado || !cliente) return null
    const placa = normalizar(selecionado.placa).replace(/ /g, '')
    return (
      cliente.veiculos.find(
        (v) =>
          v.codigo === selecionado.veiculo_codigo ||
          (!!placa && normalizar(v.placa).replace(/ /g, '') === placa),
      ) || null
    )
  }, [selecionado, cliente])

  // Só kits da marca da loja (cadastro da empresa): kit de outra montadora tem peças sem
  // preço na tabela da loja e a O.S. com ele é recusada pelo Dealernet.
  const marcaLoja = normalizar(empresaAtiva?.marca)
  const kitsDaLoja = useMemo(
    () =>
      marcaLoja
        ? kitsCadastrados.filter((k) => !k.marca || normalizar(k.marca) === marcaLoja)
        : kitsCadastrados,
    [kitsCadastrados, marcaLoja],
  )

  const marcasDeKit = useMemo(
    () => Array.from(new Set(kitsDaLoja.map((k) => (k.marca || '').trim()).filter(Boolean))).sort(),
    [kitsDaLoja],
  )

  // Com cadastro: marca, modelo, ano e km. Sem cadastro: todos os kits da marca escolhida.
  const kitsSugeridos = useMemo(
    () =>
      filtrarKits(
        kitsDaLoja,
        veiculoCadastrado
          ? {
              marca: veiculoCadastrado.marca,
              modelo: veiculoCadastrado.modelo,
              ano: veiculoCadastrado.ano_modelo,
              km: parseInt(kmVeiculo, 10) || 0,
            }
          : { marca: marcaEscolhida, km: parseInt(kmVeiculo, 10) || 0 },
      ),
    [kitsDaLoja, veiculoCadastrado, marcaEscolhida, kmVeiculo],
  )

  const contexto = useCallback(
    (a: AgendamentoWF): ContextoAtendimento => ({
      empresa_id: empresaId || '',
      tipo_os: parseInt(tipoOs, 10) || 0,
      cliente_codigo: a.cliente_codigo,
      // A agenda às vezes não traz o código do veículo: vale o do cadastro do cliente.
      veiculo_codigo:
        a.veiculo_codigo || (a.codigo === selecionado?.codigo ? veiculoCadastrado?.codigo || 0 : 0),
      modelo_codigo: a.modelo_codigo || (veiculoCadastrado?.modelo_codigo ?? 0),
    }),
    [empresaId, tipoOs, selecionado?.codigo, veiculoCadastrado],
  )

  // ------------------------------------------------------------------ vitrine de kits
  // Preço de cada kit sugerido no Tipo de O.S. escolhido (consulta do Dealernet em lotes).
  const [precosKits, setPrecosKits] = useState<Record<string, number>>({})
  useEffect(() => {
    setPrecosKits({})
  }, [tipoOs, selecionado?.codigo])
  const codigosSugeridos = kitsSugeridos.map((k) => k.kit.codigo_dealernet).join(',')
  useEffect(() => {
    if (!selecionado || !parseInt(tipoOs, 10) || !codigosSugeridos) return
    let cancelado = false
    let tentativas = 0
    const consultar = async () => {
      try {
        const r = await dealernetService.precosDeKits(
          contexto(selecionado),
          codigosSugeridos.split(',').map((c) => parseInt(c, 10)),
        )
        if (cancelado || !r.success) return
        setPrecosKits((atual) => ({ ...atual, ...r.precos }))
        if (r.pendentes > 0 && tentativas++ < 5)
          setTimeout(() => !cancelado && void consultar(), 800)
      } catch {
        // Sem preço, a vitrine continua ordenada pela km.
      }
    }
    void consultar()
    return () => {
      cancelado = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigosSugeridos, tipoOs, selecionado?.codigo])

  /** Por km (menor primeiro; sem km por último) e, na mesma km, do maior preço ao menor. */
  const ordenarVitrine = (lista: typeof kitsSugeridos) =>
    [...lista].sort((a, b) => {
      const kmA = a.kit.km || Number.MAX_SAFE_INTEGER
      const kmB = b.kit.km || Number.MAX_SAFE_INTEGER
      if (kmA !== kmB) return kmA - kmB
      const pA = precosKits[a.kit.codigo_dealernet] ?? -1
      const pB = precosKits[b.kit.codigo_dealernet] ?? -1
      if (pA !== pB) return pB - pA
      return a.kit.descricao.localeCompare(b.kit.descricao)
    })
  const kitsObrigatorios = ordenarVitrine(
    kitsSugeridos.filter((k) => tipoDoKit(k.kit) === 'obrigatorio'),
  )
  const kitsOpcionais = ordenarVitrine(kitsSugeridos.filter((k) => tipoDoKit(k.kit) === 'opcional'))

  /**
   * Busca no Dealernet o preço dos itens que não vieram de kit (kit já chega precificado).
   * `ids` limita aos serviços recém-alterados; `forcar` ignora o que o servidor tem em memória.
   * Cada serviço vai em um pedido próprio, em paralelo.
   */
  const precificar = async (
    a: AgendamentoWF,
    lista: ServicoItem[],
    opcoes: { ids?: string[]; forcar?: boolean; silencioso?: boolean } = {},
  ) => {
    const { ids, forcar = false, silencioso = false } = opcoes
    const ctx = contexto(a)
    if (!ctx.tipo_os) {
      if (!silencioso) toast.error('Informe o Tipo de O.S.: o preço no Dealernet depende dele.')
      return
    }
    const alvo = lista.filter((s) => !s.kit_codigo && (!ids || ids.includes(s.id)))
    if (alvo.length === 0) return

    setPrecificando(true)
    try {
      const respostas = await Promise.all(
        alvo.map((s) =>
          dealernetService
            .consultarPrecos(
              ctx,
              [{ referencia: s.referencia, codigo: s.codigo, quantidade: s.quantidade }],
              s.pecas.map((p) => ({
                referencia: p.referencia,
                codigo: p.codigo,
                quantidade: p.quantidade,
              })),
              forcar,
            )
            .then((res) => ({ s, res }))
            .catch(() => ({ s, res: null })),
        ),
      )

      const falhas = respostas.filter((r) => !r.res || !r.res.success)
      if (falhas.length > 0) {
        toast.error(
          falhas[0].res?.mensagem || 'Não foi possível consultar alguns preços no Dealernet.',
        )
      }

      // Aplica sobre o estado atual: o consultor pode ter mexido na lista enquanto consultava.
      setServicos((atual) =>
        atual.map((s) => {
          const r = respostas.find((x) => x.s.id === s.id)
          if (!r || !r.res || !r.res.success) return s
          const ps = r.res.servicos[0]
          const precoPeca = new Map(r.s.pecas.map((p, i) => [p.id, r.res!.pecas[i]]))
          return {
            ...s,
            codigo: ps?.codigo || s.codigo,
            descricao: ps?.descricao || s.descricao,
            ...(ps ? precoDoServico(s, ps) : {}),
            pecas: s.pecas.map((p) => {
              const pp = precoPeca.get(p.id)
              return pp ? { ...p, valor: pp.valor, estoque: pp.estoque, erro: pp.erro } : p
            }),
          }
        }),
      )
    } finally {
      setPrecificando(false)
    }
  }

  const selecionar = async (a: AgendamentoWF) => {
    setSelecionado(a)
    setOsAberta(null)
    setCliente(null)
    setPendencias([])
    setErroCliente('')
    setNovaPeca({})
    const kmConhecido = a.km || a.km_checklist || 0
    setKmVeiculo(kmConhecido ? String(kmConhecido) : '')
    // Veículo sem cadastro: a marca dos kits já vem com a da loja.
    setMarcaEscolhida(
      marcasDeKit.find((m) => normalizar(m) === marcaLoja) ??
        (marcaLoja ? (marcasDeKit[0] ?? '') : ''),
    )

    // Serviços e peças já previstos no agendamento entram como ponto de partida.
    const iniciais: ServicoItem[] = a.tmos.map((t) => ({
      id: novoId(),
      referencia: t.referencia,
      codigo: t.codigo,
      descricao: t.descricao,
      quantidade: t.quantidade || 1,
      tempo: t.tempo,
      valor: t.valor,
      erro: '',
      kit_codigo: t.kit_codigo || undefined,
      origem: 'agenda',
      pecas: (t.pecas || []).map((p) => ({
        id: novoId(),
        referencia: p.referencia,
        codigo: p.codigo,
        descricao: p.descricao,
        quantidade: p.quantidade || 1,
        valor: p.valor,
        estoque: null,
        erro: '',
      })),
    }))
    setServicos(iniciais)
    // Tipo de O.S. amarrado ao serviço do agendamento (TipoOS_Codigo do TMO) vale antes do
    // padrão da loja; sem ele (o Dealernet manda 0), fica o padrão.
    const tipoDaAgenda = a.tmos.find((t) => t.tipo_os > 0)?.tipo_os
    if (tipoDaAgenda) setTipoOs(String(tipoDaAgenda))

    if (!a.cliente_codigo) {
      precificar(a, iniciais, { silencioso: true })
      setErroCliente(
        'Este agendamento está em nome de um prospect, sem cadastro de cliente no Dealernet. Cadastre o cliente no Dealernet antes de abrir a O.S.',
      )
      return
    }
    if (!empresaId) return

    setConferindoCliente(true)
    try {
      const res = await dealernetService.conferirCliente(empresaId, a.cliente_codigo)
      if (res.success) {
        setCliente(res.cliente)
        setPendencias(res.pendencias)
        // Preço e O.S. precisam do código do veículo, que a agenda nem sempre traz.
        let comVeiculo = a
        if (!a.veiculo_codigo) {
          const placa = normalizar(a.placa).replace(/ /g, '')
          const v = res.cliente.veiculos.find(
            (x) => !!placa && normalizar(x.placa).replace(/ /g, '') === placa,
          )
          if (v) {
            comVeiculo = {
              ...a,
              veiculo_codigo: v.codigo,
              modelo_codigo: a.modelo_codigo || v.modelo_codigo,
            }
            setSelecionado((atual) =>
              atual && atual.codigo === a.codigo
                ? {
                    ...atual,
                    veiculo_codigo: v.codigo,
                    modelo_codigo: atual.modelo_codigo || v.modelo_codigo,
                    veiculo_descricao: atual.veiculo_descricao || `${v.marca} ${v.modelo}`.trim(),
                  }
                : atual,
            )
          }
        }
        if (!a.km) {
          const v = res.cliente.veiculos.find((x) => x.codigo === a.veiculo_codigo)
          if (v?.km) setKmVeiculo(String(v.km))
        }
        // O valor que veio na agenda é do Tipo de O.S. do agendamento; aqui passa a valer o
        // do Tipo de O.S. selecionado, já antes de abrir a O.S.
        precificar(comVeiculo, iniciais, { silencioso: true })
      } else {
        precificar(a, iniciais, { silencioso: true })
        setErroCliente(res.mensagem || 'Cliente não encontrado no Dealernet.')
      }
    } catch (err) {
      console.error(err)
      setErroCliente('Falha ao consultar o cadastro do cliente.')
    } finally {
      setConferindoCliente(false)
    }
  }

  // Trocar o Tipo de O.S. muda o preço de tudo: serviços, peças e kits são consultados de
  // novo no Dealernet para o tipo escolhido.
  const estadoAtual = useRef({ selecionado, servicos })
  estadoAtual.current = { selecionado, servicos }
  const tipoOsAnterior = useRef(tipoOs)
  useEffect(() => {
    if (tipoOsAnterior.current === tipoOs) return
    tipoOsAnterior.current = tipoOs
    const { selecionado: a, servicos: lista } = estadoAtual.current
    if (!a || lista.length === 0 || !parseInt(tipoOs, 10)) return

    precificar(a, lista)

    const kits = Array.from(new Set(lista.map((s) => s.kit_codigo).filter((k): k is number => !!k)))
    kits.forEach((codigo) => {
      dealernetService
        .consultarKit(contexto(a), codigo)
        .then((res) => {
          if (res.success && res.incluivel !== false) {
            setServicos((atual) => mesclarKit(atual, res.kit).lista)
            return
          }
          const motivo = `Kit ${codigo} sem preço no Tipo de O.S. ${tipoOs}: valores do tipo anterior.`
          setServicos((atual) =>
            atual.map((s) => (s.kit_codigo === codigo ? { ...s, erro: motivo } : s)),
          )
          toast.error(`O Dealernet não precificou o kit ${codigo} no Tipo de O.S. ${tipoOs}`, {
            description: res.mensagem || res.aviso,
          })
        })
        .catch(() => {})
    })
    // Só reage à troca do tipo; o restante é lido do estado mais recente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipoOs])

  const alterarTempo = (id: string, texto: string) => {
    const limpo = texto.replace(/[^0-9.,]/g, '')
    const tempo = parseFloat(limpo.replace(',', '.'))
    setServicos((atual) =>
      atual.map((s) => {
        if (s.id !== id) return s
        if (!(tempo > 0)) return { ...s, tempo_texto: limpo }
        return {
          ...s,
          tempo_texto: limpo,
          tempo,
          tempo_editado: true,
          // Sem valor/hora ainda (preço não consultado), o valor é corrigido na próxima consulta.
          valor: s.valor_hora ? arredondar(tempo * s.valor_hora) : s.valor,
        }
      }),
    )
  }

  // Busca de kit por código ou descrição: kits do De/Para da marca da loja (o webservice
  // do Dealernet não lista kits). Código numérico que não está no De/Para vai direto.
  const opcoesKit = useMemo<OpcaoBusca[]>(() => {
    const termo = normalizar(codigoKit)
    if (termo.length < 2) return []
    return kitsDaLoja
      .filter(
        (k) =>
          k.ativo &&
          (normalizar(k.descricao).includes(termo) || k.codigo_dealernet.startsWith(termo)),
      )
      .slice(0, 30)
      .map((k) => ({
        chave: k.codigo_dealernet,
        titulo: k.codigo_dealernet,
        subtitulo: [k.descricao, k.modelo, k.km ? `${k.km.toLocaleString('pt-BR')} km` : '']
          .filter(Boolean)
          .join(' · '),
      }))
  }, [codigoKit, kitsDaLoja])

  const confirmarKitDigitado = () => {
    const texto = codigoKit.trim()
    if (/^\d+$/.test(texto)) void adicionarKit(texto)
    else if (opcoesKit.length === 1) void adicionarKit(opcoesKit[0].chave)
    else if (opcoesKit.length > 1) toast.info('Escolha o kit na lista.')
    else toast.error('Nenhum kit com essa descrição. Informe o número do kit.')
  }

  // Busca de TMO no Dealernet por descrição ou referência, com espera curta entre teclas.
  const [opcoesTmo, setOpcoesTmo] = useState<OpcaoBusca[]>([])
  const [buscandoTmo, setBuscandoTmo] = useState(false)
  useEffect(() => {
    const termo = refTmo.trim()
    if (!empresaId || termo.length < 2) {
      setOpcoesTmo([])
      return
    }
    let cancelado = false
    const timer = setTimeout(async () => {
      setBuscandoTmo(true)
      try {
        const r = await dealernetService.buscarTmo(empresaId, termo)
        if (!cancelado)
          setOpcoesTmo(
            (r.tmos || []).map((t) => ({
              chave: t.referencia,
              titulo: t.referencia,
              subtitulo: t.descricao,
            })),
          )
      } catch {
        if (!cancelado) setOpcoesTmo([])
      } finally {
        if (!cancelado) setBuscandoTmo(false)
      }
    }, 400)
    return () => {
      cancelado = true
      clearTimeout(timer)
    }
  }, [refTmo, empresaId])

  const confirmarTmoDigitado = () => {
    const texto = refTmo.trim()
    if (!texto) return
    const exato = opcoesTmo.find((o) => o.chave.toUpperCase() === texto.toUpperCase())
    // Sem espaço vale como referência; descrição precisa ser escolhida na lista.
    if (exato) void adicionarTmo(exato.chave)
    else if (!/\s/.test(texto)) void adicionarTmo(texto)
    else if (opcoesTmo.length === 1) void adicionarTmo(opcoesTmo[0].chave)
    else toast.info('Escolha o serviço na lista.')
  }

  const adicionarTmo = async (referenciaEscolhida?: string) => {
    const referencia = (referenciaEscolhida ?? refTmo).trim()
    if (!selecionado || !referencia) return
    if (servicos.some((s) => s.referencia.toUpperCase() === referencia.toUpperCase())) {
      toast.info('Esse serviço já está na lista.')
      return
    }
    const lista: ServicoItem[] = [
      ...servicos,
      {
        id: novoId(),
        referencia,
        descricao: '',
        quantidade: 1,
        tempo: 0,
        valor: 0,
        erro: '',
        origem: 'manual',
        pecas: [],
      },
    ]
    setServicos(lista)
    setRefTmo('')
    await precificar(selecionado, lista, { ids: [lista[lista.length - 1].id] })
  }

  const aplicarKit = (kit: KitWF, aviso: string) => {
    const { lista, mantidos, precosAlterados } = mesclarKit(servicos, kit)
    setServicos(lista)

    const partes: string[] = []
    if (mantidos > 0) partes.push(`${mantidos} serviço(s) do atendimento mantido(s)`)
    if (precosAlterados.length > 0) partes.push(`preço atualizado — ${precosAlterados.join('; ')}`)
    const ultimoAviso = aviso.split(/\r?\n/).filter(Boolean).slice(-1)[0]
    if (ultimoAviso) partes.push(ultimoAviso)

    const titulo = `Kit ${kit.codigo} — ${kit.descricao} adicionado`
    const opcoes = partes.length > 0 ? { description: partes.join('. ') } : undefined
    if (aviso || precosAlterados.length > 0) toast.warning(titulo, opcoes)
    else toast.success(titulo, opcoes)
  }

  const adicionarKit = async (codigoDoKit?: string) => {
    const codigo = parseInt(codigoDoKit ?? codigoKit, 10)
    if (!selecionado || !codigo) return
    const ctx = contexto(selecionado)
    if (!ctx.tipo_os) {
      toast.error('Informe o Tipo de O.S. antes de consultar o kit.')
      return
    }
    setBuscandoKit(true)
    try {
      const res = await dealernetService.consultarKit(ctx, codigo)
      if (!res.success) {
        toast.error(res.mensagem || 'Kit não encontrado no Dealernet.')
        return
      }
      const kit = res.kit
      setCodigoKit('')

      // O Dealernet já avisou que não aceita este kit nesta loja: não adianta colocar na
      // lista, a abertura da O.S. seria recusada com o mesmo motivo.
      if (res.incluivel === false) {
        // O motivo vem resumido do servidor; a mensagem completa do Dealernet (uma linha por
        // peça sem preço) fica só no console, para não cobrir a tela.
        if (res.aviso) console.warn(`Kit ${kit.codigo}:`, res.aviso)
        toast.error(`Kit ${kit.codigo} — ${kit.descricao} não pode ser incluído`, {
          description: res.motivo || 'O Dealernet não aceita este kit neste atendimento.',
          duration: 12000,
        })
        return
      }

      // TMO do agendamento diferente do TMO do kit: o kit muda o que foi combinado com o
      // cliente, então o consultor confirma o novo preço antes de os itens entrarem.
      const previstos = servicos.filter((x) => x.origem === 'agenda' && !x.kit_codigo)
      const coincide = previstos.some((x) => kit.tmos.some((t) => mesmoTmo(x, t)))
      if (previstos.length > 0 && !coincide) {
        setKitPendente({ kit, aviso: res.aviso || '' })
        return
      }
      aplicarKit(kit, res.aviso || '')
    } catch (err) {
      console.error(err)
      toast.error('Falha ao consultar o kit no Dealernet.')
    } finally {
      setBuscandoKit(false)
    }
  }

  // ------------------------------------------------------------------ kit do TMO
  // TMO avulso (do agendamento ou incluído à mão) que faz parte de um kit cadastrado: o
  // sistema pergunta se o consultor quer associar o kit. Cada TMO é perguntado uma vez.
  const [sugestaoKit, setSugestaoKit] = useState<{
    referencia: string
    descricao: string
    kits: KitDoTmo[]
  } | null>(null)
  const perguntados = useRef<Set<string>>(new Set())
  useEffect(() => {
    perguntados.current = new Set()
    setSugestaoKit(null)
  }, [selecionado?.codigo])

  const referenciasAvulsas = useMemo(
    () =>
      servicos
        .filter((x) => !x.kit_codigo && x.referencia)
        .map((x) => x.referencia.trim().toUpperCase())
        .filter((r, i, todos) => todos.indexOf(r) === i)
        .sort()
        .join('|'),
    [servicos],
  )

  useEffect(() => {
    if (!selecionado || !parseInt(tipoOs, 10) || sugestaoKit) return
    const refs = referenciasAvulsas.split('|').filter((r) => r && !perguntados.current.has(r))
    if (refs.length === 0) return
    let cancelado = false
    let tentativas = 0
    const consultar = async () => {
      try {
        const r = await dealernetService.kitsDoTmo(contexto(selecionado), refs)
        if (cancelado || !r.success) return
        // Kits que servem para o veículo (marca, modelo, ano) vêm primeiro; se nenhum servir,
        // mostra todos os que contêm o TMO.
        const veiculo = veiculoCadastrado
          ? {
              marca: veiculoCadastrado.marca,
              modelo: veiculoCadastrado.modelo,
              ano: veiculoCadastrado.ano_modelo,
              km: parseInt(kmVeiculo, 10) || 0,
            }
          : { marca: marcaEscolhida, km: parseInt(kmVeiculo, 10) || 0 }
        for (const ref of refs) {
          const doTmo = r.kits.filter((k) => k.tmos_coincidentes.includes(ref))
          if (!doTmo.length) continue
          const cadastros = kitsDaLoja.filter((k) =>
            doTmo.some((d) => String(d.kit_codigo) === k.codigo_dealernet),
          )
          const servem = filtrarKits(cadastros, veiculo).map((x) => x.kit.codigo_dealernet)
          const ordenados = servem.length
            ? servem
                .map((c) => doTmo.find((d) => String(d.kit_codigo) === c))
                .filter((k): k is KitDoTmo => !!k)
            : doTmo
          const servico = servicos.find((x) => x.referencia.trim().toUpperCase() === ref)
          perguntados.current.add(ref)
          setSugestaoKit({ referencia: ref, descricao: servico?.descricao || '', kits: ordenados })
          return
        }
        // Composição de alguns kits ainda sendo lida: consulta de novo em seguida.
        if (r.pendentes > 0 && tentativas++ < 5) {
          setTimeout(() => !cancelado && void consultar(), 1500)
          return
        }
        refs.forEach((ref) => perguntados.current.add(ref))
      } catch {
        // Sem sugestão: o consultor continua podendo incluir o kit pela busca.
      }
    }
    const timer = setTimeout(() => void consultar(), 600)
    return () => {
      cancelado = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selecionado?.codigo, tipoOs, referenciasAvulsas, sugestaoKit])

  const adicionarPeca = async (servicoId: string, escolhida?: PecaEscolhida) => {
    const entrada = novaPeca[servicoId]
    const referencia = (escolhida?.referencia ?? entrada?.referencia ?? '').trim()
    if (!selecionado || !referencia) return
    const servico = servicos.find((x) => x.id === servicoId)
    if (servico?.pecas.some((p) => p.referencia.toUpperCase() === referencia.toUpperCase())) {
      toast.info('Essa peça já está neste serviço.')
      return
    }
    const quantidade = parseFloat((entrada?.quantidade || '1').replace(',', '.')) || 1
    const lista = servicos.map((s) =>
      s.id === servicoId
        ? {
            ...s,
            pecas: [
              ...s.pecas,
              {
                id: novoId(),
                referencia,
                // Escolhida na busca: já tem o código interno, então o preço vem na hora.
                codigo: escolhida?.codigo,
                descricao: escolhida?.descricao ?? '',
                quantidade,
                valor: 0,
                estoque: null,
                erro: '',
              },
            ],
          }
        : s,
    )
    setServicos(lista)
    setNovaPeca((atual) => ({ ...atual, [servicoId]: { referencia: '', quantidade: '1' } }))
    await precificar(selecionado, lista, { ids: [servicoId] })
  }

  const removerServico = (id: string) => setServicos((atual) => atual.filter((s) => s.id !== id))
  const removerPeca = (servicoId: string, pecaId: string) =>
    setServicos((atual) =>
      atual.map((s) =>
        s.id === servicoId ? { ...s, pecas: s.pecas.filter((p) => p.id !== pecaId) } : s,
      ),
    )

  const totais = useMemo(() => {
    let maoDeObra = 0
    let pecas = 0
    for (const s of servicos) {
      maoDeObra += s.valor * s.quantidade
      for (const p of s.pecas) pecas += p.valor * p.quantidade
    }
    return { maoDeObra, pecas, total: maoDeObra + pecas }
  }, [servicos])

  /** Serviços, peças e kits da tela no formato do Dealernet (O.S. e orçamento). */
  const dadosDoAtendimento = (a: AgendamentoWF): DadosAtendimento => ({
    agendamento_codigo: a.codigo,
    placa: a.placa,
    km: parseInt(kmVeiculo, 10) || a.km,
    consultor_codigo: a.consultor_codigo,
    observacao: a.observacao,
    servicos: servicos.map((s) => ({
      referencia: s.referencia,
      codigo: s.codigo,
      tempo: s.tempo,
      quantidade: s.quantidade,
      kit_codigo: s.kit_codigo,
      pecas: s.pecas.map((p) => ({ referencia: p.referencia, quantidade: p.quantidade })),
    })),
  })

  const abrirOS = async () => {
    if (!selecionado) return
    // Clique duplo: a segunda chamada é ignorada antes mesmo de o botão ficar cinza.
    if (emAndamento.current.has('abrir_os')) return
    emAndamento.current.add('abrir_os')
    setAbrindoOS(true)
    try {
      const res = await dealernetService.abrirOS(
        contexto(selecionado),
        dadosDoAtendimento(selecionado),
      )
      if (res.success) {
        setOsAberta(res.os_codigo)
        // O agendamento fica marcado com a O.S.: não abre uma segunda.
        const numero = String(res.os_codigo)
        const vist = res.vistoria
        const extra: Partial<AgendamentoWF> = {
          os_dealernet: numero,
          // O primeiro orçamento foi convertido nesta O.S.
          orcamentos: (selecionado.orcamentos ?? []).map((o) =>
            !o.complementar && !o.os ? { ...o, os: numero } : o,
          ),
          vistoria_dealernet: vist?.success ? String(vist.vistoria) : undefined,
          vistoria_mensagem: vist?.mensagem,
        }
        setSelecionado((atual) => (atual ? { ...atual, ...extra } : atual))
        setAgendamentos((lista) =>
          lista.map((a) => (a.codigo === selecionado.codigo ? { ...a, ...extra } : a)),
        )
        toast.success(res.mensagem || `O.S. ${res.os_codigo} aberta no Dealernet.`)
        if (res.aviso) toast.warning('Confira a O.S. no Dealernet', { description: res.aviso })
        if (vist && !vist.success) {
          toast.error('A vistoria não foi gravada no Dealernet', { description: vist.mensagem })
        } else if (vist?.success) {
          toast.success(vist.mensagem)
        }
      } else if (res.ja_aberta) {
        toast.error(res.mensagem || 'Este agendamento já gerou uma O.S.')
        carregar()
      } else if (res.corrigir === 'km') {
        // KM recusado pelo Dealernet (ou não informado): o consultor corrige no campo e tenta
        // de novo.
        if (res.km) setKmVeiculo(String(res.km))
        toast.error('Corrija o KM do veículo', { description: res.mensagem })
        const campo = (document.getElementById('km-veiculo') ||
          document.getElementById('km-orcamento')) as HTMLInputElement | null
        campo?.scrollIntoView({ block: 'center' })
        campo?.focus()
        campo?.select()
      } else {
        toast.error('O Dealernet não abriu a O.S.', { description: res.mensagem })
      }
    } catch (err) {
      console.error(err)
      toast.error('Falha ao enviar a O.S. para o Dealernet.')
    } finally {
      emAndamento.current.delete('abrir_os')
      setAbrindoOS(false)
      setConfirmarOS(false)
    }
  }

  const [enviandoVistoria, setEnviandoVistoria] = useState(false)
  const reenviarVistoria = async () => {
    if (!selecionado || !empresaId) return
    setEnviandoVistoria(true)
    try {
      const r = await dealernetService.enviarVistoria(
        empresaId,
        selecionado.codigo,
        selecionado.veiculo_codigo,
        selecionado.placa,
      )
      const extra = {
        vistoria_dealernet: r.success ? String(r.vistoria) : selecionado.vistoria_dealernet,
        vistoria_mensagem: r.mensagem,
      }
      setSelecionado((atual) => (atual ? { ...atual, ...extra } : atual))
      setAgendamentos((lista) =>
        lista.map((a) => (a.codigo === selecionado.codigo ? { ...a, ...extra } : a)),
      )
      if (r.success) toast.success(r.mensagem)
      else toast.error('A vistoria não foi gravada no Dealernet', { description: r.mensagem })
    } catch (err) {
      console.error(err)
      toast.error('Falha ao enviar a vistoria ao Dealernet.')
    } finally {
      setEnviandoVistoria(false)
    }
  }

  // ------------------------------------------------------------------ orçamento
  // Gerado no Dealernet com os itens da tela; o e-mail ao cliente sai pelo próprio
  // Dealernet, com o modelo de orçamento da loja. O primeiro orçamento do atendimento vira
  // a O.S.; os seguintes são complementares e, autorizados, entram na O.S. já aberta.
  const [dialogOrcamento, setDialogOrcamento] = useState(false)
  const [gerandoOrcamento, setGerandoOrcamento] = useState(false)
  const [validadeOrcamento, setValidadeOrcamento] = useState('7')
  // Prazo de entrega em dias: obrigatório no orçamento do Dealernet.
  const [prazoEntrega, setPrazoEntrega] = useState('1')
  // Orçamento complementar: foto(s) e motivo de cada serviço, para o cliente entender por
  // que está recebendo um novo orçamento. Fotos obrigatórias.
  const [evidencias, setEvidencias] = useState<Record<string, { motivo: string; fotos: string[] }>>(
    {},
  )
  const [enviandoEvidencia, setEnviandoEvidencia] = useState('')
  const adicionarFotosEvidencia = async (referencia: string, arquivos: File[]) => {
    setEnviandoEvidencia(referencia)
    try {
      for (const arquivo of arquivos.slice(0, 4)) {
        const ref = await fotoService.salvar(arquivo, {
          empresaId: empresaId || undefined,
          origem: 'item',
          placa: selecionado?.placa,
        })
        if (!ref.startsWith('pbfile:')) {
          toast.error('Sem conexão: a foto do orçamento complementar precisa ser enviada agora.')
          continue
        }
        setEvidencias((atual) => ({
          ...atual,
          [referencia]: {
            motivo: atual[referencia]?.motivo || '',
            fotos: [...(atual[referencia]?.fotos || []), ref].slice(0, 4),
          },
        }))
      }
    } catch {
      toast.error('Não foi possível anexar a foto.')
    } finally {
      setEnviandoEvidencia('')
    }
  }

  // Orçamento aberto na prévia (envio por e-mail e impressão).
  const [previaOrcamento, setPreviaOrcamento] = useState<string | null>(null)

  // Pedidos de assinatura digital dos orçamentos deste agendamento (o mais recente vale).
  const [assinaturas, setAssinaturas] = useState<Assinatura[]>([])
  const carregarAssinaturas = useCallback(async () => {
    if (!empresaId || !selecionado) return setAssinaturas([])
    try {
      setAssinaturas(await assinaturaService.doAgendamento(empresaId, selecionado.codigo))
    } catch {
      setAssinaturas([])
    }
  }, [empresaId, selecionado])
  useEffect(() => {
    void carregarAssinaturas()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId, selecionado?.codigo])
  // Enquanto houver assinatura pendente, confere a cada 30 s se o cliente já respondeu.
  const temAssinaturaPendente = assinaturas.some((a) => a.status === 'pendente')
  useEffect(() => {
    if (!temAssinaturaPendente) return
    const timer = setInterval(() => void carregarAssinaturas(), 30000)
    return () => clearInterval(timer)
  }, [temAssinaturaPendente, carregarAssinaturas])
  const assinaturaDo = (codigo: string, tipo: 'orcamento' | 'os' = 'orcamento') =>
    assinaturas.find(
      (a) => a.tipo === tipo && a.referencia === codigo && a.status !== 'cancelado',
    ) ?? null
  const [previaOS, setPreviaOS] = useState(false)
  const telefoneCliente = (() => {
    const c =
      cliente?.contatos.find((t) => /cel/i.test(t.tipo) && t.fone) ??
      cliente?.contatos.find((t) => t.fone)
    return c ? `${c.ddd}${c.fone}`.replace(/\D/g, '') : ''
  })()
  const [incluindoOrcamento, setIncluindoOrcamento] = useState('')
  // Situação da autorização gravada em cada orçamento do Dealernet (vale na conversão).
  const [situacaoOrcamentos, setSituacaoOrcamentos] = useState<
    Record<string, ItensOrcamentoWF['contagem'] | null>
  >({})
  useEffect(() => {
    setSituacaoOrcamentos({})
  }, [selecionado?.codigo])

  const orcamentos: OrcamentoAgendamento[] = selecionado?.orcamentos ?? []
  const orcamentoPrincipal = orcamentos.find((o) => !o.complementar) ?? orcamentos[0] ?? null
  // Complementar só depois do primeiro orçamento. Com a O.S. aberta sem orçamento, o primeiro
  // continua sendo o principal e, autorizado, entra na O.S.
  const proximoComplementar = orcamentos.length > 0

  const autorizacaoCompleta = (codigo: string) => {
    const c = situacaoOrcamentos[codigo]
    return !!c && c.PEN === 0 && c.AUT > 0
  }

  const atualizarAgendamento = (codigo: number, extra: Partial<AgendamentoWF>) => {
    setSelecionado((atual) => (atual && atual.codigo === codigo ? { ...atual, ...extra } : atual))
    setAgendamentos((lista) => lista.map((a) => (a.codigo === codigo ? { ...a, ...extra } : a)))
  }

  const abrirDialogOrcamento = () => {
    setEvidencias({})
    setDialogOrcamento(true)
  }
  const faltamFotosComplementar =
    proximoComplementar && servicos.some((x) => !evidencias[x.referencia]?.fotos.length)

  const gerarOrcamento = async () => {
    if (!selecionado) return
    // Clique duplo: a segunda chamada é ignorada antes mesmo de o botão ficar cinza.
    if (emAndamento.current.has('orcamento')) return
    emAndamento.current.add('orcamento')
    setGerandoOrcamento(true)
    try {
      const res = await dealernetService.gerarOrcamento(contexto(selecionado), {
        ...dadosDoAtendimento(selecionado),
        validade_dias: parseInt(validadeOrcamento, 10) || 7,
        prazo_entrega_dias: parseInt(prazoEntrega, 10) || 0,
        evidencias: proximoComplementar
          ? servicos.map((x) => ({
              referencia: x.referencia,
              descricao: x.descricao,
              motivo: evidencias[x.referencia]?.motivo || '',
              fotos: evidencias[x.referencia]?.fotos || [],
            }))
          : undefined,
        // O envio é feito na prévia, depois que o consultor confere o orçamento.
        enviar_email: false,
        email: cliente?.email || undefined,
      })
      if (!res.success) {
        toast.error('O Dealernet não gerou o orçamento', { description: res.mensagem })
        return
      }
      atualizarAgendamento(selecionado.codigo, {
        orcamentos: res.orcamentos,
        orcamento_dealernet: res.complementar
          ? selecionado.orcamento_dealernet
          : String(res.orcamento_codigo),
      })
      // Os itens foram para o orçamento: a tela fica livre para o próximo (complementar).
      setServicos([])
      toast.success(res.mensagem)
      setDialogOrcamento(false)
      // Prévia do orçamento gravado, para enviar ao cliente ou imprimir.
      setPreviaOrcamento(String(res.orcamento_codigo))
    } catch (err) {
      console.error(err)
      toast.error('Falha ao gerar o orçamento no Dealernet.')
    } finally {
      emAndamento.current.delete('orcamento')
      setGerandoOrcamento(false)
    }
  }

  const incluirNaOS = async (codigo: string) => {
    if (!selecionado || !empresaId) return
    const ok = await confirmar({
      titulo: 'Incluir o orçamento na O.S.?',
      texto:
        'Os itens que o cliente autorizou entram na O.S. aberta no Dealernet. Depois disso, o orçamento não pode ser incluído de novo.',
      resumo: [
        `Orçamento complementar ${codigo}`,
        `O.S. ${selecionado.os_numero || selecionado.os_dealernet || osAberta || ''}`.trim(),
      ],
      confirmar: 'Incluir na O.S.',
    })
    if (!ok) return
    // Clique duplo: a segunda chamada é ignorada antes mesmo de o botão ficar cinza.
    if (emAndamento.current.has('incluir_os')) return
    emAndamento.current.add('incluir_os')
    setIncluindoOrcamento(codigo)
    try {
      const r = await dealernetService.incluirOrcamentoNaOS(
        empresaId,
        selecionado.codigo,
        codigo,
        parseInt(kmVeiculo, 10) || selecionado.km,
      )
      if (r.orcamentos?.length)
        atualizarAgendamento(selecionado.codigo, { orcamentos: r.orcamentos })
      if (r.success) toast.success(r.mensagem)
      else toast.error('O orçamento não entrou na O.S.', { description: r.mensagem })
      if (r.aviso) toast.warning('Confira a O.S. no Dealernet', { description: r.aviso })
    } catch (err) {
      console.error(err)
      toast.error('Falha ao incluir o orçamento na O.S.')
    } finally {
      emAndamento.current.delete('incluir_os')
      setIncluindoOrcamento('')
    }
  }

  const osDoAgendamento = osAberta ? String(osAberta) : selecionado?.os_dealernet || ''
  // Orçamento: depois do checklist, com itens e Tipo de O.S. escolhidos. Com O.S. aberta
  // continua liberado: os novos saem como complementares.
  // Tudo o que o orçamento exige (travas do sistema + campos obrigatórios do Dealernet),
  // mostrado na tela em vez de só desativar o botão.
  const pendenciasOrcamento: string[] = []
  if (selecionado) {
    if (!selecionado.cliente_codigo)
      pendenciasOrcamento.push('Cliente sem cadastro no Dealernet (agendamento de prospect).')
    if (!(selecionado.veiculo_codigo || veiculoCadastrado?.codigo))
      pendenciasOrcamento.push(
        cliente
          ? 'Veículo sem cadastro no Dealernet para este cliente.'
          : 'Aguardando o cadastro do cliente para identificar o veículo.',
      )
    if (!selecionado.checklist_ok)
      pendenciasOrcamento.push(
        selecionado.checklist_pendentes !== undefined && selecionado.checklist_pendentes > 0
          ? `Checklist de entrada com ${selecionado.checklist_pendentes} item(ns) sem verificação.`
          : 'Checklist de entrada não feito.',
      )
    if (!parseInt(tipoOs, 10)) pendenciasOrcamento.push('Tipo de O.S. não escolhido.')
    if (servicos.length === 0) pendenciasOrcamento.push('Nenhum serviço, peça ou kit selecionado.')
    if (!(parseInt(kmVeiculo, 10) || selecionado.km || selecionado.km_checklist))
      pendenciasOrcamento.push('KM atual do veículo não informado.')
    const semTempo = servicos.filter((x) => !x.kit_codigo && !x.tempo && x.erro)
    if (semTempo.length)
      pendenciasOrcamento.push(
        `Sem tempo/preço no Dealernet: ${semTempo.map((x) => x.referencia).join(', ')}.`,
      )
  }
  const podeOrcar = !!selecionado && pendenciasOrcamento.length === 0

  // Com orçamento, a O.S. é a conversão do primeiro: só abre com a resposta do cliente
  // gravada (nenhum item pendente e ao menos um autorizado).
  const orcamentoPendente = !!orcamentoPrincipal && !autorizacaoCompleta(orcamentoPrincipal.codigo)

  const podeAbrir =
    !!selecionado &&
    !!selecionado.cliente_codigo &&
    !!selecionado.checklist_ok &&
    (orcamentoPrincipal ? !orcamentoPendente : servicos.length > 0) &&
    (orcamentoPrincipal ? true : !!parseInt(tipoOs, 10)) &&
    !osDoAgendamento

  // Etapas do atendimento, com o que falta em cada uma (indicador no topo do painel).
  const assinaturaOS = osDoAgendamento ? assinaturaDo(osDoAgendamento, 'os') : null
  const etapas: Etapa[] = selecionado
    ? [
        {
          id: 'checklist',
          nome: 'Checklist',
          alvo: 'secao-checklist',
          feita: !!selecionado.checklist_ok || !!osDoAgendamento,
          dica: 'Faça o checklist de entrada do veículo (botão "Fazer checklist").',
        },
        {
          id: 'servicos',
          nome: 'Serviços e peças',
          alvo: 'secao-servicos',
          feita: servicos.length > 0 || orcamentos.length > 0 || !!osDoAgendamento,
          dica: 'Escolha o Tipo de O.S. e inclua o kit, os serviços e as peças.',
        },
        {
          id: 'orcamento',
          nome: 'Orçamento',
          alvo: 'secao-finalizar',
          opcional: true,
          feita: orcamentos.length > 0,
        },
        {
          id: 'aprovacao',
          nome: 'Aprovação do cliente',
          alvo: 'secao-finalizar',
          opcional: !orcamentoPrincipal,
          feita: !!orcamentoPrincipal && (!orcamentoPendente || !!osDoAgendamento),
          dica: 'Registre o que o cliente autorizou e clique em "Gravar autorização".',
        },
        {
          id: 'os',
          nome: 'Abrir O.S.',
          alvo: 'secao-finalizar',
          feita: !!osDoAgendamento,
          dica: 'Confira os itens e clique em "Abrir O.S.".',
        },
        {
          id: 'assinatura',
          nome: 'Assinatura',
          alvo: 'secao-finalizar',
          feita: assinaturaOS?.status === 'assinado',
          dica: 'Peça a assinatura do cliente em "Documento da O.S. · imprimir · assinar".',
        },
      ]
    : []

  const termoBusca = busca.trim().toUpperCase()
  const semSinal = (t: string) => t.replace(/[^A-Z0-9]/g, '')
  const visiveis = termoBusca
    ? agendamentos.filter(
        (a) =>
          (semSinal(termoBusca) && semSinal(a.placa || '').includes(semSinal(termoBusca))) ||
          (a.cliente_nome || '').toUpperCase().includes(termoBusca),
      )
    : agendamentos

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Agendamentos</h1>
          <p className="text-base text-slate-700 mt-1">
            Escolha o dia e toque no cliente. O sistema mostra, passo a passo, o que fazer em cada
            atendimento.
          </p>
        </div>
      </div>

      {/* Faixa azul: busca por placa ou cliente, o dia, o tipo de O.S. e Atualizar. */}
      <FaixaLista
        busca={{
          valor: busca,
          mudar: setBusca,
          placeholder: 'Pesquisa por placa ou cliente',
        }}
        resumo={
          <>
            Agendamentos do dia {data.split('-').reverse().join('/')}
            {!carregando && !erroLista ? ` · ${agendamentos.length} agendado(s)` : ''}
          </>
        }
        anterior={{ onClick: () => setData(somarDias(data, -1)), rotulo: 'Dia anterior' }}
        proximo={{ onClick: () => setData(somarDias(data, 1)), rotulo: 'Próximo dia' }}
      >
        <Label htmlFor="data-agenda" className="sr-only">
          Data
        </Label>
        <Input
          id="data-agenda"
          type="date"
          value={data}
          onChange={(e) => e.target.value && setData(e.target.value)}
          className="w-44 bg-white"
        />
        <Label htmlFor="tipo-os" className="sr-only">
          Tipo de O.S.
        </Label>
        <div className="[&_button]:bg-white [&_input]:bg-white [&_p]:text-blue-100">
          {tiposOs.length > 0 ? (
            <Select value={tipoOs} onValueChange={setTipoOs}>
              <SelectTrigger id="tipo-os" className="w-52">
                <SelectValue placeholder="Selecione" />
              </SelectTrigger>
              <SelectContent>
                {tiposOs.map((t) => (
                  <SelectItem key={t.id} value={t.codigo_dealernet}>
                    {t.codigo_dealernet} — {t.descricao}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : tiposDealernet.length > 0 ? (
            <Select value={tipoOs} onValueChange={setTipoOs}>
              <SelectTrigger id="tipo-os" className="w-64 max-w-full">
                <SelectValue placeholder="Selecione o tipo de O.S." />
              </SelectTrigger>
              <SelectContent>
                {/* O tipo que veio da agenda pode não estar ativo na lista da loja. */}
                {tipoOs && !tiposDealernet.some((t) => String(t.codigo) === tipoOs) && (
                  <SelectItem value={tipoOs}>{tipoOs} (da agenda)</SelectItem>
                )}
                {gruposTipos.map(([grupo, tipos]) => (
                  <SelectGroup key={grupo}>
                    <SelectLabel>{grupo}</SelectLabel>
                    {tipos.map((t) => (
                      <SelectItem key={t.codigo} value={String(t.codigo)}>
                        {t.descricao}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="space-y-1">
              <Input
                id="tipo-os"
                inputMode="numeric"
                placeholder="Número"
                aria-describedby="tipo-os-ajuda"
                value={tipoOs}
                onChange={(e) => setTipoOs(e.target.value.replace(/\D/g, ''))}
                className="w-28 font-mono"
              />
              <p id="tipo-os-ajuda" className="max-w-[16rem] text-xs text-slate-600">
                Para escolher pelo nome, cadastre os tipos em Cadastro &gt; Códigos Dealernet.
              </p>
            </div>
          )}
        </div>
        <Button
          onClick={carregar}
          disabled={carregando}
          className="gap-2 bg-[#0A2E5C] text-white hover:bg-[#0d3a75] border border-white/30"
        >
          <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin' : ''}`} />
          Atualizar
        </Button>
      </FaixaLista>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        {/* Lista do dia */}
        <div className="space-y-3">
          {!carregando && !erroLista && agendamentos.length > 0 && (
            <p className="text-sm font-bold text-slate-700" aria-live="polite">
              {termoBusca
                ? `${visiveis.length} de ${agendamentos.length} agendado(s) com "${busca.trim()}"`
                : `${agendamentos.length} agendado(s) em ${data.split('-').reverse().join('/')}`}
            </p>
          )}
          {carregando ? (
            <p className="text-sm text-slate-600">Consultando a agenda no Dealernet...</p>
          ) : erroLista ? (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900 flex gap-2">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{erroLista}</span>
            </div>
          ) : agendamentos.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
              <CalendarClock className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm text-slate-600">
                Nenhum agendamento confirmado ou em aberto nesta data
                {totalNoDia > 0 ? ` (${totalNoDia} cancelado(s) ou encerrado(s)).` : '.'}
              </p>
            </div>
          ) : (
            visiveis.map((a) => {
              const ativo = selecionado?.codigo === a.codigo
              return (
                <button
                  key={a.codigo}
                  type="button"
                  onClick={() => selecionar(a)}
                  className={`w-full text-left bg-white rounded-xl border-l-4 border p-4 space-y-2 transition-colors ${
                    ativo
                      ? 'border-[#0A2E5C] border-l-[#0A2E5C] bg-blue-50/60 shadow-sm'
                      : 'border-slate-200 border-l-transparent hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                      {horaDe(a.data)}
                      <span
                        className={`text-xs font-bold rounded-full px-2 py-0.5 ${
                          a.os_finalizada
                            ? 'bg-emerald-50 text-emerald-700'
                            : a.os_dealernet
                              ? 'bg-blue-50 text-blue-700'
                              : a.status === 'CON'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {situacaoDoAgendamento(a)}
                      </span>
                    </span>
                    <Placa placa={a.placa} />
                  </div>
                  <p className="text-sm font-bold text-slate-800 truncate">
                    {a.cliente_nome ||
                      (a.prospect_codigo ? 'Prospect (sem cadastro)' : 'Cliente não informado')}
                  </p>
                  <p className="text-xs text-slate-600 truncate">{a.veiculo_descricao || '—'}</p>
                  <p className="text-xs text-slate-600 truncate">
                    {a.tmos.length > 0
                      ? a.tmos.map((t) => t.descricao).join(' · ')
                      : a.observacao || 'Sem serviço previsto'}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-xs text-slate-600 truncate">
                      {a.consultor_nome || `Consultor ${a.consultor_codigo}`}
                    </span>
                    {a.os_dealernet ? (
                      <span className="text-xs font-bold text-emerald-700 shrink-0">
                        O.S. {a.os_numero || a.os_dealernet}
                      </span>
                    ) : a.checklist_ok ? (
                      <span className="text-xs font-bold text-emerald-700 shrink-0">
                        Checklist ok
                      </span>
                    ) : null}
                  </div>
                  {a.cadastro_ok === false && (
                    <p className="rounded-md bg-amber-400 px-3 py-2 text-xs font-semibold text-slate-900">
                      Veículo ou cliente sem vínculo no agendamento: necessário para abrir a O.S.
                    </p>
                  )}
                </button>
              )
            })
          )}
        </div>

        {/* Atendimento selecionado */}
        {!selecionado ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center self-start">
            <p className="text-sm text-slate-600">
              Selecione um agendamento para iniciar o atendimento.
            </p>
          </div>
        ) : (
          <div className="space-y-4 min-w-0">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-extrabold text-slate-900">
                  {selecionado.placa} · {selecionado.veiculo_descricao || 'Veículo'}
                </h2>
                <span className="text-xs text-slate-600">
                  Agendamento {selecionado.codigo} · {horaDe(selecionado.data)}
                </span>
              </div>
              {selecionado.observacao && (
                <p className="text-sm text-slate-600">{selecionado.observacao}</p>
              )}
            </div>

            {/* Finalizada não tem próximo passo: só consulta. */}
            {!selecionado.os_finalizada && <EtapasAtendimento etapas={etapas} />}

            {selecionado.os_finalizada && (
              <div
                role="status"
                className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 space-y-1"
              >
                <p className="font-extrabold text-emerald-800">
                  O.S. {selecionado.os_numero || selecionado.os_dealernet} finalizada
                  {selecionado.os_nota ? ` · NF ${selecionado.os_nota}` : ''}
                </p>
                <p className="text-sm text-emerald-900">
                  Somente consulta: o Tipo de O.S. está encerrado no Dealernet e a nota fiscal foi
                  {selecionado.os_nota ? ' emitida' : ' solicitada'}. Nada pode ser alterado.
                </p>
              </div>
            )}

            {/* O.S. finalizada: tudo abaixo fica só para consulta (o servidor também recusa). */}
            <fieldset
              disabled={!!selecionado.os_finalizada}
              className="space-y-4 min-w-0 border-0 p-0 m-0"
            >
              {/* Checklist de entrada: obrigatório antes de abrir a O.S. */}
              <div
                id="secao-checklist"
                className="scroll-mt-4 bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">Checklist de entrada</h3>
                  <p
                    className={`text-sm mt-0.5 ${
                      selecionado.checklist_ok ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {selecionado.checklist_ok
                      ? 'Checklist concluído.'
                      : selecionado.checklist_pendentes === undefined ||
                          selecionado.checklist_pendentes < 0
                        ? 'Ainda não feito. É obrigatório antes de abrir a O.S.'
                        : `Em andamento: ${selecionado.checklist_pendentes} item(ns) sem verificação.`}
                  </p>
                </div>
                {!osDoAgendamento && (
                  <Button
                    variant={selecionado.checklist_ok ? 'outline' : 'default'}
                    onClick={() => fazerChecklist(selecionado)}
                    className={
                      selecionado.checklist_ok ? '' : 'bg-[#2563EB] hover:bg-[#1d4ed8] text-white'
                    }
                  >
                    {selecionado.checklist_ok ? 'Rever checklist' : 'Fazer checklist'}
                  </Button>
                )}
              </div>

              {/* Conferência do cadastro */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Cadastro do cliente</h3>
                {conferindoCliente ? (
                  <p className="text-sm text-slate-600">Conferindo cadastro no Dealernet...</p>
                ) : erroCliente ? (
                  <div className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 flex gap-2">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{erroCliente}</span>
                  </div>
                ) : cliente ? (
                  <>
                    <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2 text-sm">
                      <p className="text-slate-900 font-bold sm:col-span-2">{cliente.nome}</p>
                      <p className="text-slate-600">Documento: {cliente.documento || '—'}</p>
                      <p className="text-slate-600 truncate">E-mail: {cliente.email || '—'}</p>
                      <p className="text-slate-600">
                        Telefones:{' '}
                        {cliente.contatos.length > 0
                          ? cliente.contatos.map((t) => `(${t.ddd}) ${t.fone}`).join(' · ')
                          : '—'}
                      </p>
                      <p className="text-slate-600 truncate">
                        Endereço:{' '}
                        {cliente.enderecos[0]
                          ? `${cliente.enderecos[0].logradouro}, ${cliente.enderecos[0].numero} — ${cliente.enderecos[0].municipio}/${cliente.enderecos[0].uf}`
                          : '—'}
                      </p>
                    </div>
                    {pendencias.length === 0 ? (
                      <p className="text-sm font-bold text-emerald-700 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Cadastro completo. Confirme os dados com o cliente.
                      </p>
                    ) : (
                      <div className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
                        <p className="font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4" />
                          Atualizar no Dealernet:
                        </p>
                        <ul className="list-disc pl-6 mt-1">
                          {pendencias.map((p) => (
                            <li key={p}>{p}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : null}
              </div>

              {/* Itens da O.S. */}
              <div
                id="secao-servicos"
                className="scroll-mt-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">Serviços e peças</h3>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => precificar(selecionado, servicos, { forcar: true })}
                    disabled={precificando || servicos.length === 0}
                    className="gap-2"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${precificando ? 'animate-spin' : ''}`} />
                    Atualizar preços
                  </Button>
                </div>

                {/* Kits do De/Para que servem para o veículo */}
                <div className="bg-slate-50 rounded-xl p-3 space-y-3">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-700">Kits para este veículo</p>
                      <p className="text-xs text-slate-600">
                        {veiculoCadastrado
                          ? `${veiculoCadastrado.marca} ${veiculoCadastrado.modelo} · ${veiculoCadastrado.ano_modelo || 'ano não informado'}`
                          : 'Veículo sem cadastro no Dealernet: escolha a marca para ver todos os kits dela.'}
                      </p>
                    </div>
                    <div className="flex items-end gap-2">
                      {!veiculoCadastrado && (
                        <div className="space-y-1">
                          <Label htmlFor="marca-kit" className="text-xs font-bold text-slate-700">
                            Marca
                          </Label>
                          <Select value={marcaEscolhida} onValueChange={setMarcaEscolhida}>
                            <SelectTrigger id="marca-kit" className="w-40 h-8 text-xs bg-white">
                              <SelectValue placeholder="Selecione" />
                            </SelectTrigger>
                            <SelectContent>
                              {marcasDeKit.map((m) => (
                                <SelectItem key={m} value={m}>
                                  {m}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      <div className="space-y-1">
                        <Label htmlFor="km-veiculo" className="text-xs font-bold text-slate-700">
                          Km atual
                        </Label>
                        <Input
                          id="km-veiculo"
                          inputMode="numeric"
                          value={kmVeiculo}
                          onChange={(e) => setKmVeiculo(e.target.value.replace(/\D/g, ''))}
                          placeholder="Ex: 10000"
                          className="w-28 h-8 text-xs bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {kitsCadastrados.length === 0 ? (
                    <p className="text-xs text-slate-600">
                      Nenhum kit cadastrado. Inclua os kits em Cadastro &gt; Códigos Dealernet ou
                      informe o código abaixo.
                    </p>
                  ) : !veiculoCadastrado && !marcaEscolhida ? (
                    <p className="text-xs text-slate-600">Escolha a marca para listar os kits.</p>
                  ) : kitsSugeridos.length === 0 ? (
                    <p className="text-xs text-slate-600">
                      Nenhum kit cadastrado serve para este veículo. Informe o código abaixo, se
                      houver.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {(
                        [
                          ['Revisão obrigatória', kitsObrigatorios],
                          ['Opcionais (serviços adicionais)', kitsOpcionais],
                        ] as const
                      ).map(([titulo, lista]) =>
                        lista.length === 0 ? null : (
                          <div key={titulo} className="space-y-1.5">
                            <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                              {titulo}{' '}
                              <span className="font-medium normal-case">
                                ({lista.length}) · por km e do maior para o menor preço
                              </span>
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {lista.map(({ kit, sugerido }) => {
                                const jaIncluido = servicos.some(
                                  (s) => String(s.kit_codigo) === kit.codigo_dealernet,
                                )
                                const preco = precosKits[kit.codigo_dealernet]
                                return (
                                  <button
                                    key={kit.id}
                                    type="button"
                                    onClick={() => adicionarKit(kit.codigo_dealernet)}
                                    disabled={buscandoKit || jaIncluido}
                                    className={`text-left rounded-lg border px-3 py-2 bg-white disabled:opacity-50 ${
                                      sugerido
                                        ? 'border-[#2563EB]'
                                        : 'border-slate-200 hover:border-slate-300'
                                    }`}
                                  >
                                    <span className="block text-xs font-bold text-slate-900">
                                      {kit.descricao}
                                      {sugerido && (
                                        <span className="text-[#2563EB]"> · sugerido pela km</span>
                                      )}
                                    </span>
                                    <span className="block text-xs text-slate-600">
                                      Kit {kit.codigo_dealernet}
                                      {kit.km ? ` · ${kit.km.toLocaleString('pt-BR')} km` : ''}
                                      {' · '}
                                      {preco === undefined ? (
                                        <span className="italic">consultando preço…</span>
                                      ) : preco > 0 ? (
                                        <b className="text-slate-900">{formatCurrency(preco)}</b>
                                      ) : (
                                        'sem preço'
                                      )}
                                      {jaIncluido ? ' · já incluído' : ''}
                                    </span>
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        ),
                      )}
                    </div>
                  )}
                </div>

                <KitsDoDealernet
                  ctx={contexto(selecionado).tipo_os ? contexto(selecionado) : null}
                  termoInicial={termoDoModelo(
                    veiculoCadastrado?.modelo || selecionado.veiculo_descricao,
                  )}
                  incluidos={
                    new Set(servicos.map((s) => String(s.kit_codigo || '')).filter(Boolean))
                  }
                  ocupado={buscandoKit}
                  onIncluir={(codigo) => void adicionarKit(String(codigo))}
                />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex items-end gap-2">
                    <div className="space-y-1 flex-1">
                      <Label htmlFor="codigo-kit" className="text-xs font-bold text-slate-700">
                        Kit (código ou descrição)
                      </Label>
                      <CampoBusca
                        id="codigo-kit"
                        value={codigoKit}
                        onChange={setCodigoKit}
                        opcoes={opcoesKit}
                        onEscolher={(o) => void adicionarKit(o.chave)}
                        onConfirmarTexto={confirmarKitDigitado}
                        placeholder="Ex: 252 ou revisão"
                        vazio="Nenhum kit da loja com essa descrição."
                      />
                    </div>
                    <Button
                      onClick={confirmarKitDigitado}
                      disabled={buscandoKit || !codigoKit.trim()}
                      className="gap-1.5"
                    >
                      {buscandoKit ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Plus className="w-4 h-4" />
                      )}
                      Kit
                    </Button>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="space-y-1 flex-1">
                      <Label htmlFor="ref-tmo" className="text-xs font-bold text-slate-700">
                        Serviço (código ou descrição)
                      </Label>
                      <CampoBusca
                        id="ref-tmo"
                        value={refTmo}
                        onChange={setRefTmo}
                        opcoes={opcoesTmo}
                        carregando={buscandoTmo}
                        onEscolher={(o) => void adicionarTmo(o.chave)}
                        onConfirmarTexto={confirmarTmoDigitado}
                        placeholder="Ex: 0010C21 ou alinhamento"
                        vazio="Nenhum serviço encontrado no Dealernet."
                      />
                    </div>
                    <Button
                      onClick={confirmarTmoDigitado}
                      disabled={precificando || !refTmo.trim()}
                      className="gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      Serviço
                    </Button>
                  </div>
                </div>

                {servicos.length === 0 ? (
                  <p className="text-sm text-slate-600">
                    Nenhum serviço ainda. Adicione um kit ou procure o serviço pelo nome.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {servicos.map((s) => (
                      <div key={s.id} className="border border-slate-200 rounded-xl p-3 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                              <Wrench className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                              <span className="font-mono">{s.referencia}</span>
                              <span className="truncate font-medium text-slate-700">
                                {s.descricao}
                              </span>
                            </p>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {s.origem === 'agenda'
                                ? 'Previsto no agendamento'
                                : s.origem === 'manual'
                                  ? 'Adicionado pelo consultor'
                                  : ''}
                              {s.kit_codigo
                                ? `${s.origem === 'kit' ? '' : ' · '}Kit ${s.kit_codigo} — ${s.kit_descricao}`
                                : ''}
                              {s.kit_codigo && s.tempo
                                ? ` · ${s.tempo.toLocaleString('pt-BR')} h`
                                : ''}
                            </p>
                            {s.erro && <p className="text-xs text-amber-700 mt-1">{s.erro}</p>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {!s.kit_codigo && (
                              <div className="flex items-center gap-1 text-xs text-slate-600">
                                <Input
                                  value={
                                    s.tempo_texto ??
                                    (s.tempo ? s.tempo.toLocaleString('pt-BR') : '')
                                  }
                                  onChange={(e) => alterarTempo(s.id, e.target.value)}
                                  inputMode="decimal"
                                  placeholder="0,0"
                                  aria-label={`Tempo em horas do serviço ${s.referencia}`}
                                  title="Tempo em horas (aceita fração, ex.: 0,5)"
                                  className="h-8 w-16 text-xs text-right tabular-nums"
                                />
                                <span className="whitespace-nowrap">
                                  h{s.valor_hora ? ` × ${formatCurrency(s.valor_hora)}` : ''}
                                </span>
                              </div>
                            )}
                            <span className="text-sm font-bold text-slate-900 tabular-nums">
                              {s.valor ? formatCurrency(s.valor * s.quantidade) : '—'}
                            </span>
                            <button
                              type="button"
                              onClick={() => removerServico(s.id)}
                              className="text-slate-600 hover:text-rose-600 p-1"
                              title="Remover serviço"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {s.pecas.map((p) => (
                          <div key={p.id} className="flex items-start justify-between gap-3 pl-5">
                            <div className="min-w-0">
                              <p className="text-sm text-slate-700 flex items-center gap-1.5">
                                <Package className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                                <span className="font-mono">{p.referencia}</span>
                                <span className="truncate">{p.descricao}</span>
                                <span className="text-slate-600 shrink-0">
                                  × {p.quantidade.toLocaleString('pt-BR')}
                                </span>
                              </p>
                              {p.estoque !== null && (
                                <p className="text-xs text-slate-600 pl-5">
                                  Estoque: {p.estoque.toLocaleString('pt-BR')}
                                </p>
                              )}
                              {p.erro && <p className="text-xs text-amber-700 pl-5">{p.erro}</p>}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-sm text-slate-900 tabular-nums">
                                {p.valor ? formatCurrency(p.valor * p.quantidade) : '—'}
                              </span>
                              <button
                                type="button"
                                onClick={() => removerPeca(s.id, p.id)}
                                className="text-slate-600 hover:text-rose-600 p-1"
                                title="Remover peça"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}

                        {!s.kit_codigo && (
                          <div className="flex items-center gap-2 pl-5">
                            <div className="flex-1 [&_input]:h-8 [&_input]:text-xs">
                              {empresaId && (
                                <BuscaPeca
                                  id={`peca-${s.id}`}
                                  empresaId={empresaId}
                                  value={novaPeca[s.id]?.referencia || ''}
                                  onChange={(valor) =>
                                    setNovaPeca((atual) => ({
                                      ...atual,
                                      [s.id]: {
                                        referencia: valor,
                                        quantidade: atual[s.id]?.quantidade || '1',
                                      },
                                    }))
                                  }
                                  onEscolher={(peca) => void adicionarPeca(s.id, peca)}
                                  onConfirmarTexto={() => void adicionarPeca(s.id)}
                                />
                              )}
                            </div>
                            <Input
                              value={novaPeca[s.id]?.quantidade || '1'}
                              onChange={(e) =>
                                setNovaPeca((atual) => ({
                                  ...atual,
                                  [s.id]: {
                                    referencia: atual[s.id]?.referencia || '',
                                    quantidade: e.target.value,
                                  },
                                }))
                              }
                              inputMode="decimal"
                              aria-label="Quantidade"
                              className="h-8 text-xs w-16"
                            />
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => adicionarPeca(s.id)}
                              disabled={!novaPeca[s.id]?.referencia?.trim()}
                              className="h-8 gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Peça
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div
                  id="secao-finalizar"
                  className="scroll-mt-4 border-t border-slate-100 pt-3 flex flex-wrap items-end justify-between gap-3"
                >
                  <div className="text-sm text-slate-600 space-y-0.5">
                    <p>Mão de obra: {formatCurrency(totais.maoDeObra)}</p>
                    <p>Peças: {formatCurrency(totais.pecas)}</p>
                    <p className="text-base font-extrabold text-slate-900">
                      Total estimado: {formatCurrency(totais.total)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      variant="outline"
                      onClick={abrirDialogOrcamento}
                      disabled={!podeOrcar || gerandoOrcamento}
                      className="gap-1.5"
                      title={pendenciasOrcamento.join(' ') || undefined}
                    >
                      <FileText className="w-4 h-4" />
                      {proximoComplementar ? 'Orçamento complementar' : 'Orçamento'}
                    </Button>
                    {!osDoAgendamento &&
                      (!selecionado.checklist_ok ? (
                        <p className="text-sm font-bold text-amber-700 flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4" />
                          Faça o checklist de entrada para liberar o orçamento e a O.S.
                        </p>
                      ) : (
                        <Button
                          onClick={() => setConfirmarOS(true)}
                          disabled={!podeAbrir || abrindoOS}
                          className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white"
                        >
                          {orcamentoPrincipal
                            ? `Abrir O.S. (converter orçamento ${orcamentoPrincipal.codigo})`
                            : 'Abrir O.S.'}
                        </Button>
                      ))}
                  </div>
                  {pendenciasOrcamento.length > 0 && (
                    <div className="w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <p className="font-bold">Para gerar o orçamento falta:</p>
                      <ul className="list-disc pl-4">
                        {pendenciasOrcamento.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {osDoAgendamento ? (
                    <>
                      <p className="w-full text-sm font-bold text-emerald-700 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        O.S. {selecionado.os_numero || osDoAgendamento} aberta no Dealernet para
                        este agendamento
                      </p>
                      <div className="w-full flex flex-wrap items-center justify-between gap-2 text-sm">
                        {(() => {
                          const a = assinaturaDo(osDoAgendamento, 'os')
                          if (!a)
                            return (
                              <span className="text-slate-600">
                                O.S. ainda não assinada pelo cliente.
                              </span>
                            )
                          const vencido =
                            a.status === 'pendente' &&
                            !!a.expira_em &&
                            new Date(a.expira_em).getTime() < Date.now()
                          return (
                            <span
                              className={
                                a.status === 'assinado'
                                  ? 'text-emerald-700'
                                  : a.status === 'recusado' || vencido
                                    ? 'text-rose-700'
                                    : 'text-amber-700'
                              }
                            >
                              {a.status === 'assinado'
                                ? `O.S. assinada por ${a.signatario_nome} em ${new Date(a.assinado_em).toLocaleString('pt-BR')}${a.modo === 'presencial' ? ' (presencial)' : ''}.`
                                : a.status === 'recusado'
                                  ? `O.S. recusada pelo cliente${a.motivo_recusa ? ` (${a.motivo_recusa})` : ''}.`
                                  : vencido
                                    ? 'Link de assinatura da O.S. expirado.'
                                    : 'Aguardando assinatura da O.S. pelo cliente.'}
                            </span>
                          )
                        })()}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPreviaOS(true)}
                          className="gap-1.5 h-auto min-h-10 whitespace-normal text-left"
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          Documento da O.S. · imprimir · assinar
                        </Button>
                      </div>
                      {(() => {
                        const a = assinaturaDo(osDoAgendamento, 'os')
                        return a && a.status === 'assinado' && empresaId ? (
                          <AcoesAssinatura
                            assinatura={a}
                            empresaId={empresaId}
                            onAtualizado={() => void carregarAssinaturas()}
                          />
                        ) : null
                      })()}
                      <div className="w-full flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span
                          className={
                            selecionado.vistoria_dealernet ? 'text-emerald-700' : 'text-amber-700'
                          }
                        >
                          {selecionado.vistoria_dealernet
                            ? `Vistoria ${selecionado.vistoria_dealernet} gravada no Dealernet.`
                            : `Vistoria não gravada no Dealernet${
                                selecionado.vistoria_mensagem
                                  ? `: ${selecionado.vistoria_mensagem}`
                                  : '.'
                              }`}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={reenviarVistoria}
                          disabled={enviandoVistoria}
                        >
                          {enviandoVistoria
                            ? 'Enviando...'
                            : selecionado.vistoria_dealernet
                              ? 'Reenviar vistoria'
                              : 'Enviar vistoria'}
                        </Button>
                      </div>
                    </>
                  ) : (
                    orcamentoPrincipal &&
                    orcamentoPendente && (
                      <p className="w-full text-xs font-semibold text-amber-700">
                        Registre e grave a resposta do cliente para todos os itens do orçamento{' '}
                        {orcamentoPrincipal.codigo} para liberar a abertura da O.S.
                      </p>
                    )
                  )}

                  {orcamentos.map((o) => {
                    const convertido = !!o.os
                    return (
                      <div key={o.codigo} className="w-full space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="text-slate-700">
                            <b>Orçamento {o.codigo}</b>
                            {o.complementar && (
                              <span className="ml-1.5 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-700">
                                complementar
                              </span>
                            )}
                            {convertido ? (
                              <span className="text-emerald-700">
                                {' '}
                                · itens autorizados na O.S. {o.os}
                              </span>
                            ) : null}
                            {(() => {
                              const a = assinaturaDo(o.codigo)
                              if (!a) return null
                              const vencido =
                                a.status === 'pendente' &&
                                !!a.expira_em &&
                                new Date(a.expira_em).getTime() < Date.now()
                              const rotulo =
                                a.status === 'assinado'
                                  ? `assinado por ${a.signatario_nome} em ${new Date(a.assinado_em).toLocaleString('pt-BR')}`
                                  : a.status === 'recusado'
                                    ? `recusado pelo cliente${a.motivo_recusa ? ` (${a.motivo_recusa})` : ''}`
                                    : vencido
                                      ? 'link de assinatura expirado'
                                      : 'aguardando assinatura do cliente'
                              return (
                                <span
                                  className={
                                    a.status === 'assinado'
                                      ? 'text-emerald-700'
                                      : a.status === 'recusado' || vencido
                                        ? 'text-rose-700'
                                        : 'text-amber-700'
                                  }
                                >
                                  {' '}
                                  · {rotulo}
                                </span>
                              )
                            })()}
                            <span className={o.enviado_em ? 'text-emerald-700' : 'text-slate-600'}>
                              {o.enviado_em
                                ? ` · enviado por e-mail em ${new Date(o.enviado_em).toLocaleString('pt-BR')}`
                                : ' · ainda não enviado ao cliente'}
                            </span>
                          </span>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setPreviaOrcamento(o.codigo)}
                              className="gap-1.5"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Visualizar · e-mail · imprimir
                            </Button>
                            {!convertido && osDoAgendamento && (
                              <Button
                                size="sm"
                                onClick={() => incluirNaOS(o.codigo)}
                                disabled={
                                  assinaturaDo(o.codigo)?.status !== 'assinado' ||
                                  !autorizacaoCompleta(o.codigo) ||
                                  incluindoOrcamento === o.codigo
                                }
                                className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white"
                              >
                                {incluindoOrcamento === o.codigo
                                  ? 'Incluindo...'
                                  : `Incluir na O.S. ${osDoAgendamento}`}
                              </Button>
                            )}
                          </div>
                        </div>
                        {!convertido && (o.complementar || !!osDoAgendamento) && (
                          <p
                            className={`text-xs font-semibold ${
                              assinaturaDo(o.codigo)?.status === 'assinado'
                                ? 'text-emerald-700'
                                : 'text-amber-800'
                            }`}
                          >
                            {assinaturaDo(o.codigo)?.status !== 'assinado'
                              ? o.complementar
                                ? 'Complementar: o cliente precisa ver as fotos e assinar. Abra "Visualizar · e-mail · imprimir" e use Assinatura (link ou presencial).'
                                : 'O cliente precisa assinar. Abra "Visualizar · e-mail · imprimir" e use Assinatura (link ou presencial).'
                              : !autorizacaoCompleta(o.codigo)
                                ? 'Assinado pelo cliente: confira as respostas abaixo e clique em "Gravar autorização".'
                                : osDoAgendamento
                                  ? `Pronto: clique em "Incluir na O.S. ${osDoAgendamento}".`
                                  : 'Pronto: depois que a O.S. for aberta, os itens autorizados podem ser incluídos.'}
                          </p>
                        )}
                        {(() => {
                          const a = assinaturaDo(o.codigo)
                          return a && a.status === 'assinado' && empresaId ? (
                            <AcoesAssinatura
                              assinatura={a}
                              empresaId={empresaId}
                              onAtualizado={() => void carregarAssinaturas()}
                            />
                          ) : null
                        })()}
                        {!convertido && empresaId && (
                          <AutorizacaoOrcamento
                            key={o.codigo}
                            empresaId={empresaId}
                            agendamentoCodigo={selecionado.codigo}
                            orcamentoCodigo={o.codigo}
                            onSituacao={(c) =>
                              setSituacaoOrcamentos((atual) => ({ ...atual, [o.codigo]: c }))
                            }
                            assinatura={(() => {
                              const a = assinaturaDo(o.codigo)
                              return a && a.status === 'assinado'
                                ? {
                                    nome: a.signatario_nome,
                                    em: a.assinado_em,
                                    decisoes: a.decisoes ?? [],
                                  }
                                : null
                            })()}
                          />
                        )}
                        {!convertido && o.complementar && !osDoAgendamento && (
                          <p className="text-xs text-slate-600">
                            Complementar: depois que a O.S. for aberta, os itens autorizados deste
                            orçamento podem ser incluídos nela.
                          </p>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </fieldset>
          </div>
        )}
      </div>

      {previaOS && selecionado && empresaId && (
        <PreviaOS
          aberto={previaOS}
          onFechar={() => setPreviaOS(false)}
          empresaId={empresaId}
          nomeLoja={empresaAtiva?.nome || ''}
          agendamentoCodigo={selecionado.codigo}
          kmAtendimento={parseInt(kmVeiculo, 10) || selecionado.km || 0}
          email={cliente?.email || ''}
          telefone={telefoneCliente}
          onAssinaturaCriada={() => void carregarAssinaturas()}
        />
      )}

      {previaOrcamento && selecionado && empresaId && (
        <PreviaOrcamento
          aberto={!!previaOrcamento}
          onFechar={() => setPreviaOrcamento(null)}
          empresaId={empresaId}
          nomeLoja={empresaAtiva?.nome || ''}
          agendamentoCodigo={selecionado.codigo}
          orcamentoCodigo={previaOrcamento}
          clienteCodigo={selecionado.cliente_codigo}
          emailPadrao={cliente?.email || ''}
          telefonePadrao={telefoneCliente}
          onEnviado={(orcamentos) => atualizarAgendamento(selecionado.codigo, { orcamentos })}
          onAssinaturaCriada={() => void carregarAssinaturas()}
          evidencias={orcamentos.find((o) => o.codigo === previaOrcamento)?.evidencias || []}
        />
      )}

      <AlertDialog open={!!sugestaoKit} onOpenChange={(aberto) => !aberto && setSugestaoKit(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Associar kit ao serviço?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-slate-600">
                {sugestaoKit && (
                  <>
                    <p>
                      O serviço <b className="font-mono">{sugestaoKit.referencia}</b>
                      {sugestaoKit.descricao ? ` — ${sugestaoKit.descricao}` : ''} faz parte{' '}
                      {sugestaoKit.kits.length > 1 ? 'destes kits' : 'deste kit'}. Deseja associar o
                      kit? O serviço é mantido e os demais itens do kit entram no atendimento.
                    </p>
                    <div className="space-y-2">
                      {sugestaoKit.kits.slice(0, 6).map((k) => (
                        <button
                          key={k.kit_codigo}
                          type="button"
                          onClick={() => {
                            setSugestaoKit(null)
                            void adicionarKit(String(k.kit_codigo))
                          }}
                          className="w-full text-left rounded-lg border border-slate-200 px-3 py-2 hover:border-[#2563EB] hover:bg-blue-50"
                        >
                          <span className="font-bold text-slate-900">
                            Kit {k.kit_codigo} — {k.descricao}
                          </span>
                          <span className="block text-xs text-slate-600">
                            {[
                              k.modelo,
                              k.km ? `${k.km.toLocaleString('pt-BR')} km` : '',
                              `TMOs: ${k.tmos_do_kit.join(', ')}`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Não, manter só o serviço</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!kitPendente} onOpenChange={(aberto) => !aberto && setKitPendente(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar alteração de preço</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-slate-600">
                {kitPendente && (
                  <>
                    <p>
                      O kit {kitPendente.kit.codigo} — {kitPendente.kit.descricao} não contém o
                      serviço previsto no agendamento (
                      {servicos
                        .filter((x) => x.origem === 'agenda' && !x.kit_codigo)
                        .map((x) => x.referencia)
                        .join(', ')}
                      ). Os itens do kit ({kitPendente.kit.tmos.map((t) => t.referencia).join(', ')}
                      ) serão acrescentados ao atendimento.
                    </p>
                    <p className="font-bold text-slate-900">
                      Total estimado: {formatCurrency(totalDe(servicos))} →{' '}
                      {formatCurrency(totalDe(mesclarKit(servicos, kitPendente.kit).lista))}
                    </p>
                  </>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Não incluir o kit</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (kitPendente) aplicarKit(kitPendente.kit, kitPendente.aviso)
                setKitPendente(null)
              }}
            >
              Confirmar e incluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={dialogOrcamento} onOpenChange={setDialogOrcamento}>
        <AlertDialogContent className="max-h-[90vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {proximoComplementar
                ? 'Gerar orçamento complementar no Dealernet?'
                : 'Gerar orçamento no Dealernet?'}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-slate-600">
                <p>
                  Orçamento para {selecionado?.placa} com {servicos.length} serviço(s) e{' '}
                  {servicos.reduce((n, s) => n + s.pecas.length, 0)} peça(s), Tipo de O.S. {tipoOs}.
                  Total estimado {formatCurrency(totais.total)}; os valores finais são os calculados
                  pelo Dealernet.
                  {proximoComplementar
                    ? ` Como o atendimento já tem o orçamento ${orcamentoPrincipal?.codigo ?? ''}, este será gravado como orçamento complementar${
                        osDoAgendamento ? ` ligado à O.S. ${osDoAgendamento}` : ''
                      }. Inclua na tela só os itens novos.`
                    : osDoAgendamento
                      ? ` É o primeiro orçamento do atendimento (principal). A O.S. ${osDoAgendamento} já está aberta: depois de autorizado, ele entra nela.`
                      : ''}
                </p>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="validade-orcamento" className="text-slate-700">
                      Validade (dias)
                    </Label>
                    <Input
                      id="validade-orcamento"
                      value={validadeOrcamento}
                      onChange={(e) => setValidadeOrcamento(e.target.value.replace(/\D/g, ''))}
                      inputMode="numeric"
                      className="h-8 w-20"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="prazo-orcamento" className="text-slate-700">
                      Prazo de entrega (dias)
                    </Label>
                    <Input
                      id="prazo-orcamento"
                      value={prazoEntrega}
                      onChange={(e) => setPrazoEntrega(e.target.value.replace(/\D/g, ''))}
                      inputMode="numeric"
                      className="h-8 w-20"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="km-orcamento" className="text-slate-700">
                      KM atual
                    </Label>
                    <Input
                      id="km-orcamento"
                      value={kmVeiculo}
                      onChange={(e) => setKmVeiculo(e.target.value.replace(/\D/g, ''))}
                      inputMode="numeric"
                      className="h-8 w-28"
                    />
                  </div>
                </div>
                {proximoComplementar && (
                  <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
                    <p className="text-sm font-bold text-slate-900">
                      Fotos dos itens (obrigatório no complementar)
                    </p>
                    <p className="text-xs text-slate-700">
                      Mostre ao cliente por que cada item é necessário: a foto e o motivo vão no
                      orçamento e na assinatura.
                    </p>
                    {servicos.map((x) => {
                      const ev = evidencias[x.referencia]
                      const temFoto = !!ev?.fotos.length
                      return (
                        <div
                          key={x.id}
                          className={`space-y-2 rounded-lg border bg-white p-2 ${
                            temFoto ? 'border-emerald-300' : 'border-rose-300'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm text-slate-900">
                              <b className="font-mono">{x.referencia}</b> {x.descricao}
                              {!temFoto && (
                                <span className="ml-1 text-xs font-bold text-rose-700">
                                  · falta foto
                                </span>
                              )}
                            </p>
                            <BotaoFoto
                              rotulo={
                                enviandoEvidencia === x.referencia
                                  ? 'Enviando...'
                                  : temFoto
                                    ? `Foto (${ev.fotos.length})`
                                    : 'Foto'
                              }
                              desabilitado={!!enviandoEvidencia}
                              onFotos={(arquivos) =>
                                void adicionarFotosEvidencia(x.referencia, arquivos)
                              }
                            />
                          </div>
                          <MiniaturasFotos
                            fotos={ev?.fotos || []}
                            onRemover={(i) =>
                              setEvidencias((atual) => ({
                                ...atual,
                                [x.referencia]: {
                                  motivo: atual[x.referencia]?.motivo || '',
                                  fotos: (atual[x.referencia]?.fotos || []).filter(
                                    (_, k) => k !== i,
                                  ),
                                },
                              }))
                            }
                          />
                          <Input
                            value={ev?.motivo || ''}
                            onChange={(e) =>
                              setEvidencias((atual) => ({
                                ...atual,
                                [x.referencia]: {
                                  fotos: atual[x.referencia]?.fotos || [],
                                  motivo: e.target.value.slice(0, 500),
                                },
                              }))
                            }
                            placeholder="Motivo (ex.: pastilha com 2 mm, abaixo do mínimo)"
                            aria-label={`Motivo do item ${x.referencia}`}
                            className="h-9 text-sm"
                          />
                        </div>
                      )
                    })}
                  </div>
                )}
                <p className="text-xs text-slate-600">
                  Depois de gerado, o orçamento abre em prévia para enviar por e-mail ou imprimir.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={gerandoOrcamento}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                gerarOrcamento()
              }}
              disabled={gerandoOrcamento || faltamFotosComplementar}
            >
              {gerandoOrcamento
                ? 'Gerando...'
                : faltamFotosComplementar
                  ? 'Anexe as fotos para gerar'
                  : 'Gerar orçamento'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {dialogoConfirmacao}
      <AlertDialog open={confirmarOS} onOpenChange={setConfirmarOS}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Abrir O.S.?</AlertDialogTitle>
            <AlertDialogDescription>
              {orcamentoPrincipal ? (
                <>
                  O orçamento {orcamentoPrincipal.codigo} será convertido em O.S. no Dealernet
                  Workflow para {selecionado?.placa}, somente com os{' '}
                  {situacaoOrcamentos[orcamentoPrincipal.codigo]?.AUT ?? 0} item(ns) autorizado(s)
                  pelo cliente
                  {situacaoOrcamentos[orcamentoPrincipal.codigo]?.CAN
                    ? `; ${situacaoOrcamentos[orcamentoPrincipal.codigo]?.CAN} não autorizado(s) ficam de fora`
                    : ''}
                  .
                </>
              ) : (
                <>
                  Será criada uma ordem de serviço no Dealernet Workflow para {selecionado?.placa}{' '}
                  com {servicos.length} serviço(s) e{' '}
                  {servicos.reduce((n, s) => n + s.pecas.length, 0)} peça(s), Tipo de O.S. {tipoOs}.
                  Os valores finais são os calculados pelo Dealernet.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={abrindoOS}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                abrirOS()
              }}
              disabled={abrindoOS}
            >
              {abrindoOS ? 'Abrindo...' : 'Abrir O.S.'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
