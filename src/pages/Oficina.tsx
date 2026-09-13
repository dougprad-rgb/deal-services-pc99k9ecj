import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useRealtime } from '@/hooks/use-realtime'
import { offlineSync } from '@/services/offlineSync'
import type { OrdemServico, OSStatus, PecaOS, ServicoOS, MidiaOS } from '@/types'
import { formatCurrency, formatPlaca } from '@/lib/formatters'
import {
  Wrench,
  Clock,
  CheckCircle2,
  Package,
  Plus,
  Send,
  Camera,
  Trash2,
  FileText,
  AlertTriangle,
  ChevronRight,
  X,
  ExternalLink,
  MessageCircle,
  FileCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'

// 4 Colunas Kanban da Oficina
const KANBAN_COLUMNS: { id: OSStatus; label: string; color: string; badgeBg: string }[] = [
  {
    id: 'em_andamento',
    label: 'Em Andamento',
    color: 'border-blue-500',
    badgeBg: 'bg-blue-50 text-blue-700',
  },
  {
    id: 'aguardando_pecas',
    label: 'Aguardando Peças',
    color: 'border-amber-500',
    badgeBg: 'bg-amber-50 text-amber-700',
  },
  {
    id: 'pronto_para_orcamento',
    label: 'Pronto p/ Orçamento',
    color: 'border-purple-500',
    badgeBg: 'bg-purple-50 text-purple-700',
  },
  {
    id: 'concluido',
    label: 'Concluído',
    color: 'border-emerald-500',
    badgeBg: 'bg-emerald-50 text-emerald-700',
  },
]

// Catálogo de serviços sugeridos
const SERVICOS_SUGERIDOS = [
  { descricao: 'Mão de Obra: Troca de Óleo e Filtros', valor: 120.0 },
  { descricao: 'Mão de Obra: Alinhamento Computadorizado 3D', valor: 90.0 },
  { descricao: 'Mão de Obra: Balanceamento das 4 Rodas', valor: 70.0 },
  { descricao: 'Mão de Obra: Substituição de Pastilhas e Sangria', valor: 180.0 },
  { descricao: 'Mão de Obra: Diagnóstico Scanner Eletrônico', valor: 150.0 },
  { descricao: 'Mão de Obra: Higienização de Ar-Condicionado', valor: 85.0 },
]

export const Oficina: React.FC = () => {
  const { empresaAtiva } = useAuth()

  const [ordens, setOrdens] = useState<OrdemServico[]>([])
  const [loading, setLoading] = useState(true)

  // O.S. Selecionada para Drawer / Modal de Detalhes
  const [selectedOS, setSelectedOS] = useState<OrdemServico | null>(null)
  const [activeTab, setActiveTab] = useState<'veiculo' | 'servicos' | 'pecas' | 'midias'>('veiculo')

  // Serviços e Peças da O.S. ativa
  const [servicos, setServicos] = useState<ServicoOS[]>([])
  const [pecas, setPecas] = useState<PecaOS[]>([])
  const [midias, setMidias] = useState<MidiaOS[]>([])
  const [loadingSub, setLoadingSub] = useState(false)

  // Novos itens em adição
  const [novoServicoDesc, setNovoServicoDesc] = useState('')
  const [novoServicoValor, setNovoServicoValor] = useState('')
  const [novaPecaDesc, setNovaPecaDesc] = useState('')
  const [novaPecaQtd, setNovaPecaQtd] = useState('1')
  const [novaPecaValor, setNovaPecaValor] = useState('')

  // Drag & drop state
  const [draggedOSId, setDraggedOSId] = useState<string | null>(null)

  // Envio WhatsApp
  const [enviandoWhats, setEnviandoWhats] = useState(false)

  const carregarOrdens = async () => {
    if (!empresaAtiva) return
    try {
      const records = await pb.collection('ordens_servico').getFullList<OrdemServico>({
        filter: `empresa_id = "${empresaAtiva.id}"`,
        sort: '-updated',
        expand: 'veiculo_id,cliente_id',
      })
      setOrdens(records)

      // Atualiza selectedOS se estiver aberto
      if (selectedOS) {
        const atual = records.find((r) => r.id === selectedOS.id)
        if (atual) setSelectedOS(atual)
      }
    } catch (err) {
      console.warn('Erro ao carregar O.S. da oficina:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarOrdens()
  }, [empresaAtiva])

  // Realtime
  useRealtime<OrdemServico>('ordens_servico', () => {
    carregarOrdens()
  })

  // Carregar Peças, Serviços e Mídias ao selecionar O.S.
  useEffect(() => {
    if (!selectedOS) return

    const carregarDetalhes = async () => {
      setLoadingSub(true)
      try {
        const [sv, pc, md] = await Promise.all([
          pb.collection('servicos_os').getFullList<ServicoOS>({
            filter: `ordem_id = "${selectedOS.id}"`,
            sort: 'created',
          }),
          pb.collection('pecas_os').getFullList<PecaOS>({
            filter: `ordem_id = "${selectedOS.id}"`,
            sort: 'created',
          }),
          pb.collection('midias').getFullList<MidiaOS>({
            filter: `ordem_id = "${selectedOS.id}"`,
            sort: 'created',
          }),
        ])
        setServicos(sv)
        setPecas(pc)
        setMidias(md)
      } catch (err) {
        console.warn('Erro ao carregar itens da O.S.:', err)
      } finally {
        setLoadingSub(false)
      }
    }

    carregarDetalhes()
  }, [selectedOS?.id])

  // Atualizar Status via Kanban (Drag & Drop ou botão)
  const handleUpdateStatus = async (ordemId: string, novoStatus: OSStatus) => {
    // Atualização otimista local
    setOrdens((prev) => prev.map((o) => (o.id === ordemId ? { ...o, status: novoStatus } : o)))

    if (!offlineSync.isOnline()) {
      offlineSync.enqueue('update_os_status', { ordemId, status: novoStatus })
      toast.info('Status atualizado offline. Será sincronizado assim que reconectar.')
      return
    }

    try {
      await pb.collection('ordens_servico').update(ordemId, {
        status: novoStatus,
      })
      toast.success(`O.S. movida para "${novoStatus.replace('_', ' ')}"!`)
    } catch (err) {
      toast.error('Erro ao salvar novo status da O.S.')
      carregarOrdens()
    }
  }

  // Recalcular valor total da O.S.
  const recalcularTotal = async (
    ordemId: string,
    novosServicos: ServicoOS[],
    novasPecas: PecaOS[],
  ) => {
    const totalServicos = novosServicos.reduce(
      (acc, s) => acc + (s.valor || 0) * (s.quantidade || 1),
      0,
    )
    const totalPecas = novasPecas.reduce(
      (acc, p) => acc + (p.valor_unitario || 0) * (p.quantidade || 1),
      0,
    )
    const totalGeral = totalServicos + totalPecas

    try {
      await pb.collection('ordens_servico').update(ordemId, {
        valor_total: totalGeral,
      })
      setOrdens((prev) =>
        prev.map((o) => (o.id === ordemId ? { ...o, valor_total: totalGeral } : o)),
      )
      if (selectedOS && selectedOS.id === ordemId) {
        setSelectedOS((prev) => (prev ? { ...prev, valor_total: totalGeral } : null))
      }
    } catch {
      /* intentionally ignored */
    }
  }

  // Adicionar Serviço
  const handleAddServico = async (desc?: string, val?: number) => {
    if (!selectedOS || !empresaAtiva) return
    const descricao = desc || novoServicoDesc.trim()
    const valor = val !== undefined ? val : parseFloat(novoServicoValor.replace(',', '.'))

    if (!descricao || isNaN(valor)) {
      toast.error('Informe a descrição e o valor do serviço.')
      return
    }

    try {
      const rec = await pb.collection('servicos_os').create<ServicoOS>({
        ordem_id: selectedOS.id,
        descricao,
        valor,
        quantidade: 1,
        empresa_id: empresaAtiva.id,
      })
      const atualizados = [...servicos, rec]
      setServicos(atualizados)
      setNovoServicoDesc('')
      setNovoServicoValor('')
      await recalcularTotal(selectedOS.id, atualizados, pecas)
      toast.success('Serviço adicionado com sucesso!')
    } catch (err) {
      toast.error('Erro ao adicionar serviço.')
    }
  }

  const handleRemoverServico = async (servicoId: string) => {
    if (!selectedOS) return
    try {
      await pb.collection('servicos_os').delete(servicoId)
      const atualizados = servicos.filter((s) => s.id !== servicoId)
      setServicos(atualizados)
      await recalcularTotal(selectedOS.id, atualizados, pecas)
      toast.success('Serviço removido.')
    } catch (_) {
      toast.error('Erro ao remover serviço.')
    }
  }

  // Adicionar Peça
  const handleAddPeca = async () => {
    if (!selectedOS || !empresaAtiva) return
    const descricao = novaPecaDesc.trim()
    const quantidade = parseInt(novaPecaQtd, 10) || 1
    const valor_unitario = parseFloat(novaPecaValor.replace(',', '.'))

    if (!descricao || isNaN(valor_unitario)) {
      toast.error('Informe a descrição e o valor unitário da peça.')
      return
    }

    try {
      const rec = await pb.collection('pecas_os').create<PecaOS>({
        ordem_id: selectedOS.id,
        descricao,
        quantidade,
        valor_unitario,
        empresa_id: empresaAtiva.id,
      })
      const atualizadas = [...pecas, rec]
      setPecas(atualizadas)
      setNovaPecaDesc('')
      setNovaPecaValor('')
      setNovaPecaQtd('1')
      await recalcularTotal(selectedOS.id, servicos, atualizadas)
      toast.success('Peça adicionada com sucesso!')
    } catch (err) {
      toast.error('Erro ao adicionar peça.')
    }
  }

  const handleRemoverPeca = async (pecaId: string) => {
    if (!selectedOS) return
    try {
      await pb.collection('pecas_os').delete(pecaId)
      const atualizadas = pecas.filter((p) => p.id !== pecaId)
      setPecas(atualizadas)
      await recalcularTotal(selectedOS.id, servicos, atualizadas)
      toast.success('Peça removida.')
    } catch (_) {
      toast.error('Erro ao remover peça.')
    }
  }

  // Adicionar Foto ou Vídeo na O.S. (preview com legenda)
  const handleAddMidia = async (tipo: 'foto' | 'video') => {
    if (!selectedOS || !empresaAtiva) return
    const legenda = prompt(
      tipo === 'foto' ? 'Legenda da Foto (ex: Desgaste disco dianteiro):' : 'Legenda do Vídeo:',
    )
    if (legenda === null) return

    // Simula upload de arquivo com URL padronizada de CDN Curling
    const seed = Math.floor(Math.random() * 90) + 10
    const url = `https://img.usecurling.com/p/800/600?q=engine+repair&seed=${seed}`

    try {
      // Cria registro com arquivo simulado via fetch blob
      const blob = await fetch(url).then((r) => r.blob())
      const file = new File([blob], `midia_${Date.now()}.jpg`, { type: 'image/jpeg' })

      const formData = new FormData()
      formData.append('ordem_id', selectedOS.id)
      formData.append('tipo', tipo)
      formData.append('legenda', legenda || '')
      formData.append('file', file)
      formData.append('empresa_id', empresaAtiva.id)

      const novaMidia = await pb.collection('midias').create<MidiaOS>(formData)
      setMidias((prev) => [...prev, novaMidia])
      toast.success('Mídia anexada à O.S.!')
    } catch (err) {
      console.error(err)
      toast.error('Erro ao anexar mídia.')
    }
  }

  // Enviar Orçamento via WhatsApp (Meta API ou fallback wa.me)
  const handleEnviarOrcamento = async (ordem: OrdemServico) => {
    setEnviandoWhats(true)
    try {
      const backendUrl = import.meta.env.VITE_POCKETBASE_URL || ''
      const res = await fetch(`${backendUrl}/backend/v1/whatsapp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ordemId: ordem.id }),
      })

      const data = await res.json()

      if (res.ok) {
        if (data.metaEnviado) {
          toast.success('Orçamento enviado automaticamente pelo WhatsApp oficial Meta Cloud!')
        } else if (data.waMeLink) {
          // Fallback wa.me
          toast.success('Link do WhatsApp gerado! Abrindo conversa...')
          window.open(data.waMeLink, '_blank')
        }
        await carregarOrdens()
      } else {
        toast.error(data.error || 'Erro ao enviar orçamento via WhatsApp.')
      }
    } catch (err) {
      toast.error('Falha na comunicação com o servidor WhatsApp.')
    } finally {
      setEnviandoWhats(false)
    }
  }

  return (
    <div className="space-y-6 animate-fade-in pb-16">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B2430] tracking-tight flex items-center gap-2">
            <Wrench className="w-7 h-7 text-[#FA1630]" />
            Oficina Digital
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Fila de veículos, catálogo de peças, mão de obra e disparo de orçamentos.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <span>Arraste os cards entre as colunas para atualizar em tempo real</span>
        </div>
      </div>

      {/* Kanban Board (4 Colunas) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {KANBAN_COLUMNS.map((col) => {
          // Filtra ordens pertencentes a essa coluna
          const colOrdens = ordens.filter((o) => {
            if (col.id === 'em_andamento') {
              return o.status === 'em_andamento' || o.status === 'rascunho'
            }
            return o.status === col.id
          })

          return (
            <div
              key={col.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                if (draggedOSId) {
                  handleUpdateStatus(draggedOSId, col.id)
                  setDraggedOSId(null)
                }
              }}
              className="bg-slate-100/80 rounded-2xl p-3 border border-slate-200/80 flex flex-col min-h-[500px]"
            >
              {/* Coluna Header */}
              <div className="flex items-center justify-between pb-3 px-1 border-b border-slate-200 mb-3">
                <div className="flex items-center gap-2">
                  <div className={`w-3 h-3 rounded-full border-2 ${col.color}`} />
                  <span className="font-bold text-sm text-slate-900">{col.label}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-white border border-slate-200 text-slate-700">
                  {colOrdens.length}
                </span>
              </div>

              {/* Cards List */}
              <div className="flex-1 space-y-3 overflow-y-auto max-h-[calc(100vh-280px)] pr-1">
                {colOrdens.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-400 font-medium border-2 border-dashed border-slate-200 rounded-xl">
                    Nenhum veículo nesta etapa
                  </div>
                ) : (
                  colOrdens.map((os) => {
                    const veiculo = os.expand?.veiculo_id
                    const cliente = os.expand?.cliente_id
                    const avarias = (os.itens_checklist || []).filter((i) => i.status === 'avaria')

                    return (
                      <div
                        key={os.id}
                        draggable
                        onDragStart={() => setDraggedOSId(os.id)}
                        onClick={() => setSelectedOS(os)}
                        className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm hover:shadow-md hover:scale-[1.01] transition-all cursor-pointer group active:cursor-grabbing"
                      >
                        <div className="flex items-start justify-between">
                          <span className="font-mono text-xs font-bold text-[#FA1630]">
                            {veiculo ? veiculo.placa : 'O.S. #' + os.id.slice(0, 6)}
                          </span>
                          <span className="text-[10px] font-bold text-slate-400">
                            #{os.id.slice(0, 4)}
                          </span>
                        </div>

                        <div className="mt-1">
                          <h4 className="font-bold text-slate-900 text-sm group-hover:text-[#FA1630] transition-colors">
                            {veiculo ? `${veiculo.marca} ${veiculo.modelo}` : 'Veículo'}
                          </h4>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {cliente?.nome || 'Cliente'}
                          </p>
                        </div>

                        {/* Badges de Avarias & Checklist */}
                        <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
                          {avarias.length > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                              <AlertTriangle className="w-3 h-3 text-amber-600" />
                              {avarias.length} avaria(s)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700">
                              <CheckCircle2 className="w-3 h-3" />
                              Checklist OK
                            </span>
                          )}

                          {os.valor_total > 0 && (
                            <span className="text-[11px] font-extrabold text-slate-900 ml-auto">
                              {formatCurrency(os.valor_total)}
                            </span>
                          )}
                        </div>

                        {/* Botão rápido: Enviar Orçamento se estiver pronto */}
                        {col.id === 'pronto_para_orcamento' && (
                          <Button
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleEnviarOrcamento(os)
                            }}
                            disabled={enviandoWhats}
                            className="w-full mt-3 h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow-sm"
                          >
                            <MessageCircle className="w-3.5 h-3.5 mr-1" />
                            Enviar WhatsApp
                          </Button>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Modal / Drawer de Detalhes da O.S. Selecionada */}
      <Dialog open={!!selectedOS} onOpenChange={(open) => !open && setSelectedOS(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-0 rounded-2xl bg-white">
          {selectedOS && (
            <div className="flex flex-col">
              {/* Modal Top Header */}
              <div className="p-5 border-b border-slate-200 bg-slate-50/70 flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#FA1630]">
                      {selectedOS.expand?.veiculo_id?.placa || 'PLACA'}
                    </span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-[#1B2430] text-white">
                      O.S. #{selectedOS.id.slice(0, 8).toUpperCase()}
                    </span>
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 mt-1">
                    {selectedOS.expand?.veiculo_id
                      ? `${selectedOS.expand.veiculo_id.marca} ${selectedOS.expand.veiculo_id.modelo}`
                      : 'Detalhes da O.S.'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Proprietário: {selectedOS.expand?.cliente_id?.nome} •{' '}
                    {selectedOS.expand?.cliente_id?.telefone}
                  </p>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-500 font-semibold uppercase">Total Atual</div>
                  <div className="text-2xl font-extrabold text-[#FA1630]">
                    {formatCurrency(selectedOS.valor_total || 0)}
                  </div>
                </div>
              </div>

              {/* Status Switcher rápido */}
              <div className="p-3 bg-white border-b border-slate-100 flex items-center justify-between gap-2 overflow-x-auto">
                <span className="text-xs font-bold text-slate-500 shrink-0">Status:</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {KANBAN_COLUMNS.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => handleUpdateStatus(selectedOS.id, c.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                        selectedOS.status === c.id
                          ? 'bg-[#1B2430] text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Abas: Veículo / Mão de Obra / Peças / Fotos & Vídeos */}
              <div className="flex border-b border-slate-200 px-5 bg-white">
                {[
                  { id: 'veiculo', label: 'Veículo & Avarias' },
                  { id: 'servicos', label: `Mão de Obra (${servicos.length})` },
                  { id: 'pecas', label: `Peças (${pecas.length})` },
                  { id: 'midias', label: `Fotos/Vídeos (${midias.length})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id as any)}
                    className={`py-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-all ${
                      activeTab === t.id
                        ? 'border-[#FA1630] text-[#FA1630]'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Conteúdo das Abas */}
              <div className="p-5 space-y-4">
                {/* ABA 1: Veículo & Avarias */}
                {activeTab === 'veiculo' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs">
                      <div>
                        <span className="text-slate-400 block font-semibold">Ano</span>
                        <span className="font-bold text-slate-800">
                          {selectedOS.expand?.veiculo_id?.ano || '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-semibold">Cor</span>
                        <span className="font-bold text-slate-800">
                          {selectedOS.expand?.veiculo_id?.cor || '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-semibold">Quilometragem</span>
                        <span className="font-bold text-slate-800">
                          {selectedOS.expand?.veiculo_id?.quilometragem
                            ? `${selectedOS.expand.veiculo_id.quilometragem} km`
                            : '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-semibold">Entrada</span>
                        <span className="font-bold text-slate-800">
                          {new Date(
                            selectedOS.data_entrada || selectedOS.created,
                          ).toLocaleDateString('pt-BR')}
                        </span>
                      </div>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-slate-900 mb-2">
                        Checklist de Inspeção e Registro de Avarias
                      </h4>
                      <div className="space-y-2">
                        {(selectedOS.itens_checklist || []).map((item, idx) => (
                          <div
                            key={idx}
                            className={`p-3 rounded-xl border text-xs ${
                              item.status === 'avaria'
                                ? 'border-amber-300 bg-amber-50/50'
                                : 'border-slate-200 bg-white'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-800">
                                [{item.categoria}] {item.item}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                                  item.status === 'avaria'
                                    ? 'bg-amber-200 text-amber-900'
                                    : item.status === 'ok'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {item.status === 'avaria' ? 'Avaria Detectada' : item.status}
                              </span>
                            </div>

                            {item.descricao && (
                              <p className="mt-1.5 text-amber-900 font-medium">
                                Observação: {item.descricao}
                              </p>
                            )}

                            {item.fotos && item.fotos.length > 0 && (
                              <div className="flex items-center gap-2 mt-2">
                                {item.fotos.map((f, fi) => (
                                  <img
                                    key={fi}
                                    src={f}
                                    alt="Foto Avaria"
                                    className="w-16 h-12 object-cover rounded border border-amber-300"
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* ABA 2: Mão de Obra (Serviços) */}
                {activeTab === 'servicos' && (
                  <div className="space-y-4">
                    {/* Catálogo Rápido */}
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-2">
                        Catálogo de Serviços Frequentes (Clique p/ Adicionar)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {SERVICOS_SUGERIDOS.map((sug) => (
                          <button
                            key={sug.descricao}
                            type="button"
                            onClick={() => handleAddServico(sug.descricao, sug.valor)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#FA1630] text-xs font-medium text-slate-700 hover:text-[#FA1630] transition-colors flex items-center gap-1 shadow-sm"
                          >
                            <Plus className="w-3 h-3" />
                            <span>{sug.descricao}</span>
                            <span className="font-bold text-slate-900">
                              ({formatCurrency(sug.valor)})
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Formulário Novo Serviço */}
                    <div className="flex flex-col sm:flex-row items-end gap-2 pt-1">
                      <div className="flex-1 space-y-1 w-full">
                        <Label className="text-xs font-semibold text-slate-700">
                          Descrição do Serviço
                        </Label>
                        <Input
                          placeholder="Ex: Retífica de cabeçote, revisão elétrica"
                          value={novoServicoDesc}
                          onChange={(e) => setNovoServicoDesc(e.target.value)}
                          className="h-9 text-xs border-slate-300"
                        />
                      </div>
                      <div className="w-full sm:w-36 space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">Valor (R$)</Label>
                        <Input
                          placeholder="0,00"
                          value={novoServicoValor}
                          onChange={(e) => setNovoServicoValor(e.target.value)}
                          className="h-9 text-xs border-slate-300"
                        />
                      </div>
                      <Button
                        onClick={() => handleAddServico()}
                        className="h-9 bg-[#1B2430] hover:bg-slate-800 text-white text-xs font-bold w-full sm:w-auto"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        Adicionar Linha
                      </Button>
                    </div>

                    {/* Tabela de Serviços */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                          <tr>
                            <th className="py-2.5 px-3">Descrição da Mão de Obra</th>
                            <th className="py-2.5 px-3 text-right">Valor</th>
                            <th className="py-2.5 px-3 text-right">Ação</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {servicos.length === 0 ? (
                            <tr>
                              <td colSpan={3} className="py-6 text-center text-slate-400">
                                Nenhum serviço lançado ainda. Adicione serviços acima.
                              </td>
                            </tr>
                          ) : (
                            servicos.map((s) => (
                              <tr key={s.id} className="hover:bg-slate-50/50">
                                <td className="py-2.5 px-3 font-semibold text-slate-800">
                                  {s.descricao}
                                </td>
                                <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                                  {formatCurrency(s.valor)}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <button
                                    onClick={() => handleRemoverServico(s.id)}
                                    className="text-red-500 hover:text-red-700 p-1"
                                    title="Remover"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ABA 3: Peças */}
                {activeTab === 'pecas' && (
                  <div className="space-y-4">
                    {/* Formulário Nova Peça */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                      <div className="sm:col-span-6 space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">
                          Descrição da Peça
                        </Label>
                        <Input
                          placeholder="Ex: Pastilha de Freio Cerâmica, Óleo 5W30"
                          value={novaPecaDesc}
                          onChange={(e) => setNovaPecaDesc(e.target.value)}
                          className="h-9 text-xs border-slate-300"
                        />
                      </div>
                      <div className="sm:col-span-2 space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">Qtd</Label>
                        <Input
                          type="number"
                          min="1"
                          value={novaPecaQtd}
                          onChange={(e) => setNovaPecaQtd(e.target.value)}
                          className="h-9 text-xs border-slate-300"
                        />
                      </div>
                      <div className="sm:col-span-2 space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">
                          Valor Unit. (R$)
                        </Label>
                        <Input
                          placeholder="0,00"
                          value={novaPecaValor}
                          onChange={(e) => setNovaPecaValor(e.target.value)}
                          className="h-9 text-xs border-slate-300"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Button
                          onClick={handleAddPeca}
                          className="w-full h-9 bg-[#1B2430] hover:bg-slate-800 text-white text-xs font-bold"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" />
                          Adicionar
                        </Button>
                      </div>
                    </div>

                    {/* Tabela de Peças */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                          <tr>
                            <th className="py-2.5 px-3">Peça / Componente</th>
                            <th className="py-2.5 px-3 text-center">Qtd</th>
                            <th className="py-2.5 px-3 text-right">Valor Unit.</th>
                            <th className="py-2.5 px-3 text-right">Subtotal</th>
                            <th className="py-2.5 px-3 text-right">Ação</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pecas.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="py-6 text-center text-slate-400">
                                Nenhuma peça adicionada a esta O.S.
                              </td>
                            </tr>
                          ) : (
                            pecas.map((p) => {
                              const sub = (p.quantidade || 1) * (p.valor_unitario || 0)
                              return (
                                <tr key={p.id} className="hover:bg-slate-50/50">
                                  <td className="py-2.5 px-3 font-semibold text-slate-800">
                                    {p.descricao}
                                  </td>
                                  <td className="py-2.5 px-3 text-center text-slate-600">
                                    {p.quantidade}
                                  </td>
                                  <td className="py-2.5 px-3 text-right text-slate-700">
                                    {formatCurrency(p.valor_unitario)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                                    {formatCurrency(sub)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right">
                                    <button
                                      onClick={() => handleRemoverPeca(p.id)}
                                      className="text-red-500 hover:text-red-700 p-1"
                                      title="Remover"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              )
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ABA 4: Fotos / Vídeos */}
                {activeTab === 'midias' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-600 uppercase">
                        Evidências Técnicas & Registro Visual
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleAddMidia('foto')}
                          className="h-8 text-xs border-slate-300 font-semibold"
                        >
                          <Camera className="w-3.5 h-3.5 mr-1" />
                          Adicionar Foto
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleAddMidia('video')}
                          className="h-8 text-xs border-slate-300 font-semibold"
                        >
                          + Adicionar Vídeo
                        </Button>
                      </div>
                    </div>

                    {midias.length === 0 ? (
                      <div className="p-8 text-center border-2 border-dashed border-slate-200 rounded-xl text-xs text-slate-400">
                        Nenhuma foto ou vídeo anexado. Use os botões acima para registrar o estado
                        do motor, peças desmontadas ou evidências.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {midias.map((m) => {
                          const fileUrl = pb.files.getURL(m, m.file)
                          return (
                            <div
                              key={m.id}
                              className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50 flex flex-col"
                            >
                              <div className="aspect-video bg-black/5 relative overflow-hidden">
                                {m.tipo === 'video' ? (
                                  <video
                                    src={fileUrl}
                                    controls
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <img
                                    src={fileUrl}
                                    alt={m.legenda || 'Mídia'}
                                    className="w-full h-full object-cover"
                                  />
                                )}
                              </div>
                              <div className="p-2 text-xs">
                                <span className="font-semibold text-slate-800 block truncate">
                                  {m.legenda ||
                                    (m.tipo === 'foto' ? 'Foto da O.S.' : 'Vídeo técnico')}
                                </span>
                                <span className="text-[10px] text-slate-400 uppercase">
                                  {m.tipo}
                                </span>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer Modal: Enviar Orçamento WhatsApp */}
              <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="text-xs text-slate-500">
                  Ao clicar em Enviar Orçamento, o cliente recebe no WhatsApp o link seguro para
                  aprovação imediata.
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Button
                    onClick={() => handleEnviarOrcamento(selectedOS)}
                    disabled={enviandoWhats}
                    className="w-full sm:w-auto bg-[#FA1630] hover:bg-[#D5122A] text-white font-bold text-xs h-10 px-5 rounded-xl shadow-md shadow-red-500/20 active:scale-[0.98] transition-all"
                  >
                    <MessageCircle className="w-4 h-4 mr-1.5" />
                    {enviandoWhats ? 'Enviando...' : 'Enviar Orçamento via WhatsApp'}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Oficina
