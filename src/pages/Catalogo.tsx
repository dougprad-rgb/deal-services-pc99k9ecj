import React, { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { catalogoService } from '@/services/catalogo'
import type {
  ServicoCatalogo,
  PecaCatalogo,
  KitCatalogo,
  CategoriaServico,
  UnidadePeca,
  KitItemServico,
  KitItemPeca,
  ModeloKit,
} from '@/types'
import { formatCurrency } from '@/lib/formatters'
import {
  BookOpen,
  Wrench,
  Package,
  Layers,
  Plus,
  Search,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  Clock,
  Tag,
  Percent,
  Check,
  X,
  Sparkles,
  FileUp,
  FileSpreadsheet,
  Download,
  Loader2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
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
import { toast } from 'sonner'
import { CardapioModelos } from '@/components/catalogo/CardapioModelos'
import { ModelosDoKit } from '@/components/catalogo/ModelosDoKit'
import { GradeDoKit, linhasDoKit } from '@/components/catalogo/GradeDoKit'
import { BuscaItemKit } from '@/components/catalogo/BuscaItemKit'
import {
  COLUNAS_KIT,
  ROTULO_NIVEL,
  nivelDoItem,
  nivelPelaOrigem,
  ordenarPorNivel,
  totaisDoKit,
} from '@/lib/niveisKit'
import { dealernetService } from '@/services/dealernet'

const CATEGORIAS_SERVICO: { id: CategoriaServico; label: string }[] = [
  { id: 'revisao', label: 'Revisão Periódica' },
  { id: 'freios', label: 'Freios' },
  { id: 'suspensao', label: 'Suspensão & Direção' },
  { id: 'motor', label: 'Motor & Câmbio' },
  { id: 'eletrica', label: 'Elétrica & Injeção' },
  { id: 'ar_condicionado', label: 'Ar-Condicionado' },
  { id: 'estetica', label: 'Estética Automotiva' },
  { id: 'outros', label: 'Outros Serviços' },
]

const UNIDADES_PECA: { id: UnidadePeca; label: string }[] = [
  { id: 'un', label: 'Unidade (un)' },
  { id: 'litro', label: 'Litro (L)' },
  { id: 'jg', label: 'Jogo (jg)' },
  { id: 'kit', label: 'Kit' },
  { id: 'par', label: 'Par' },
  { id: 'metro', label: 'Metro (m)' },
]

export const Catalogo: React.FC = () => {
  const { empresaAtiva, pode } = useAuth()
  // Consultor e técnico consultam o catálogo; criar, importar, editar e excluir é da gestão.
  const podeEditar = pode('cadastros')

  const [abaAtiva, setAbaAtiva] = useState<'cardapio' | 'servicos' | 'pecas' | 'kits'>('cardapio')
  const [busca, setBusca] = useState('')
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('todas')
  const [apenasAtivos, setApenasAtivos] = useState(false)
  const [loading, setLoading] = useState(true)

  // Dados
  const [servicos, setServicos] = useState<ServicoCatalogo[]>([])
  const [pecas, setPecas] = useState<PecaCatalogo[]>([])
  const [kits, setKits] = useState<KitCatalogo[]>([])

  // Modais de Criação / Edição
  const [modalServicoOpen, setModalServicoOpen] = useState(false)
  const [servicoEditando, setServicoEditando] = useState<ServicoCatalogo | null>(null)
  const [servicoForm, setServicoForm] = useState({
    nome: '',
    descricao: '',
    categoria: 'revisao' as CategoriaServico,
    preco: '',
    tempo_estimado_minutos: '60',
    ativo: true,
  })

  const [modalPecaOpen, setModalPecaOpen] = useState(false)
  const [pecaEditando, setPecaEditando] = useState<PecaCatalogo | null>(null)
  const [pecaForm, setPecaForm] = useState({
    nome: '',
    codigo: '',
    descricao: '',
    fabricante: '',
    unidade: 'un' as UnidadePeca,
    preco: '',
    estoque: '0',
    ativo: true,
  })

  const [modalKitOpen, setModalKitOpen] = useState(false)
  const [kitEditando, setKitEditando] = useState<KitCatalogo | null>(null)
  const [kitForm, setKitForm] = useState({
    nome: '',
    descricao: '',
    categoria: 'revisao',
    desconto_percentual: '0',
    ativo: true,
    itens_servicos: [] as KitItemServico[],
    itens_pecas: [] as KitItemPeca[],
    modelos: [] as ModeloKit[],
  })

  // Exclusão
  const [itemParaExcluir, setItemParaExcluir] = useState<{
    tipo: 'servico' | 'peca' | 'kit'
    id: string
    nome: string
  } | null>(null)

  // Importação por leitura automática (PDF/Excel das montadoras) e por lista estruturada (modelo).
  const [modalImportarOpen, setModalImportarOpen] = useState(false)
  const [modalListaOpen, setModalListaOpen] = useState(false)
  const [importando, setImportando] = useState(false)
  const [etapaImportacao, setEtapaImportacao] = useState('')

  const carregarDados = async () => {
    if (!empresaAtiva) return
    setLoading(true)
    try {
      const [s, p, k] = await Promise.all([
        catalogoService.listarServicos(empresaAtiva.id),
        catalogoService.listarPecas(empresaAtiva.id),
        catalogoService.listarKits(empresaAtiva.id),
      ])
      setServicos(s)
      setPecas(p)
      setKits(k)
    } catch (err) {
      console.error('Erro ao carregar catálogo:', err)
      toast.error('Erro ao carregar dados do catálogo.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [empresaAtiva])

  // ===================== CRUD SERVIÇOS =====================
  const handleNovoServico = () => {
    setServicoEditando(null)
    setServicoForm({
      nome: '',
      descricao: '',
      categoria: 'revisao',
      preco: '',
      tempo_estimado_minutos: '60',
      ativo: true,
    })
    setModalServicoOpen(true)
  }

  const handleEditarServico = (item: ServicoCatalogo) => {
    setServicoEditando(item)
    setServicoForm({
      nome: item.nome,
      descricao: item.descricao || '',
      categoria: item.categoria,
      preco: item.preco.toString(),
      tempo_estimado_minutos: (item.tempo_estimado_minutos || 0).toString(),
      ativo: item.ativo !== false,
    })
    setModalServicoOpen(true)
  }

  const handleSalvarServico = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!empresaAtiva) return
    const nome = servicoForm.nome.trim()
    const preco = parseFloat(servicoForm.preco.replace(',', '.'))
    const tempo = parseInt(servicoForm.tempo_estimado_minutos, 10) || 0

    if (!nome) {
      toast.error('Informe o nome do serviço.')
      return
    }
    if (isNaN(preco) || preco < 0) {
      toast.error('Informe um preço válido.')
      return
    }

    try {
      if (servicoEditando) {
        const atualizado = await catalogoService.atualizarServico(servicoEditando.id, {
          nome,
          descricao: servicoForm.descricao.trim(),
          categoria: servicoForm.categoria,
          preco,
          tempo_estimado_minutos: tempo,
          ativo: servicoForm.ativo,
        })
        setServicos((prev) => prev.map((s) => (s.id === atualizado.id ? atualizado : s)))
        toast.success('Serviço atualizado com sucesso!')
      } else {
        const novo = await catalogoService.criarServico({
          nome,
          descricao: servicoForm.descricao.trim(),
          categoria: servicoForm.categoria,
          preco,
          tempo_estimado_minutos: tempo,
          ativo: servicoForm.ativo,
          empresa_id: empresaAtiva.id,
        })
        setServicos((prev) => [...prev, novo])
        toast.success('Serviço adicionado ao catálogo!')
      }
      setModalServicoOpen(false)
    } catch (err) {
      toast.error('Erro ao salvar serviço.')
    }
  }

  // ===================== CRUD PEÇAS =====================
  const handleNovaPeca = () => {
    setPecaEditando(null)
    setPecaForm({
      nome: '',
      codigo: '',
      descricao: '',
      fabricante: '',
      unidade: 'un',
      preco: '',
      estoque: '0',
      ativo: true,
    })
    setModalPecaOpen(true)
  }

  const handleEditarPeca = (item: PecaCatalogo) => {
    setPecaEditando(item)
    setPecaForm({
      nome: item.nome,
      codigo: item.codigo || '',
      descricao: item.descricao || '',
      fabricante: item.fabricante || '',
      unidade: item.unidade,
      preco: item.preco.toString(),
      estoque: (item.estoque || 0).toString(),
      ativo: item.ativo !== false,
    })
    setModalPecaOpen(true)
  }

  const handleSalvarPeca = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!empresaAtiva) return
    const nome = pecaForm.nome.trim()
    const preco = parseFloat(pecaForm.preco.replace(',', '.'))
    const estoque = parseFloat(pecaForm.estoque.replace(',', '.')) || 0

    if (!nome) {
      toast.error('Informe o nome da peça.')
      return
    }
    if (isNaN(preco) || preco < 0) {
      toast.error('Informe um preço de venda válido.')
      return
    }

    try {
      if (pecaEditando) {
        const atualizada = await catalogoService.atualizarPeca(pecaEditando.id, {
          nome,
          codigo: pecaForm.codigo.trim(),
          descricao: pecaForm.descricao.trim(),
          fabricante: pecaForm.fabricante.trim(),
          unidade: pecaForm.unidade,
          preco,
          estoque,
          ativo: pecaForm.ativo,
        })
        setPecas((prev) => prev.map((p) => (p.id === atualizada.id ? atualizada : p)))
        toast.success('Peça atualizada com sucesso!')
      } else {
        const nova = await catalogoService.criarPeca({
          nome,
          codigo: pecaForm.codigo.trim(),
          descricao: pecaForm.descricao.trim(),
          fabricante: pecaForm.fabricante.trim(),
          unidade: pecaForm.unidade,
          preco,
          estoque,
          ativo: pecaForm.ativo,
          empresa_id: empresaAtiva.id,
        })
        setPecas((prev) => [...prev, nova])
        toast.success('Peça adicionada ao catálogo!')
      }
      setModalPecaOpen(false)
    } catch (err) {
      toast.error('Erro ao salvar peça.')
    }
  }

  // ===================== CRUD KITS =====================
  const handleNovoKit = () => {
    setKitEditando(null)
    setKitForm({
      nome: '',
      descricao: '',
      categoria: 'revisao',
      desconto_percentual: '0',
      ativo: true,
      itens_servicos: [],
      itens_pecas: [],
      modelos: [],
    })
    setModalKitOpen(true)
  }

  const handleEditarKit = (item: KitCatalogo) => {
    setKitEditando(item)
    setKitForm({
      nome: item.nome,
      descricao: item.descricao || '',
      categoria: item.categoria || 'revisao',
      desconto_percentual: (item.desconto_percentual || 0).toString(),
      ativo: item.ativo !== false,
      itens_servicos: item.itens_servicos || [],
      itens_pecas: item.itens_pecas || [],
      modelos: item.modelos || [],
    })
    setModalKitOpen(true)
    void qualificarPecas(item.itens_pecas || [], 'nao')
  }

  /**
   * Origem das peças do kit pelo Tipo de Produto do Dealernet. `separar`: 'nao' só marca o
   * selo; 'sim' também põe a original na Fábrica e tira a não original da Fábrica.
   */
  const [qualificando, setQualificando] = useState(false)
  const qualificarPecas = async (alvos: KitItemPeca[], separar: 'sim' | 'nao') => {
    if (!empresaAtiva || !alvos.length) return
    setQualificando(true)
    try {
      const r = await dealernetService.qualificarPecas(
        empresaAtiva.id,
        alvos.map((it) => ({
          peca_id: it.peca_id,
          referencia: pecas.find((p) => p.id === it.peca_id)?.codigo || '',
        })),
      )
      if (!r.success) throw new Error(r.mensagem || 'Não foi possível consultar o Dealernet.')
      const por = new Map(r.pecas.map((x) => [x.peca_id, x]))
      setKitForm((prev) => ({
        ...prev,
        itens_pecas: prev.itens_pecas.map((it) => {
          const q = it.peca_id ? por.get(it.peca_id) : undefined
          if (!q) return it
          return {
            ...it,
            original: q.original,
            tipo_produto: q.tipo,
            nivel: separar === 'sim' ? nivelPelaOrigem(q.original, nivelDoItem(it)) : it.nivel,
          }
        }),
      }))
      if (r.catalogo.sincronizando)
        toast.info(
          'O cadastro de peças do Dealernet está sendo atualizado. Em alguns minutos, use “Separar pelos originais” de novo para as peças sem origem.',
        )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    } finally {
      setQualificando(false)
    }
  }

  // Cálculos do Kit em edição
  const subtotalKitServicos = useMemo(() => {
    return kitForm.itens_servicos.reduce(
      (acc, it) => acc + (it.preco || 0) * (it.quantidade || 1),
      0,
    )
  }, [kitForm.itens_servicos])

  const subtotalKitPecas = useMemo(() => {
    return kitForm.itens_pecas.reduce((acc, it) => acc + (it.preco || 0) * (it.quantidade || 1), 0)
  }, [kitForm.itens_pecas])

  const subtotalBrutoKit = subtotalKitServicos + subtotalKitPecas
  const percDescontoKit = parseFloat(kitForm.desconto_percentual.replace(',', '.')) || 0
  const totalCalculadoKit = Math.max(
    0,
    Math.round(subtotalBrutoKit * (1 - percDescontoKit / 100) * 100) / 100,
  )

  const handleAdicionarServicoAoKit = (servicoId: string) => {
    const s = servicos.find((item) => item.id === servicoId)
    if (!s) return
    setKitForm((prev) => {
      const existe = prev.itens_servicos.find((it) => it.servico_id === s.id)
      if (existe) {
        return {
          ...prev,
          itens_servicos: prev.itens_servicos.map((it) =>
            it.servico_id === s.id ? { ...it, quantidade: (it.quantidade || 1) + 1 } : it,
          ),
        }
      }
      return {
        ...prev,
        itens_servicos: [
          ...prev.itens_servicos,
          { servico_id: s.id, nome: s.nome, preco: s.preco, quantidade: 1, nivel: 'fabrica' },
        ],
      }
    })
  }

  /**
   * Item trazido do ERP (já gravado no catálogo da loja): entra na lista do catálogo e no kit.
   * Peça original vai para a Fábrica; não original, para o Básico.
   */
  const incluirDoErp = (
    tipo: 'servico' | 'peca',
    reg: { id: string; nome: string; preco: number },
    origem: { original: boolean | null; tipo: string },
  ) => {
    if (!empresaAtiva) return
    if (tipo === 'servico') {
      setServicos((l) =>
        l.some((x) => x.id === reg.id)
          ? l.map((x) => (x.id === reg.id ? { ...x, nome: reg.nome, preco: reg.preco } : x))
          : [
              ...l,
              {
                id: reg.id,
                nome: reg.nome,
                preco: reg.preco,
                ativo: true,
                categoria: 'outros',
                empresa_id: empresaAtiva.id,
              } as ServicoCatalogo,
            ],
      )
      setKitForm((prev) =>
        prev.itens_servicos.some((it) => it.servico_id === reg.id)
          ? {
              ...prev,
              itens_servicos: prev.itens_servicos.map((it) =>
                it.servico_id === reg.id ? { ...it, quantidade: (it.quantidade || 1) + 1 } : it,
              ),
            }
          : {
              ...prev,
              itens_servicos: [
                ...prev.itens_servicos,
                {
                  servico_id: reg.id,
                  nome: reg.nome,
                  preco: reg.preco,
                  quantidade: 1,
                  nivel: 'fabrica',
                },
              ],
            },
      )
      return
    }
    setPecas((l) =>
      l.some((x) => x.id === reg.id)
        ? l.map((x) => (x.id === reg.id ? { ...x, nome: reg.nome, preco: reg.preco } : x))
        : [
            ...l,
            {
              id: reg.id,
              nome: reg.nome,
              preco: reg.preco,
              ativo: true,
              unidade: 'un',
              empresa_id: empresaAtiva.id,
            } as PecaCatalogo,
          ],
    )
    setKitForm((prev) =>
      prev.itens_pecas.some((it) => it.peca_id === reg.id)
        ? {
            ...prev,
            itens_pecas: prev.itens_pecas.map((it) =>
              it.peca_id === reg.id ? { ...it, quantidade: (it.quantidade || 1) + 1 } : it,
            ),
          }
        : {
            ...prev,
            itens_pecas: [
              ...prev.itens_pecas,
              {
                peca_id: reg.id,
                nome: reg.nome,
                preco: reg.preco,
                quantidade: 1,
                original: origem.original,
                tipo_produto: origem.tipo,
                nivel: nivelPelaOrigem(origem.original, 'fabrica'),
              },
            ],
          },
    )
  }

  const handleRemoverServicoDoKit = (index: number) => {
    setKitForm((prev) => ({
      ...prev,
      itens_servicos: prev.itens_servicos.filter((_, idx) => idx !== index),
    }))
  }

  const handleAdicionarPecaAoKit = (pecaId: string) => {
    const p = pecas.find((item) => item.id === pecaId)
    if (!p) return
    // Peça nova: original vai para a Fábrica; não original, para o Básico.
    if (!kitForm.itens_pecas.some((it) => it.peca_id === p.id))
      void qualificarPecas(
        [{ peca_id: p.id, nome: p.nome, preco: p.preco, quantidade: 1, nivel: 'fabrica' }],
        'sim',
      )
    setKitForm((prev) => {
      const existe = prev.itens_pecas.find((it) => it.peca_id === p.id)
      if (existe) {
        return {
          ...prev,
          itens_pecas: prev.itens_pecas.map((it) =>
            it.peca_id === p.id ? { ...it, quantidade: (it.quantidade || 1) + 1 } : it,
          ),
        }
      }
      return {
        ...prev,
        itens_pecas: [
          ...prev.itens_pecas,
          { peca_id: p.id, nome: p.nome, preco: p.preco, quantidade: 1, nivel: 'fabrica' },
        ],
      }
    })
  }

  const handleRemoverPecaDoKit = (index: number) => {
    setKitForm((prev) => ({
      ...prev,
      itens_pecas: prev.itens_pecas.filter((_, idx) => idx !== index),
    }))
  }

  const handleSalvarKit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!empresaAtiva) return
    const nome = kitForm.nome.trim()
    if (!nome) {
      toast.error('Informe o nome do kit.')
      return
    }
    if (kitForm.itens_servicos.length === 0 && kitForm.itens_pecas.length === 0) {
      toast.error('Adicione ao menos um serviço ou uma peça ao kit.')
      return
    }

    try {
      if (kitEditando) {
        const atualizado = await catalogoService.atualizarKit(kitEditando.id, {
          nome,
          descricao: kitForm.descricao.trim(),
          categoria: kitForm.categoria,
          desconto_percentual: percDescontoKit,
          preco_total: totalCalculadoKit,
          ativo: kitForm.ativo,
          // Modelos do veículo (opcional): vazio = vale para qualquer veículo.
          modelos: kitForm.modelos,
          // Itens da fábrica nas primeiras posições.
          itens_servicos: ordenarPorNivel(kitForm.itens_servicos),
          itens_pecas: ordenarPorNivel(kitForm.itens_pecas),
        })
        setKits((prev) => prev.map((k) => (k.id === atualizado.id ? atualizado : k)))
        toast.success('Kit atualizado com sucesso!')
      } else {
        const novo = await catalogoService.criarKit({
          nome,
          descricao: kitForm.descricao.trim(),
          categoria: kitForm.categoria,
          desconto_percentual: percDescontoKit,
          preco_total: totalCalculadoKit,
          ativo: kitForm.ativo,
          // Modelos do veículo (opcional): vazio = vale para qualquer veículo.
          modelos: kitForm.modelos,
          // Itens da fábrica nas primeiras posições.
          itens_servicos: ordenarPorNivel(kitForm.itens_servicos),
          itens_pecas: ordenarPorNivel(kitForm.itens_pecas),
          empresa_id: empresaAtiva.id,
        })
        setKits((prev) => [...prev, novo])
        toast.success('Kit criado com sucesso!')
      }
      setModalKitOpen(false)
    } catch (err) {
      toast.error('Erro ao salvar kit.')
    }
  }

  // ===================== EXCLUSÃO =====================
  const handleConfirmarExclusao = async () => {
    if (!itemParaExcluir) return
    try {
      if (itemParaExcluir.tipo === 'servico') {
        await catalogoService.excluirServico(itemParaExcluir.id)
        setServicos((prev) => prev.filter((s) => s.id !== itemParaExcluir.id))
        toast.success('Serviço excluído do catálogo.')
      } else if (itemParaExcluir.tipo === 'peca') {
        await catalogoService.excluirPeca(itemParaExcluir.id)
        setPecas((prev) => prev.filter((p) => p.id !== itemParaExcluir.id))
        toast.success('Peça excluída do catálogo.')
      } else if (itemParaExcluir.tipo === 'kit') {
        await catalogoService.excluirKit(itemParaExcluir.id)
        setKits((prev) => prev.filter((k) => k.id !== itemParaExcluir.id))
        toast.success('Kit excluído do catálogo.')
      }
    } catch (err) {
      toast.error('Erro ao excluir item.')
    } finally {
      setItemParaExcluir(null)
    }
  }

  // ===================== IMPORTAÇÃO VIA IA (PDF/EXCEL) =====================
  const handleSelecionarArquivoImportar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo || !empresaAtiva) return

    setImportando(true)
    setEtapaImportacao('Lendo arquivo e extraindo itens...')
    try {
      const { catalogoImportService } = await import('@/services/catalogoImport')
      const resultado = await catalogoImportService.importarArquivo(
        arquivo,
        empresaAtiva.id,
        setEtapaImportacao,
      )
      await carregarDados()

      const partes = [
        resultado.kitsCriados > 0 ? `${resultado.kitsCriados} kit(s) criado(s)` : null,
        resultado.kitsAtualizados > 0 ? `${resultado.kitsAtualizados} kit(s) atualizado(s)` : null,
        resultado.pecasCriadas > 0 ? `${resultado.pecasCriadas} peça(s) criada(s)` : null,
        resultado.pecasAtualizadas > 0
          ? `${resultado.pecasAtualizadas} peça(s) atualizada(s)`
          : null,
        resultado.servicosCriados > 0 ? `${resultado.servicosCriados} serviço(s) criado(s)` : null,
        resultado.servicosAtualizados > 0
          ? `${resultado.servicosAtualizados} serviço(s) atualizado(s)`
          : null,
      ].filter(Boolean)

      toast.success(`Importação concluída: ${partes.join(', ')}.`)
      if (resultado.itensIgnorados.length > 0) {
        toast.warning(
          `${resultado.itensIgnorados.length} linha(s) do arquivo não foram reconhecidas e precisam ser cadastradas manualmente.`,
        )
      }
      setModalImportarOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao importar arquivo.')
    } finally {
      setImportando(false)
      setEtapaImportacao('')
    }
  }

  // ===================== IMPORTAÇÃO POR LISTA (MODELO DO SISTEMA) =====================
  const handleBaixarModeloLista = async () => {
    try {
      const { baixarModeloListaKits } = await import('@/lib/catalogoImport/listaKits')
      await baixarModeloListaKits()
    } catch {
      toast.error('Não foi possível gerar o modelo. Tente de novo.')
    }
  }

  const handleSelecionarArquivoLista = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo || !empresaAtiva) return

    setImportando(true)
    setEtapaImportacao('Lendo a lista e cadastrando os kits...')
    try {
      const { catalogoImportService } = await import('@/services/catalogoImport')
      const resultado = await catalogoImportService.importarListaKits(
        arquivo,
        empresaAtiva.id,
        setEtapaImportacao,
      )
      await carregarDados()

      const partes = [
        resultado.kitsCriados > 0 ? `${resultado.kitsCriados} kit(s) criado(s)` : null,
        resultado.kitsAtualizados > 0 ? `${resultado.kitsAtualizados} kit(s) atualizado(s)` : null,
        resultado.pecasCriadas > 0 ? `${resultado.pecasCriadas} peça(s) criada(s)` : null,
        resultado.servicosCriados > 0 ? `${resultado.servicosCriados} serviço(s) criado(s)` : null,
      ].filter(Boolean)

      toast.success(`Lista importada: ${partes.join(', ')}.`)
      if (resultado.itensIgnorados.length > 0) {
        toast.warning(
          `${resultado.itensIgnorados.length} linha(s) com problema foram ignoradas. Confira o preenchimento do modelo.`,
        )
      }
      setModalListaOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao importar a lista.')
    } finally {
      setImportando(false)
      setEtapaImportacao('')
    }
  }

  // ===================== FILTROS =====================
  const servicosFiltrados = useMemo(() => {
    return servicos.filter((s) => {
      if (apenasAtivos && !s.ativo) return false
      if (categoriaFiltro !== 'todas' && s.categoria !== categoriaFiltro) return false
      if (busca.trim()) {
        const q = busca.toLowerCase()
        const matchNome = s.nome.toLowerCase().includes(q)
        const matchDesc = (s.descricao || '').toLowerCase().includes(q)
        if (!matchNome && !matchDesc) return false
      }
      return true
    })
  }, [servicos, busca, categoriaFiltro, apenasAtivos])

  const pecasFiltradas = useMemo(() => {
    return pecas.filter((p) => {
      if (apenasAtivos && !p.ativo) return false
      if (busca.trim()) {
        const q = busca.toLowerCase()
        const matchNome = p.nome.toLowerCase().includes(q)
        const matchCod = (p.codigo || '').toLowerCase().includes(q)
        const matchFab = (p.fabricante || '').toLowerCase().includes(q)
        if (!matchNome && !matchCod && !matchFab) return false
      }
      return true
    })
  }, [pecas, busca, apenasAtivos])

  const kitsFiltrados = useMemo(() => {
    return kits.filter((k) => {
      if (apenasAtivos && !k.ativo) return false
      if (busca.trim()) {
        const q = busca.toLowerCase()
        const matchNome = k.nome.toLowerCase().includes(q)
        const matchDesc = (k.descricao || '').toLowerCase().includes(q)
        if (!matchNome && !matchDesc) return false
      }
      return true
    })
  }, [kits, busca, apenasAtivos])

  return (
    <div className="space-y-6 animate-fade-in pb-16">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B2430] tracking-tight flex items-center gap-2">
            <BookOpen className="w-7 h-7 text-[#2563EB]" />
            Catálogo
          </h1>
          <p className="text-base text-slate-700 mt-1">
            Toque num modelo de carro para ver os pacotes de revisão e os preços. Use para montar o
            orçamento junto com o cliente.
          </p>
        </div>

        <div className={`flex items-center gap-2 ${podeEditar ? '' : 'hidden'}`}>
          <Button
            onClick={() => setModalListaOpen(true)}
            variant="outline"
            className="border-[#2563EB]/30 text-[#2563EB] hover:bg-[#2563EB]/5 font-bold text-xs h-10 px-4 rounded-xl"
          >
            <FileSpreadsheet className="w-4 h-4 mr-1.5" />
            Importar lista
          </Button>
          <Button
            onClick={() => setModalImportarOpen(true)}
            variant="outline"
            className="border-slate-300 text-slate-600 hover:bg-slate-50 font-bold text-xs h-10 px-4 rounded-xl"
          >
            <Sparkles className="w-4 h-4 mr-1.5" />
            Leitura automática
          </Button>
          {abaAtiva === 'servicos' && (
            <Button
              onClick={handleNovoServico}
              className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs h-10 px-4 rounded-xl shadow-md shadow-blue-500/20"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Novo Serviço
            </Button>
          )}
          {abaAtiva === 'pecas' && (
            <Button
              onClick={handleNovaPeca}
              className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs h-10 px-4 rounded-xl shadow-md shadow-blue-500/20"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Nova Peça
            </Button>
          )}
          {abaAtiva === 'kits' && (
            <Button
              onClick={handleNovoKit}
              className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs h-10 px-4 rounded-xl shadow-md shadow-blue-500/20"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Montar Novo Kit
            </Button>
          )}
        </div>
      </div>

      {/* Navegação entre Abas (no celular quebra de linha: a aba Kits ficava fora da tela) */}
      <div className="flex flex-wrap border-b border-slate-200 bg-white rounded-t-2xl px-3 pt-2">
        <button
          data-tutorial="catalogo-cardapio"
          onClick={() => setAbaAtiva('cardapio')}
          className={`flex items-center gap-2 py-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-all ${
            abaAtiva === 'cardapio'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Cardápio por modelo</span>
        </button>

        <button
          onClick={() => {
            setAbaAtiva('servicos')
            setCategoriaFiltro('todas')
          }}
          className={`flex items-center gap-2 py-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-all ${
            abaAtiva === 'servicos'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Wrench className="w-4 h-4" />
          <span>Serviços / Mão de Obra</span>
          <span className="ml-1.5 px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-700 font-semibold">
            {servicos.length}
          </span>
        </button>

        <button
          onClick={() => {
            setAbaAtiva('pecas')
            setCategoriaFiltro('todas')
          }}
          className={`flex items-center gap-2 py-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-all ${
            abaAtiva === 'pecas'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Peças & Insumos</span>
          <span className="ml-1.5 px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-700 font-semibold">
            {pecas.length}
          </span>
        </button>

        <button
          onClick={() => {
            setAbaAtiva('kits')
            setCategoriaFiltro('todas')
          }}
          className={`flex items-center gap-2 py-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-all ${
            abaAtiva === 'kits'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Kits de Serviços & Peças</span>
          <span className="ml-1.5 px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-700 font-semibold">
            {kits.length}
          </span>
        </button>
      </div>

      {abaAtiva === 'cardapio' && empresaAtiva ? (
        <CardapioModelos empresaId={empresaAtiva.id} podeEditar={podeEditar} />
      ) : null}

      {/* Barra de Busca e Filtros */}
      <div
        className={`${abaAtiva === 'cardapio' ? 'hidden' : ''} bg-white p-4 rounded-b-2xl border border-t-0 border-[#E3E8EF] shadow-sm flex flex-col md:flex-row items-center justify-between gap-3`}
      >
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <Input
            placeholder={
              abaAtiva === 'servicos'
                ? 'Buscar por serviço...'
                : abaAtiva === 'pecas'
                  ? 'Buscar por peça, código ou marca...'
                  : 'Buscar por nome do kit...'
            }
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="pl-9 text-xs border-slate-200 rounded-xl"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto justify-end flex-wrap">
          {abaAtiva === 'servicos' && (
            <div className="flex flex-wrap items-center gap-1 max-w-full">
              <button
                onClick={() => setCategoriaFiltro('todas')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  categoriaFiltro === 'todas'
                    ? 'bg-[#1B2430] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Todas
              </button>
              {CATEGORIAS_SERVICO.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setCategoriaFiltro(c.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                    categoriaFiltro === c.id
                      ? 'bg-[#1B2430] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}

          <button
            onClick={() => setApenasAtivos(!apenasAtivos)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
              apenasAtivos
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            {apenasAtivos ? '✓ Apenas Ativos' : 'Todos os itens'}
          </button>
        </div>
      </div>

      {/* Conteúdo: Tabela da Aba 1 (SERVIÇOS) */}
      {abaAtiva === 'servicos' && (
        <div className="bg-white rounded-2xl border border-[#E3E8EF] shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Carregando serviços do catálogo...
            </div>
          ) : servicosFiltrados.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Nenhum serviço encontrado no catálogo.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-[#E3E8EF] text-slate-500 text-xs font-bold uppercase">
                  <tr>
                    <th className="py-3 px-4">Serviço / Mão de Obra</th>
                    <th className="py-3 px-4">Categoria</th>
                    <th className="py-3 px-4 text-center">Tempo Est.</th>
                    <th className="py-3 px-4 text-right">Preço Sugerido</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E8EF]">
                  {servicosFiltrados.map((s) => {
                    const catLabel =
                      CATEGORIAS_SERVICO.find((c) => c.id === s.categoria)?.label || s.categoria
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900 text-sm">{s.nome}</div>
                          {s.descricao && (
                            <div className="text-xs text-slate-500 line-clamp-1 max-w-md">
                              {s.descricao}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700">
                            {catLabel}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center text-xs text-slate-600">
                          {s.tempo_estimado_minutos ? (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-400" />
                              {s.tempo_estimado_minutos} min
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-extrabold text-slate-900">
                          {formatCurrency(s.preco)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              s.ativo !== false
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {s.ativo !== false ? 'Ativo' : 'Inativo'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div
                            className={`flex items-center justify-end gap-1 ${podeEditar ? '' : 'hidden'}`}
                          >
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleEditarServico(s)}
                              title="Editar"
                              className="h-8 w-8 p-0 text-slate-600 hover:text-slate-900"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setItemParaExcluir({ tipo: 'servico', id: s.id, nome: s.nome })
                              }
                              title="Excluir"
                              className="h-8 w-8 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Conteúdo: Tabela da Aba 2 (PEÇAS) */}
      {abaAtiva === 'pecas' && (
        <div className="bg-white rounded-2xl border border-[#E3E8EF] shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Carregando peças do catálogo...
            </div>
          ) : pecasFiltradas.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Nenhuma peça encontrada no catálogo.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-[#E3E8EF] text-slate-500 text-xs font-bold uppercase">
                  <tr>
                    <th className="py-3 px-4">Peça / Insumo</th>
                    <th className="py-3 px-4">Código / Fabricante</th>
                    <th className="py-3 px-4 text-center">Unidade</th>
                    <th className="py-3 px-4 text-center">Estoque</th>
                    <th className="py-3 px-4 text-right">Preço Unitário</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E8EF]">
                  {pecasFiltradas.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 text-sm">{p.nome}</div>
                        {p.descricao && (
                          <div className="text-xs text-slate-500 line-clamp-1 max-w-md">
                            {p.descricao}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {p.codigo && (
                          <span className="font-mono font-bold text-slate-700 block">
                            {p.codigo}
                          </span>
                        )}
                        {p.fabricante && <span className="text-slate-500">{p.fabricante}</span>}
                        {!p.codigo && !p.fabricante && '-'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-2 py-0.5 rounded text-xs bg-slate-100 font-semibold text-slate-700 uppercase">
                          {p.unidade}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center text-xs font-semibold text-slate-700">
                        {p.estoque !== undefined ? p.estoque : '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-extrabold text-slate-900">
                        {formatCurrency(p.preco)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            p.ativo !== false
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {p.ativo !== false ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div
                          className={`flex items-center justify-end gap-1 ${podeEditar ? '' : 'hidden'}`}
                        >
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleEditarPeca(p)}
                            title="Editar"
                            className="h-8 w-8 p-0 text-slate-600 hover:text-slate-900"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setItemParaExcluir({ tipo: 'peca', id: p.id, nome: p.nome })
                            }
                            title="Excluir"
                            className="h-8 w-8 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Conteúdo: Lista da Aba 3 (KITS) */}
      {abaAtiva === 'kits' && (
        <div className="space-y-4">
          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500 bg-white rounded-2xl border">
              Carregando kits do catálogo...
            </div>
          ) : kitsFiltrados.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500 bg-white rounded-2xl border">
              Nenhum kit cadastrado no catálogo.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {kitsFiltrados.map((k) => {
                const totalServ = (k.itens_servicos || []).reduce(
                  (acc, s) => acc + (s.preco || 0) * (s.quantidade || 1),
                  0,
                )
                const totalPec = (k.itens_pecas || []).reduce(
                  (acc, p) => acc + (p.preco || 0) * (p.quantidade || 1),
                  0,
                )
                const totalBruto = totalServ + totalPec

                return (
                  <div
                    key={k.id}
                    className="bg-white rounded-2xl border border-[#E3E8EF] shadow-sm p-5 flex flex-col justify-between hover:border-slate-300 transition-all"
                  >
                    <div>
                      {/* Top Kit info */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-900 text-base">{k.nome}</h3>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                k.ativo !== false
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {k.ativo !== false ? 'Ativo' : 'Inativo'}
                            </span>
                          </div>
                          {k.descricao && (
                            <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                              {k.descricao}
                            </p>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          {k.desconto_percentual && k.desconto_percentual > 0 ? (
                            <div className="space-y-0.5">
                              <span className="text-xs text-slate-500 line-through block">
                                {formatCurrency(totalBruto)}
                              </span>
                              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                                -{k.desconto_percentual}% OFF
                              </span>
                              <div className="text-lg font-extrabold text-[#2563EB]">
                                {formatCurrency(k.preco_total)}
                              </div>
                            </div>
                          ) : (
                            <div className="text-lg font-extrabold text-slate-900">
                              {formatCurrency(k.preco_total || totalBruto)}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Lista de itens do kit */}
                      <div className="mt-4 pt-3 border-t border-slate-100 space-y-3">
                        {k.itens_servicos && k.itens_servicos.length > 0 && (
                          <div>
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                              Serviços Inclusos ({k.itens_servicos.length})
                            </span>
                            <div className="space-y-1">
                              {k.itens_servicos.map((s, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between text-xs text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded-lg"
                                >
                                  <span className="font-medium">
                                    {s.quantidade > 1 ? `${s.quantidade}x ` : ''}
                                    {s.nome}
                                  </span>
                                  <span className="font-semibold text-slate-900">
                                    {formatCurrency((s.preco || 0) * (s.quantidade || 1))}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {k.itens_pecas && k.itens_pecas.length > 0 && (
                          <div>
                            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                              Peças Inclusas ({k.itens_pecas.length})
                            </span>
                            <div className="space-y-1">
                              {k.itens_pecas.map((p, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between text-xs text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded-lg"
                                >
                                  <span className="font-medium">
                                    {p.quantidade > 1 ? `${p.quantidade}x ` : ''}
                                    {p.nome}
                                  </span>
                                  <span className="font-semibold text-slate-900">
                                    {formatCurrency((p.preco || 0) * (p.quantidade || 1))}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Total de cada nível do kit. */}
                    <dl className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {(() => {
                        const t = totaisDoKit(
                          [...(k.itens_servicos || []), ...(k.itens_pecas || [])],
                          k.desconto_percentual || 0,
                        )
                        return COLUNAS_KIT.map((n) => (
                          <div key={n} className="rounded-lg bg-slate-100 px-2 py-1.5 text-center">
                            <dt className="text-[10px] font-bold uppercase text-slate-600">
                              {ROTULO_NIVEL[n]}
                            </dt>
                            <dd className="text-xs font-extrabold text-slate-900">
                              {formatCurrency(t[n])}
                            </dd>
                          </div>
                        ))
                      })()}
                    </dl>

                    {/* Footer card */}
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-xs text-slate-500">
                        Composição: {k.itens_servicos?.length || 0} serviço(s) +{' '}
                        {k.itens_pecas?.length || 0} peça(s)
                      </span>
                      <div className={`flex items-center gap-1 ${podeEditar ? '' : 'hidden'}`}>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleEditarKit(k)}
                          className="h-8 text-xs font-semibold text-slate-700 hover:text-slate-900"
                        >
                          <Edit2 className="w-3.5 h-3.5 mr-1" />
                          Editar Kit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setItemParaExcluir({ tipo: 'kit', id: k.id, nome: k.nome })
                          }
                          className="h-8 text-xs text-red-500 hover:text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================== MODAL SERVIÇO ===================== */}
      <Dialog open={modalServicoOpen} onOpenChange={setModalServicoOpen}>
        <DialogContent className="max-w-md bg-white rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              {servicoEditando ? 'Editar Serviço' : 'Novo Serviço no Catálogo'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSalvarServico} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome do Serviço *</Label>
              <Input
                placeholder="Ex: Troca de Óleo e Filtros"
                value={servicoForm.nome}
                onChange={(e) => setServicoForm({ ...servicoForm, nome: e.target.value })}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Categoria *</Label>
                <select
                  value={servicoForm.categoria}
                  onChange={(e) =>
                    setServicoForm({
                      ...servicoForm,
                      categoria: e.target.value as CategoriaServico,
                    })
                  }
                  className="w-full h-10 px-3 rounded-md border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  {CATEGORIAS_SERVICO.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Preço Mão de Obra (R$) *
                </Label>
                <Input
                  placeholder="120,00"
                  value={servicoForm.preco}
                  onChange={(e) => setServicoForm({ ...servicoForm, preco: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 items-center">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tempo Estimado (min)</Label>
                <Input
                  type="number"
                  min="0"
                  placeholder="45"
                  value={servicoForm.tempo_estimado_minutos}
                  onChange={(e) =>
                    setServicoForm({ ...servicoForm, tempo_estimado_minutos: e.target.value })
                  }
                />
              </div>

              <div className="pt-5 flex items-center gap-2">
                <input
                  type="checkbox"
                  id="servico_ativo"
                  checked={servicoForm.ativo}
                  onChange={(e) => setServicoForm({ ...servicoForm, ativo: e.target.checked })}
                  className="w-4 h-4 rounded text-[#2563EB] focus:ring-[#2563EB]"
                />
                <Label
                  htmlFor="servico_ativo"
                  className="text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Disponível no catálogo (Ativo)
                </Label>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Descrição Detalhada</Label>
              <Textarea
                placeholder="Detalhes sobre o procedimento ou peças inclusas na mão de obra..."
                value={servicoForm.descricao}
                onChange={(e) => setServicoForm({ ...servicoForm, descricao: e.target.value })}
                rows={3}
                className="text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setModalServicoOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs"
              >
                Salvar Serviço
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL PEÇA ===================== */}
      <Dialog open={modalPecaOpen} onOpenChange={setModalPecaOpen}>
        <DialogContent className="max-w-md bg-white rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              {pecaEditando ? 'Editar Peça' : 'Nova Peça / Insumo no Catálogo'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSalvarPeca} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome da Peça *</Label>
              <Input
                placeholder="Ex: Óleo 5W30 Sintético 1L"
                value={pecaForm.nome}
                onChange={(e) => setPecaForm({ ...pecaForm, nome: e.target.value })}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Código / SKU</Label>
                <Input
                  placeholder="Ex: LUB-5W30"
                  value={pecaForm.codigo}
                  onChange={(e) => setPecaForm({ ...pecaForm, codigo: e.target.value })}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Fabricante / Marca</Label>
                <Input
                  placeholder="Ex: Bosch, Mann, Mobil"
                  value={pecaForm.fabricante}
                  onChange={(e) => setPecaForm({ ...pecaForm, fabricante: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Unidade *</Label>
                <select
                  value={pecaForm.unidade}
                  onChange={(e) =>
                    setPecaForm({ ...pecaForm, unidade: e.target.value as UnidadePeca })
                  }
                  className="w-full h-10 px-2 rounded-md border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  {UNIDADES_PECA.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Preço Venda (R$) *</Label>
                <Input
                  placeholder="55,00"
                  value={pecaForm.preco}
                  onChange={(e) => setPecaForm({ ...pecaForm, preco: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Estoque</Label>
                <Input
                  type="number"
                  min="0"
                  placeholder="10"
                  value={pecaForm.estoque}
                  onChange={(e) => setPecaForm({ ...pecaForm, estoque: e.target.value })}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="peca_ativo"
                checked={pecaForm.ativo}
                onChange={(e) => setPecaForm({ ...pecaForm, ativo: e.target.checked })}
                className="w-4 h-4 rounded text-[#2563EB] focus:ring-[#2563EB]"
              />
              <Label
                htmlFor="peca_ativo"
                className="text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Disponível no catálogo (Ativo)
              </Label>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Descrição / Aplicação</Label>
              <Textarea
                placeholder="Aplicações de motores, especificações técnicas..."
                value={pecaForm.descricao}
                onChange={(e) => setPecaForm({ ...pecaForm, descricao: e.target.value })}
                rows={3}
                className="text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setModalPecaOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs"
              >
                Salvar Peça
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL KIT (MONTAGEM VISUAL) ===================== */}
      <Dialog open={modalKitOpen} onOpenChange={setModalKitOpen}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto bg-white rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              {kitEditando ? 'Editar Kit de Serviços & Peças' : 'Montar Novo Kit / Pacote'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSalvarKit} className="space-y-5 pt-2">
            {/* Dados básicos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Nome do Kit / Pacote *
                </Label>
                <Input
                  placeholder="Ex: Revisão 10.000 km, Freio Dianteiro Completo"
                  value={kitForm.nome}
                  onChange={(e) => setKitForm({ ...kitForm, nome: e.target.value })}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Categoria</Label>
                  <select
                    value={kitForm.categoria}
                    onChange={(e) => setKitForm({ ...kitForm, categoria: e.target.value })}
                    className="w-full h-10 px-2 rounded-md border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  >
                    <option value="revisao">Revisão</option>
                    <option value="freios">Freios</option>
                    <option value="suspensao">Suspensão</option>
                    <option value="motor">Motor</option>
                    <option value="preventiva">Preventiva</option>
                    <option value="outros">Outros</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Desconto Kit (%)</Label>
                  <div className="relative">
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      placeholder="0"
                      value={kitForm.desconto_percentual}
                      onChange={(e) =>
                        setKitForm({ ...kitForm, desconto_percentual: e.target.value })
                      }
                      className="pr-7 text-xs"
                    />
                    <Percent className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-3" />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Descrição do Pacote</Label>
              <Input
                placeholder="Ex: Troca de óleo sintético com filtros de motor e ar condicionado + alinhamento 3D..."
                value={kitForm.descricao}
                onChange={(e) => setKitForm({ ...kitForm, descricao: e.target.value })}
                className="text-xs"
              />
            </div>

            {/* Modelos do veículo a que o kit se aplica (marca da loja + família + modelo do ERP) */}
            {empresaAtiva ? (
              <ModelosDoKit
                empresaId={empresaAtiva.id}
                modelos={kitForm.modelos}
                onChange={(m) => setKitForm((prev) => ({ ...prev, modelos: m }))}
              />
            ) : null}

            {/* MONTAGEM VISUAL: Selecionar do catálogo */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {/* Coluna Serviços */}
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-[#2563EB]" />
                    Mão de Obra no Kit
                  </span>
                  <span className="text-xs font-bold text-slate-600">
                    Subtotal: {formatCurrency(subtotalKitServicos)}
                  </span>
                </div>

                {/* Busca do serviço: catálogo da loja e ERP (Dealernet). */}
                {empresaAtiva ? (
                  <BuscaItemKit
                    tipo="servico"
                    empresaId={empresaAtiva.id}
                    locais={servicos}
                    onLocal={handleAdicionarServicoAoKit}
                    onErp={(reg) => incluirDoErp('servico', reg, { original: null, tipo: '' })}
                  />
                ) : null}

                {/* Lista de serviços adicionados */}
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {kitForm.itens_servicos.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500">
                      Nenhum serviço adicionado ao kit ainda.
                    </div>
                  ) : (
                    kitForm.itens_servicos.map((it, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between bg-white p-2 rounded-lg border border-slate-200 text-xs"
                      >
                        <div className="min-w-0 flex-1 pr-2">
                          <span className="font-semibold text-slate-800 block truncate">
                            {it.nome}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatCurrency(it.preco)} cada
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min="1"
                            value={it.quantidade}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10) || 1
                              setKitForm((prev) => ({
                                ...prev,
                                itens_servicos: prev.itens_servicos.map((s, i) =>
                                  i === idx ? { ...s, quantidade: val } : s,
                                ),
                              }))
                            }}
                            className="w-12 h-7 px-1.5 text-center text-xs border rounded"
                          />
                          <span className="font-bold text-slate-900 w-16 text-right">
                            {formatCurrency((it.preco || 0) * (it.quantidade || 1))}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoverServicoDoKit(idx)}
                            className="text-red-500 hover:text-red-700 p-1"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Coluna Peças */}
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-[#2563EB]" />
                    Peças & Insumos no Kit
                  </span>
                  <span className="text-xs font-bold text-slate-600">
                    Subtotal: {formatCurrency(subtotalKitPecas)}
                  </span>
                </div>

                {/* Busca da peça: catálogo da loja e ERP (Dealernet). */}
                {empresaAtiva ? (
                  <BuscaItemKit
                    tipo="peca"
                    empresaId={empresaAtiva.id}
                    locais={pecas}
                    onLocal={handleAdicionarPecaAoKit}
                    onErp={(reg, origem) => incluirDoErp('peca', reg, origem)}
                  />
                ) : null}

                {/* Lista de peças adicionadas */}
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {kitForm.itens_pecas.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500">
                      Nenhuma peça adicionada ao kit ainda.
                    </div>
                  ) : (
                    kitForm.itens_pecas.map((it, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between bg-white p-2 rounded-lg border border-slate-200 text-xs"
                      >
                        <div className="min-w-0 flex-1 pr-2">
                          <span className="font-semibold text-slate-800 block truncate">
                            {it.nome}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatCurrency(it.preco)} cada
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min="1"
                            value={it.quantidade}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10) || 1
                              setKitForm((prev) => ({
                                ...prev,
                                itens_pecas: prev.itens_pecas.map((p, i) =>
                                  i === idx ? { ...p, quantidade: val } : p,
                                ),
                              }))
                            }}
                            className="w-12 h-7 px-1.5 text-center text-xs border rounded"
                          />
                          <span className="font-bold text-slate-900 w-16 text-right">
                            {formatCurrency((it.preco || 0) * (it.quantidade || 1))}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoverPecaDoKit(idx)}
                            className="text-red-500 hover:text-red-700 p-1"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Níveis do kit: o que é Fábrica, Básico, Intermediário e Recomendado. */}
            {kitForm.itens_servicos.length + kitForm.itens_pecas.length ? (
              <section className="space-y-2">
                <h3 className="text-sm font-bold text-slate-900">Níveis do kit</h3>
                <p className="text-xs text-slate-600">
                  Escolha o nível de cada item. Fábrica entra em todos os níveis (e fica nas
                  primeiras posições); Básico entra em Básico, Intermediário e Recomendado;
                  Intermediário em Intermediário e Recomendado; Recomendado só nele.
                </p>
                {kitForm.itens_pecas.length ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={qualificando}
                      onClick={() => void qualificarPecas(kitForm.itens_pecas, 'sim')}
                    >
                      {qualificando ? 'Consultando o Dealernet…' : 'Separar pelos originais'}
                    </Button>
                    <span className="text-xs text-slate-600">
                      Peça original (Tipo de Produto no Dealernet) vai para Fábrica; não original
                      sai da Fábrica para Básico.
                    </span>
                  </div>
                ) : null}
                <GradeDoKit
                  itens={linhasDoKit(kitForm.itens_servicos, kitForm.itens_pecas)}
                  desconto={percDescontoKit}
                  onNivel={(chave, nivel) => {
                    const [tipo, i] = chave.split(':')
                    const idx = Number(i)
                    setKitForm((prev) =>
                      tipo === 'servico'
                        ? {
                            ...prev,
                            itens_servicos: prev.itens_servicos.map((x, j) =>
                              j === idx ? { ...x, nivel } : x,
                            ),
                          }
                        : {
                            ...prev,
                            itens_pecas: prev.itens_pecas.map((x, j) =>
                              j === idx ? { ...x, nivel } : x,
                            ),
                          },
                    )
                  }}
                />
              </section>
            ) : null}

            {/* Painel de Fechamento / Preço Final */}
            <div className="bg-[#1B2430] text-white p-4 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs text-slate-300">
                <div>
                  Soma dos Itens Avulsos: <strong>{formatCurrency(subtotalBrutoKit)}</strong>
                </div>
                {percDescontoKit > 0 && (
                  <div className="text-emerald-400 font-semibold">
                    Economia do Cliente: {percDescontoKit}% (
                    {formatCurrency(subtotalBrutoKit - totalCalculadoKit)})
                  </div>
                )}
              </div>

              <div className="text-right">
                <span className="text-xs text-slate-500 block font-semibold">
                  Preço Final Promocional do Kit
                </span>
                <span className="text-2xl font-extrabold text-[#2563EB]">
                  {formatCurrency(totalCalculadoKit)}
                </span>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setModalKitOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs h-10 px-6"
              >
                Salvar Kit no Catálogo
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL: IMPORTAR LISTA (MODELO DO SISTEMA) ===================== */}
      <Dialog open={modalListaOpen} onOpenChange={(open) => !importando && setModalListaOpen(open)}>
        <DialogContent className="bg-white rounded-2xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-slate-900 font-bold flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-[#2563EB]" />
              Importar lista de kits
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-1">
            <p className="text-xs text-slate-500 leading-relaxed">
              Cadastre vários kits de uma vez a partir de uma planilha no{' '}
              <strong>modelo do sistema</strong>. Baixe o modelo, preencha{' '}
              <strong>uma linha por item</strong> (serviço ou peça) e repita o nome do kit nas linhas
              dele. Colunas: <strong>Kit, Categoria, Modelos, Tipo, Item, Codigo, Nivel, Quantidade,
              Preco</strong>. Peças e serviços de mesmo nome são reaproveitados (preço atualizado) e
              o preço total do kit é calculado automaticamente.
            </p>

            <Button
              type="button"
              onClick={handleBaixarModeloLista}
              variant="outline"
              disabled={importando}
              className="w-full border-[#2563EB]/30 text-[#2563EB] hover:bg-[#2563EB]/5 font-bold text-xs h-10 rounded-xl"
            >
              <Download className="w-4 h-4 mr-1.5" />
              Baixar modelo (Excel)
            </Button>

            {importando ? (
              <div className="flex flex-col items-center justify-center gap-3 py-8 border-2 border-dashed border-slate-200 rounded-xl">
                <Loader2 className="w-6 h-6 text-[#2563EB] animate-spin" />
                <p className="text-xs text-slate-500 font-medium">{etapaImportacao}</p>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center gap-2 py-7 border-2 border-dashed border-slate-300 rounded-xl cursor-pointer hover:border-[#2563EB]/50 hover:bg-[#2563EB]/5 transition-colors">
                <FileUp className="w-6 h-6 text-slate-400" />
                <span className="text-xs text-slate-500 font-medium">
                  Clique para enviar o modelo preenchido (.xlsx ou .csv)
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={handleSelecionarArquivoLista}
                />
              </label>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL: LEITURA AUTOMÁTICA (ARQUIVO DA MONTADORA) ===================== */}
      <Dialog
        open={modalImportarOpen}
        onOpenChange={(open) => !importando && setModalImportarOpen(open)}
      >
        <DialogContent className="bg-white rounded-2xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-slate-900 font-bold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#2563EB]" />
              Leitura automática de arquivo
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-1">
            <p className="text-xs text-slate-500 leading-relaxed">
              Envie o arquivo da montadora com a tabela de peças, serviços ou kits de revisão, em{' '}
              <strong>qualquer formato</strong>: Excel, CSV, PDF (inclusive escaneado), Word,
              PowerPoint, texto ou até a foto da tabela. O sistema lê o arquivo aqui mesmo, sem
              enviar nada para fora, e cadastra no catálogo — peças e serviços já existentes (mesmo
              nome) têm o preço atualizado em vez de duplicados. Para um cadastro exato e previsível,
              prefira <strong>Importar lista</strong>.
            </p>

            {importando ? (
              <div className="flex flex-col items-center justify-center gap-3 py-8 border-2 border-dashed border-slate-200 rounded-xl">
                <Loader2 className="w-6 h-6 text-[#2563EB] animate-spin" />
                <p className="text-xs text-slate-500 font-medium">{etapaImportacao}</p>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center gap-2 py-8 border-2 border-dashed border-slate-300 rounded-xl cursor-pointer hover:border-[#2563EB]/50 hover:bg-[#2563EB]/5 transition-colors">
                <FileUp className="w-6 h-6 text-slate-400" />
                <span className="text-xs text-slate-500 font-medium">
                  Clique para selecionar o arquivo (qualquer formato)
                </span>
                <input type="file" className="hidden" onChange={handleSelecionarArquivoImportar} />
              </label>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DE CONFIRMAÇÃO DE EXCLUSÃO ===================== */}
      <AlertDialog
        open={!!itemParaExcluir}
        onOpenChange={(open) => !open && setItemParaExcluir(null)}
      >
        <AlertDialogContent className="bg-white rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-slate-900 font-bold">
              Confirmar Exclusão
            </AlertDialogTitle>
            <AlertDialogDescription className="text-slate-600 text-xs">
              Tem certeza que deseja remover "<strong>{itemParaExcluir?.nome}</strong>" do catálogo?
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmarExclusao}
              className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs"
            >
              Sim, Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export default Catalogo
