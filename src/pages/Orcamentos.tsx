import React, { useState, useEffect, useMemo } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useTotaisDealernet } from '@/hooks/use-totais-dealernet'
import { useRealtime } from '@/hooks/use-realtime'
import type {
  OrdemServico,
  OSStatus,
  PecaOS,
  ServicoOS,
  PlanoManutencao,
  KitCatalogo,
  MotivoPerda,
} from '@/types'
import { catalogoService } from '@/services/catalogo'
import {
  formatCurrency,
  formatDate,
  getStatusBadgeInfo,
  MOTIVOS_PERDA_LABELS,
} from '@/lib/formatters'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  FileSpreadsheet,
  Filter,
  CheckCircle2,
  XCircle,
  Clock,
  Send,
  Download,
  Eye,
  MessageCircle,
  FileText,
  AlertTriangle,
  RotateCcw,
  BookOpen,
  Layers,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { FaixaLista } from '@/components/FaixaLista'
import { Placa } from '@/components/Placa'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { toast } from 'sonner'

const ItemStatusBadge: React.FC<{ status?: 'pendente' | 'aprovado' | 'recusado' }> = ({
  status,
}) => {
  const info =
    status === 'aprovado'
      ? { label: 'Aprovado', color: 'bg-emerald-50 text-emerald-700' }
      : status === 'recusado'
        ? { label: 'Recusado', color: 'bg-red-50 text-red-700' }
        : { label: 'Pendente', color: 'bg-slate-100 text-slate-500' }

  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${info.color}`}>
      {info.label}
    </span>
  )
}

export const Orcamentos: React.FC = () => {
  const { empresaAtiva } = useAuth()
  // O.S. aberta no Dealernet: o valor está lá (aqui a O.S. do checklist fica em R$ 0,00).
  const { valorDe } = useTotaisDealernet(empresaAtiva?.id)

  const [ordens, setOrdens] = useState<OrdemServico[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const [statusFiltro, setStatusFiltro] = useState<string>('todos')
  const [busca, setBusca] = useState('')

  // Modal de Detalhes do Orçamento
  const [selectedOS, setSelectedOS] = useState<OrdemServico | null>(null)
  const [servicos, setServicos] = useState<ServicoOS[]>([])
  const [pecas, setPecas] = useState<PecaOS[]>([])
  const [planos, setPlanos] = useState<PlanoManutencao[]>([])
  const [kits, setKits] = useState<KitCatalogo[]>([])
  const [loadingDetalhes, setLoadingDetalhes] = useState(false)

  // Motivo de recusa modal
  const [recusaModalOpen, setRecusaModalOpen] = useState(false)
  const [motivoRecusa, setMotivoRecusa] = useState('')
  const [motivoPerdaConsultor, setMotivoPerdaConsultor] = useState<MotivoPerda | ''>('')

  const carregarOrdens = async () => {
    if (!empresaAtiva) return
    try {
      const records = await pb.collection('ordens_servico').getFullList<OrdemServico>({
        filter: `empresa_id = "${empresaAtiva.id}"`,
        sort: '-created',
        expand: 'veiculo_id,cliente_id',
      })
      setOrdens(records)
    } catch (err) {
      console.warn('Erro ao carregar orçamentos:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarOrdens()
  }, [empresaAtiva])

  useRealtime<OrdemServico>('ordens_servico', () => {
    carregarOrdens()
  })

  // Carregar planos da empresa e kits do catálogo
  useEffect(() => {
    if (!empresaAtiva) return
    pb.collection('planos_manutencao')
      .getFullList<PlanoManutencao>({
        filter: `empresa_id = "${empresaAtiva.id}"`,
      })
      .then((records) => setPlanos(records))
      .catch(() => {})

    catalogoService
      .listarKits(empresaAtiva.id, true)
      .then((records) => setKits(records))
      .catch(() => {})
  }, [empresaAtiva])

  // Abrir Modal de Detalhes
  const handleAbrirDetalhes = async (os: OrdemServico) => {
    setSelectedOS(os)
    setLoadingDetalhes(true)
    try {
      const [sv, pc] = await Promise.all([
        pb.collection('servicos_os').getFullList<ServicoOS>({
          filter: `ordem_id = "${os.id}"`,
          sort: 'created',
        }),
        pb.collection('pecas_os').getFullList<PecaOS>({
          filter: `ordem_id = "${os.id}"`,
          sort: 'created',
        }),
      ])
      setServicos(sv)
      setPecas(pc)
    } catch (err) {
      console.warn('Erro ao buscar detalhes da O.S.:', err)
    } finally {
      setLoadingDetalhes(false)
    }
  }

  // Filtragem
  const ordensFiltradas = useMemo(() => {
    return ordens.filter((o) => {
      if (statusFiltro !== 'todos' && o.status !== statusFiltro) return false

      if (busca.trim()) {
        const query = busca.toLowerCase()
        const placa = o.expand?.veiculo_id?.placa?.toLowerCase() || ''
        const modelo = o.expand?.veiculo_id?.modelo?.toLowerCase() || ''
        const cliente = o.expand?.cliente_id?.nome?.toLowerCase() || ''
        if (!placa.includes(query) && !modelo.includes(query) && !cliente.includes(query)) {
          return false
        }
      }

      return true
    })
  }, [ordens, statusFiltro, busca])

  // Aprovar Orçamento internamente (marca O.S. e todos os itens como aprovados)
  const handleAprovar = async (osId: string) => {
    try {
      const os = ordens.find((o) => o.id === osId) || selectedOS
      const [itensServicos, itensPecas] = await Promise.all([
        pb.collection('servicos_os').getFullList<ServicoOS>({ filter: `ordem_id = "${osId}"` }),
        pb.collection('pecas_os').getFullList<PecaOS>({ filter: `ordem_id = "${osId}"` }),
      ])
      await Promise.all([
        ...itensServicos.map((s) =>
          pb.collection('servicos_os').update(s.id, { status: 'aprovado' }),
        ),
        ...itensPecas.map((p) => pb.collection('pecas_os').update(p.id, { status: 'aprovado' })),
      ])

      await pb.collection('ordens_servico').update(osId, {
        status: 'aprovado',
        valor_aprovado: os?.valor_total || 0,
      })
      toast.success('Orçamento aprovado com sucesso!')
      carregarOrdens()
      if (selectedOS?.id === osId) {
        setSelectedOS((prev) => (prev ? { ...prev, status: 'aprovado' } : null))
        setServicos((prev) => prev.map((s) => ({ ...s, status: 'aprovado' })))
        setPecas((prev) => prev.map((p) => ({ ...p, status: 'aprovado' })))
      }
    } catch (_) {
      toast.error('Erro ao aprovar orçamento.')
    }
  }

  // Recusar Orçamento com motivo do cliente + motivo estruturado do consultor
  const handleConfirmarRecusa = async () => {
    if (!selectedOS) return
    if (!motivoPerdaConsultor) {
      toast.error('Selecione o motivo da venda perdida.')
      return
    }
    try {
      const [itensServicos, itensPecas] = await Promise.all([
        pb.collection('servicos_os').getFullList<ServicoOS>({
          filter: `ordem_id = "${selectedOS.id}"`,
        }),
        pb.collection('pecas_os').getFullList<PecaOS>({ filter: `ordem_id = "${selectedOS.id}"` }),
      ])
      await Promise.all([
        ...itensServicos.map((s) =>
          pb.collection('servicos_os').update(s.id, { status: 'recusado' }),
        ),
        ...itensPecas.map((p) => pb.collection('pecas_os').update(p.id, { status: 'recusado' })),
      ])

      await pb.collection('ordens_servico').update(selectedOS.id, {
        status: 'recusado',
        motivo_recusa: motivoRecusa.trim() || 'Recusado pelo cliente',
        motivo_perda_consultor: motivoPerdaConsultor,
        valor_aprovado: 0,
      })
      toast.info('Orçamento marcado como recusado.')
      setRecusaModalOpen(false)
      setMotivoRecusa('')
      setMotivoPerdaConsultor('')
      carregarOrdens()
      setSelectedOS((prev) =>
        prev
          ? {
              ...prev,
              status: 'recusado',
              motivo_recusa: motivoRecusa,
              motivo_perda_consultor: motivoPerdaConsultor,
            }
          : null,
      )
      setServicos((prev) => prev.map((s) => ({ ...s, status: 'recusado' })))
      setPecas((prev) => prev.map((p) => ({ ...p, status: 'recusado' })))
    } catch (_) {
      toast.error('Erro ao registrar recusa.')
    }
  }

  // Reenviar WhatsApp
  const handleReenviarWhatsApp = async (os: OrdemServico) => {
    try {
      const backendUrl = import.meta.env.VITE_POCKETBASE_URL || ''
      const res = await fetch(`${backendUrl}/backend/v1/whatsapp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: pb.authStore.token },
        body: JSON.stringify({ ordemId: os.id }),
      })

      const data = await res.json()
      if (res.ok) {
        if (data.metaEnviado) {
          toast.success('Orçamento reenviado via Meta Cloud WhatsApp!')
        } else if (data.waMeLink) {
          if (data.metaErro) {
            toast.error('WhatsApp oficial não enviou', { description: data.metaErro })
          }
          toast.success('Link do WhatsApp gerado!')
          window.open(data.waMeLink, '_blank')
        }
        carregarOrdens()
      } else {
        toast.error('Erro ao reenviar.')
      }
    } catch (_) {
      toast.error('Falha de conexão.')
    }
  }

  // Folha do orçamento: o servidor dá um link de uso único (a janela nova não leva o login).
  // A janela abre no clique, para o navegador não bloquear.
  const handleBaixarPdf = async (osId: string) => {
    const janela = window.open('', '_blank')
    try {
      const { url } = await pb.send<{ url: string }>(`/backend/v1/orcamento/${osId}/pdf-link`, {
        method: 'POST',
      })
      const backendUrl = import.meta.env.VITE_POCKETBASE_URL || ''
      if (janela) janela.location.href = backendUrl + url
      else window.open(backendUrl + url, '_blank')
    } catch {
      janela?.close()
      toast.error('Não foi possível abrir o PDF do orçamento.')
    }
  }

  // Totais do orçamento selecionado
  const totalServicos = servicos.reduce((acc, s) => acc + (s.valor || 0) * (s.quantidade || 1), 0)
  const totalPecas = pecas.reduce(
    (acc, p) => acc + (p.valor_unitario || 0) * (p.quantidade || 1),
    0,
  )
  const totalGeral = totalServicos + totalPecas

  return (
    <div className="space-y-6 animate-fade-in pb-16">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B2430] tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="w-7 h-7 text-[#2563EB]" />
            Orçamentos
          </h1>
          <p className="text-base text-slate-700 mt-1">
            Os orçamentos enviados aos clientes e a resposta de cada um. Toque em um para ver,
            reenviar ou imprimir.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link to="/catalogo">
            <Button
              variant="outline"
              className="text-xs font-bold border-slate-300 hover:border-[#2563EB] hover:text-[#2563EB] bg-white h-9 rounded-xl"
            >
              <BookOpen className="w-3.5 h-3.5 mr-1.5 text-[#2563EB]" />
              Ver Cardápio / Catálogo ({kits.length} Kits)
            </Button>
          </Link>
        </div>
      </div>

      {/* Faixa azul: busca por placa, cliente ou modelo e a situação do orçamento. */}
      <FaixaLista
        busca={{
          valor: busca,
          mudar: setBusca,
          placeholder: 'Pesquisa por placa, cliente ou modelo',
        }}
        resumo={`Orçamentos · ${ordensFiltradas.length} na lista`}
      >
        <label className="sr-only" htmlFor="filtro-situacao">
          Situação do orçamento
        </label>
        <select
          id="filtro-situacao"
          value={statusFiltro}
          onChange={(e) => setStatusFiltro(e.target.value)}
          className="h-11 min-w-[12rem] rounded-lg border-0 bg-[#0A2E5C] px-3 text-sm font-semibold text-white"
        >
          {[
            { id: 'todos', label: 'Todos' },
            { id: 'aguardando_aprovacao', label: 'Aguardando' },
            { id: 'aprovado', label: 'Aprovados' },
            { id: 'parcialmente_aprovado', label: 'Parcialmente aprovados' },
            { id: 'recusado', label: 'Recusados' },
            { id: 'concluido', label: 'Concluídos' },
          ].map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </FaixaLista>

      {/* Tabela de Orçamentos */}
      <div className="bg-white rounded-2xl border border-[#E3E8EF] shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Carregando orçamentos...</div>
        ) : ordensFiltradas.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Nenhum orçamento encontrado com os filtros selecionados.
          </div>
        ) : (
          <>
            {/* Celular: um cartão por orçamento, com as ações escritas (sem só ícones). */}
            <ul className="md:hidden divide-y divide-[#E3E8EF]">
              {ordensFiltradas.map((os) => {
                const veiculo = os.expand?.veiculo_id
                const cliente = os.expand?.cliente_id
                const badge = getStatusBadgeInfo(os.status)
                return (
                  <li key={os.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Placa placa={veiculo?.placa} />
                        <div className="font-bold text-slate-900 text-base">
                          {veiculo ? `${veiculo.marca} ${veiculo.modelo}` : 'Veículo'}
                        </div>
                        <div className="text-sm text-slate-700">{cliente?.nome || 'Cliente'}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-lg font-extrabold text-slate-900">{valorDe(os)}</div>
                        <span
                          className={`inline-block mt-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${badge.color}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      <Button
                        variant="outline"
                        onClick={() => handleAbrirDetalhes(os)}
                        className="h-11"
                      >
                        <Eye className="w-4 h-4 mr-1.5" />
                        Ver detalhes
                      </Button>
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          variant="outline"
                          onClick={() => handleReenviarWhatsApp(os)}
                          className="h-11 text-emerald-700"
                        >
                          <Send className="w-4 h-4 mr-1.5" />
                          WhatsApp
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => void handleBaixarPdf(os.id)}
                          className="h-11"
                        >
                          <Download className="w-4 h-4 mr-1.5" />
                          PDF
                        </Button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-[#E3E8EF] text-slate-500 text-xs font-bold uppercase">
                  <tr>
                    <th className="py-3 px-4">O.S. / Veículo</th>
                    <th className="py-3 px-4 hidden md:table-cell">Cliente</th>
                    <th className="py-3 px-4 hidden md:table-cell">Valor Total</th>
                    <th className="py-3 px-4 hidden md:table-cell">Status</th>
                    <th className="py-3 px-4 hidden md:table-cell">WhatsApp</th>
                    <th className="py-3 px-4 hidden md:table-cell">Data Envio</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E8EF]">
                  {ordensFiltradas.map((os) => {
                    const veiculo = os.expand?.veiculo_id
                    const cliente = os.expand?.cliente_id
                    const badge = getStatusBadgeInfo(os.status)

                    return (
                      <tr key={os.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <Placa placa={veiculo?.placa} />
                          <div className="font-bold text-slate-900 text-xs sm:text-sm">
                            {veiculo ? `${veiculo.marca} ${veiculo.modelo}` : 'Veículo'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            #{os.id.slice(0, 8).toUpperCase()}
                          </div>
                          {/* Celular: cliente, total e situação aqui; as colunas ficam ocultas e
                            as ações continuam visíveis sem rolar a tabela. */}
                          <div className="md:hidden mt-1 space-y-1">
                            <div className="text-xs text-slate-600">
                              {cliente?.nome || 'Cliente'} · {valorDe(os)}
                            </div>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${badge.color}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-4 hidden md:table-cell">
                          <div className="font-semibold text-slate-800 text-xs sm:text-sm">
                            {cliente?.nome || 'Cliente'}
                          </div>
                          <div className="text-xs text-slate-500">{cliente?.telefone || '-'}</div>
                        </td>

                        <td className="py-3 px-4 font-extrabold text-slate-900 hidden md:table-cell">
                          {valorDe(os)}
                        </td>

                        <td className="py-3 px-4 hidden md:table-cell">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge.color}`}
                          >
                            {badge.label}
                          </span>
                        </td>

                        <td className="py-3 px-4 hidden md:table-cell">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              os.status_envio_whatsapp === 'enviado' ||
                              os.status_envio_whatsapp === 'entregue'
                                ? 'bg-emerald-100 text-emerald-800'
                                : os.status_envio_whatsapp === 'lido'
                                  ? 'bg-blue-100 text-blue-800'
                                  : os.status_envio_whatsapp === 'falha'
                                    ? 'bg-red-100 text-red-800'
                                    : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <MessageCircle className="w-3 h-3" />
                            {os.status_envio_whatsapp}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-xs text-slate-500 hidden md:table-cell">
                          {formatDate(os.created)}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleAbrirDetalhes(os)}
                              className="h-8 text-xs font-semibold rounded-lg"
                            >
                              <Eye className="w-3.5 h-3.5 mr-1" />
                              Detalhes
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleReenviarWhatsApp(os)}
                              title="Reenviar pelo WhatsApp"
                              aria-label="Reenviar pelo WhatsApp"
                              className="h-8 text-xs text-emerald-700 hover:bg-emerald-50 rounded-lg"
                            >
                              <Send className="w-3.5 h-3.5 2xl:mr-1" />
                              <span className="hidden 2xl:inline">WhatsApp</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleBaixarPdf(os.id)}
                              title="Baixar PDF do Orçamento"
                              aria-label="Baixar PDF do orçamento"
                              className="h-8 text-xs text-slate-700 hover:bg-slate-100 rounded-lg"
                            >
                              <Download className="w-3.5 h-3.5 2xl:mr-1" />
                              <span className="hidden 2xl:inline">PDF</span>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Modal: Detalhes Completos da O.S. & Orçamento */}
      <Dialog open={!!selectedOS} onOpenChange={(open) => !open && setSelectedOS(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-0 rounded-2xl bg-white">
          {selectedOS && (
            <div className="flex flex-col">
              {/* Header */}
              <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-start justify-between">
                <div>
                  <span className="font-mono text-xs font-bold text-[#2563EB]">
                    O.S. #{selectedOS.id.slice(0, 8).toUpperCase()}
                  </span>
                  <h2 className="text-xl font-extrabold text-slate-900 mt-0.5">
                    {selectedOS.expand?.veiculo_id
                      ? `${selectedOS.expand.veiculo_id.marca} ${selectedOS.expand.veiculo_id.modelo}`
                      : 'Orçamento de Serviços'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Cliente: {selectedOS.expand?.cliente_id?.nome} •{' '}
                    {selectedOS.expand?.cliente_id?.telefone}
                  </p>
                  {selectedOS.reclamacao_cliente && (
                    <p className="text-xs text-slate-700 mt-1">
                      <span className="font-bold">Reclamação do cliente:</span> {selectedOS.reclamacao_cliente}
                    </p>
                  )}
                </div>

                <div className="text-right">
                  <span className="text-xs text-slate-500 font-bold uppercase block">Total</span>
                  <span className="text-2xl font-extrabold text-[#1B2430]">
                    {formatCurrency(totalGeral > 0 ? totalGeral : selectedOS.valor_total)}
                  </span>
                </div>
              </div>

              {/* Status Banner */}
              <div className="p-3 bg-slate-100/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-600">Status atual:</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-bold uppercase ${
                      getStatusBadgeInfo(selectedOS.status).color
                    }`}
                  >
                    {getStatusBadgeInfo(selectedOS.status).label}
                  </span>
                </div>

                <div className="flex flex-col items-end gap-0.5 text-right">
                  {selectedOS.motivo_perda_consultor && (
                    <span className="text-red-700 font-bold">
                      Motivo (consultor): {MOTIVOS_PERDA_LABELS[selectedOS.motivo_perda_consultor]}
                    </span>
                  )}
                  {selectedOS.motivo_recusa && (
                    <span className="text-red-600 font-medium italic">
                      Comentário do cliente: {selectedOS.motivo_recusa}
                    </span>
                  )}
                </div>
              </div>

              {/* Corpo */}
              <div className="p-5 space-y-6">
                {/* 1. Plano de Manutenção Sugerido */}
                {planos.length > 0 && (
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
                    <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block">
                      Plano de Manutenção Periódica Sugerido
                    </span>
                    <div className="text-sm font-bold text-slate-900">{planos[0].nome}</div>
                    <p className="text-xs text-slate-500">{planos[0].descricao}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(planos[0].itens || []).map((it, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 rounded text-[11px] bg-white border border-slate-200 text-slate-700"
                        >
                          ✓ {it}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. Serviços de Mão de Obra */}
                <div>
                  <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                    Mão de Obra / Serviços
                  </h3>
                  <table className="w-full text-xs text-left border border-slate-200 rounded-xl overflow-hidden">
                    <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Descrição</th>
                        <th className="py-2.5 px-3 text-center">Qtd</th>
                        <th className="py-2.5 px-3 text-right">Valor</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {servicos.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-slate-500">
                            Nenhum serviço lançado nesta O.S.
                          </td>
                        </tr>
                      ) : (
                        servicos.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2 px-3 font-medium text-slate-800">{s.descricao}</td>
                            <td className="py-2 px-3 text-center text-slate-500">
                              {s.quantidade || 1}
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-slate-900">
                              {formatCurrency(s.valor)}
                            </td>
                            <td className="py-2 px-3 text-center">
                              <ItemStatusBadge status={s.status} />
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* 3. Peças e Componentes */}
                <div>
                  <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                    Peças & Componentes
                  </h3>
                  <table className="w-full text-xs text-left border border-slate-200 rounded-xl overflow-hidden">
                    <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Descrição da Peça</th>
                        <th className="py-2.5 px-3 text-center">Qtd</th>
                        <th className="py-2.5 px-3 text-right">Unitário</th>
                        <th className="py-2.5 px-3 text-right">Subtotal</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pecas.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-4 text-center text-slate-500">
                            Nenhuma peça incluída.
                          </td>
                        </tr>
                      ) : (
                        pecas.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2 px-3 font-medium text-slate-800">{p.descricao}</td>
                            <td className="py-2 px-3 text-center text-slate-500">{p.quantidade}</td>
                            <td className="py-2 px-3 text-right text-slate-600">
                              {formatCurrency(p.valor_unitario)}
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-slate-900">
                              {formatCurrency((p.quantidade || 1) * (p.valor_unitario || 0))}
                            </td>
                            <td className="py-2 px-3 text-center">
                              <ItemStatusBadge status={p.status} />
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Resumo Financeiro */}
                <div className="bg-[#1B2430] text-white p-4 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="text-xs text-slate-300">
                    Mão de Obra: <strong>{formatCurrency(totalServicos)}</strong> • Peças:{' '}
                    <strong>{formatCurrency(totalPecas)}</strong>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-slate-500 block font-semibold">
                      Valor Total Final
                    </span>
                    <span className="text-xl font-extrabold text-[#2563EB]">
                      {formatCurrency(totalGeral > 0 ? totalGeral : selectedOS.valor_total)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Botões do Rodapé do Modal */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleBaixarPdf(selectedOS.id)}
                  className="border-slate-300 text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5 mr-1" />
                  Baixar PDF
                </Button>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleReenviarWhatsApp(selectedOS)}
                    className="border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold"
                  >
                    <Send className="w-3.5 h-3.5 mr-1" />
                    Reenviar WhatsApp
                  </Button>

                  {selectedOS.status !== 'recusado' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRecusaModalOpen(true)}
                      className="border-red-300 text-red-600 hover:bg-red-50 text-xs font-semibold"
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" />
                      Recusar
                    </Button>
                  )}

                  {selectedOS.status !== 'aprovado' && (
                    <Button
                      size="sm"
                      onClick={() => handleAprovar(selectedOS.id)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                      Aprovar Orçamento
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Sub-modal: Motivo de Recusa */}
      <Dialog open={recusaModalOpen} onOpenChange={setRecusaModalOpen}>
        <DialogContent className="max-w-md bg-white rounded-2xl p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Registrar Recusa do Orçamento
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Motivo da venda perdida (consultor) *
              </label>
              <Select
                value={motivoPerdaConsultor}
                onValueChange={(v) => setMotivoPerdaConsultor(v as MotivoPerda)}
              >
                <SelectTrigger className="text-xs h-9">
                  <SelectValue placeholder="Selecione o motivo..." />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(MOTIVOS_PERDA_LABELS).map(([valor, label]) => (
                    <SelectItem key={valor} value={valor} className="text-xs">
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <p className="text-xs text-slate-500">
              Informe opcionalmente o comentário do cliente (ex: valor elevado, adiamento para
              próximo mês):
            </p>
            <Input
              placeholder="Ex: Cliente achou o valor das peças alto..."
              value={motivoRecusa}
              onChange={(e) => setMotivoRecusa(e.target.value)}
              className="text-xs"
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setRecusaModalOpen(false)
                  setMotivoPerdaConsultor('')
                }}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={handleConfirmarRecusa}
                className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
              >
                Confirmar Recusa
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Orcamentos
