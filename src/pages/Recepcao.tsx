import { itemNoPadrao, respostaPositiva } from '@/lib/checklistPadrao'
import React, { useState, useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { offlineSync } from '@/services/offlineSync'
import { agendamentoService, osDoChecklist, type OsDoChecklist } from '@/services/agendamento'
import type { ChecklistItem, OrdemServico, Veiculo } from '@/types'
import { formatDocumento, formatPhone, formatPlaca, normalizarPlaca } from '@/lib/formatters'
import {
  Check,
  AlertTriangle,
  HelpCircle,
  Car,
  Search,
  ArrowLeft,
  Save,
  CheckCircle2,
  Clock,
  Plus,
  Loader2,
} from 'lucide-react'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import MarcadorAvarias from '@/components/MarcadorAvarias'
import DesenhoDealernet from '@/components/DesenhoDealernet'
import { BotaoFoto, MiniaturasFotos } from '@/components/FotosChecklist'
import { ehVideo, fotoService } from '@/services/fotos'
import { checklistModeloService } from '@/services/checklistModelo'
import {
  croquiService,
  croquiFotoService,
  type ClassificacaoCroqui,
  type CroquisDoModelo,
  type ModelosDaMarca,
} from '@/services/croqui'
import { itemDaPeca, ITEM_OUTRAS_AVARIAS } from '@/lib/croquis/itensChecklist'
import { dealernetService } from '@/services/dealernet'
import { CadastroVeiculoErp } from '@/components/recepcao/CadastroVeiculoErp'
import { checklistMarcaService } from '@/services/checklistMarca'

/** Grupo do walkaround do Dealernet -> aba da tela. */
function categoriaDoGrupo(grupo: string): ChecklistItem['categoria'] {
  const g = grupo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
  if (/OLEO|FILTRO|TAMPAS INTERNAS|MOTOR|MECANIC/.test(g)) return 'Mecânicas'
  if (/INTERNO|GERAL/.test(g)) return 'Internas'
  return 'Externas'
}

import type { AvariaMarcada, ResolucaoModelo } from '@/types'

// Itens pré-definidos do Checklist inteligente por categorias
const CHECKLIST_DEFAULT: ChecklistItem[] = [
  // Externas
  { categoria: 'Externas', item: 'Para-choque dianteiro', status: 'ok', fotos: [] },
  { categoria: 'Externas', item: 'Capô e grade frontal', status: 'ok', fotos: [] },
  {
    categoria: 'Externas',
    item: 'Porta-malas e tampa traseira',
    status: 'ok',
    fotos: [],
  },
  {
    categoria: 'Externas',
    item: 'Laterais, portas e retrovisores',
    status: 'ok',
    fotos: [],
  },
  {
    categoria: 'Externas',
    item: 'Vidros, para-brisa e palhetas',
    status: 'ok',
    fotos: [],
  },
  // Internas
  {
    categoria: 'Internas',
    item: 'Banco do motorista e estofamentos',
    status: 'ok',
    fotos: [],
  },
  {
    categoria: 'Internas',
    item: 'Painel de instrumentos e hodômetro',
    status: 'ok',
    fotos: [],
  },
  {
    categoria: 'Internas',
    item: 'Ar-condicionado e ventilação',
    status: 'ok',
    fotos: [],
  },
  {
    categoria: 'Internas',
    item: 'Cintos de segurança e buzina',
    status: 'ok',
    fotos: [],
  },
  // Mecânicas
  {
    categoria: 'Mecânicas',
    item: 'Pneus e estepe (desgaste/calibragem)',
    status: 'ok',
    fotos: [],
  },
  {
    categoria: 'Mecânicas',
    item: 'Nível e aspecto do Óleo do motor',
    status: 'ok',
    fotos: [],
  },
  {
    categoria: 'Mecânicas',
    item: 'Fluido de freio e pastilhas',
    status: 'ok',
    fotos: [],
  },
  {
    categoria: 'Mecânicas',
    item: 'Líquido de arrefecimento / radiador',
    status: 'ok',
    fotos: [],
  },
  { categoria: 'Mecânicas', item: 'Bateria e luzes externas', status: 'ok', fotos: [] },
]

const ETAPAS = ['Externas', 'Internas', 'Mecânicas'] as const

export const Recepcao: React.FC = () => {
  const navigate = useNavigate()
  // Vindo do menu Agendamentos: ?agendamento=<id local>&volta=<rota> e os dados no state.
  const [params] = useSearchParams()
  const location = useLocation()
  const agendamentoDaAgenda = params.get('agendamento')
  const voltarPara = params.get('volta')
  const { empresaAtiva } = useAuth()

  // Formulário Veículo & Cliente
  const [placa, setPlaca] = useState('')
  const [marca, setMarca] = useState('')
  const [modelo, setModelo] = useState('')
  const [ano, setAno] = useState('')
  const [cor, setCor] = useState('')
  // Croqui do checklist: tipo de carroceria identificado pelo nome do modelo, no servidor.
  const [croqui, setCroqui] = useState<ClassificacaoCroqui | null>(null)
  // Croquis do modelo já gerados (servem só para identificar a peça marcada).
  const [croquisModelo, setCroquisModelo] = useState<CroquisDoModelo>({ croquis: {}, origem: {} })
  const [km, setKm] = useState('')
  const [clienteNome, setClienteNome] = useState('')
  const [clienteTelefone, setClienteTelefone] = useState('')
  const [clienteEmail, setClienteEmail] = useState('')
  const [clienteDocumento, setClienteDocumento] = useState('')

  // Consulta do veículo no ERP pela placa ou chassi (antes do cadastro do sistema).
  const [chassi, setChassi] = useState('')
  const [erp, setErp] = useState<{
    estado: 'livre' | 'buscando' | 'encontrado' | 'nao_encontrado' | 'erro'
    mensagem?: string
    veiculo?: number
    cliente?: number
  }>({ estado: 'livre' })

  // Consultor responsável (vem do agendamento sincronizado do ERP, se existir)
  const [consultorNome, setConsultorNome] = useState<string | null>(null)
  const [agendamentoId, setAgendamentoId] = useState<string | null>(null)

  // Checklist items
  const [checklist, setChecklist] = useState<ChecklistItem[]>(CHECKLIST_DEFAULT)
  // Modelo vindo do parâmetro que a loja já tem configurado no Dealernet.
  const [resolucao, setResolucao] = useState<ResolucaoModelo | null>(null)
  // Checklist de walkaround do Dealernet: quando carrega, substitui o modelo local.
  const [walkaroundDealernet, setWalkaroundDealernet] = useState(false)
  const [activeTabCat, setActiveTabCat] = useState<'Externas' | 'Internas' | 'Mecânicas'>(
    'Externas',
  )
  const [salvando, setSalvando] = useState(false)

  // Lista dos veículos recepcionados hoje
  const [recepcionadosHoje, setRecepcionadosHoje] = useState<OrdemServico[]>([])
  const [loadingHoje, setLoadingHoje] = useState(false)

  // Carregar lista de hoje
  const carregarHoje = async () => {
    if (!empresaAtiva) return
    setLoadingHoje(true)
    try {
      const records = await pb.collection('ordens_servico').getFullList<OrdemServico>({
        filter: `empresa_id = "${empresaAtiva.id}"`,
        sort: '-created',
        expand: 'veiculo_id,cliente_id',
      })
      setRecepcionadosHoje(records)
    } catch (err) {
      console.warn('Erro ao carregar recepcionados:', err)
    } finally {
      setLoadingHoje(false)
    }
  }

  useEffect(() => {
    carregarHoje()
  }, [empresaAtiva])

  // Marca da loja logada (cadastro da empresa): vale quando o veículo não traz a marca.
  const marcaLoja = (empresaAtiva?.marca || '').trim().toUpperCase()
  const marcaEfetiva = marca.trim() || marcaLoja

  // Modelos da marca, para o consultor escolher o modelo certo (e o croqui sair dele).
  const [modelosDaMarca, setModelosDaMarca] = useState<ModelosDaMarca | null>(null)
  useEffect(() => {
    let cancelado = false
    croquiService
      .modelos(marcaEfetiva)
      .then((r) => !cancelado && setModelosDaMarca(r))
      .catch(() => !cancelado && setModelosDaMarca(null))
    return () => {
      cancelado = true
    }
  }, [marcaEfetiva])

  // Checklist aberto a partir do agendamento: já chega com veículo, cliente e consultor.
  useEffect(() => {
    if (!agendamentoDaAgenda) return
    const dados = (location.state || {}) as Partial<Record<string, string>>
    setAgendamentoId(agendamentoDaAgenda)
    if (dados.consultorNome) setConsultorNome(dados.consultorNome)
    if (dados.placa) setPlaca(formatPlaca(dados.placa))
    if (dados.marca) setMarca(dados.marca)
    if (dados.modelo) setModelo(dados.modelo)
    if (dados.ano) setAno(dados.ano)
    if (dados.cor) setCor(dados.cor)
    if (dados.km) setKm(dados.km)
    if (dados.clienteNome) setClienteNome(dados.clienteNome)
    if (dados.clienteTelefone) setClienteTelefone(formatPhone(dados.clienteTelefone))
    if (dados.clienteEmail) setClienteEmail(dados.clienteEmail)
    if (dados.clienteDocumento) setClienteDocumento(formatDocumento(dados.clienteDocumento))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agendamentoDaAgenda])

  /**
   * Consulta o veículo no ERP (placa ou chassi) e preenche veículo e proprietário. Devolve true
   * quando achou; sem achar (ou sem ERP), a Recepção segue com o cadastro do sistema.
   */
  const consultarErp = async (filtro: { placa?: string; chassi?: string }) => {
    if (!empresaAtiva) return false
    setErp({ estado: 'buscando' })
    try {
      const r = await dealernetService.erpVeiculo(empresaAtiva.id, filtro)
      if (!r.success) throw new Error(r.mensagem || 'O ERP não respondeu.')
      if (!r.encontrado || !r.veiculo) {
        setErp({ estado: 'nao_encontrado' })
        return false
      }
      const v = r.veiculo
      if (v.placa) setPlaca(formatPlaca(v.placa))
      if (v.chassi) setChassi(v.chassi)
      setMarca((v.marca || '').toUpperCase())
      setModelo((v.familia || v.modelo || '').toUpperCase())
      if (v.ano_fabricacao || v.ano_modelo) setAno(String(v.ano_fabricacao || v.ano_modelo))
      if (v.cor) setCor(v.cor)
      if (v.km) setKm(String(v.km))
      const c = r.cliente
      if (c) {
        setClienteNome(c.nome || '')
        if (c.telefone) setClienteTelefone(formatPhone(c.telefone))
        if (c.email) setClienteEmail(c.email)
        if (c.documento) setClienteDocumento(formatDocumento(c.documento))
      }
      setErp({ estado: 'encontrado', veiculo: v.codigo, cliente: c?.codigo })
      toast.success('Veículo encontrado no ERP: dados do veículo e do proprietário preenchidos.')
      return true
    } catch (err) {
      setErp({ estado: 'erro', mensagem: err instanceof Error ? err.message : String(err) })
      return false
    }
  }

  /** CPF/CNPJ completo: o cliente no cadastro do ERP preenche nome, telefone e e-mail. */
  const [clienteErp, setClienteErp] = useState<{
    estado: 'livre' | 'buscando' | 'encontrado' | 'nao_encontrado' | 'erro'
    doc?: string
    codigo?: number
    mensagem?: string
  }>({ estado: 'livre' })
  const docLimpo = clienteDocumento.replace(/\D/g, '')
  useEffect(() => {
    if (docLimpo.length !== 11 && docLimpo.length !== 14) {
      setClienteErp((c) => (c.estado === 'livre' ? c : { estado: 'livre' }))
      return
    }
    if (!empresaAtiva || clienteErp.doc === docLimpo) return
    let cancelado = false
    const timer = setTimeout(async () => {
      setClienteErp({ estado: 'buscando', doc: docLimpo })
      try {
        const r = await dealernetService.erpPessoa(empresaAtiva.id, docLimpo)
        if (cancelado) return
        if (!r.success) throw new Error(r.mensagem || 'O ERP não respondeu.')
        if (!r.encontrado || !r.cliente) {
          setClienteErp({ estado: 'nao_encontrado', doc: docLimpo })
          return
        }
        const c = r.cliente
        if (c.nome) setClienteNome(c.nome)
        if (c.telefone) setClienteTelefone(formatPhone(c.telefone))
        if (c.email) setClienteEmail(c.email)
        setClienteErp({ estado: 'encontrado', doc: docLimpo, codigo: c.codigo })
      } catch (err) {
        if (!cancelado)
          setClienteErp({
            estado: 'erro',
            doc: docLimpo,
            mensagem: err instanceof Error ? err.message : String(err),
          })
      }
    }, 500)
    return () => {
      cancelado = true
      clearTimeout(timer)
    }
    // A consulta é pelo documento; o resultado muda o formulário e não deve consultar de novo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docLimpo, empresaAtiva])

  /** Corrige no ERP a situação do veículo para usado (grava no Dealernet, pelo clique). */
  const [marcandoUsado, setMarcandoUsado] = useState(false)
  const marcarUsado = async () => {
    if (!empresaAtiva) return
    if (!window.confirm('Marcar este veículo como USADO no ERP?')) return
    setMarcandoUsado(true)
    try {
      const r = await dealernetService.erpVeiculoSituacao(
        empresaAtiva.id,
        { placa: placa.replace(/[^A-Za-z0-9]/g, ''), chassi },
        'U',
      )
      if (!r.success) throw new Error(r.mensagem || 'O ERP não alterou a situação.')
      toast.success('Veículo marcado como usado no ERP.')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    } finally {
      setMarcandoUsado(false)
    }
  }

  const handleChassiChange = (val: string) => {
    const limpo = val
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 17)
    setChassi(limpo)
    if (limpo.length === 17) void consultarErp({ chassi: limpo })
  }

  // Ao completar a placa: primeiro o ERP; sem achar lá, o cadastro do sistema.
  const handlePlacaChange = async (val: string) => {
    const formatted = formatPlaca(val)
    setPlaca(formatted)

    const cleanPlaca = formatted.replace('-', '').trim()
    if (cleanPlaca.length < 7) {
      // Placa trocada depois do ERP: veículo e cliente eram do carro anterior.
      if (erp.estado === 'encontrado') {
        setChassi('')
        setMarca('')
        setModelo('')
        setAno('')
        setCor('')
        setKm('')
        setClienteNome('')
        setClienteTelefone('')
        setClienteEmail('')
        setClienteDocumento('')
      }
      setErp({ estado: 'livre' })
    }
    if (cleanPlaca.length >= 7 && empresaAtiva) {
      const achouNoErp = await consultarErp({ placa: cleanPlaca })
      if (!achouNoErp)
        try {
          const veiculos = await pb.collection('veiculos').getList<Veiculo>(1, 1, {
            filter: `placa = "${formatted}" || placa = "${cleanPlaca}"`,
            expand: 'cliente_id',
          })

          if (veiculos.items.length > 0) {
            const v = veiculos.items[0]
            setMarca(v.marca || '')
            setModelo(v.modelo || '')
            setAno(v.ano ? String(v.ano) : '')
            setCor(v.cor || '')
            setKm(v.quilometragem ? String(v.quilometragem) : '')

            const cl = v.expand?.cliente_id
            if (cl) {
              setClienteNome(cl.nome || '')
              setClienteTelefone(cl.telefone || '')
              setClienteEmail(cl.email || '')
              setClienteDocumento(formatDocumento(cl.documento || ''))
            }
            toast.info('Veículo já cadastrado encontrado! Dados preenchidos.')
          }
        } catch {
          /* intentionally ignored */
        }

      // Busca agendamento de hoje pra essa placa (vindo do ERP) pra atribuir o consultor
      try {
        const agendamento = await agendamentoService.buscarPorPlacaHoje(
          empresaAtiva.id,
          formatted,
          cleanPlaca,
        )
        // Vindo da agenda, o agendamento já está definido e não pode ser trocado pela placa.
        if (agendamentoDaAgenda) {
          /* mantém o agendamento escolhido na agenda */
        } else if (agendamento) {
          setConsultorNome(agendamento.consultor_nome)
          setAgendamentoId(agendamento.id)
          toast.info(`Agendamento encontrado — consultor: ${agendamento.consultor_nome}`)
        } else {
          setConsultorNome(null)
          setAgendamentoId(null)
        }
      } catch {
        /* intentionally ignored */
      }
    }
  }

  /**
   * Carrega o modelo de checklist da loja. A lista de itens deixa de ser fixa no
   * código e passa a vir do layout que o parâmetro do Dealernet apontou.
   * Se nada resolver, continuamos com a lista padrão — a recepção não para
   * porque um de-para não foi cadastrado.
   */
  useEffect(() => {
    let cancelado = false

    const carregar = async () => {
      try {
        const resultado = await checklistModeloService.resolver(empresaAtiva)
        if (cancelado) return

        setResolucao(resultado)

        const itens = resultado.modelo?.itens
        if (itens && itens.length > 0) {
          setChecklist(
            itens.map((i) => ({
              categoria: i.categoria,
              item: i.item,
              status: 'ok' as const,
              fotos: [],
              marcacoes: [],
            })),
          )
        }
      } catch (err) {
        console.warn('Não foi possível resolver o modelo de checklist:', err)
      }
    }

    void carregar()
    return () => {
      cancelado = true
    }
  }, [empresaAtiva])

  // Walkaround do Dealernet: os mesmos grupos, itens e respostas que a loja usa no DMS.
  // Só troca a lista enquanto nada foi respondido, para não apagar o trabalho do vendedor.
  useEffect(() => {
    if (!empresaAtiva) return
    let cancelado = false
    const timer = setTimeout(async () => {
      try {
        // Checklist da montadora da loja (cadastro da empresa); sem ela, a marca do veículo.
        // Só os itens configurados para a marca (Cadastro > Checklist por marca); sem
        // configuração, todos os do Dealernet.
        const marcaChecklist = marcaLoja || marcaEfetiva
        const [r, daMarca] = await Promise.all([
          dealernetService.checklistWalkaround(
            empresaAtiva.id,
            marcaChecklist,
            parseInt(km, 10) || 1,
          ),
          checklistMarcaService.daMarca(marcaChecklist),
        ])
        if (cancelado || !r.success) return
        const daLista = daMarca ? new Set(daMarca.itens) : null
        const itens: ChecklistItem[] = [...r.grupos]
          .sort((a, b) => a.ordem - b.ordem)
          .flatMap((g) =>
            [...g.itens]
              .filter((it) => !daLista || daLista.has(it.codigo))
              .sort((a, b) => a.ordem - b.ordem)
              .map((it) => ({
                categoria: categoriaDoGrupo(g.nome),
                item: it.descricao,
                grupo: g.nome,
                grupo_codigo: g.codigo,
                codigo_dealernet: it.codigo,
                critico: it.critico,
                opcoes: g.opcoes,
                // Já respondido como "sim": o consultor só muda o que não está bom.
                status: 'ok' as const,
                resposta: respostaPositiva(g.opcoes),
                fotos: [],
                marcacoes: [],
              })),
          )
        setChecklist((atual) => {
          const intocado = atual.every(itemNoPadrao)
          return intocado ? itens : atual
        })
        setWalkaroundDealernet(true)
      } catch (err) {
        console.warn('Checklist de walkaround do Dealernet indisponível:', err)
      }
    }, 500)
    return () => {
      cancelado = true
      clearTimeout(timer)
    }
  }, [empresaAtiva, marcaLoja, marcaEfetiva, km])

  /** Resposta do walkaround: a opção decide se o item vira avaria. */
  const handleResposta = (index: number, codigo: string) => {
    setChecklist((prev) => {
      const copy = [...prev]
      const item = copy[index]
      const opcao = item.opcoes?.find((o) => o.codigo === codigo)
      copy[index] = { ...item, resposta: codigo, status: opcao?.avaria ? 'avaria' : 'ok' }
      return copy
    })
  }

  // Manipulação de status do checklist
  const handleStatusChange = (index: number, newStatus: ChecklistItem['status']) => {
    setChecklist((prev) => {
      const copy = [...prev]
      copy[index] = {
        ...copy[index],
        status: newStatus,
      }
      return copy
    })
  }

  // Descrição da avaria
  const handleDescricaoChange = (index: number, desc: string) => {
    setChecklist((prev) => {
      const copy = [...prev]
      copy[index] = {
        ...copy[index],
        descricao: desc,
      }
      return copy
    })
  }

  /**
   * Foto real da câmera, comprimida antes de entrar no estado.
   * Foto de celular tem vários MB; na rede da oficina isso não sobe, e a fila
   * offline fica entupida. 1600px a 78% dá evidência legível a ~200 KB.
   */
  /** Foto comprimida (WebP) e guardada como arquivo; devolve o endereço para o checklist. */
  const salvarFoto = (arquivo: File, origem: 'item' | 'veiculo') =>
    fotoService.salvar(arquivo, { empresaId: empresaAtiva?.id, origem, placa })

  // Lista atual para conferir o limite entre fotos adicionadas em sequência.
  const checklistRef = useRef(checklist)
  checklistRef.current = checklist

  const handleAddFotoAvaria = async (index: number, arquivo: File, vista: string) => {
    if ((checklistRef.current[index]?.fotos || []).length >= 5) {
      toast.warning('Limite máximo de 5 fotos por item atingido.')
      return
    }

    try {
      const dataUrl = await salvarFoto(arquivo, 'item')
      setChecklist((prev) => {
        const copy = [...prev]
        const curFotos = copy[index].fotos || []
        if (curFotos.length >= 5) return prev
        // Vista de cada foto, no mesmo índice de `fotos`.
        const vistas = [...(copy[index].fotos_vistas || [])]
        vistas.length = curFotos.length
        vistas.push(vista)
        copy[index] = { ...copy[index], fotos: [...curFotos, dataUrl], fotos_vistas: vistas }
        checklistRef.current = copy
        return copy
      })
      toast.success('Foto anexada.')
    } catch {
      toast.error('Não foi possível processar a foto.')
    }
  }

  // Fotos gerais do veículo (frente, laterais, painel, km...), fora dos itens do checklist.
  const [fotosVeiculo, setFotosVeiculo] = useState<Array<{ foto: string; em: string }>>([])

  // "Rever checklist" do agendamento: abre as respostas já gravadas e, ao salvar, atualiza a
  // mesma O.S. (antes abria um checklist novo, todo em "sim", e salvar criava outra O.S.).
  const [osDoAgendamento, setOsDoAgendamento] = useState<OsDoChecklist | null>(null)
  useEffect(() => {
    if (!agendamentoDaAgenda || !empresaAtiva) return
    let cancelado = false
    void osDoChecklist(empresaAtiva.id, agendamentoDaAgenda).then((os) => {
      if (cancelado || !os) return
      setOsDoAgendamento(os)
      if (os.itens.length) {
        setChecklist(os.itens)
        setWalkaroundDealernet(os.itens.some((i) => !!i.codigo_dealernet))
      }
      setFotosVeiculo(os.fotos)
      toast.info(
        os.editavel
          ? 'Checklist já feito: estas são as respostas gravadas. Ao salvar, ele é atualizado.'
          : 'O orçamento deste agendamento já foi enviado: o checklist fica só para consulta.',
      )
    })
    return () => {
      cancelado = true
    }
  }, [agendamentoDaAgenda, empresaAtiva])

  // ------------------------------------------------------------------ rascunho automático
  // O checklist em andamento fica gravado no aparelho a cada alteração: recarregar a página,
  // fechar a aba ou acabar a bateria não perde o trabalho. Some quando é salvo.
  const chaveRascunho = empresaAtiva
    ? `rascunho-checklist:${empresaAtiva.id}:${agendamentoDaAgenda || 'avulso'}`
    : ''
  const temTrabalho = fotosVeiculo.length > 0 || checklist.some((i) => !itemNoPadrao(i))
  const [rascunhoPendente, setRascunhoPendente] = useState<{ em: string } | null>(null)
  const rascunhoDecidido = useRef(false)

  useEffect(() => {
    rascunhoDecidido.current = false
    setRascunhoPendente(null)
    if (!chaveRascunho) return
    try {
      const r = JSON.parse(localStorage.getItem(chaveRascunho) || 'null')
      if (r?.em && Date.now() - new Date(r.em).getTime() < 3 * 86400000) {
        setRascunhoPendente({ em: r.em })
        return
      }
    } catch {
      // armazenamento indisponível (aba privada): segue sem rascunho
    }
    rascunhoDecidido.current = true
  }, [chaveRascunho])

  // Começou a trabalhar sem responder ao aviso: o trabalho novo passa a ser o rascunho.
  useEffect(() => {
    if (temTrabalho && rascunhoPendente) {
      rascunhoDecidido.current = true
      setRascunhoPendente(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [temTrabalho])

  // Gravação pendente (a última alteração), feita também ao sair da tela.
  const gravacaoPendente = useRef<(() => void) | null>(null)
  useEffect(() => () => gravacaoPendente.current?.(), [])

  useEffect(() => {
    if (!chaveRascunho || !rascunhoDecidido.current || !temTrabalho) return
    const gravar = () => {
      gravacaoPendente.current = null
      const dados = {
        em: new Date().toISOString(),
        placa,
        marca,
        modelo,
        ano,
        cor,
        km,
        clienteNome,
        clienteTelefone,
        clienteEmail,
        clienteDocumento,
        consultorNome,
        agendamentoId,
        walkaroundDealernet,
        checklist,
        fotosVeiculo,
      }
      try {
        localStorage.setItem(chaveRascunho, JSON.stringify(dados))
      } catch {
        // Sem espaço (fotos em base64, tiradas sem internet): guarda o resto sem elas.
        try {
          const semBase64 = (f: string) => !f.startsWith('data:')
          localStorage.setItem(
            chaveRascunho,
            JSON.stringify({
              ...dados,
              checklist: checklist.map((i) => ({ ...i, fotos: (i.fotos || []).filter(semBase64) })),
              fotosVeiculo: fotosVeiculo.filter((f) => semBase64(f.foto)),
            }),
          )
        } catch {
          // armazenamento indisponível
        }
      }
    }
    gravacaoPendente.current = gravar
    const timer = setTimeout(gravar, 800)
    return () => clearTimeout(timer)
  }, [
    chaveRascunho,
    temTrabalho,
    placa,
    marca,
    modelo,
    ano,
    cor,
    km,
    clienteNome,
    clienteTelefone,
    clienteEmail,
    clienteDocumento,
    consultorNome,
    agendamentoId,
    walkaroundDealernet,
    checklist,
    fotosVeiculo,
  ])

  // Aviso do navegador ao sair com o checklist ainda não salvo.
  useEffect(() => {
    if (!temTrabalho) return
    const avisar = (ev: BeforeUnloadEvent) => {
      ev.preventDefault()
      ev.returnValue = ''
    }
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [temTrabalho])

  const retomarRascunho = () => {
    try {
      const r = JSON.parse(localStorage.getItem(chaveRascunho) || 'null')
      if (r) {
        setPlaca(r.placa || '')
        setMarca(r.marca || '')
        setModelo(r.modelo || '')
        setAno(r.ano || '')
        setCor(r.cor || '')
        setKm(r.km || '')
        setClienteNome(r.clienteNome || '')
        setClienteTelefone(r.clienteTelefone || '')
        setClienteEmail(r.clienteEmail || '')
        setClienteDocumento(r.clienteDocumento || '')
        if (r.consultorNome) setConsultorNome(r.consultorNome)
        if (r.agendamentoId) setAgendamentoId(r.agendamentoId)
        if (r.walkaroundDealernet) setWalkaroundDealernet(true)
        if (Array.isArray(r.checklist)) setChecklist(r.checklist)
        if (Array.isArray(r.fotosVeiculo)) setFotosVeiculo(r.fotosVeiculo)
        toast.success('Checklist retomado de onde parou.')
      }
    } catch {
      toast.error('Não foi possível abrir o checklist guardado.')
    }
    rascunhoDecidido.current = true
    setRascunhoPendente(null)
  }

  const limparRascunho = () => {
    gravacaoPendente.current = null
    try {
      if (chaveRascunho) localStorage.removeItem(chaveRascunho)
    } catch {
      // armazenamento indisponível
    }
  }

  const descartarRascunho = () => {
    limparRascunho()
    rascunhoDecidido.current = true
    setRascunhoPendente(null)
  }
  const adicionarFotosVeiculo = async (arquivos: File[]) => {
    const espaco = 20 - fotosVeiculo.length
    if (espaco <= 0) {
      toast.warning('Limite de 20 fotos do veículo atingido.')
      return
    }
    try {
      const novas = await Promise.all(
        arquivos.slice(0, espaco).map((a) => salvarFoto(a, 'veiculo')),
      )
      const em = new Date().toISOString()
      setFotosVeiculo((atual) => [...atual, ...novas.map((foto) => ({ foto, em }))])
      toast.success(novas.length > 1 ? `${novas.length} fotos anexadas.` : 'Foto anexada.')
    } catch {
      toast.error('Não foi possível processar a foto.')
    }
  }

  /** Fotos no item, qualquer que seja a resposta (não só avaria). */
  const adicionarFotosItem = async (index: number, arquivos: File[]) => {
    for (const arquivo of arquivos) await handleAddFotoAvaria(index, arquivo, '')
  }

  // Vídeos: enviados como arquivo (sem compressão, até 30 MB), dois por item.
  const enviarVideos = async (arquivos: File[], origem: 'item' | 'veiculo', espaco: number) => {
    const refs: string[] = []
    for (const arquivo of arquivos.slice(0, Math.max(0, espaco))) {
      const id = toast.loading('Enviando o vídeo...')
      try {
        refs.push(
          await fotoService.salvarVideo(arquivo, { empresaId: empresaAtiva?.id, origem, placa }),
        )
        toast.success('Vídeo anexado.', { id })
      } catch (err) {
        toast.error('O vídeo não foi anexado', {
          id,
          description: (err as Error).message || 'Tente de novo.',
        })
      }
    }
    if (arquivos.length > espaco) toast.warning('Limite de vídeos atingido.')
    return refs
  }

  const adicionarVideosItem = async (index: number, arquivos: File[]) => {
    const atuais = (checklistRef.current[index]?.videos || []).length
    const refs = await enviarVideos(arquivos, 'item', 2 - atuais)
    if (!refs.length) return
    setChecklist((prev) =>
      prev.map((it, k) => (k === index ? { ...it, videos: [...(it.videos || []), ...refs] } : it)),
    )
  }

  const removerVideoItem = (index: number, v: number) => {
    const anterior = checklist
    setChecklist((prev) =>
      prev.map((it, k) =>
        k === index ? { ...it, videos: (it.videos || []).filter((_, j) => j !== v) } : it,
      ),
    )
    avisoDesfazer('Vídeo removido.', () => setChecklist(anterior))
  }

  const adicionarVideosVeiculo = async (arquivos: File[]) => {
    const videos = fotosVeiculo.filter((f) => ehVideo(f.foto)).length
    const refs = await enviarVideos(arquivos, 'veiculo', 5 - videos)
    if (!refs.length) return
    const em = new Date().toISOString()
    setFotosVeiculo((atual) => [...atual, ...refs.map((foto) => ({ foto, em }))])
  }

  /** Marcas feitas sobre a foto desta avaria. */
  // Identifica a carroceria quando o consultor para de digitar o modelo.
  useEffect(() => {
    const nomeModelo = modelo.trim()
    if (nomeModelo.length < 2) {
      setCroqui(null)
      setCroquisModelo({ croquis: {}, origem: {} })
      return
    }
    let cancelado = false
    const timer = setTimeout(async () => {
      try {
        const [r, doModelo] = await Promise.all([
          croquiService.classificar(nomeModelo, marcaEfetiva),
          croquiFotoService.buscarDoModelo(nomeModelo).catch(() => null),
        ])
        if (!cancelado) {
          setCroqui(r)
          setCroquisModelo(doModelo ?? { croquis: {}, origem: {} })
        }
      } catch (err) {
        // Sem servidor (offline) o consultor escolhe o desenho na mão.
        console.warn('Não foi possível identificar a carroceria:', err)
      }
    }, 600)
    return () => {
      cancelado = true
      clearTimeout(timer)
    }
  }, [modelo, marcaEfetiva])

  // Mapa de avarias do veículo: todas as marcas feitas no croqui, de todos os itens.
  // (As feitas sobre fotos ficam no próprio item, junto da foto.)
  const marcasNoCroqui = useMemo(
    () => checklist.flatMap((i) => (i.marcacoes || []).filter((m) => m.foto_index === undefined)),
    [checklist],
  )

  /**
   * Marca no mapa geral: a peça tocada decide o item do checklist, que passa a "avaria"
   * com a descrição preenchida. Remover a marca no mapa tira do item.
   */
  /**
   * Remoções (marca de avaria, foto) não são definitivas: o aviso traz "Desfazer", que
   * devolve o checklist como estava. Um toque errado não apaga a prova do veículo.
   */
  const avisoDesfazer = (mensagem: string, restaurar: () => void) =>
    toast(mensagem, {
      duration: 8000,
      action: { label: 'Desfazer', onClick: restaurar },
    })

  const handleMapaAvarias = (novas: AvariaMarcada[]) => {
    const antes = new Set(marcasNoCroqui.map((m) => m.id))
    if (novas.length < marcasNoCroqui.length) {
      const anterior = checklist
      avisoDesfazer('Marca de avaria removida.', () => setChecklist(anterior))
    }
    const depois = new Set(novas.map((m) => m.id))
    const copia = checklist.map((i) => ({
      ...i,
      marcacoes: (i.marcacoes || []).filter((m) => m.foto_index !== undefined || depois.has(m.id)),
    }))

    for (const m of novas.filter((x) => !antes.has(x.id))) {
      let idx = itemDaPeca(copia, m.vista, m.regiao_codigo)
      if (idx < 0) {
        copia.push({
          categoria: 'Externas',
          item: ITEM_OUTRAS_AVARIAS,
          status: 'avaria',
          fotos: [],
          marcacoes: [],
        })
        idx = copia.length - 1
      }
      const item = copia[idx]
      const resumo = `${m.regiao}: ${m.tipo.toLowerCase()} (${m.severidade})`
      copia[idx] = {
        ...item,
        status: 'avaria',
        resposta: item.opcoes?.find((o) => o.avaria)?.codigo ?? item.resposta,
        marcacoes: [...(item.marcacoes || []), m],
        descricao: item.descricao ? `${item.descricao}; ${resumo}` : resumo,
      }
      toast.info(`Avaria registrada em "${copia[idx].item}".`)
    }
    setChecklist(copia)
  }

  const handleMarcacoesChange = (index: number, marcacoes: AvariaMarcada[]) => {
    if (marcacoes.length < (checklist[index]?.marcacoes || []).length) {
      const anterior = checklist
      avisoDesfazer('Marca removida da foto.', () => setChecklist(anterior))
    }
    setChecklist((prev) => {
      const copy = [...prev]
      copy[index] = { ...copy[index], marcacoes }
      return copy
    })
  }

  const handleRemoverFoto = (itemIndex: number, fotoIndex: number) => {
    const anterior = checklist
    avisoDesfazer('Foto removida.', () => setChecklist(anterior))
    setChecklist((prev) => {
      const copy = [...prev]
      const fotos = [...(copy[itemIndex].fotos || [])]
      fotos.splice(fotoIndex, 1)
      const fotosVistas = [...(copy[itemIndex].fotos_vistas || [])]
      fotosVistas.splice(fotoIndex, 1)

      // Apagar a foto 2 não pode deixar a marca da foto 3 apontando para o vazio:
      // marcas daquela foto somem, as seguintes recuam um índice.
      const marcacoes = (copy[itemIndex].marcacoes || [])
        .filter((m) => m.foto_index !== fotoIndex)
        .map((m) =>
          m.foto_index !== undefined && m.foto_index > fotoIndex
            ? { ...m, foto_index: m.foto_index - 1 }
            : m,
        )

      copy[itemIndex] = { ...copy[itemIndex], fotos, fotos_vistas: fotosVistas, marcacoes }
      return copy
    })
  }

  /** Volta para o agendamento (de onde o checklist foi aberto) para seguir o processo. */
  const voltar = () => {
    // O checklist em andamento fica guardado no aparelho (rascunho): nada se perde.
    if (temTrabalho) {
      toast.info('Checklist guardado neste aparelho. Ao voltar, é só continuar de onde parou.')
    }
    navigate(voltarPara && voltarPara.startsWith('/') ? voltarPara : '/agendamentos')
  }

  // Salvar Recepção (checklist). "true" = já enviar para a fila da oficina.
  const handleSalvar = async (enviarParaOficina: boolean) => {
    if (!placa.trim() || !clienteNome.trim() || !clienteTelefone.trim()) {
      toast.error('Preencha pelo menos a Placa do veículo, Nome do cliente e Telefone.')
      return
    }

    if (!empresaAtiva) {
      toast.error('Nenhuma oficina/empresa selecionada.')
      return
    }

    setSalvando(true)

    const statusOS = enviarParaOficina ? 'em_andamento' : 'rascunho'
    const payload = {
      empresa_id: empresaAtiva.id,
      placa: normalizarPlaca(placa),
      marca: marcaEfetiva,
      modelo,
      ano: ano ? parseInt(ano, 10) : undefined,
      cor,
      quilometragem: km ? parseInt(km, 10) : undefined,
      cliente_nome: clienteNome,
      cliente_telefone: clienteTelefone,
      cliente_email: clienteEmail,
      cliente_documento: clienteDocumento.replace(/\D/g, ''),
      itens_checklist: checklist,
      status: statusOS,
      data_entrada: new Date().toISOString(),
    }

    // Se estiver offline, enfileira no IndexedDB / SyncManager
    if (!offlineSync.isOnline()) {
      offlineSync.enqueue('recepcao', payload)
      toast.warning(
        'Você está offline. A recepção foi salva localmente e será enviada assim que a conexão retornar!',
      )
      resetForm()
      setSalvando(false)
      return
    }

    try {
      // 1. Cria ou atualiza cliente (CPF/CNPJ: senha dos links ao cliente)
      const docDigitos = [11, 14].includes(clienteDocumento.replace(/\D/g, '').length)
        ? clienteDocumento.replace(/\D/g, '')
        : ''
      let clienteId = ''
      try {
        const clExistente = await pb
          .collection('clientes')
          .getFirstListItem(`empresa_id = "${empresaAtiva.id}" && telefone = "${clienteTelefone}"`)
        clienteId = clExistente.id
        if (docDigitos && docDigitos !== clExistente.documento) {
          await pb.collection('clientes').update(clienteId, { documento: docDigitos })
        }
      } catch (_) {
        const novoCl = await pb.collection('clientes').create({
          nome: clienteNome,
          telefone: clienteTelefone,
          email: clienteEmail || undefined,
          documento: docDigitos || undefined,
          empresa_id: empresaAtiva.id,
        })
        clienteId = novoCl.id
      }

      // 2. Cria ou atualiza veículo. Placa é única no país (um veículo por placa): busca e grava
      // sempre normalizada, então o mesmo carro é reaproveitado em vez de duplicar.
      const placaNorm = normalizarPlaca(placa)
      let veiculoId = ''
      try {
        const vExistente = await pb
          .collection('veiculos')
          .getFirstListItem(`placa = "${placaNorm}"`)
        veiculoId = vExistente.id
      } catch (_) {
        const novoV = await pb.collection('veiculos').create({
          placa: placaNorm,
          marca: marcaEfetiva,
          modelo,
          ano: ano ? parseInt(ano, 10) : undefined,
          cor,
          quilometragem: km ? parseInt(km, 10) : undefined,
          cliente_id: clienteId,
          empresa_id: empresaAtiva.id,
        })
        veiculoId = novoV.id
      }

      // 3. Um agendamento, uma O.S.: o checklist revisto atualiza a que já existe (mesma regra
      // do app). Confere de novo na hora de salvar, caso a O.S. tenha sido criada nesse meio.
      const jaFeito = agendamentoId
        ? await osDoChecklist(empresaAtiva.id, agendamentoId)
        : osDoAgendamento
      if (jaFeito) {
        if (!jaFeito.editavel) {
          toast.error(
            'O orçamento deste agendamento já foi enviado: o checklist não pode mais ser alterado.',
          )
          return
        }
        await pb.collection('ordens_servico').update(jaFeito.id, {
          veiculo_id: veiculoId,
          cliente_id: clienteId,
          itens_checklist: checklist,
          fotos_veiculo: fotosVeiculo,
          consultor_nome: consultorNome || undefined,
        })
        toast.success('Checklist atualizado.')
        resetForm()
        await carregarHoje()
        if (voltarPara && voltarPara.startsWith('/')) navigate(voltarPara)
        return
      }

      // 4. Cria Ordem de Serviço
      const randomToken =
        Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)
      await pb.collection('ordens_servico').create({
        status: statusOS,
        veiculo_id: veiculoId,
        cliente_id: clienteId,
        empresa_id: empresaAtiva.id,
        data_entrada: new Date().toISOString(),
        itens_checklist: checklist,
        fotos_veiculo: fotosVeiculo,
        valor_total: 0,
        token_aprovacao: randomToken,
        status_envio_whatsapp: 'pendente',
        consultor_nome: consultorNome || undefined,
        agendamento_id: agendamentoId || undefined,
      })

      if (agendamentoId) {
        agendamentoService.marcarComoAtendido(agendamentoId)
      }

      toast.success(
        enviarParaOficina
          ? 'Recepção concluída e O.S. enviada para a fila da oficina!'
          : 'Rascunho da recepção salvo com sucesso!',
      )

      resetForm()
      await carregarHoje()

      // Checklist feito a partir do agendamento: volta para concluir o atendimento lá.
      if (voltarPara && voltarPara.startsWith('/')) {
        navigate(voltarPara)
      } else if (enviarParaOficina) {
        navigate('/oficina')
      }
    } catch (err: any) {
      console.error('Erro ao salvar recepção:', err)
      // Placa já cadastrada (índice único): não dá para enfileirar offline, só avisar.
      if (err?.response?.data?.placa || err?.data?.data?.placa) {
        toast.error('Já existe um veículo com esta placa. Confira a placa digitada.')
        return
      }
      toast.error('Erro ao salvar no servidor. Salvando na fila offline...')
      offlineSync.enqueue('recepcao', payload)
    } finally {
      setSalvando(false)
    }
  }

  const resetForm = () => {
    // Salvo (ou na fila offline): o rascunho do aparelho não é mais necessário.
    limparRascunho()
    setChassi('')
    setErp({ estado: 'livre' })
    setFotosVeiculo([])
    setPlaca('')
    setMarca('')
    setModelo('')
    setAno('')
    setCor('')
    setKm('')
    setClienteNome('')
    setClienteTelefone('')
    setClienteEmail('')
    setClienteDocumento('')
    setChecklist(CHECKLIST_DEFAULT)
    setConsultorNome(null)
    setAgendamentoId(null)
  }

  const avariasCount = checklist.filter((i) => i.status === 'avaria').length

  return (
    <div className="space-y-8 animate-fade-in pb-16">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B2430] tracking-tight">
          Recepção
        </h1>
        <p className="text-base text-slate-700 mt-1">
          Digite a placa para começar. Depois confira o carro com o cliente e marque o que estiver
          avariado.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Coluna 1 & 2: Formulário e Checklist */}
        <div className="lg:col-span-2 space-y-6">
          {rascunhoPendente && (
            <div
              role="alert"
              className="rounded-2xl border-2 border-blue-300 bg-blue-50 p-4 space-y-3"
            >
              <p className="text-base font-bold text-slate-900">
                Há um checklist em andamento neste aparelho
              </p>
              <p className="text-sm text-slate-700">
                Guardado em {new Date(rascunhoPendente.em).toLocaleString('pt-BR')}. Quer continuar
                de onde parou?
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={retomarRascunho} className="h-11 px-5 text-base font-bold">
                  Continuar de onde parei
                </Button>
                <Button
                  variant="outline"
                  onClick={descartarRascunho}
                  className="h-11 px-5 text-base"
                >
                  Começar um novo
                </Button>
              </div>
            </div>
          )}

          {/* Card: Dados do Veículo e Cliente */}
          <Card className="rounded-2xl border-[#E3E8EF] shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Car className="w-5 h-5 text-[#2563EB]" />
                Identificação do Veículo & Cliente
              </CardTitle>
              {consultorNome && (
                <span className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold w-fit">
                  Consultor (via agendamento): {consultorNome}
                </span>
              )}
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              {/* Linha 1: Placa, Marca, Modelo */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="placa" className="text-xs font-semibold text-slate-700">
                    Placa do Veículo *
                  </Label>
                  <div className="relative">
                    <Input
                      id="placa"
                      placeholder="ABC-1234"
                      value={placa}
                      onChange={(e) => handlePlacaChange(e.target.value)}
                      maxLength={8}
                      className="font-mono uppercase font-bold text-base tracking-wider border-slate-300 focus-visible:ring-[#2563EB]"
                    />
                    <Search className="w-4 h-4 text-slate-600 absolute right-3 top-3 pointer-events-none" />
                  </div>
                </div>

                {/* Sem cadastro no ERP, o painel abaixo escolhe marca, modelo, ano e cor. */}
                <div className={`space-y-1 ${erp.estado === 'nao_encontrado' ? 'hidden' : ''}`}>
                  <Label htmlFor="marca" className="text-xs font-semibold text-slate-700">
                    Marca
                  </Label>
                  <Input
                    id="marca"
                    list="recepcao-marcas"
                    placeholder={
                      marcaLoja ? `${marcaLoja} (marca da loja)` : 'Ex: Volkswagen, Fiat'
                    }
                    value={marca}
                    onChange={(e) => setMarca(e.target.value.toUpperCase())}
                    className="border-slate-300"
                  />
                  <datalist id="recepcao-marcas">
                    {(modelosDaMarca?.marcas || []).map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </div>

                <div className={`space-y-1 ${erp.estado === 'nao_encontrado' ? 'hidden' : ''}`}>
                  <Label htmlFor="modelo" className="text-xs font-semibold text-slate-700">
                    Modelo
                  </Label>
                  <Input
                    id="modelo"
                    list="recepcao-modelos"
                    placeholder={
                      modelosDaMarca?.modelos.length
                        ? `Ex: ${modelosDaMarca.modelos
                            .slice(0, 3)
                            .map((m) => m.modelo)
                            .join(', ')}`
                        : 'Ex: Argo, Strada, Toro'
                    }
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value.toUpperCase())}
                    className="border-slate-300"
                  />
                  <datalist id="recepcao-modelos">
                    {(modelosDaMarca?.modelos || []).map((m) => (
                      <option key={m.modelo} value={m.modelo} />
                    ))}
                  </datalist>
                  {croqui?.perfil && (
                    <p className="text-xs text-slate-600">
                      {croqui.perfil.marca} {croqui.perfil.modelo} reconhecido
                    </p>
                  )}
                </div>
              </div>

              {/* Chassi e o resultado da consulta no ERP. */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="space-y-1">
                  <Label htmlFor="chassi" className="text-xs font-semibold text-slate-700">
                    Chassi (consulta no ERP)
                  </Label>
                  <Input
                    id="chassi"
                    placeholder="17 caracteres"
                    value={chassi}
                    onChange={(e) => handleChassiChange(e.target.value)}
                    maxLength={17}
                    className="font-mono uppercase tracking-wider border-slate-300"
                  />
                </div>
                <div className="sm:col-span-2" aria-live="polite">
                  {erp.estado === 'buscando' ? (
                    <p className="flex items-center gap-2 text-sm text-slate-700">
                      <Loader2 className="h-4 w-4 animate-spin" /> Consultando o veículo no ERP…
                    </p>
                  ) : erp.estado === 'encontrado' ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2">
                      <p className="text-sm font-semibold text-emerald-800">
                        Cadastro do ERP: veículo {erp.veiculo}
                        {erp.cliente ? ` · cliente ${erp.cliente}` : ' · sem proprietário no ERP'}
                      </p>
                      {/* Ano anterior ao atual: o consultor pode corrigir a situação no ERP. */}
                      {parseInt(ano, 10) > 1900 && parseInt(ano, 10) < new Date().getFullYear() ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={marcandoUsado}
                          onClick={() => void marcarUsado()}
                        >
                          {marcandoUsado ? (
                            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                          ) : null}
                          Marcar como usado no ERP
                        </Button>
                      ) : null}
                    </div>
                  ) : erp.estado === 'erro' ? (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      Não foi possível consultar o ERP ({erp.mensagem}). Usando o cadastro do
                      sistema.
                    </p>
                  ) : null}
                </div>
              </div>

              {erp.estado === 'nao_encontrado' && empresaAtiva ? (
                <CadastroVeiculoErp
                  empresaId={empresaAtiva.id}
                  marcaLoja={marcaLoja}
                  placa={placa}
                  chassi={chassi}
                  ano={ano}
                  cor={cor}
                  km={km}
                  cliente={{
                    nome: clienteNome,
                    documento: clienteDocumento,
                    telefone: clienteTelefone,
                    email: clienteEmail,
                  }}
                  onFipe={(m, mod) => {
                    if (m) setMarca(m)
                    if (mod) setModelo(mod)
                  }}
                  onAno={setAno}
                  onCor={setCor}
                  onCadastrado={(v, c) => {
                    if (v.chassi) setChassi(v.chassi)
                    if (c.nome) setClienteNome(c.nome)
                    setErp({ estado: 'encontrado', veiculo: v.codigo, cliente: c.codigo })
                  }}
                />
              ) : null}

              {/* Linha 2: Ano, Cor, Km */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className={`space-y-1 ${erp.estado === 'nao_encontrado' ? 'hidden' : ''}`}>
                  <Label htmlFor="ano" className="text-xs font-semibold text-slate-700">
                    Ano de Fabricação
                  </Label>
                  <Input
                    id="ano"
                    type="number"
                    placeholder="Ex: 2021"
                    value={ano}
                    onChange={(e) => setAno(e.target.value)}
                    className="border-slate-300"
                  />
                </div>

                <div className={`space-y-1 ${erp.estado === 'nao_encontrado' ? 'hidden' : ''}`}>
                  <Label htmlFor="cor" className="text-xs font-semibold text-slate-700">
                    Cor
                  </Label>
                  <Input
                    id="cor"
                    placeholder="Ex: Prata, Preto, Branco"
                    value={cor}
                    onChange={(e) => setCor(e.target.value)}
                    className="border-slate-300"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="km" className="text-xs font-semibold text-slate-700">
                    Quilometragem (KM)
                  </Label>
                  <Input
                    id="km"
                    type="number"
                    placeholder="Ex: 45000"
                    value={km}
                    onChange={(e) => setKm(e.target.value)}
                    className="border-slate-300"
                  />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-2">
                  Dados do Cliente / Proprietário
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* CPF/CNPJ primeiro: completo, o cliente é procurado no cadastro do ERP. */}
                  <div className="space-y-1">
                    <Label htmlFor="clDocumento" className="text-xs font-semibold text-slate-700">
                      CPF ou CNPJ
                    </Label>
                    <Input
                      id="clDocumento"
                      inputMode="numeric"
                      placeholder="000.000.000-00"
                      value={clienteDocumento}
                      onChange={(e) => setClienteDocumento(formatDocumento(e.target.value))}
                      aria-describedby="clDocumentoDica"
                      className="border-slate-300"
                    />
                    <p id="clDocumentoDica" className="text-[11px] text-slate-500">
                      Os 6 primeiros dígitos são a senha do link do orçamento enviado ao cliente.
                    </p>
                    <div aria-live="polite">
                      {clienteErp.estado === 'buscando' ? (
                        <p className="flex items-center gap-1.5 text-xs text-slate-700">
                          <Loader2 className="h-3 w-3 animate-spin" /> Procurando no ERP…
                        </p>
                      ) : clienteErp.estado === 'encontrado' ? (
                        <p className="text-xs font-semibold text-emerald-700">
                          Cliente do ERP: código {clienteErp.codigo}
                        </p>
                      ) : clienteErp.estado === 'nao_encontrado' ? (
                        <p className="text-xs text-amber-800">
                          Não cadastrado no ERP: será cadastrado junto com o veículo.
                        </p>
                      ) : clienteErp.estado === 'erro' ? (
                        <p className="text-xs text-amber-800">
                          Não foi possível consultar o ERP ({clienteErp.mensagem}).
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="clNome" className="text-xs font-semibold text-slate-700">
                      Nome do Cliente *
                    </Label>
                    <Input
                      id="clNome"
                      placeholder="Ex: João da Silva"
                      value={clienteNome}
                      onChange={(e) => setClienteNome(e.target.value)}
                      className="border-slate-300"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="clTel" className="text-xs font-semibold text-slate-700">
                      Telefone / WhatsApp *
                    </Label>
                    <Input
                      id="clTel"
                      placeholder="(11) 98765-4321"
                      value={clienteTelefone}
                      onChange={(e) => setClienteTelefone(formatPhone(e.target.value))}
                      className="border-slate-300"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="clEmail" className="text-xs font-semibold text-slate-700">
                      E-mail (opcional)
                    </Label>
                    <Input
                      id="clEmail"
                      type="email"
                      placeholder="joao@email.com"
                      value={clienteEmail}
                      onChange={(e) => setClienteEmail(e.target.value)}
                      className="border-slate-300"
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Card: Checklist Inteligente */}
          <Card className="rounded-2xl border-[#E3E8EF] shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  Checklist de Inspeção Inteligente
                </CardTitle>
                <p className="text-xs text-slate-600 mt-0.5">
                  Assinale o estado de cada componente. Ao marcar avaria, informe o detalhe e tire
                  foto.
                </p>
              </div>

              {avariasCount > 0 && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{avariasCount} avaria(s)</span>
                </div>
              )}
            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              {/* Mapa de avarias: croqui de vistoria do Dealernet, aberto para marcar */}
              <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">Mapa de avarias do veículo</p>
                  <p className="text-xs text-slate-600">
                    Toque no desenho onde houver avaria. A peça é identificada pelo ponto tocado e o
                    item do checklist correspondente já fica marcado como avaria. Toque na marca
                    para removê-la.
                  </p>
                </div>
                <DesenhoDealernet
                  marcacoes={checklist.flatMap((i) => i.marcacoes || [])}
                  onChange={handleMapaAvarias}
                  carroceria={croqui?.carroceria ?? null}
                  perfil={croqui?.perfil ?? null}
                  croquisDoModelo={croquisModelo.croquis}
                />
              </div>

              {/* Fotos gerais do veículo: não dependem de item nem de avaria */}
              <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">Fotos do veículo</p>
                    <p className="text-xs text-slate-600">
                      Frente, laterais, traseira, painel, hodômetro... Tire foto, escolha da galeria
                      ou grave um vídeo. Cada item do checklist também tem o botão Foto, avariado ou
                      não.
                    </p>
                  </div>
                  <BotaoFoto
                    onFotos={(arquivos) => void adicionarFotosVeiculo(arquivos)}
                    onVideos={(arquivos) => void adicionarVideosVeiculo(arquivos)}
                    rotulo={
                      fotosVeiculo.length ? `Foto/vídeo (${fotosVeiculo.length})` : 'Foto/vídeo'
                    }
                  />
                </div>
                <MiniaturasFotos
                  fotos={fotosVeiculo.map((f) => f.foto)}
                  onRemover={(i) => {
                    const anterior = fotosVeiculo
                    setFotosVeiculo((atual) => atual.filter((_, k) => k !== i))
                    avisoDesfazer('Foto do veículo removida.', () => setFotosVeiculo(anterior))
                  }}
                />
              </div>

              {/* Abas das Categorias */}
              {walkaroundDealernet ? (
                <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                    Vistoria de entrada do Dealernet
                  </span>
                  <span className="text-slate-600">
                    os mesmos itens e respostas usados no Dealernet
                  </span>
                </div>
              ) : (
                resolucao && (
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                      {resolucao.modelo?.nome || 'Checklist padrão'}
                    </span>
                    <span className="text-slate-600">definido por {resolucao.origem}</span>
                    {resolucao.pendencias.length > 0 && (
                      <span
                        className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200"
                        title={resolucao.pendencias.join(' · ')}
                      >
                        cadastro pendente no de-para
                      </span>
                    )}
                  </div>
                )
              )}

              {/* Etapas: uma categoria por vez, na ordem; as abas continuam livres. */}
              <div id="etapas-checklist" className="space-y-1.5 scroll-mt-4">
                <p className="text-sm font-bold text-[#2563EB]">
                  Etapa {ETAPAS.indexOf(activeTabCat) + 1} de {ETAPAS.length} · {activeTabCat}
                </p>
                <div className="flex gap-1.5" aria-hidden>
                  {ETAPAS.map((c, k) => (
                    <span
                      key={c}
                      className={`h-1.5 flex-1 rounded-full ${
                        k <= ETAPAS.indexOf(activeTabCat) ? 'bg-[#2563EB]' : 'bg-slate-200'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 border-b border-slate-200">
                {ETAPAS.map((cat) => {
                  const isActive = activeTabCat === cat
                  const countInCat = checklist.filter((i) => i.categoria === cat).length
                  const avariasInCat = checklist.filter(
                    (i) => i.categoria === cat && i.status === 'avaria',
                  ).length

                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveTabCat(cat)}
                      className={`py-2 px-1 sm:px-4 font-semibold text-xs sm:text-sm border-b-2 transition-all flex items-center justify-center gap-1.5 sm:gap-2 min-w-0 ${
                        isActive
                          ? 'border-[#2563EB] text-[#2563EB]'
                          : 'border-transparent text-slate-600 hover:text-slate-800'
                      }`}
                    >
                      <span>{cat}</span>
                      <span className="text-xs px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600">
                        {countInCat}
                      </span>
                      {avariasInCat > 0 && <span className="w-2 h-2 rounded-full bg-amber-500" />}
                    </button>
                  )
                })}
              </div>

              {/* Itens da Categoria Ativa */}
              <div className="space-y-3">
                {checklist.map((item, index) => {
                  if (item.categoria !== activeTabCat) return null

                  return (
                    <div
                      // O walkaround pode repetir o nome do item em grupos diferentes
                      // (ex.: PISCA-ALERTAS): a chave precisa do código/grupo.
                      key={`${item.grupo_codigo ?? item.categoria}-${item.codigo_dealernet ?? item.item}-${index}`}
                      className={`p-3.5 rounded-xl border transition-all ${
                        item.status === 'avaria'
                          ? 'border-amber-300 bg-amber-50/40'
                          : item.status === 'ok'
                            ? 'border-emerald-200 bg-emerald-50/20'
                            : 'border-slate-200 bg-white'
                      }`}
                    >
                      {/* Com as opções do Dealernet (até 4 + Limpar + Foto) não cabe tudo numa
                          linha: nome em cima e respostas embaixo, quebrando quando precisar. */}
                      <div
                        className={
                          item.opcoes?.length
                            ? 'flex flex-wrap items-center gap-2'
                            : 'flex flex-col sm:flex-row sm:items-center justify-between gap-3'
                        }
                      >
                        <span className={item.opcoes?.length ? 'basis-full min-w-0' : 'min-w-0'}>
                          <span className="font-semibold text-sm text-slate-900">{item.item}</span>
                          {item.grupo && (
                            <span className="block text-xs text-slate-600">
                              {item.grupo}
                              {item.critico ? ' · item crítico' : ''}
                            </span>
                          )}
                        </span>

                        {/* Botões de Ação OK / Avaria / Não verificado */}
                        {item.opcoes && item.opcoes.length > 0 ? (
                          // Walkaround do Dealernet: as opções do próprio grupo (SIM, NÃO TEM, AVARIADO...).
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            {item.opcoes.map((op) => {
                              const marcada = item.resposta === op.codigo
                              return (
                                <button
                                  key={op.codigo}
                                  type="button"
                                  onClick={() => handleResposta(index, op.codigo)}
                                  aria-pressed={marcada}
                                  className={`flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-bold transition-all ${
                                    marcada
                                      ? op.avaria
                                        ? 'bg-amber-600 text-white shadow-sm'
                                        : 'bg-emerald-600 text-white shadow-sm'
                                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                  }`}
                                >
                                  {marcada && <Check className="w-4 h-4" aria-hidden />}
                                  {op.rotulo}
                                </button>
                              )
                            })}
                            <button
                              type="button"
                              onClick={() => {
                                handleStatusChange(index, 'nao_verificado')
                                setChecklist((prev) =>
                                  prev.map((it, k) =>
                                    k === index ? { ...it, resposta: undefined } : it,
                                  ),
                                )
                              }}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200"
                              title="Limpar resposta"
                              aria-label={`Limpar resposta de ${item.item}`}
                            >
                              <HelpCircle className="w-3.5 h-3.5" aria-hidden />
                              <span>Limpar</span>
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStatusChange(index, 'ok')}
                              className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                item.status === 'ok'
                                  ? 'bg-emerald-600 text-white shadow-sm'
                                  : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>OK</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleStatusChange(index, 'avaria')}
                              className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                item.status === 'avaria'
                                  ? 'bg-amber-600 text-white shadow-sm'
                                  : 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                              }`}
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Avaria</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleStatusChange(index, 'nao_verificado')}
                              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                item.status === 'nao_verificado'
                                  ? 'bg-slate-700 text-white shadow-sm'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                              title="Não verificado"
                              aria-label={`Marcar ${item.item} como não verificado`}
                            >
                              <HelpCircle className="w-3.5 h-3.5" aria-hidden />
                              <span className="sr-only sm:not-sr-only">Não verificado</span>
                            </button>
                          </div>
                        )}
                        <BotaoFoto
                          onFotos={(arquivos) => void adicionarFotosItem(index, arquivos)}
                          onVideos={(arquivos) => void adicionarVideosItem(index, arquivos)}
                          rotulo={
                            (item.fotos || []).length + (item.videos || []).length
                              ? `Foto (${(item.fotos || []).length + (item.videos || []).length})`
                              : 'Foto'
                          }
                          className="shrink-0 self-start sm:self-auto"
                        />
                      </div>

                      {/* Fotos do item fora de avaria (na avaria, ficam no marcador abaixo) */}
                      {/* Fotos do item fora de avaria (na avaria, ficam no marcador abaixo) e
                          vídeos (sempre aqui: não há marcação sobre vídeo). */}
                      {(() => {
                        const fotosAqui = item.status !== 'avaria' ? item.fotos || [] : []
                        const lista = [...fotosAqui, ...(item.videos || [])]
                        return lista.length > 0 ? (
                          <div className="mt-3">
                            <MiniaturasFotos
                              fotos={lista}
                              onRemover={(i) =>
                                i < fotosAqui.length
                                  ? handleRemoverFoto(index, i)
                                  : removerVideoItem(index, i - fotosAqui.length)
                              }
                            />
                          </div>
                        ) : null
                      })()}

                      {/* Sub-formulário caso seja Avaria */}
                      {item.status === 'avaria' && (
                        <div className="mt-3 pt-3 border-t border-amber-200/80 space-y-3">
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold text-amber-900">
                              Descrição da avaria ou observação:
                            </Label>
                            <Textarea
                              placeholder="Descreva o dano, risco, amassado ou anomalia encontrada..."
                              value={item.descricao || ''}
                              onChange={(e) => handleDescricaoChange(index, e.target.value)}
                              rows={2}
                              className="text-xs bg-white border-amber-300 focus-visible:ring-amber-500"
                            />
                          </div>

                          {/* Marcação sobre a foto: a peça sai do ponto tocado */}
                          <MarcadorAvarias
                            vistas={resolucao?.modelo?.vistas || []}
                            fotos={item.fotos || []}
                            marcacoes={item.marcacoes || []}
                            onChange={(marcacoes) => handleMarcacoesChange(index, marcacoes)}
                            fotosVistas={item.fotos_vistas}
                            onAdicionarFoto={(arquivo, vista) =>
                              handleAddFotoAvaria(index, arquivo, vista)
                            }
                            onRemoverFoto={(fIdx) => handleRemoverFoto(index, fIdx)}
                            carroceria={croqui?.carroceria ?? null}
                            croquisDoModelo={croquisModelo.croquis}
                            perfil={croqui?.perfil ?? null}
                            mostrarCroqui={false}
                          />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                  const k = ETAPAS.indexOf(activeTabCat)
                  if (k < ETAPAS.length - 1) {
                    setActiveTabCat(ETAPAS[k + 1])
                    document
                      .getElementById('etapas-checklist')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  } else {
                    document
                      .getElementById('acoes-checklist')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                }}
              >
                {ETAPAS.indexOf(activeTabCat) < ETAPAS.length - 1
                  ? `Próxima etapa: ${ETAPAS[ETAPAS.indexOf(activeTabCat) + 1]} →`
                  : 'Ir para a conclusão ↓'}
              </Button>
            </CardContent>
          </Card>

          {/* Botões de Ação Final */}
          <div id="acoes-checklist" className="flex flex-col sm:flex-row items-center gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={salvando}
              onClick={voltar}
              className="w-full sm:w-auto h-11 border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold rounded-xl"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Voltar
            </Button>

            <Button
              type="button"
              disabled={salvando}
              onClick={() => handleSalvar(false)}
              className="w-full sm:flex-1 h-11 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold rounded-xl shadow-md shadow-blue-500/25 active:scale-[0.98] transition-all"
            >
              <Save className="w-4 h-4 mr-2" />
              {voltarPara ? 'Salvar checklist e voltar ao agendamento' : 'Salvar checklist'}
            </Button>
          </div>
        </div>

        {/* Coluna 3: Lista de Veículos Recepcionados Hoje */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-600" />
              Recepcionados Recentemente
            </h2>
          </div>

          <div className="space-y-3">
            {loadingHoje ? (
              <div className="p-6 text-center text-xs text-slate-600 bg-white rounded-2xl border border-slate-200">
                Carregando histórico...
              </div>
            ) : recepcionadosHoje.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-600 bg-white rounded-2xl border border-slate-200">
                Nenhum veículo recepcionado nesta oficina ainda hoje.
              </div>
            ) : (
              recepcionadosHoje.slice(0, 6).map((os) => {
                const veiculo = os.expand?.veiculo_id
                const cliente = os.expand?.cliente_id

                return (
                  <div
                    key={os.id}
                    className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow space-y-2"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="font-mono text-xs font-bold text-[#2563EB]">
                          {veiculo ? veiculo.placa : 'O.S. #' + os.id.slice(0, 6)}
                        </span>
                        <div className="font-bold text-slate-900 text-sm">
                          {veiculo ? `${veiculo.marca} ${veiculo.modelo}` : 'Veículo'}
                        </div>
                        <div className="text-xs text-slate-600">{cliente?.nome || 'Cliente'}</div>
                      </div>

                      <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-100 text-slate-700 uppercase">
                        {os.status.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-600 pt-1 border-t border-slate-100">
                      <span>
                        {new Date(os.created).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => navigate('/oficina')}
                        className="h-7 text-xs text-slate-700 font-semibold"
                      >
                        Abrir O.S. →
                      </Button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default Recepcao
