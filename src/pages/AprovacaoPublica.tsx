import React, { useState, useEffect } from 'react'
import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import type { OrdemServico, PecaOS, ServicoOS, Empresa, Veiculo, Cliente } from '@/types'
import { formatCurrency, formatDate } from '@/lib/formatters'
import {
  Wrench,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  AlertCircle,
  Car,
  FileText,
  Clock,
  Phone,
  Check,
  Building2,
  Lock,
} from 'lucide-react'
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'

export const AprovacaoPublica: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [errorState, setErrorState] = useState<string | null>(null)

  const [ordem, setOrdem] = useState<OrdemServico | null>(null)
  const [empresa, setEmpresa] = useState<Empresa | null>(null)
  const [servicos, setServicos] = useState<ServicoOS[]>([])
  const [pecas, setPecas] = useState<PecaOS[]>([])

  // Modal / Formulário de Recusa
  const [recusando, setRecusando] = useState(false)
  const [motivoRecusa, setMotivoRecusa] = useState('')
  const [submetendo, setSubmetendo] = useState(false)

  // Status de Sucesso pós-ação
  const [sucessoAprovacao, setSucessoAprovacao] = useState(false)
  const [sucessoRecusa, setSucessoRecusa] = useState(false)

  useEffect(() => {
    if (!id || !token) {
      setErrorState(
        'Link de aprovação inválido ou token ausente. Verifique o link enviado pelo WhatsApp.',
      )
      setLoading(false)
      return
    }

    const carregarDadosPublicos = async () => {
      try {
        // Busca O.S. validando o token via query param
        const osRecord = await pb.collection('ordens_servico').getOne<OrdemServico>(id, {
          expand: 'veiculo_id,cliente_id,empresa_id',
          token: token,
        })

        // Validação estrita do token_aprovacao
        if (osRecord.token_aprovacao !== token) {
          setErrorState('Token de segurança incorreto ou expirado. Solicite novo link à oficina.')
          setLoading(false)
          return
        }

        setOrdem(osRecord)

        // Se já estiver aprovado ou recusado
        if (osRecord.status === 'aprovado') {
          setSucessoAprovacao(true)
        } else if (osRecord.status === 'recusado') {
          setSucessoRecusa(true)
        }

        // Carrega dados da empresa
        if (osRecord.empresa_id) {
          try {
            const emp = await pb.collection('empresas').getOne<Empresa>(osRecord.empresa_id, {
              public: '1',
            })
            setEmpresa(emp)
          } catch {
            /* intentionally ignored */
          }
        }

        // Carrega serviços e peças
        try {
          const [sv, pc] = await Promise.all([
            pb.collection('servicos_os').getFullList<ServicoOS>({
              filter: `ordem_id = "${id}"`,
              public: '1',
            }),
            pb.collection('pecas_os').getFullList<PecaOS>({
              filter: `ordem_id = "${id}"`,
              public: '1',
            }),
          ])
          setServicos(sv)
          setPecas(pc)
        } catch {
          /* intentionally ignored */
        }
      } catch (err: any) {
        console.error('Erro ao carregar orçamento público:', err)
        setErrorState('Orçamento não encontrado ou token inválido. Entre em contato com a oficina.')
      } finally {
        setLoading(false)
      }
    }

    carregarDadosPublicos()
  }, [id, token])

  // Ação de Aprovação
  const handleAprovar = async () => {
    if (!ordem || !id || !token) return
    setSubmetendo(true)

    try {
      await pb.collection('ordens_servico').update(
        id,
        {
          status: 'aprovado',
          status_envio_whatsapp: 'entregue',
        },
        { token: token },
      )
      setSucessoAprovacao(true)
      toast.success('Orçamento aprovado com sucesso!')
    } catch (err) {
      console.error(err)
      toast.error(
        'Não foi possível registrar a aprovação. Tente novamente ou entre em contato via WhatsApp.',
      )
    } finally {
      setSubmetendo(false)
    }
  }

  // Ação de Recusa
  const handleConfirmarRecusa = async () => {
    if (!ordem || !id || !token) return
    setSubmetendo(true)

    try {
      await pb.collection('ordens_servico').update(
        id,
        {
          status: 'recusado',
          motivo_recusa: motivoRecusa.trim() || 'Recusado pelo cliente na página web',
        },
        { token: token },
      )
      setSucessoRecusa(true)
      toast.info('Resposta registrada com sucesso.')
    } catch (err) {
      console.error(err)
      toast.error('Erro ao registrar recusa.')
    } finally {
      setSubmetendo(false)
    }
  }

  // Tela de Carregando
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-[#FA1630] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-600">
            Carregando detalhes do orçamento...
          </p>
        </div>
      </div>
    )
  }

  // Tela de Erro / Token Inválido
  if (errorState || !ordem) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4">
        <Card className="max-w-md w-full border-red-200 shadow-xl rounded-2xl bg-white text-center p-6 space-y-4">
          <div className="w-14 h-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <CardTitle className="text-xl font-bold text-slate-900">
            Acesso Restrito ao Orçamento
          </CardTitle>
          <p className="text-sm text-slate-600">
            {errorState || 'Não foi possível autenticar seu acesso a esta proposta orçamentária.'}
          </p>
          <div className="pt-2">
            <Button
              variant="outline"
              onClick={() => window.location.reload()}
              className="border-slate-300 text-xs font-semibold"
            >
              Tentar Novamente
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  const veiculo = ordem.expand?.veiculo_id
  const cliente = ordem.expand?.cliente_id
  const totalServicos = servicos.reduce((acc, s) => acc + (s.valor || 0) * (s.quantidade || 1), 0)
  const totalPecas = pecas.reduce(
    (acc, p) => acc + (p.valor_unitario || 0) * (p.quantidade || 1),
    0,
  )
  const totalGeral = totalServicos + totalPecas > 0 ? totalServicos + totalPecas : ordem.valor_total

  // Tela de Sucesso após Aprovação
  if (sucessoAprovacao) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4">
        <Card className="max-w-lg w-full border-emerald-200 shadow-2xl rounded-3xl bg-white p-8 text-center space-y-5 animate-fade-in">
          <div className="w-20 h-20 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
            <Check className="w-10 h-10 stroke-[3]" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-extrabold text-slate-900">
              Orçamento Aprovado com Sucesso!
            </h1>
            <p className="text-sm text-slate-600">
              Obrigado, <strong className="text-slate-900">{cliente?.nome || 'Cliente'}</strong>! A
              equipe da <strong className="text-[#FA1630]">{empresa?.nome || 'Oficina'}</strong> já
              foi notificada e os serviços no seu veículo{' '}
              <strong>
                {veiculo ? `${veiculo.marca} ${veiculo.modelo} (${veiculo.placa})` : ''}
              </strong>{' '}
              já estão autorizados para execução.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-600 text-left space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-400">Número da O.S.:</span>
              <span className="font-bold font-mono text-slate-900">
                #{ordem.id.slice(0, 8).toUpperCase()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Valor Autorizado:</span>
              <span className="font-extrabold text-emerald-700 text-sm">
                {formatCurrency(totalGeral)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Data de Aprovação:</span>
              <span className="font-medium text-slate-800">
                {new Date().toLocaleDateString('pt-BR')}
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Você receberá atualizações sobre a entrega do veículo diretamente no seu WhatsApp (
            {cliente?.telefone}).
          </p>
        </Card>
      </div>
    )
  }

  // Tela de Recusa Concluída
  if (sucessoRecusa) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4">
        <Card className="max-w-md w-full border-slate-200 shadow-xl rounded-3xl bg-white p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <XCircle className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Resposta Registrada</h2>
          <p className="text-sm text-slate-600">
            O orçamento foi marcado como recusado. O consultor técnico entrará em contato para
            ajustar a proposta ou tirar eventuais dúvidas.
          </p>
          {empresa?.telefone_whatsapp && (
            <div className="pt-2">
              <a
                href={`https://wa.me/${empresa.telefone_whatsapp.replace(/\D/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-xs font-bold text-emerald-600 hover:underline"
              >
                <Phone className="w-4 h-4" />
                Falar com a oficina no WhatsApp
              </a>
            </div>
          )}
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA] py-8 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Top Header com Marca da Oficina */}
        <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#E3E8EF] shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#FA1630] flex items-center justify-center text-white shadow-md shadow-red-500/25 shrink-0">
              <Wrench className="w-6 h-6 stroke-[2.2]" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#1B2430]">
                {empresa?.nome || 'Oficina Demo Motors'}
              </h1>
              <p className="text-xs text-slate-500 flex items-center justify-center sm:justify-start gap-1 mt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Proposta Orçamentária Oficial
              </p>
            </div>
          </div>

          <div className="bg-slate-50 px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs">
            <span className="text-slate-400 block font-semibold uppercase text-[10px]">
              O.S. Número
            </span>
            <span className="font-mono font-extrabold text-[#1B2430]">
              #{ordem.id.slice(0, 8).toUpperCase()}
            </span>
          </div>
        </div>

        {/* Card: Dados do Veículo & Cliente */}
        <Card className="rounded-3xl border-[#E3E8EF] shadow-sm overflow-hidden bg-white">
          <CardHeader className="bg-slate-50/60 pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Car className="w-4 h-4 text-[#FA1630]" />
              Identificação do Veículo
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-slate-400 block font-semibold">Veículo / Modelo</span>
              <span className="font-bold text-slate-900 text-sm">
                {veiculo ? `${veiculo.marca} ${veiculo.modelo}` : '-'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-semibold">Placa</span>
              <span className="font-mono font-bold text-[#FA1630] text-sm">
                {veiculo?.placa || '-'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-semibold">Ano / Cor</span>
              <span className="font-semibold text-slate-800">
                {veiculo?.ano || '-'} • {veiculo?.cor || '-'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-semibold">Quilometragem</span>
              <span className="font-semibold text-slate-800">
                {veiculo?.quilometragem ? `${veiculo.quilometragem} km` : '-'}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Card: Serviços (Mão de Obra) */}
        <Card className="rounded-3xl border-[#E3E8EF] shadow-sm bg-white overflow-hidden">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-bold text-slate-800">
              Serviços Recomendados (Mão de Obra Técnica)
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-4">Descrição do Serviço</th>
                    <th className="py-2.5 px-4 text-center">Qtd</th>
                    <th className="py-2.5 px-4 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {servicos.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-4 text-center text-slate-400">
                        Nenhum serviço discriminado.
                      </td>
                    </tr>
                  ) : (
                    servicos.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-semibold text-slate-900">{s.descricao}</td>
                        <td className="py-3 px-4 text-center text-slate-500">
                          {s.quantidade || 1}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900">
                          {formatCurrency(s.valor)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Card: Peças */}
        <Card className="rounded-3xl border-[#E3E8EF] shadow-sm bg-white overflow-hidden">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-bold text-slate-800">
              Peças e Componentes Originais / Certificados
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-4">Peça / Insumo</th>
                    <th className="py-2.5 px-4 text-center">Qtd</th>
                    <th className="py-2.5 px-4 text-right">Unitário</th>
                    <th className="py-2.5 px-4 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pecas.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-slate-400">
                        Nenhuma peça incluída.
                      </td>
                    </tr>
                  ) : (
                    pecas.map((p) => {
                      const sub = (p.quantidade || 1) * (p.valor_unitario || 0)
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/50">
                          <td className="py-3 px-4 font-semibold text-slate-900">{p.descricao}</td>
                          <td className="py-3 px-4 text-center text-slate-500">{p.quantidade}</td>
                          <td className="py-3 px-4 text-right text-slate-600">
                            {formatCurrency(p.valor_unitario)}
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-slate-900">
                            {formatCurrency(sub)}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Resumo Financeiro & Total */}
        <div className="bg-[#1B2430] rounded-3xl p-6 text-white shadow-lg space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-slate-700 pb-4">
            <div className="space-y-1 text-center sm:text-left">
              <span className="text-xs text-slate-400 uppercase tracking-wider font-bold">
                Total Geral da Proposta
              </span>
              <p className="text-xs text-slate-300">
                Mão de Obra: {formatCurrency(totalServicos)} • Peças: {formatCurrency(totalPecas)}
              </p>
            </div>
            <div className="text-center sm:text-right">
              <span className="text-3xl sm:text-4xl font-extrabold text-[#FA1630]">
                {formatCurrency(totalGeral)}
              </span>
            </div>
          </div>

          <div className="text-xs text-slate-400 text-center sm:text-left">
            Condições: Pagamento em até 6x sem juros no cartão ou desconto à vista no Pix. Garantia
            de 90 dias em serviços e peças.
          </div>
        </div>

        {/* Seção de Ação: Aprovar ou Recusar */}
        {!recusando ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRecusando(true)}
              disabled={submetendo}
              className="h-14 rounded-2xl border-red-200 text-red-600 hover:bg-red-50 font-bold text-sm shadow-sm"
            >
              <XCircle className="w-5 h-5 mr-2" />
              Recusar Orçamento
            </Button>

            <Button
              type="button"
              onClick={handleAprovar}
              disabled={submetendo}
              className="h-14 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-base shadow-lg shadow-emerald-600/25 active:scale-[0.98] transition-all"
            >
              <CheckCircle2 className="w-6 h-6 mr-2" />
              {submetendo ? 'Processando Aprovação...' : 'Aprovar Orçamento Agora'}
            </Button>
          </div>
        ) : (
          <Card className="rounded-3xl border-red-200 bg-red-50/40 p-5 space-y-3">
            <h3 className="font-bold text-sm text-red-900">
              Gostaria de nos dizer o motivo da recusa? (Opcional)
            </h3>
            <Textarea
              placeholder="Ex: Achei o valor elevado, vou fazer no próximo mês, etc..."
              value={motivoRecusa}
              onChange={(e) => setMotivoRecusa(e.target.value)}
              className="bg-white text-xs"
              rows={2}
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setRecusando(false)}
                className="text-xs"
              >
                Voltar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleConfirmarRecusa}
                disabled={submetendo}
                className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs"
              >
                Confirmar Recusa
              </Button>
            </div>
          </Card>
        )}

        <div className="text-center text-xs text-slate-400 pb-8">
          Ambiente Seguro de Aprovação Digital • {empresa?.nome || 'Dealsys Services'}
        </div>
      </div>
    </div>
  )
}

export default AprovacaoPublica
