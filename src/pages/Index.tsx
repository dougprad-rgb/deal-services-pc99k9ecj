import React, { useEffect, useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useTotaisDealernet } from '@/hooks/use-totais-dealernet'
import { useRealtime } from '@/hooks/use-realtime'
import type { OrdemServico, Veiculo, Cliente } from '@/types'
import { formatCurrency, formatDate, getStatusBadgeInfo } from '@/lib/formatters'
import {
  Car,
  Clock,
  CheckCircle2,
  TrendingUp,
  ArrowRight,
  ClipboardList,
  Wrench,
  AlertTriangle,
  ChevronRight,
  Plus,
} from 'lucide-react'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'

export const Index: React.FC = () => {
  const navigate = useNavigate()
  const { empresaAtiva } = useAuth()
  // O.S. aberta no Dealernet: o valor está lá (aqui a O.S. do checklist fica em R$ 0,00).
  const { valorDe } = useTotaisDealernet(empresaAtiva?.id)

  const [ordens, setOrdens] = useState<OrdemServico[]>([])
  const [loading, setLoading] = useState<boolean>(true)

  const carregarDados = async () => {
    if (!empresaAtiva) return
    try {
      const records = await pb.collection('ordens_servico').getFullList<OrdemServico>({
        filter: `empresa_id = "${empresaAtiva.id}"`,
        sort: '-created',
        expand: 'veiculo_id,cliente_id',
      })
      setOrdens(records)
    } catch (err) {
      console.warn('Erro ao carregar ordens de serviço:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [empresaAtiva])

  // PocketBase Realtime updates
  useRealtime<OrdemServico>('ordens_servico', () => {
    carregarDados()
  })

  // Métricas calculadas
  const metricas = useMemo(() => {
    const naOficina = ordens.filter(
      (o) =>
        o.status === 'em_andamento' ||
        o.status === 'aguardando_pecas' ||
        o.status === 'pronto_para_orcamento',
    ).length

    const orcamentosAguardando = ordens.filter((o) => o.status === 'aguardando_aprovacao').length

    const hoje = new Date().toISOString().slice(0, 10)
    const aprovadosHoje = ordens.filter(
      (o) => o.status === 'aprovado' && o.updated?.slice(0, 10) === hoje,
    ).length

    // Faturamento estimado: soma das ordens aprovadas + concluídas (ou aguardando em pipeline)
    const faturamentoEstimado = ordens
      .filter((o) => o.status === 'aprovado' || o.status === 'concluido')
      .reduce((acc, curr) => acc + (curr.valor_total || 0), 0)

    return {
      naOficina,
      orcamentosAguardando,
      aprovadosHoje,
      faturamentoEstimado,
    }
  }, [ordens])

  // Chegadas recentes (últimas 6 O.S.)
  const chegadasRecentes = useMemo(() => {
    return ordens.slice(0, 6)
  }, [ordens])

  // Orçamentos aguardando aprovação
  const orcamentosPendentes = useMemo(() => {
    return ordens.filter((o) => o.status === 'aguardando_aprovacao').slice(0, 5)
  }, [ordens])

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Top Banner / Welcome */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            Painel
          </h1>
          <p className="text-base text-muted-foreground mt-1">
            O resumo da loja agora: quantos carros estão na oficina e quais orçamentos esperam resposta.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            onClick={() => navigate('/recepcao')}
            className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold shadow-md shadow-primary/20 active:scale-[0.98] transition-all rounded-xl"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Nova Recepção
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate('/oficina')}
            className="border-border text-muted-foreground hover:bg-muted font-semibold rounded-xl"
          >
            <Wrench className="w-4 h-4 mr-1.5 text-muted-foreground" />
            Abrir a Oficina
          </Button>
        </div>
      </div>

      {/* 4 Métricas: no celular 2 colunas compactas (antes cada uma ocupava a tela) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        {/* Card 1: Veículos na Oficina */}
        <Card className="rounded-2xl border-border shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between p-3 pb-1 sm:p-6 sm:pb-2">
            <span className="text-[11px] sm:text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Veículos na Oficina
            </span>
            <div className="hidden sm:flex w-9 h-9 rounded-xl bg-primary/10 text-primary items-center justify-center shrink-0">
              <Car className="w-5 h-5" />
            </div>
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            <div className="text-2xl sm:text-3xl font-extrabold text-foreground">
              {metricas.naOficina}
            </div>
            <p className="hidden sm:flex text-xs text-muted-foreground mt-1 items-center gap-1">
              <span>Em diagnóstico ou serviço</span>
            </p>
          </CardContent>
        </Card>

        {/* Card 2: Orçamentos Aguardando */}
        <Card className="rounded-2xl border-border shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between p-3 pb-1 sm:p-6 sm:pb-2">
            <span className="text-[11px] sm:text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Orçamentos Aguardando
            </span>
            <div className="hidden sm:flex w-9 h-9 rounded-xl bg-amber-50 text-amber-600 items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            <div className="text-2xl sm:text-3xl font-extrabold text-amber-600">
              {metricas.orcamentosAguardando}
            </div>
            <p className="hidden sm:block text-xs text-muted-foreground mt-1">
              Enviados via WhatsApp p/ cliente
            </p>
          </CardContent>
        </Card>

        {/* Card 3: Aprovados Hoje */}
        <Card className="rounded-2xl border-border shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between p-3 pb-1 sm:p-6 sm:pb-2">
            <span className="text-[11px] sm:text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Aprovados Hoje
            </span>
            <div className="hidden sm:flex w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            <div className="text-2xl sm:text-3xl font-extrabold text-emerald-600">
              {metricas.aprovadosHoje}
            </div>
            <p className="hidden sm:block text-xs text-muted-foreground mt-1">
              Confirmações imediatas do dia
            </p>
          </CardContent>
        </Card>

        {/* Card 4: Faturamento Estimado */}
        <Card className="rounded-2xl border-border shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between p-3 pb-1 sm:p-6 sm:pb-2">
            <span className="text-[11px] sm:text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Faturamento Aprovado
            </span>
            <div className="hidden sm:flex w-9 h-9 rounded-xl bg-primary/10 text-primary items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            <div className="text-lg sm:text-2xl font-extrabold text-foreground">
              {formatCurrency(metricas.faturamentoEstimado)}
            </div>
            <p className="hidden sm:block text-xs text-muted-foreground mt-1">
              Serviços e peças autorizados
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Grid: Chegadas Recentes & Orçamentos Aguardando */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Chegadas recentes (coluna 2x) */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-primary" />
              Chegadas Recentes
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/oficina')}
              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              Ver Oficina <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>

          <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Carregando chegadas...
              </div>
            ) : chegadasRecentes.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Nenhum veículo recepcionado ainda. Clique em "Nova Recepção" para começar.
              </div>
            ) : (
              <>
                {/* Celular: cartões (a tabela ficava espremida). */}
                <ul className="sm:hidden divide-y divide-border">
                  {chegadasRecentes.map((os) => {
                    const badge = getStatusBadgeInfo(os.status)
                    const veiculo = os.expand?.veiculo_id
                    const cliente = os.expand?.cliente_id
                    return (
                      <li key={os.id}>
                        <button
                          type="button"
                          onClick={() => navigate('/oficina')}
                          className="w-full text-left p-4 flex items-start justify-between gap-3 hover:bg-muted"
                        >
                          <span className="min-w-0">
                            <span className="block font-mono text-sm font-bold text-primary">
                              {veiculo ? veiculo.placa : 'Sem placa'}
                            </span>
                            <span className="block font-bold text-foreground">
                              {veiculo ? `${veiculo.marca} ${veiculo.modelo}` : 'Veículo'}
                            </span>
                            <span className="block text-sm text-muted-foreground">
                              {cliente ? cliente.nome : 'Cliente'}
                            </span>
                          </span>
                          <span className="text-right shrink-0">
                            <span className="block font-extrabold text-foreground">
                              {valorDe(os)}
                            </span>
                            <span
                              className={`inline-block mt-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${badge.color}`}
                            >
                              {badge.label}
                            </span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/50 border-b border-border text-muted-foreground text-xs font-bold uppercase">
                      <tr>
                        <th className="py-3 px-4">Veículo / Placa</th>
                        <th className="py-3 px-4 hidden sm:table-cell">Cliente</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 hidden sm:table-cell">Total</th>
                        <th className="py-3 px-4 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {chegadasRecentes.map((os) => {
                        const badge = getStatusBadgeInfo(os.status)
                        const veiculo = os.expand?.veiculo_id
                        const cliente = os.expand?.cliente_id

                        return (
                          <tr key={os.id} className="hover:bg-muted/60 transition-colors">
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-foreground">
                                {veiculo ? `${veiculo.marca} ${veiculo.modelo}` : 'Veículo'}
                              </div>
                              <div className="text-xs font-mono font-semibold text-primary">
                                {veiculo ? veiculo.placa : '-'}
                              </div>
                              {/* Celular: cliente e total aqui; as colunas ficam ocultas e o botão
                                Abrir continua visível sem rolar a tabela. */}
                              <div className="sm:hidden text-xs text-muted-foreground mt-0.5">
                                {cliente ? cliente.nome : 'Cliente'} · {valorDe(os)}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 hidden sm:table-cell">
                              <div className="font-medium text-foreground">
                                {cliente ? cliente.nome : 'Cliente'}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {cliente ? cliente.telefone : '-'}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold border ${badge.color}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 font-bold text-foreground hidden sm:table-cell">
                              {valorDe(os)}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => navigate('/oficina')}
                                className="h-8 rounded-lg text-xs font-semibold border-border"
                              >
                                Abrir
                              </Button>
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
        </div>

        {/* Orçamentos aguardando aprovação (coluna 1x) */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Clock className="w-5 h-5 text-amber-500" />
              Aguardando Aprovação
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/orcamentos')}
              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              Todos <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
            </Button>
          </div>

          <div className="space-y-3">
            {orcamentosPendentes.length === 0 ? (
              <div className="bg-card p-6 rounded-2xl border border-border text-center text-sm text-muted-foreground">
                Nenhum orçamento aguardando aprovação no momento.
              </div>
            ) : (
              orcamentosPendentes.map((os) => {
                const veiculo = os.expand?.veiculo_id
                const cliente = os.expand?.cliente_id

                return (
                  <div
                    key={os.id}
                    className="bg-card p-4 rounded-2xl border border-border shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-xs font-mono font-bold text-primary">
                          {veiculo ? veiculo.placa : 'O.S. #' + os.id.slice(0, 6)}
                        </span>
                        <div className="font-bold text-foreground text-sm">
                          {veiculo ? `${veiculo.marca} ${veiculo.modelo}` : 'Veículo'}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          {cliente?.nome || 'Cliente'} • {cliente?.telefone || ''}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-base font-extrabold text-foreground">{valorDe(os)}</div>
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 uppercase mt-1">
                          {os.status_envio_whatsapp === 'enviado'
                            ? 'WhatsApp Enviado'
                            : 'Aguardando'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-border">
                      <span className="text-[11px] text-muted-foreground">
                        {formatDate(os.created)}
                      </span>
                      <Button
                        size="sm"
                        onClick={() => navigate('/orcamentos')}
                        className="h-8 bg-secondary hover:bg-secondary/90 text-secondary-foreground font-semibold text-xs rounded-lg"
                      >
                        Ver Orçamento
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

export default Index
