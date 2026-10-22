/**
 * Agendamentos — a agenda do dia vinda do Dealernet Workflow.
 *
 * O consultor escolhe o atendimento, confere o cadastro do cliente, monta os itens
 * (kit, TMOs e peças pela referência) e abre a O.S. no Dealernet. Preço nenhum é
 * digitado aqui: tudo vem do DMS para o Tipo de O.S., o veículo e o cliente do atendimento.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import {
  dealernetService,
  type AgendamentoWF,
  type ClienteWF,
  type ContextoAtendimento,
  type KitWF,
} from '@/services/dealernet'
import { deParaService, filtrarKits, normalizar } from '@/services/dePara'
import type { DePara } from '@/types'
import { formatCurrency } from '@/lib/formatters'
import {
  Select,
  SelectContent,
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
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Trash2,
  Wrench,
} from 'lucide-react'
import { toast } from 'sonner'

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

const hojeLocal = () => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const horaDe = (iso: string) => (iso.length >= 16 ? iso.slice(11, 16) : '')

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
    const pecasDoKit = t.pecas.map(
      (p): PecaItem => ({
        id: novoId(),
        referencia: p.referencia,
        codigo: p.codigo,
        descricao: p.descricao,
        quantidade: p.quantidade,
        valor: p.valor,
        estoque: null,
        erro: p.valor ? '' : 'Dealernet não precificou esta peça para o kit.',
      }),
    )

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

  const [data, setData] = useState(hojeLocal())
  const [carregando, setCarregando] = useState(false)
  const [erroLista, setErroLista] = useState('')
  const [agendamentos, setAgendamentos] = useState<AgendamentoWF[]>([])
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
  const [abrindoOS, setAbrindoOS] = useState(false)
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
  }, [empresaId])

  const tiposOs = useMemo(() => dePara.filter((d) => d.tipo === 'tipo_os' && d.ativo), [dePara])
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

  const marcasDeKit = useMemo(
    () =>
      Array.from(
        new Set(kitsCadastrados.map((k) => (k.marca || '').trim()).filter(Boolean)),
      ).sort(),
    [kitsCadastrados],
  )

  // Com cadastro: marca, modelo, ano e km. Sem cadastro: todos os kits da marca escolhida.
  const kitsSugeridos = useMemo(
    () =>
      filtrarKits(
        kitsCadastrados,
        veiculoCadastrado
          ? {
              marca: veiculoCadastrado.marca,
              modelo: veiculoCadastrado.modelo,
              ano: veiculoCadastrado.ano_modelo,
              km: parseInt(kmVeiculo, 10) || 0,
            }
          : { marca: marcaEscolhida, km: parseInt(kmVeiculo, 10) || 0 },
      ),
    [kitsCadastrados, veiculoCadastrado, marcaEscolhida, kmVeiculo],
  )

  const contexto = useCallback(
    (a: AgendamentoWF): ContextoAtendimento => ({
      empresa_id: empresaId || '',
      tipo_os: parseInt(tipoOs, 10) || 0,
      cliente_codigo: a.cliente_codigo,
      veiculo_codigo: a.veiculo_codigo,
      modelo_codigo: a.modelo_codigo,
    }),
    [empresaId, tipoOs],
  )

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
    setKmVeiculo(a.km ? String(a.km) : '')
    setMarcaEscolhida('')

    // Serviços já previstos na agenda entram como ponto de partida.
    const iniciais: ServicoItem[] = a.tmos.map((t) => ({
      id: novoId(),
      referencia: t.referencia,
      codigo: t.codigo,
      descricao: t.descricao,
      quantidade: 1,
      tempo: t.tempo,
      valor: t.valor,
      erro: '',
      origem: 'agenda',
      pecas: [],
    }))
    setServicos(iniciais)

    if (!a.cliente_codigo) {
      precificar(a, iniciais, { silencioso: true })
      setErroCliente(
        'Este agendamento está em nome de um prospect, sem cadastro de cliente no Dealernet. Cadastre o cliente no DMS antes de abrir a O.S.',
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

  const adicionarTmo = async () => {
    const referencia = refTmo.trim()
    if (!selecionado || !referencia) return
    if (servicos.some((s) => s.referencia.toUpperCase() === referencia.toUpperCase())) {
      toast.info('Esse TMO já está na lista.')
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
        toast.error(
          `O Dealernet não aceita o kit ${kit.codigo} — ${kit.descricao} neste atendimento`,
          {
            description: res.aviso
              .split(/\r?\n/)
              .map((linha) => linha.trim())
              .filter(Boolean)
              .join(' · '),
            duration: 20000,
          },
        )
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

  const adicionarPeca = async (servicoId: string) => {
    const entrada = novaPeca[servicoId]
    const referencia = entrada?.referencia.trim()
    if (!selecionado || !referencia) return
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
                descricao: '',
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

  const abrirOS = async () => {
    if (!selecionado) return
    setAbrindoOS(true)
    try {
      const res = await dealernetService.abrirOS(contexto(selecionado), {
        agendamento_codigo: selecionado.codigo,
        placa: selecionado.placa,
        km: parseInt(kmVeiculo, 10) || selecionado.km,
        consultor_codigo: selecionado.consultor_codigo,
        observacao: selecionado.observacao,
        servicos: servicos.map((s) => ({
          referencia: s.referencia,
          codigo: s.codigo,
          tempo: s.tempo,
          quantidade: s.quantidade,
          kit_codigo: s.kit_codigo,
          pecas: s.pecas.map((p) => ({ referencia: p.referencia, quantidade: p.quantidade })),
        })),
      })
      if (res.success) {
        setOsAberta(res.os_codigo)
        toast.success(res.mensagem || `O.S. ${res.os_codigo} aberta no Dealernet.`)
      } else {
        toast.error('O Dealernet não abriu a O.S.', { description: res.mensagem })
      }
    } catch (err) {
      console.error(err)
      toast.error('Falha ao enviar a O.S. para o Dealernet.')
    } finally {
      setAbrindoOS(false)
      setConfirmarOS(false)
    }
  }

  const podeAbrir =
    !!selecionado &&
    !!selecionado.cliente_codigo &&
    servicos.length > 0 &&
    !!parseInt(tipoOs, 10) &&
    !osAberta

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Agendamentos</h1>
          <p className="text-sm text-slate-500 mt-1">
            Agenda do Dealernet Workflow. Escolha o atendimento para montar e abrir a O.S.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="data-agenda" className="text-xs font-bold text-slate-700">
              Data
            </Label>
            <Input
              id="data-agenda"
              type="date"
              value={data}
              onChange={(e) => e.target.value && setData(e.target.value)}
              className="w-40"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="tipo-os" className="text-xs font-bold text-slate-700">
              Tipo de O.S.
            </Label>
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
            ) : (
              <Input
                id="tipo-os"
                inputMode="numeric"
                placeholder="Código"
                title="Cadastre os tipos de O.S. em Cadastro > De/Para para escolher pelo nome"
                value={tipoOs}
                onChange={(e) => setTipoOs(e.target.value.replace(/\D/g, ''))}
                className="w-24 font-mono"
              />
            )}
          </div>
          <Button variant="outline" onClick={carregar} disabled={carregando} className="gap-2">
            <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        {/* Lista do dia */}
        <div className="space-y-3">
          {carregando ? (
            <p className="text-sm text-slate-500">Consultando a agenda no Dealernet...</p>
          ) : erroLista ? (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900 flex gap-2">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{erroLista}</span>
            </div>
          ) : agendamentos.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
              <CalendarClock className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm text-slate-500">
                Nenhum agendamento confirmado ou em aberto nesta data
                {totalNoDia > 0 ? ` (${totalNoDia} cancelado(s) ou encerrado(s)).` : '.'}
              </p>
            </div>
          ) : (
            agendamentos.map((a) => {
              const ativo = selecionado?.codigo === a.codigo
              return (
                <button
                  key={a.codigo}
                  type="button"
                  onClick={() => selecionar(a)}
                  className={`w-full text-left bg-white rounded-2xl border p-4 space-y-2 transition-colors ${
                    ativo ? 'border-[#2563EB] shadow-sm' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                      {horaDe(a.data)}
                      <span
                        className={`text-[11px] font-bold rounded-full px-2 py-0.5 ${
                          a.status === 'CON'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {a.status === 'CON' ? 'Confirmado' : 'A confirmar'}
                      </span>
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 rounded px-2 py-0.5">
                      {a.placa || 'sem placa'}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-800 truncate">
                    {a.cliente_nome ||
                      (a.prospect_codigo ? 'Prospect (sem cadastro)' : 'Cliente não informado')}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{a.veiculo_descricao || '—'}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {a.tmos.length > 0
                      ? a.tmos.map((t) => t.descricao).join(' · ')
                      : a.observacao || 'Sem serviço previsto'}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-400 truncate">
                      {a.consultor_nome || `Consultor ${a.consultor_codigo}`}
                    </span>
                    {a.cadastro_ok === false && (
                      <span className="text-[11px] font-bold text-amber-700 flex items-center gap-1 shrink-0">
                        <AlertTriangle className="w-3 h-3" />
                        Cadastro
                      </span>
                    )}
                  </div>
                </button>
              )
            })
          )}
        </div>

        {/* Atendimento selecionado */}
        {!selecionado ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center self-start">
            <p className="text-sm text-slate-500">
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
                <span className="text-xs text-slate-500">
                  Agendamento {selecionado.codigo} · {horaDe(selecionado.data)}
                </span>
              </div>
              {selecionado.observacao && (
                <p className="text-sm text-slate-600">{selecionado.observacao}</p>
              )}
            </div>

            {/* Conferência do cadastro */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Cadastro do cliente</h3>
              {conferindoCliente ? (
                <p className="text-sm text-slate-500">Conferindo cadastro no Dealernet...</p>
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
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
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
                    <p className="text-[11px] text-slate-500">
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
                  <p className="text-xs text-slate-500">
                    Nenhum kit cadastrado. Inclua os kits em Cadastro &gt; De/Para ou informe o
                    código abaixo.
                  </p>
                ) : !veiculoCadastrado && !marcaEscolhida ? (
                  <p className="text-xs text-slate-500">Escolha a marca para listar os kits.</p>
                ) : kitsSugeridos.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Nenhum kit do De/Para serve para este veículo. Informe o código abaixo, se
                    houver.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {kitsSugeridos.map(({ kit, sugerido }) => {
                      const jaIncluido = servicos.some(
                        (s) => String(s.kit_codigo) === kit.codigo_dealernet,
                      )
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
                          <span className="block text-[11px] text-slate-500">
                            Kit {kit.codigo_dealernet}
                            {kit.km ? ` · ${kit.km.toLocaleString('pt-BR')} km` : ''}
                            {jaIncluido ? ' · já incluído' : ''}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex items-end gap-2">
                  <div className="space-y-1 flex-1">
                    <Label htmlFor="codigo-kit" className="text-xs font-bold text-slate-700">
                      Kit (código no Dealernet)
                    </Label>
                    <Input
                      id="codigo-kit"
                      inputMode="numeric"
                      value={codigoKit}
                      onChange={(e) => setCodigoKit(e.target.value.replace(/\D/g, ''))}
                      onKeyDown={(e) => e.key === 'Enter' && adicionarKit()}
                      placeholder="Ex: 120"
                      className="font-mono"
                    />
                  </div>
                  <Button
                    onClick={() => adicionarKit()}
                    disabled={buscandoKit || !codigoKit}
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
                      Serviço (referência do TMO)
                    </Label>
                    <Input
                      id="ref-tmo"
                      value={refTmo}
                      onChange={(e) => setRefTmo(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && adicionarTmo()}
                      placeholder="Ex: 0010C21"
                      className="font-mono"
                    />
                  </div>
                  <Button
                    onClick={adicionarTmo}
                    disabled={precificando || !refTmo.trim()}
                    className="gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    TMO
                  </Button>
                </div>
              </div>

              {servicos.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Nenhum serviço ainda. Adicione um kit ou um TMO pela referência.
                </p>
              ) : (
                <div className="space-y-3">
                  {servicos.map((s) => (
                    <div key={s.id} className="border border-slate-200 rounded-xl p-3 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                            <Wrench className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="font-mono">{s.referencia}</span>
                            <span className="truncate font-medium text-slate-700">
                              {s.descricao}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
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
                            <div className="flex items-center gap-1 text-[11px] text-slate-500">
                              <Input
                                value={
                                  s.tempo_texto ?? (s.tempo ? s.tempo.toLocaleString('pt-BR') : '')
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
                            className="text-slate-400 hover:text-rose-600 p-1"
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
                              <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="font-mono">{p.referencia}</span>
                              <span className="truncate">{p.descricao}</span>
                              <span className="text-slate-400 shrink-0">
                                × {p.quantidade.toLocaleString('pt-BR')}
                              </span>
                            </p>
                            {p.estoque !== null && (
                              <p className="text-[11px] text-slate-400 pl-5">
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
                              className="text-slate-400 hover:text-rose-600 p-1"
                              title="Remover peça"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}

                      {!s.kit_codigo && (
                        <div className="flex items-center gap-2 pl-5">
                          <Input
                            value={novaPeca[s.id]?.referencia || ''}
                            onChange={(e) =>
                              setNovaPeca((atual) => ({
                                ...atual,
                                [s.id]: {
                                  referencia: e.target.value,
                                  quantidade: atual[s.id]?.quantidade || '1',
                                },
                              }))
                            }
                            onKeyDown={(e) => e.key === 'Enter' && adicionarPeca(s.id)}
                            placeholder="Referência da peça"
                            aria-label={`Referência da peça para ${s.referencia}`}
                            className="h-8 text-xs font-mono flex-1"
                          />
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

              <div className="border-t border-slate-100 pt-3 flex flex-wrap items-end justify-between gap-3">
                <div className="text-sm text-slate-600 space-y-0.5">
                  <p>Mão de obra: {formatCurrency(totais.maoDeObra)}</p>
                  <p>Peças: {formatCurrency(totais.pecas)}</p>
                  <p className="text-base font-extrabold text-slate-900">
                    Total estimado: {formatCurrency(totais.total)}
                  </p>
                </div>
                {osAberta ? (
                  <p className="text-sm font-bold text-emerald-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    O.S. {osAberta} aberta no Dealernet
                  </p>
                ) : (
                  <Button
                    onClick={() => setConfirmarOS(true)}
                    disabled={!podeAbrir || abrindoOS}
                    className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white"
                  >
                    Abrir O.S. no Dealernet
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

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

      <AlertDialog open={confirmarOS} onOpenChange={setConfirmarOS}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Abrir O.S. no Dealernet?</AlertDialogTitle>
            <AlertDialogDescription>
              Será criada uma ordem de serviço no Dealernet Workflow para {selecionado?.placa} com{' '}
              {servicos.length} serviço(s) e {servicos.reduce((n, s) => n + s.pecas.length, 0)}{' '}
              peça(s), Tipo de O.S. {tipoOs}. Os valores finais são os calculados pelo Dealernet.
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
