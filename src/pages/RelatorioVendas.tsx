import React, { useState, useEffect, useMemo } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import type { OrdemServico, ServicoOS, PecaOS } from '@/types'
import { formatCurrency, MOTIVOS_PERDA_LABELS, toPocketBaseFilterDate } from '@/lib/formatters'
import {
  TrendingDown,
  TrendingUp,
  Percent,
  DollarSign,
  BarChart3,
  Users,
  PackageX,
} from 'lucide-react'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'

type Periodo = 'mes' | '30dias' | 'tudo'

function inicioDoPeriodo(periodo: Periodo): Date | null {
  const agora = new Date()
  if (periodo === 'mes') return new Date(agora.getFullYear(), agora.getMonth(), 1)
  if (periodo === '30dias') return new Date(agora.getTime() - 30 * 24 * 60 * 60 * 1000)
  return null
}

const chartConfig: ChartConfig = {
  total: { label: 'Vendas Perdidas', color: '#2563EB' },
}

export const RelatorioVendas: React.FC = () => {
  const { empresaAtiva } = useAuth()
  const [periodo, setPeriodo] = useState<Periodo>('mes')
  const [loading, setLoading] = useState(true)
  const [ordens, setOrdens] = useState<OrdemServico[]>([])
  const [itensRecusados, setItensRecusados] = useState<Array<ServicoOS | PecaOS>>([])

  useEffect(() => {
    const carregar = async () => {
      if (!empresaAtiva) return
      setLoading(true)
      try {
        const inicio = inicioDoPeriodo(periodo)
        const filtroData = inicio ? ` && updated >= "${toPocketBaseFilterDate(inicio)}"` : ''

        const ordensData = await pb.collection('ordens_servico').getFullList<OrdemServico>({
          filter: `empresa_id = "${empresaAtiva.id}" && (status = "aprovado" || status = "recusado" || status = "parcialmente_aprovado" || status = "concluido")${filtroData}`,
        })
        setOrdens(ordensData)

        const [servicosRecusados, pecasRecusadas] = await Promise.all([
          pb.collection('servicos_os').getFullList<ServicoOS>({
            filter: `empresa_id = "${empresaAtiva.id}" && status = "recusado"${filtroData}`,
          }),
          pb.collection('pecas_os').getFullList<PecaOS>({
            filter: `empresa_id = "${empresaAtiva.id}" && status = "recusado"${filtroData}`,
          }),
        ])
        setItensRecusados([...servicosRecusados, ...pecasRecusadas])
      } catch (err) {
        console.error('Erro ao carregar relatório de vendas:', err)
      } finally {
        setLoading(false)
      }
    }
    carregar()
  }, [empresaAtiva, periodo])

  const metricas = useMemo(() => {
    const aprovadas = ordens.filter((o) => o.status === 'aprovado' || o.status === 'concluido')
    const recusadas = ordens.filter((o) => o.status === 'recusado')
    const parciais = ordens.filter((o) => o.status === 'parcialmente_aprovado')
    const perdidas = [...recusadas, ...parciais]

    const valorAprovadoDe = (o: OrdemServico) =>
      typeof o.valor_aprovado === 'number' && o.valor_aprovado > 0 ? o.valor_aprovado : o.valor_total

    const ticketMedioAprovado =
      aprovadas.length > 0
        ? aprovadas.reduce((acc, o) => acc + valorAprovadoDe(o), 0) / aprovadas.length
        : 0

    const ticketMedioRecusado =
      recusadas.length > 0
        ? recusadas.reduce((acc, o) => acc + o.valor_total, 0) / recusadas.length
        : 0

    const totalDecididas = aprovadas.length + recusadas.length + parciais.length
    const taxaConversao =
      totalDecididas > 0 ? ((aprovadas.length + parciais.length) / totalDecididas) * 100 : 0

    const totalPerdido = perdidas.reduce(
      (acc, o) => acc + Math.max(0, o.valor_total - (o.valor_aprovado || 0)),
      0,
    )

    const motivosMap = new Map<string, number>()
    for (const o of perdidas) {
      if (!o.motivo_perda_consultor) continue
      motivosMap.set(o.motivo_perda_consultor, (motivosMap.get(o.motivo_perda_consultor) || 0) + 1)
    }
    const motivosChart = Array.from(motivosMap.entries()).map(([motivo, total]) => ({
      motivo: MOTIVOS_PERDA_LABELS[motivo as keyof typeof MOTIVOS_PERDA_LABELS] || motivo,
      total,
    }))

    const consultorMap = new Map<string, { qtd: number; valor: number }>()
    for (const o of perdidas) {
      const nome = o.consultor_nome || 'Não identificado'
      const atual = consultorMap.get(nome) || { qtd: 0, valor: 0 }
      atual.qtd += 1
      atual.valor += Math.max(0, o.valor_total - (o.valor_aprovado || 0))
      consultorMap.set(nome, atual)
    }
    const perdaPorConsultor = Array.from(consultorMap.entries())
      .map(([nome, dados]) => ({ nome, ...dados }))
      .sort((a, b) => b.valor - a.valor)

    return {
      aprovadas: aprovadas.length,
      recusadas: recusadas.length,
      parciais: parciais.length,
      ticketMedioAprovado,
      ticketMedioRecusado,
      taxaConversao,
      totalPerdido,
      motivosChart,
      perdaPorConsultor,
    }
  }, [ordens])

  const produtosNaoAutorizados = useMemo(() => {
    const mapa = new Map<string, { qtd: number; valor: number }>()
    for (const item of itensRecusados) {
      const valor =
        'valor' in item
          ? (item.valor || 0) * (item.quantidade || 1)
          : (item.valor_unitario || 0) * (item.quantidade || 1)
      const atual = mapa.get(item.descricao) || { qtd: 0, valor: 0 }
      atual.qtd += 1
      atual.valor += valor
      mapa.set(item.descricao, atual)
    }
    return Array.from(mapa.entries())
      .map(([descricao, dados]) => ({ descricao, ...dados }))
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 15)
  }, [itensRecusados])

  return (
    <div className="space-y-6 animate-fade-in pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B2430] tracking-tight flex items-center gap-2">
            <BarChart3 className="w-7 h-7 text-[#2563EB]" />
            Relatório de Vendas Perdidas
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Ticket médio de orçamentos aprovados e recusados, motivos de perda e produtos não
            autorizados pelos clientes.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {[
            { id: 'mes' as const, label: 'Este mês' },
            { id: '30dias' as const, label: 'Últimos 30 dias' },
            { id: 'tudo' as const, label: 'Tudo' },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriodo(p.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                periodo === p.id
                  ? 'bg-[#1B2430] text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Carregando relatório...</p>
      ) : (
        <>
          {/* Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            <Card className="rounded-2xl border-[#E3E8EF] shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Ticket Médio Aprovado
                </span>
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <TrendingUp className="w-5 h-5" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-extrabold text-emerald-600">
                  {formatCurrency(metricas.ticketMedioAprovado)}
                </div>
                <p className="text-xs text-slate-500 mt-1">{metricas.aprovadas} orçamento(s)</p>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-[#E3E8EF] shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Ticket Médio Recusado
                </span>
                <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                  <TrendingDown className="w-5 h-5" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-extrabold text-red-600">
                  {formatCurrency(metricas.ticketMedioRecusado)}
                </div>
                <p className="text-xs text-slate-500 mt-1">{metricas.recusadas} orçamento(s)</p>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-[#E3E8EF] shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Taxa de Conversão
                </span>
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center">
                  <Percent className="w-5 h-5" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-extrabold text-[#1B2430]">
                  {metricas.taxaConversao.toFixed(1)}%
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {metricas.aprovadas + metricas.parciais} de{' '}
                  {metricas.aprovadas + metricas.recusadas + metricas.parciais} decididos
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-[#E3E8EF] shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Total Perdido
                </span>
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <DollarSign className="w-5 h-5" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-extrabold text-amber-600">
                  {formatCurrency(metricas.totalPerdido)}
                </div>
                <p className="text-xs text-slate-500 mt-1">Recusado + não autorizado</p>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Gráfico: Motivos de Perda */}
            <Card className="rounded-2xl border-[#E3E8EF] shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-slate-800">
                  Motivos de Venda Perdida (por consultor)
                </CardTitle>
              </CardHeader>
              <CardContent>
                {metricas.motivosChart.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    Nenhum motivo registrado no período.
                  </p>
                ) : (
                  <ChartContainer config={chartConfig} className="h-64 w-full">
                    <BarChart data={metricas.motivosChart} layout="vertical" margin={{ left: 8 }}>
                      <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                      <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                      <YAxis
                        type="category"
                        dataKey="motivo"
                        width={160}
                        tick={{ fontSize: 10 }}
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar dataKey="total" fill="var(--color-total)" radius={4} />
                    </BarChart>
                  </ChartContainer>
                )}
              </CardContent>
            </Card>

            {/* Tabela: Perdas por Consultor */}
            <Card className="rounded-2xl border-[#E3E8EF] shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#2563EB]" />
                  Vendas Perdidas por Consultor
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {metricas.perdaPorConsultor.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    Nenhuma venda perdida no período.
                  </p>
                ) : (
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-y border-slate-100">
                      <tr>
                        <th className="py-2 px-4">Consultor</th>
                        <th className="py-2 px-4 text-center">Qtd.</th>
                        <th className="py-2 px-4 text-right">Valor Perdido</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {metricas.perdaPorConsultor.map((c) => (
                        <tr key={c.nome}>
                          <td className="py-2.5 px-4 font-semibold text-slate-800">{c.nome}</td>
                          <td className="py-2.5 px-4 text-center text-slate-500">{c.qtd}</td>
                          <td className="py-2.5 px-4 text-right font-bold text-red-600">
                            {formatCurrency(c.valor)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Tabela: Produtos Não Autorizados */}
          <Card className="rounded-2xl border-[#E3E8EF] shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <PackageX className="w-4 h-4 text-[#2563EB]" />
                Produtos / Serviços Não Autorizados pelo Cliente
              </CardTitle>
              <p className="text-xs text-slate-500">
                Itens que o cliente desmarcou ou recusou dentro dos orçamentos, no período
                selecionado.
              </p>
            </CardHeader>
            <CardContent className="p-0">
              {produtosNaoAutorizados.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  Nenhum item recusado no período.
                </p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-y border-slate-100">
                    <tr>
                      <th className="py-2 px-4">Descrição</th>
                      <th className="py-2 px-4 text-center">Vezes Recusado</th>
                      <th className="py-2 px-4 text-right">Valor Perdido</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {produtosNaoAutorizados.map((p) => (
                      <tr key={p.descricao}>
                        <td className="py-2.5 px-4 font-semibold text-slate-800">{p.descricao}</td>
                        <td className="py-2.5 px-4 text-center text-slate-500">{p.qtd}</td>
                        <td className="py-2.5 px-4 text-right font-bold text-red-600">
                          {formatCurrency(p.valor)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

export default RelatorioVendas
