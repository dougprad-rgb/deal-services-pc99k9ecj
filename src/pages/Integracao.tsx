import React, { useState, useEffect, useCallback } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { integracaoService, type SalvarConfigInput } from '@/services/integracao'
import type {
  IntegracaoConfig,
  IntegracaoFilaItem,
  IntegracaoLogItem,
  DirecaoIntegracao,
  EventosIntegracao,
} from '@/types'
import { formatDate } from '@/lib/formatters'
import {
  Network,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
  EyeOff,
  Trash2,
  Send,
  ArrowRightLeft,
  ArrowDownLeft,
  ArrowUpRight,
  ShieldCheck,
  AlertTriangle,
  Server,
  Layers,
  History,
  Info,
  ChevronRight,
  ChevronDown,
  Play,
  Plug,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from 'sonner'

export default function Integracao() {
  const { empresaAtiva } = useAuth()
  const empresaId = empresaAtiva?.id

  const [activeTab, setActiveTab] = useState<'config' | 'fila' | 'logs'>('config')

  // Estado da Configuração
  const [loadingConfig, setLoadingConfig] = useState(false)
  const [salvandoConfig, setSalvandoConfig] = useState(false)
  const [testandoConexao, setTestandoConexao] = useState(false)
  const [config, setConfig] = useState<IntegracaoConfig | null>(null)
  const [mostrarApiKey, setMostrarApiKey] = useState(false)

  // Formulário de Configuração
  const [ativo, setAtivo] = useState(false)
  const [urlBaseApi, setUrlBaseApi] = useState('https://api.dealernet.com.br/workflow/v1')
  const [apiKey, setApiKey] = useState('')
  const [usuarioApi, setUsuarioApi] = useState('')
  const [senhaApi, setSenhaApi] = useState('')
  const [tipoOsPadrao, setTipoOsPadrao] = useState('')
  const [mostrarSenhaApi, setMostrarSenhaApi] = useState(false)
  // Código da empresa no DMS: fonte única é o cadastro da empresa.
  const codigoConcessionaria = empresaAtiva?.codigo_dms || ''
  const [direcao, setDirecao] = useState<DirecaoIntegracao>('bidirecional')
  const [eventos, setEventos] = useState<EventosIntegracao>({
    os_criada: true,
    os_aprovada: true,
    cliente_criado: true,
    veiculo_criado: true,
    catalogo_kit_sync: true,
    catalogo_peca_sync: true,
    catalogo_servico_sync: true,
  })

  // Estado da Fila
  const [loadingFila, setLoadingFila] = useState(false)
  const [filaItens, setFilaItens] = useState<IntegracaoFilaItem[]>([])
  const [statusFiltroFila, setStatusFiltroFila] = useState<string>('todos')
  const [processandoFila, setProcessandoFila] = useState(false)
  const [limpandoEnviados, setLimpandoEnviados] = useState(false)

  // Estado dos Logs
  const [loadingLogs, setLoadingLogs] = useState(false)
  const [logsItens, setLogsItens] = useState<IntegracaoLogItem[]>([])
  const [logSelecionado, setLogSelecionado] = useState<IntegracaoLogItem | null>(null)
  const [expandirPayloadLog, setExpandirPayloadLog] = useState<string | null>(null)

  // Carregar configuração
  const carregarConfiguracao = useCallback(async () => {
    if (!empresaId) return
    setLoadingConfig(true)
    try {
      const cfg = await integracaoService.obterConfig()
      setConfig(cfg)
      if (cfg) {
        setAtivo(cfg.ativo)
        setUrlBaseApi(cfg.url_base_api || 'https://api.dealernet.com.br/workflow/v1')
        setApiKey(cfg.api_key || '')
        setUsuarioApi(cfg.usuario_api || '')
        setSenhaApi(cfg.senha_api || '')
        setTipoOsPadrao(cfg.tipo_os_padrao ? String(cfg.tipo_os_padrao) : '')
        setDirecao(cfg.direcao || 'bidirecional')
        setEventos({
          os_criada: cfg.eventos_habilitados?.os_criada ?? true,
          os_aprovada: cfg.eventos_habilitados?.os_aprovada ?? true,
          cliente_criado: cfg.eventos_habilitados?.cliente_criado ?? true,
          veiculo_criado: cfg.eventos_habilitados?.veiculo_criado ?? true,
          catalogo_kit_sync: cfg.eventos_habilitados?.catalogo_kit_sync ?? true,
          catalogo_peca_sync: cfg.eventos_habilitados?.catalogo_peca_sync ?? true,
          catalogo_servico_sync: cfg.eventos_habilitados?.catalogo_servico_sync ?? true,
          ws_faturamento: cfg.eventos_habilitados?.ws_faturamento ?? false,
        })
      } else {
        // Padrão limpo para primeira configuração
        setAtivo(false)
        setUrlBaseApi('https://api.dealernet.com.br/workflow/v1')
        setApiKey('')
        setDirecao('bidirecional')
      }
    } catch (err) {
      console.error(err)
      toast.error('Erro ao carregar configurações de integração.')
    } finally {
      setLoadingConfig(false)
    }
  }, [empresaId])

  // Carregar Fila
  const carregarFila = useCallback(async () => {
    if (!empresaId) return
    setLoadingFila(true)
    try {
      const res = await integracaoService.listarFila(empresaId, statusFiltroFila)
      setFilaItens(res.items)
    } catch (err) {
      console.error(err)
      toast.error('Erro ao listar itens da fila.')
    } finally {
      setLoadingFila(false)
    }
  }, [empresaId, statusFiltroFila])

  // Carregar Logs
  const carregarLogs = useCallback(async () => {
    if (!empresaId) return
    setLoadingLogs(true)
    try {
      const res = await integracaoService.listarLogs(empresaId)
      setLogsItens(res.items)
    } catch (err) {
      console.error(err)
      toast.error('Erro ao listar logs de integração.')
    } finally {
      setLoadingLogs(false)
    }
  }, [empresaId])

  useEffect(() => {
    if (empresaId) {
      carregarConfiguracao()
      if (activeTab === 'fila') carregarFila()
      if (activeTab === 'logs') carregarLogs()
    }
  }, [empresaId, activeTab, carregarConfiguracao, carregarFila, carregarLogs])

  // Salvar configuração
  const handleSalvarConfig = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!empresaId) return

    setSalvandoConfig(true)
    try {
      const dadosInput: SalvarConfigInput = {
        empresa_id: empresaId,
        provedor: 'dealernet_workflow',
        ativo,
        url_base_api: urlBaseApi.trim(),
        api_key: apiKey.trim(),
        usuario_api: usuarioApi.trim(),
        senha_api: senhaApi,
        tipo_os_padrao: parseInt(tipoOsPadrao, 10) || 0,
        codigo_concessionaria: codigoConcessionaria.trim(),
        direcao,
        eventos_habilitados: eventos,
      }

      const atualizado = await integracaoService.salvarConfig(config?.id || null, dadosInput)
      setConfig(atualizado)
      toast.success('Configuração da integração salva com sucesso!')
    } catch (err) {
      console.error(err)
      toast.error('Erro ao salvar configuração.')
    } finally {
      setSalvandoConfig(false)
    }
  }

  // Testar conexão
  const handleTestarConexao = async () => {
    if (!urlBaseApi.trim()) {
      toast.error('Informe a URL Base da API antes de testar.')
      return
    }
    const soap = /\.aspx/i.test(urlBaseApi)
    if (soap && (!usuarioApi.trim() || !senhaApi)) {
      toast.error('Informe o usuário e a senha do webservice antes de testar.')
      return
    }
    if (!soap && !apiKey.trim()) {
      toast.error('Informe a chave de API (credencial) antes de testar.')
      return
    }

    setTestandoConexao(true)
    try {
      const res = await integracaoService.testarConexao({
        empresa_id: empresaId,
        url_base_api: urlBaseApi.trim(),
        api_key: apiKey.trim(),
        usuario_api: usuarioApi.trim(),
        senha_api: senhaApi,
        codigo_concessionaria: codigoConcessionaria.trim(),
      })

      if (res.success) {
        toast.success(res.mensagem || 'Conexão com Dealernet Workflow validada com sucesso!')
      } else {
        toast.error(res.mensagem || `Falha no teste: status ${res.status}`)
      }
      // Atualizar logs após teste
      if (activeTab === 'logs') carregarLogs()
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Falha na requisição de teste'
      toast.error(`Falha no teste de conexão: ${errorMsg}`)
    } finally {
      setTestandoConexao(false)
    }
  }

  // Processar fila agora
  const handleProcessarFila = async () => {
    if (!empresaId) return
    setProcessandoFila(true)
    try {
      const res = await integracaoService.processarFila(empresaId)
      if (res.processados === 0) {
        toast.info('Nenhum item pendente para processar na fila.')
      } else {
        toast.success(
          `Fila processada: ${res.enviados} enviado(s) com sucesso, ${res.erros} com erro.`,
        )
      }
      carregarFila()
      carregarConfiguracao()
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Erro ao processar fila'
      toast.error(`Falha ao acionar worker: ${errorMsg}`)
    } finally {
      setProcessandoFila(false)
    }
  }

  // Limpar enviados
  const handleLimparEnviados = async () => {
    if (!empresaId) return
    setLimpandoEnviados(true)
    try {
      const total = await integracaoService.limparEnviados(empresaId)
      if (total > 0) {
        toast.success(`${total} item(ns) enviado(s) removido(s) da fila.`)
      } else {
        toast.info('Nenhum item com status "enviado" para remover.')
      }
      carregarFila()
    } catch (err) {
      console.error(err)
      toast.error('Erro ao limpar itens enviados.')
    } finally {
      setLimpandoEnviados(false)
    }
  }

  // Badge de status da fila
  const getFilaStatusBadge = (status: string) => {
    switch (status) {
      case 'enviado':
        return (
          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-emerald-200 flex items-center gap-1 font-semibold text-xs">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            Enviado
          </Badge>
        )
      case 'erro':
        return (
          <Badge className="bg-rose-100 text-rose-800 hover:bg-rose-100 border-rose-200 flex items-center gap-1 font-semibold text-xs">
            <XCircle className="w-3 h-3 text-rose-600" />
            Erro
          </Badge>
        )
      case 'pendente':
      default:
        return (
          <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-amber-200 flex items-center gap-1 font-semibold text-xs">
            <Clock className="w-3 h-3 text-amber-600" />
            Pendente
          </Badge>
        )
    }
  }

  // Badge de direção do log
  const getLogDirecaoBadge = (dir: string) => {
    if (dir === 'recebimento') {
      return (
        <Badge
          variant="outline"
          className="text-blue-700 bg-blue-50 border-blue-200 flex items-center gap-1 font-semibold text-xs"
        >
          <ArrowDownLeft className="w-3 h-3 text-blue-600" />
          Recebimento (In)
        </Badge>
      )
    }
    return (
      <Badge
        variant="outline"
        className="text-purple-700 bg-purple-50 border-purple-200 flex items-center gap-1 font-semibold text-xs"
      >
        <ArrowUpRight className="w-3 h-3 text-purple-600" />
        Envio (Out)
      </Badge>
    )
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header da Tela */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 border border-[#2563EB]/20 flex items-center justify-center text-[#2563EB]">
              <Network className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Integração
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Dealernet Workflow
              </h1>
              <p className="text-sm text-slate-600">
                Ligação com o sistema da concessionária: o que vai e vem do Dealernet, o que ainda
                falta enviar e o histórico
              </p>
            </div>
          </div>
        </div>

        {/* Status da Conexão */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-white shadow-sm">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                ativo ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'
              }`}
            />
            <span className="text-xs font-semibold text-slate-700">
              {ativo ? 'Integração Ativa' : 'Integração Inativa'}
            </span>
            <Badge
              variant="secondary"
              className="text-[10px] font-bold uppercase tracking-wider ml-1"
            >
              {direcao}
            </Badge>
          </div>
        </div>
      </div>

      {/* Banner Informativo Dealernet */}
      <div className="bg-gradient-to-r from-slate-900 to-[#1B2430] rounded-2xl p-4 sm:p-5 text-white shadow-sm border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-white/10 text-white shrink-0">
            <Server className="w-5 h-5 text-red-400" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-white">Dealernet Workflow DMS</span>
              <Badge className="bg-red-500/20 text-red-300 border-red-500/30 text-[10px]">
                Adaptador Homologado
              </Badge>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed max-w-2xl">
              Agenda, clientes, veículos, orçamentos e O.S. passam entre o Dealsys e o Dealernet.
              Se a conexão falhar, o envio fica na fila e é refeito sozinho; tudo fica registrado
              no histórico.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
          <Button
            variant="outline"
            size="sm"
            onClick={handleTestarConexao}
            disabled={testandoConexao}
            className="border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white text-xs h-9"
          >
            {testandoConexao ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
            ) : (
              <Plug className="w-3.5 h-3.5 mr-1.5 text-red-400" />
            )}
            Testar Conexão
          </Button>
        </div>
      </div>

      {/* Navegação por Abas */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as 'config' | 'fila' | 'logs')}
      >
        <TabsList className="bg-white border border-slate-200 p-1 rounded-xl grid grid-cols-3 max-w-md">
          <TabsTrigger
            value="config"
            className="rounded-lg text-xs font-semibold data-[state=active]:bg-[#2563EB] data-[state=active]:text-white data-[state=active]:shadow-sm"
          >
            <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
            Configuração
          </TabsTrigger>
          <TabsTrigger
            value="fila"
            className="rounded-lg text-xs font-semibold data-[state=active]:bg-[#2563EB] data-[state=active]:text-white data-[state=active]:shadow-sm"
          >
            <Layers className="w-3.5 h-3.5 mr-1.5" />
            Fila ({filaItens.filter((f) => f.status === 'pendente').length})
          </TabsTrigger>
          <TabsTrigger
            value="logs"
            className="rounded-lg text-xs font-semibold data-[state=active]:bg-[#2563EB] data-[state=active]:text-white data-[state=active]:shadow-sm"
          >
            <History className="w-3.5 h-3.5 mr-1.5" />
            <span className="sm:hidden">Logs</span>
            <span className="hidden sm:inline">Logs de Sincronização</span>
          </TabsTrigger>
        </TabsList>

        {/* ABA 1: CONFIGURAÇÃO */}
        <TabsContent value="config" className="space-y-6 mt-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-4 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold text-slate-900">
                    Parâmetros da Concessionária e API
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500 mt-0.5">
                    Endereço e credenciais do Dealernet Workflow. A integração é a mesma para todas
                    as lojas; cada loja só precisa do "Código no DMS" no cadastro.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-3 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                  <Label
                    htmlFor="switch-ativo"
                    className="text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    Habilitar Integração
                  </Label>
                  <Switch
                    id="switch-ativo"
                    checked={ativo}
                    onCheckedChange={setAtivo}
                    aria-label="Integração ativa"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <form onSubmit={handleSalvarConfig} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* URL Base da API */}
                  <div className="space-y-2 md:col-span-2">
                    <Label
                      htmlFor="url_base_api"
                      className="text-xs font-bold text-slate-700 flex items-center gap-1.5"
                    >
                      Endpoint SOAP ou REST / URL Base da API do Dealernet Workflow
                      <span className="text-rose-500">*</span>
                    </Label>
                    <Input
                      id="url_base_api"
                      type="url"
                      placeholder="https://api.dealernet.com.br/workflow/v1"
                      value={urlBaseApi}
                      onChange={(e) => setUrlBaseApi(e.target.value)}
                      className="font-mono text-xs bg-slate-50 focus:bg-white"
                      required
                    />
                    <p className="text-[11px] text-slate-500">
                      Endereço base do webservice do Dealernet Workflow da concessionária (ex:
                      ambiente de homologação ou produção).
                    </p>
                  </div>

                  {/* Usuário e senha do webservice SOAP */}
                  <div className="space-y-2">
                    <Label htmlFor="usuario_api" className="text-xs font-bold text-slate-700">
                      Usuário do Webservice (SOAP)
                    </Label>
                    <Input
                      id="usuario_api"
                      placeholder="Ex: dealsys.oficina"
                      value={usuarioApi}
                      onChange={(e) => setUsuarioApi(e.target.value)}
                      autoComplete="off"
                      className="font-mono text-xs bg-slate-50 focus:bg-white"
                    />
                    <p className="text-[11px] text-slate-500">
                      Usado quando a URL aponta para o webservice aws_oficina.aspx.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="senha_api" className="text-xs font-bold text-slate-700">
                      Senha do Webservice (SOAP)
                    </Label>
                    <div className="relative">
                      <Input
                        id="senha_api"
                        type={mostrarSenhaApi ? 'text' : 'password'}
                        placeholder="••••••••"
                        value={senhaApi}
                        onChange={(e) => setSenhaApi(e.target.value)}
                        autoComplete="new-password"
                        className="font-mono text-xs pr-10 bg-slate-50 focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarSenhaApi(!mostrarSenhaApi)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                        title={mostrarSenhaApi ? 'Ocultar senha' : 'Mostrar senha'}
                      >
                        {mostrarSenhaApi ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Tipo de O.S. padrão */}
                  <div className="space-y-2">
                    <Label htmlFor="tipo_os_padrao" className="text-xs font-bold text-slate-700">
                      Tipo de O.S. padrão (código no Dealernet)
                    </Label>
                    <Input
                      id="tipo_os_padrao"
                      inputMode="numeric"
                      placeholder="Ex: 2"
                      value={tipoOsPadrao}
                      onChange={(e) => setTipoOsPadrao(e.target.value.replace(/\D/g, ''))}
                      className="font-mono text-xs bg-slate-50 focus:bg-white"
                    />
                    <p className="text-[11px] text-slate-500">
                      Usado no menu Agendamentos para consultar preços e abrir a O.S.
                    </p>
                  </div>

                  {/* API Key / Credencial */}
                  <div className="space-y-2">
                    <Label
                      htmlFor="api_key"
                      className="text-xs font-bold text-slate-700 flex items-center justify-between"
                    >
                      <span>Chave de API / Token de Acesso (Bearer / X-API-Key)</span>
                    </Label>
                    <div className="relative">
                      <Input
                        id="api_key"
                        type={mostrarApiKey ? 'text' : 'password'}
                        placeholder="••••••••••••••••••••••••••••••"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        className="font-mono text-xs pr-10 bg-slate-50 focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarApiKey(!mostrarApiKey)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                        title={mostrarApiKey ? 'Ocultar credencial' : 'Mostrar credencial'}
                      >
                        {mostrarApiKey ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Utilizada tanto no envio de requisições autenticadas quanto na validação dos
                      webhooks de entrada.
                    </p>
                  </div>

                  {/* Código da empresa no DMS (vem do cadastro da empresa) */}
                  <div className="space-y-2">
                    <Label
                      htmlFor="codigo_dms_empresa"
                      className="text-xs font-bold text-slate-700"
                    >
                      Código da empresa no DMS
                    </Label>
                    <Input
                      id="codigo_dms_empresa"
                      value={codigoConcessionaria}
                      placeholder="Não informado"
                      readOnly
                      className="font-mono text-xs bg-slate-100 text-slate-600"
                    />
                    <p className="text-[11px] text-slate-500">
                      Definido em Cadastro &gt; Empresas, no campo "Código no DMS".
                    </p>
                  </div>

                  {/* Direção do Fluxo */}
                  <div className="space-y-2">
                    <Label htmlFor="direcao" className="text-xs font-bold text-slate-700">
                      Direção da Sincronização
                    </Label>
                    <Select
                      value={direcao}
                      onValueChange={(val: DirecaoIntegracao) => setDirecao(val)}
                    >
                      <SelectTrigger id="direcao" className="text-xs bg-slate-50 focus:bg-white">
                        <SelectValue placeholder="Selecione a direção" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="bidirecional" className="text-xs">
                          Bidirecional (Envio de O.S./Cadastros + Webhook de retorno)
                        </SelectItem>
                        <SelectItem value="envio" className="text-xs">
                          Apenas Envio (Dealsys Services → Dealernet)
                        </SelectItem>
                        <SelectItem value="recebimento" className="text-xs">
                          Apenas Recebimento (Dealernet → Dealsys Services via Webhook)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Último Sync */}
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-slate-700">
                      Última Sincronização Executada
                    </Label>
                    <div className="h-10 px-3 py-2 rounded-md border border-slate-200 bg-slate-50 text-xs text-slate-600 flex items-center gap-2">
                      <Clock className="w-4 h-4 text-slate-400" />
                      {config?.ultimo_sync ? (
                        <span>{formatDate(config.ultimo_sync)}</span>
                      ) : (
                        <span className="text-slate-500 italic">
                          Nenhuma sincronização registrada
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Eventos Habilitados */}
                <div className="pt-4 border-t border-slate-100">
                  <h3 className="text-sm font-bold text-slate-900 mb-1">
                    Eventos de Gatilho Habilitados (Saída)
                  </h3>
                  <p className="text-xs text-slate-500 mb-4">
                    Selecione quais ações no Dealsys Services geram enfileiramento automático para o
                    Dealernet Workflow
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors flex items-center justify-between">
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-slate-800">O.S. Criada</p>
                        <p className="text-[11px] text-slate-500">Nova recepção/abertura</p>
                      </div>
                      <Switch
                        aria-label="O.S. Criada"
                        checked={!!eventos.os_criada}
                        onCheckedChange={(checked) =>
                          setEventos((prev) => ({ ...prev, os_criada: checked }))
                        }
                      />
                    </div>

                    <div className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors flex items-center justify-between">
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-slate-800">O.S. Aprovada</p>
                        <p className="text-[11px] text-slate-500">Pelo cliente ou oficina</p>
                      </div>
                      <Switch
                        aria-label="O.S. Aprovada"
                        checked={!!eventos.os_aprovada}
                        onCheckedChange={(checked) =>
                          setEventos((prev) => ({ ...prev, os_aprovada: checked }))
                        }
                      />
                    </div>

                    <div className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors flex items-center justify-between">
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-slate-800">Cliente Criado</p>
                        <p className="text-[11px] text-slate-500">Novo cadastro de cliente</p>
                      </div>
                      <Switch
                        aria-label="Cliente Criado"
                        checked={!!eventos.cliente_criado}
                        onCheckedChange={(checked) =>
                          setEventos((prev) => ({ ...prev, cliente_criado: checked }))
                        }
                      />
                    </div>

                    <div className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors flex items-center justify-between">
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-slate-800">Veículo Criado</p>
                        <p className="text-[11px] text-slate-500">Novo veículo cadastrado</p>
                      </div>
                      <Switch
                        aria-label="Veículo Criado"
                        checked={!!eventos.veiculo_criado}
                        onCheckedChange={(checked) =>
                          setEventos((prev) => ({ ...prev, veiculo_criado: checked }))
                        }
                      />
                    </div>
                  </div>

                  <p className="text-xs text-slate-500 mt-4 mb-3">
                    Cadastro/atualização de Catálogo (manual ou via "Importar com IA")
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors flex items-center justify-between">
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-slate-800">Kits do Catálogo</p>
                        <p className="text-[11px] text-slate-500">Criado ou atualizado</p>
                      </div>
                      <Switch
                        aria-label="Kits do Catálogo"
                        checked={!!eventos.catalogo_kit_sync}
                        onCheckedChange={(checked) =>
                          setEventos((prev) => ({ ...prev, catalogo_kit_sync: checked }))
                        }
                      />
                    </div>

                    <div className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors flex items-center justify-between">
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-slate-800">Peças do Catálogo</p>
                        <p className="text-[11px] text-slate-500">Criada ou atualizada</p>
                      </div>
                      <Switch
                        aria-label="Peças do Catálogo"
                        checked={!!eventos.catalogo_peca_sync}
                        onCheckedChange={(checked) =>
                          setEventos((prev) => ({ ...prev, catalogo_peca_sync: checked }))
                        }
                      />
                    </div>

                    <div className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors flex items-center justify-between">
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-slate-800">Serviços do Catálogo</p>
                        <p className="text-[11px] text-slate-500">Criado ou atualizado</p>
                      </div>
                      <Switch
                        aria-label="Serviços do Catálogo"
                        checked={!!eventos.catalogo_servico_sync}
                        onCheckedChange={(checked) =>
                          setEventos((prev) => ({ ...prev, catalogo_servico_sync: checked }))
                        }
                      />
                    </div>
                  </div>
                </div>

                {/* Webservice de faturamento */}
                <div className="pt-4 border-t border-slate-100">
                  <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-slate-800">
                        Faturar, cancelar e reabrir O.S. (aws_faturamento)
                      </p>
                      <p className="text-[11px] text-slate-700">
                        Mostra no detalhe da O.S. do Dealernet os botões Faturar, Cancelar e
                        Reabrir. Ligue só depois de testar no ambiente de homologação.
                      </p>
                    </div>
                    <Switch
                      aria-label="Faturar, cancelar e reabrir O.S. pelo aws_faturamento"
                      checked={!!eventos.ws_faturamento}
                      onCheckedChange={(checked) =>
                        setEventos((prev) => ({ ...prev, ws_faturamento: checked }))
                      }
                    />
                  </div>
                </div>

                {/* Webhook URL Informativa */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center gap-2">
                    <Info className="w-4 h-4 text-[#2563EB]" />
                    <span className="text-xs font-bold text-slate-800">
                      Webhook de Entrada (Para configurar na Dealernet):
                    </span>
                  </div>
                  <div
                    className="p-2.5 bg-white border border-slate-200 rounded-lg font-mono text-xs text-slate-700 select-all overflow-x-auto"
                    tabIndex={0}
                  >
                    {window.location.origin}/backend/v1/integracao/receber
                  </div>
                  <p className="text-[11px] text-slate-500">
                    A Dealernet deve enviar requisições POST com cabeçalho{' '}
                    <code className="text-slate-800 font-bold">
                      X-API-Key: {apiKey || '<sua_chave>'}
                    </code>{' '}
                    e{' '}
                    <code className="text-slate-800 font-bold">
                      X-Concessionaria: {codigoConcessionaria || '<codigo>'}
                    </code>
                    .
                  </p>
                </div>

                {/* Ações */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleTestarConexao}
                    disabled={testandoConexao || loadingConfig}
                    className="text-xs h-10 border-slate-300"
                  >
                    {testandoConexao ? (
                      <RefreshCw className="w-4 h-4 animate-spin mr-1.5" />
                    ) : (
                      <Plug className="w-4 h-4 mr-1.5 text-slate-500" />
                    )}
                    Testar Conexão
                  </Button>
                  <Button
                    type="submit"
                    disabled={salvandoConfig || loadingConfig}
                    className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white text-xs font-bold h-10 px-6 shadow-md shadow-blue-500/20"
                  >
                    {salvandoConfig ? (
                      <RefreshCw className="w-4 h-4 animate-spin mr-1.5" />
                    ) : (
                      <Send className="w-4 h-4 mr-1.5" />
                    )}
                    Salvar Configuração
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ABA 2: FILA DE SINCRONIZAÇÃO */}
        <TabsContent value="fila" className="space-y-4 mt-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <span>Fila Assíncrona de Sincronização</span>
                    <Badge variant="secondary" className="font-mono text-xs">
                      {filaItens.length} registros
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500 mt-0.5">
                    Itens gerados por eventos no sistema aguardando despacho para o Dealernet
                    Workflow
                  </CardDescription>
                </div>

                <div className="flex items-center gap-2">
                  <Select
                    value={statusFiltroFila}
                    onValueChange={(val) => setStatusFiltroFila(val)}
                  >
                    <SelectTrigger className="w-36 h-9 text-xs bg-white">
                      <SelectValue placeholder="Filtrar status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos" className="text-xs">
                        Todos os status
                      </SelectItem>
                      <SelectItem value="pendente" className="text-xs">
                        Pendentes
                      </SelectItem>
                      <SelectItem value="erro" className="text-xs">
                        Com erro
                      </SelectItem>
                      <SelectItem value="enviado" className="text-xs">
                        Enviados
                      </SelectItem>
                    </SelectContent>
                  </Select>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleLimparEnviados}
                    disabled={
                      limpandoEnviados ||
                      filaItens.filter((i) => i.status === 'enviado').length === 0
                    }
                    className="text-xs h-9 text-slate-600 hover:text-rose-600"
                    title="Remover itens enviados com sucesso"
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1" />
                    Limpar enviados
                  </Button>

                  <Button
                    size="sm"
                    onClick={handleProcessarFila}
                    disabled={processandoFila || loadingFila}
                    className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white text-xs font-bold h-9 shadow-sm"
                  >
                    {processandoFila ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5 mr-1.5" />
                    )}
                    Processar fila agora
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loadingFila ? (
                <div className="p-12 flex flex-col items-center justify-center text-slate-500">
                  <RefreshCw className="w-8 h-8 animate-spin text-[#2563EB] mb-2" />
                  <p className="text-xs font-semibold">Carregando itens da fila...</p>
                </div>
              ) : filaItens.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-500">
                    <Layers className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-700">Fila vazia</h4>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Não há itens pendentes ou processados na fila no momento. Ao criar ou aprovar
                    O.S., os registros aparecerão aqui.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-slate-50/80">
                      <TableRow>
                        <TableHead className="text-xs font-bold text-slate-700">Status</TableHead>
                        <TableHead className="text-xs font-bold text-slate-700">Entidade</TableHead>
                        <TableHead className="text-xs font-bold text-slate-700">Operação</TableHead>
                        <TableHead className="text-xs font-bold text-slate-700">
                          ID Registro
                        </TableHead>
                        <TableHead className="text-xs font-bold text-slate-700">
                          Tentativas
                        </TableHead>
                        <TableHead className="text-xs font-bold text-slate-700">
                          Último Erro
                        </TableHead>
                        <TableHead className="text-xs font-bold text-slate-700">
                          Criado em
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filaItens.map((item) => (
                        <TableRow key={item.id} className="hover:bg-slate-50/60">
                          <TableCell>{getFilaStatusBadge(item.status)}</TableCell>
                          <TableCell className="font-semibold text-xs text-slate-800 capitalize">
                            {item.entidade.replace('_', ' ')}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[11px] font-mono capitalize">
                              {item.operacao}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-slate-600">
                            {item.registro_id}
                          </TableCell>
                          <TableCell className="text-xs font-bold text-slate-700">
                            {item.tentativas}
                          </TableCell>
                          <TableCell
                            className="text-xs text-rose-600 max-w-xs truncate"
                            title={item.ultimo_erro}
                          >
                            {item.ultimo_erro ? (
                              <span className="flex items-center gap-1">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                                <span className="truncate">{item.ultimo_erro}</span>
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-slate-500 whitespace-nowrap">
                            {formatDate(item.created)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ABA 3: LOGS DE SINCRONIZAÇÃO */}
        <TabsContent value="logs" className="space-y-4 mt-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <span>Logs de Auditoria de Integração</span>
                    <Badge variant="secondary" className="font-mono text-xs">
                      {logsItens.length} eventos
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500 mt-0.5">
                    Histórico detalhado com payloads enviados e recebidos da API e Webhooks do
                    Dealernet Workflow
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={carregarLogs}
                  disabled={loadingLogs}
                  className="text-xs h-9"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 mr-1.5 ${loadingLogs ? 'animate-spin' : ''}`}
                  />
                  Atualizar logs
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loadingLogs ? (
                <div className="p-12 flex flex-col items-center justify-center text-slate-500">
                  <RefreshCw className="w-8 h-8 animate-spin text-[#2563EB] mb-2" />
                  <p className="text-xs font-semibold">Carregando logs...</p>
                </div>
              ) : logsItens.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-500">
                    <History className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-700">Nenhum log registrado</h4>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Ainda não ocorreram transmissões ou webhooks para esta empresa. Execute um teste
                    de conexão ou processe a fila para visualizar os logs.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {logsItens.map((log) => {
                    const isExpanded = expandirPayloadLog === log.id
                    return (
                      <div key={log.id} className="p-4 hover:bg-slate-50/50 transition-colors">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            {log.status === 'sucesso' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                            )}
                            {getLogDirecaoBadge(log.direcao)}
                            <span className="text-xs font-bold text-slate-900 capitalize">
                              {log.entidade.replace('_', ' ')}
                            </span>
                            {log.registro_id && (
                              <span className="font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                #{log.registro_id}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-slate-500">
                              {formatDate(log.created)}
                            </span>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setExpandirPayloadLog(isExpanded ? null : log.id)}
                              className="h-7 px-2 text-xs text-slate-600 hover:text-slate-900"
                            >
                              {isExpanded ? (
                                <>
                                  <ChevronDown className="w-3.5 h-3.5 mr-1" /> Ocultar Payload
                                </>
                              ) : (
                                <>
                                  <ChevronRight className="w-3.5 h-3.5 mr-1" /> Ver Payload
                                </>
                              )}
                            </Button>
                          </div>
                        </div>

                        {/* Mensagem do log */}
                        <p
                          className={`text-xs mt-1.5 pl-6 ${log.status === 'erro' ? 'text-rose-700 font-medium' : 'text-slate-600'}`}
                        >
                          {log.mensagem ||
                            (log.status === 'sucesso'
                              ? 'Operação realizada com sucesso'
                              : 'Falha na comunicação')}
                        </p>

                        {/* Payload expandido */}
                        {isExpanded && (
                          <div className="mt-3 pl-6 grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                            <div>
                              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                                Payload Enviado
                              </p>
                              <pre className="p-3 rounded-lg bg-slate-900 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-56 leading-relaxed">
                                {log.payload_enviado
                                  ? JSON.stringify(log.payload_enviado, null, 2)
                                  : 'Nenhum payload enviado nesta requisição'}
                              </pre>
                            </div>
                            <div>
                              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                                Payload Recebido / Resposta
                              </p>
                              <pre className="p-3 rounded-lg bg-slate-900 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-56 leading-relaxed">
                                {log.payload_recebido
                                  ? JSON.stringify(log.payload_recebido, null, 2)
                                  : 'Nenhum dado retornado'}
                              </pre>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
