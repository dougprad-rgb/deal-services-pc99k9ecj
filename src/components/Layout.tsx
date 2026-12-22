import React, { useState, useEffect } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { offlineSync } from '@/services/offlineSync'
import {
  GraduationCap,
  Wrench,
  ClipboardCheck,
  LayoutDashboard,
  FileSpreadsheet,
  BarChart3,
  BookOpen,
  Users,
  LogOut,
  Menu,
  X,
  Building2,
  Network,
  FolderOpen,
  Mail,
  MessageSquare,
  MessageCircle,
  Wifi,
  WifiOff,
  RefreshCw,
  ChevronDown,
  CheckCircle2,
  CalendarClock,
  ArrowLeftRight,
  ListChecks,
  Utensils,
  ShieldAlert,
  Package,
  Phone,
  UserCog,
} from 'lucide-react'
import { PERMISSAO_DA_ROTA, perfilNaEmpresa, rotuloDoPerfil, type Permissao } from '@/lib/perfis'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { toast } from 'sonner'
import { BotaoTamanhoTexto } from '@/components/BotaoTamanhoTexto'
import { SinoNotificacoes } from '@/components/notificacoes/SinoNotificacoes'
import { OfertaTutorial } from '@/components/tutorial/OfertaTutorial'
import { TutorialGuia } from '@/components/tutorial/TutorialGuia'
import { useTutorial } from '@/components/tutorial/TutorialContext'

// Operação é o que se usa com o carro na porta. Cadastro é o que se mexe de vez
// em quando, sentado — por isso Clientes saiu daqui.
// Cada item tem uma linha de explicação (dica) embaixo do nome, para quem tem pouca
// familiaridade com o sistema saber o que encontra em cada tela.
type ItemMenu = { label: string; dica?: string; path: string; icon: typeof Users }

const navItems: ItemMenu[] = [
  { label: 'Painel', dica: 'Resumo do dia na loja', path: '/', icon: LayoutDashboard },
  {
    label: 'Agendamentos',
    dica: 'Agenda do dia, orçamento e O.S.',
    path: '/agendamentos',
    icon: CalendarClock,
  },
  { label: 'Recepção', dica: 'Checklist sem agendamento', path: '/recepcao', icon: ClipboardCheck },
  { label: 'Oficina', dica: 'O.S., etapas e encerramento', path: '/oficina', icon: Wrench },
  {
    label: 'Orçamentos',
    dica: 'Acompanhe e envie os orçamentos',
    path: '/orcamentos',
    icon: FileSpreadsheet,
  },
  {
    label: 'Relatório de vendas',
    dica: 'Vendas e perdas',
    path: '/relatorio-vendas',
    icon: BarChart3,
  },
  { label: 'Catálogo', dica: 'Ofertas por revisão e modelo', path: '/catalogo', icon: BookOpen },
]

const cadastroNavItems: ItemMenu[] = [
  { label: 'Clientes', dica: 'Clientes e veículos', path: '/clientes', icon: Users },
  { label: 'Empresas', dica: 'Lojas do grupo', path: '/empresas', icon: Building2 },
  { label: 'Usuários', dica: 'Pessoas e perfis de acesso', path: '/usuarios', icon: UserCog },
  { label: 'Serviços', dica: 'Serviços (TMO) do ERP', path: '/cadastro/servicos', icon: Wrench },
  {
    label: 'Peças',
    dica: 'Peças do ERP: estoque e preços',
    path: '/cadastro/pecas',
    icon: Package,
  },
  {
    label: 'Códigos Dealernet (De/Para)',
    dica: 'Ligação com os códigos do DMS',
    path: '/de-para',
    icon: ArrowLeftRight,
  },
  {
    label: 'Checklist por marca',
    dica: 'Itens do checklist por montadora',
    path: '/checklist-marca',
    icon: ListChecks,
  },
  {
    label: 'Cardápios',
    dica: 'Pacotes por grupo de modelos',
    path: '/cardapios',
    icon: Utensils,
  },
]

// Integração: Dealernet e os canais de envio ao cliente (e-mail, SMS e WhatsApp).
const integracaoNavItems: ItemMenu[] = [
  { label: 'Dealernet', dica: 'Conexão com o DMS', path: '/integracao', icon: ArrowLeftRight },
  { label: 'E-mail (SMTP)', dica: 'Envio de e-mails', path: '/integracao/email', icon: Mail },
  { label: 'SMS', dica: 'Envio de SMS', path: '/integracao/sms', icon: MessageSquare },
  {
    label: 'WhatsApp',
    dica: 'Envio por WhatsApp',
    path: '/integracao/whatsapp',
    icon: MessageCircle,
  },
]

const TODOS_ITENS: ItemMenu[] = [
  ...navItems,
  ...cadastroNavItems,
  ...integracaoNavItems,
  { label: 'Tutorial', path: '/tutorial', icon: GraduationCap },
]

/** Título da tela na barra superior (o do menu; telas fora do menu ficam sem). */
function tituloDaRota(caminho: string) {
  return TODOS_ITENS.find((i) => i.path === caminho)?.label ?? ''
}

type GrupoMenu = 'operacao' | 'cadastro' | 'empresa' | 'integracao'
const CHAVE_GRUPOS = 'dealsys:menu-grupos'

/** Grupos que contêm a tela (Integração fica dentro de Empresa). */
function gruposDaRota(caminho: string): GrupoMenu[] {
  if (integracaoNavItems.some((i) => i.path === caminho)) return ['empresa', 'integracao']
  if (cadastroNavItems.some((i) => i.path === caminho)) return ['cadastro']
  if (navItems.some((i) => i.path === caminho)) return ['operacao']
  return []
}

/** Sem nada guardado, só Operação começa aberto. */
function lerGruposSalvos(): Record<GrupoMenu, boolean> {
  const padrao = { operacao: true, cadastro: false, empresa: false, integracao: false }
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_GRUPOS) || 'null')
    return salvo && typeof salvo === 'object' ? { ...padrao, ...salvo } : padrao
  } catch {
    return padrao
  }
}

export default function Layout() {
  const {
    user,
    empresaAtiva,
    empresas,
    logout,
    selecionarEmpresa,
    carregando,
    perfil,
    pode,
    bloqueioLicenca,
    telefoneComercial,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  // Aberto dentro do app (Android/iOS, ?app=1): o app tem o próprio menu e cabeçalho, então
  // o do site some. Vale para a aba inteira, mesmo navegando entre telas.
  const modoApp = (() => {
    try {
      if (new URLSearchParams(location.search).get('app') === '1') {
        sessionStorage.setItem('modo_app', '1')
      }
      return sessionStorage.getItem('modo_app') === '1'
    } catch {
      return false
    }
  })()

  // Offline status & pending count
  const [isOnline, setIsOnline] = useState(offlineSync.isOnline())
  const [pendingCount, setPendingCount] = useState(offlineSync.getQueueCount())
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    const unsubscribe = offlineSync.subscribe(() => {
      setPendingCount(offlineSync.getQueueCount())
    })

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      unsubscribe()
    }
  }, [])

  // Force sync button click
  const handleManualSync = async () => {
    if (pendingCount === 0) {
      toast.info('Nenhuma pendência na fila de sincronização.')
      return
    }
    setSyncing(true)
    const result = await offlineSync.syncNow()
    setSyncing(false)
    if (result.success && result.synced > 0) {
      toast.success(
        `${result.synced} alteraç${result.synced > 1 ? 'ões' : 'ão'} sincronizada(s) com sucesso!`,
      )
    } else {
      toast.error('Não foi possível sincronizar agora. Verifique a conexão.')
    }
  }

  // Menus que abrem e fecham: o da tela atual abre sozinho; o que o usuário abriu ou fechou
  // fica guardado neste navegador.
  const [abertos, setAbertos] = useState<Record<GrupoMenu, boolean>>(() => {
    const salvo = lerGruposSalvos()
    for (const g of gruposDaRota(location.pathname)) salvo[g] = true
    return salvo
  })
  useEffect(() => {
    const grupos = gruposDaRota(location.pathname)
    setAbertos((a) =>
      grupos.every((g) => a[g]) ? a : { ...a, ...Object.fromEntries(grupos.map((g) => [g, true])) },
    )
  }, [location.pathname])
  const alternarGrupo = (g: GrupoMenu) =>
    setAbertos((a) => {
      const novo = { ...a, [g]: !a[g] }
      try {
        localStorage.setItem(CHAVE_GRUPOS, JSON.stringify(novo))
      } catch {
        // Sem armazenamento (janela anônima): só não lembra na próxima visita.
      }
      return novo
    })

  // Tutorial guiado: o item de menu do passo precisa estar à vista (grupo aberto e, no
  // celular, a gaveta do menu aberta); nos outros passos a gaveta fecha para mostrar a tela.
  const { passo: passoTutorial } = useTutorial()
  useEffect(() => {
    if (!passoTutorial) return
    const noMenu = passoTutorial.menu ?? (passoTutorial.alvo?.includes('"perfil"') ? '' : null)
    if (noMenu === null) return setMobileMenuOpen(false)
    const grupos = gruposDaRota(noMenu)
    setAbertos((a) => ({ ...a, ...Object.fromEntries(grupos.map((g) => [g, true])) }))
    if (window.innerWidth < 1024) setMobileMenuOpen(true)
  }, [passoTutorial])

  // Redirect to login if unauthenticated
  useEffect(() => {
    if (!carregando && !user) {
      navigate('/login')
    }
  }, [user, carregando, navigate])

  if (carregando) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#F5F7FA]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-slate-600">Carregando Dealsys Services...</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return null
  }

  // Sistema comercializado: tem loja, mas nenhuma licenciada. Acesso bloqueado até a empresa
  // ser licenciada — orienta a falar com o comercial.
  if (bloqueioLicenca) {
    const telDigitos = telefoneComercial.replace(/\D/g, '')
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#F5F7FA] p-6">
        <div className="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-lg">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100">
            <ShieldAlert className="h-7 w-7 text-amber-700" aria-hidden />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-extrabold text-slate-900">Empresa não licenciada</h1>
            <p className="text-base text-slate-700">
              Sua empresa não está licenciada para usar o Dealsys Services. Fale com o comercial
              para liberar o acesso.
            </p>
          </div>
          <a
            href={`tel:${telDigitos}`}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#0A2E5C] px-4 py-3 text-base font-bold text-white hover:bg-[#0c3a73]"
          >
            <Phone className="h-5 w-5" aria-hidden />
            Comercial: {telefoneComercial}
          </a>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            Sair
          </button>
        </div>
      </div>
    )
  }

  // Menu conforme o perfil na loja ativa: some o que o perfil não pode abrir.
  const permitido = (path: string) => pode(PERMISSAO_DA_ROTA[path] ?? 'operacao')
  const operacaoVisivel = navItems.filter((i) => permitido(i.path))
  const cadastroVisivel = cadastroNavItems.filter((i) => permitido(i.path))
  const integracaoVisivel = integracaoNavItems.filter((i) => permitido(i.path))
  const permissaoDaTela: Permissao | undefined = PERMISSAO_DA_ROTA[location.pathname]
  const telaBloqueada = !!empresaAtiva && !!permissaoDaTela && !pode(permissaoDaTela)

  const renderLink = (item: ItemMenu) => {
    const Icon = item.icon
    const isActive = location.pathname === item.path
    return (
      <NavLink
        key={item.path}
        to={item.path}
        data-tutorial={`menu:${item.path}`}
        onClick={() => setMobileMenuOpen(false)}
        className={`flex items-center gap-3.5 px-3 py-2.5 rounded-lg border-l-4 transition-colors duration-150 ${
          isActive
            ? 'border-[#0A2E5C] bg-blue-50 text-[#0A2E5C]'
            : 'border-transparent text-slate-900 hover:bg-slate-100'
        }`}
      >
        <Icon
          className={`w-5 h-5 shrink-0 ${isActive ? 'text-[#0A2E5C]' : 'text-slate-700'}`}
          aria-hidden
        />
        <span className="min-w-0">
          <span
            className={`block text-sm leading-tight ${isActive ? 'font-bold' : 'font-semibold'}`}
          >
            {item.label}
          </span>
          {item.dica ? (
            <span className="block text-xs leading-snug text-slate-600 mt-0.5">{item.dica}</span>
          ) : null}
        </span>
      </NavLink>
    )
  }
  /** Cabeçalho de um menu que abre e fecha (Operação, Cadastro, Empresa, Integração). */
  const renderGrupo = (
    g: GrupoMenu,
    rotulo: string,
    Icone: typeof Users,
    conteudo: React.ReactNode,
    nivel: 1 | 2 = 1,
  ) => {
    const aberto = !!abertos[g]
    const ativo = gruposDaRota(location.pathname).includes(g)
    return (
      <div key={g}>
        <button
          type="button"
          onClick={() => alternarGrupo(g)}
          aria-expanded={aberto}
          aria-controls={`menu-${g}`}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs uppercase tracking-wider transition-colors duration-150 ${
            nivel === 1 ? 'font-extrabold' : 'font-bold'
          } ${ativo ? 'text-[#0A2E5C]' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
        >
          <Icone className={`w-4 h-4 ${ativo ? 'text-[#0A2E5C]' : 'text-slate-500'}`} aria-hidden />
          <span className="flex-1 text-left">{rotulo}</span>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 transition-transform ${aberto ? 'rotate-180' : ''}`}
          />
        </button>
        {aberto && (
          <div id={`menu-${g}`} className={`mt-1 space-y-0.5 ${nivel === 2 ? 'ml-3' : ''}`}>
            {conteudo}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex h-screen w-full bg-[#F5F7FA] overflow-hidden">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden backdrop-blur-sm transition-opacity"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar - Desktop & Mobile Drawer */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-white text-slate-900 border-r border-slate-200 flex flex-col transition-transform duration-300 ease-in-out lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } ${modoApp ? 'hidden' : ''}`}
      >
        {/* Top Branding + menus: só a lista de menus rola (o rodapé fica sempre visível). */}
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Marca: faixa azul no alto, como a barra superior. */}
          <div className="shrink-0 bg-[#0A2E5C] px-5 py-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-white">
                <Wrench className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div>
                <span className="font-extrabold text-lg tracking-tight text-white">
                  Dealsys <span className="text-[#93C5FD]">Services</span>
                </span>
                <span className="block text-xs text-blue-100 font-semibold tracking-wider uppercase">
                  Pós-Venda Automotivo
                </span>
              </div>
            </div>
            <button
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fechar menu"
              className="lg:hidden text-white/80 hover:text-white p-1 rounded-md"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Quem está usando: nome, loja e perfil. */}
          <div
            data-tutorial="perfil"
            className="shrink-0 flex items-center gap-3 px-4 py-4 border-b-4 border-[#0A2E5C]"
          >
            <Avatar className="w-12 h-12 rounded-xl">
              <AvatarFallback className="rounded-xl bg-[#0A2E5C] text-white font-bold">
                {(user.name || user.email || '?').slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 leading-tight truncate">
                {user.name || user.email}
              </p>
              <p className="text-xs text-slate-600 truncate">
                {empresaAtiva?.nome || 'Escolha a loja no topo'}
              </p>
              {perfil ? (
                <span className="mt-1 inline-block rounded bg-amber-400 px-1.5 py-0.5 text-xs font-bold text-slate-900">
                  {rotuloDoPerfil(perfil)}
                </span>
              ) : null}
            </div>
          </div>

          {/* Nav links */}
          <nav
            aria-label="Menu principal"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 space-y-1"
          >
            {operacaoVisivel.length > 0 &&
              renderGrupo('operacao', 'Operação', LayoutDashboard, operacaoVisivel.map(renderLink))}
            {cadastroVisivel.length > 0 &&
              renderGrupo('cadastro', 'Cadastro', FolderOpen, cadastroVisivel.map(renderLink))}
            {integracaoVisivel.length > 0 &&
              renderGrupo(
                'empresa',
                'Empresa',
                Building2,
                renderGrupo(
                  'integracao',
                  'Integração',
                  Network,
                  integracaoVisivel.map(renderLink),
                  2,
                ),
              )}
            {/* Ajuda: fora dos grupos, sempre à vista para todos os perfis. */}
            <div className="pt-2 mt-2 border-t border-slate-200 space-y-0.5">
              <p className="px-3 pt-1 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Ajuda
              </p>
              {renderLink({
                label: 'Tutorial',
                dica: 'Aprenda passo a passo',
                path: '/tutorial',
                icon: GraduationCap,
              })}
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center gap-3.5 px-3 py-2.5 rounded-lg border-l-4 border-transparent text-slate-900 hover:bg-red-50 hover:text-red-800"
              >
                <LogOut className="w-5 h-5 shrink-0 text-slate-700" aria-hidden />
                <span className="text-sm font-semibold">Sair</span>
              </button>
            </div>
          </nav>
        </div>

        {/* Rodapé azul: loja em uso e conexão. */}
        <div className="shrink-0 bg-[#0A2E5C] px-4 py-3 text-center text-xs text-blue-100 space-y-0.5">
          <p className="truncate">
            <Building2 className="inline w-3.5 h-3.5 mr-1 -mt-0.5" aria-hidden />
            {empresaAtiva?.nome || 'Nenhuma loja selecionada'}
          </p>
          <p>
            {isOnline ? 'Conectado' : 'Sem internet'}
            {pendingCount ? ` · ${pendingCount} pendente(s)` : ' · tudo sincronizado'}
          </p>
        </div>
      </aside>

      {/* Main Content Layout */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header */}
        <header
          className={`h-16 bg-[#0A2E5C] px-3 sm:px-6 flex items-center justify-between gap-2 z-10 shrink-0 shadow-md ${modoApp ? 'hidden' : ''}`}
        >
          {/* A loja encolhe (nome cortado com "...") para os botões da direita caberem com qualquer
              tamanho de texto. */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden p-2 rounded-lg text-white hover:bg-white/10 transition-colors shrink-0"
            >
              <Menu className="w-6 h-6" />
            </button>

            {tituloDaRota(location.pathname) ? (
              <p className="hidden md:block text-lg font-bold text-white truncate shrink-0 max-w-[16rem]">
                {tituloDaRota(location.pathname)}
              </p>
            ) : null}

            {/* Empresa Selector Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-white hover:bg-blue-50 transition-colors text-left min-w-0 max-w-full">
                  <Building2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                  <span className="text-sm font-semibold text-slate-800 min-w-0 sm:max-w-[200px] truncate">
                    {empresaAtiva ? empresaAtiva.nome : 'Selecionar Oficina'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64 bg-white">
                <DropdownMenuLabel className="text-xs text-slate-400 uppercase tracking-wider">
                  Espaço da Oficina (Multi-Empresa)
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {empresas.map((emp) => (
                  <DropdownMenuItem
                    key={emp.id}
                    onClick={() => selecionarEmpresa(emp)}
                    className="flex items-center justify-between cursor-pointer py-2"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium text-slate-800 text-sm truncate">
                        {emp.nome}
                      </span>
                      <span className="block text-xs text-slate-600">
                        {rotuloDoPerfil(
                          perfilNaEmpresa(
                            user as {
                              perfis?: Record<string, string>
                              empresas?: string[]
                              empresa_id?: string
                            },
                            emp.id,
                          ),
                        )}
                      </span>
                    </span>
                    {empresaAtiva?.id === emp.id && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 ml-2 shrink-0" />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Right Header items: Offline Indicator & Sync */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Sync / Offline badge */}
            <div
              onClick={handleManualSync}
              className={`cursor-pointer flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all shadow-sm ${
                !isOnline
                  ? 'bg-red-50 text-red-700 border-red-200 animate-pulse'
                  : pendingCount > 0
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
              title="Clique para sincronizar pendências"
            >
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-red-600 shrink-0" />
              )}

              <span className="hidden sm:inline">{isOnline ? 'Online' : 'Offline'}</span>

              {pendingCount > 0 ? (
                <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-full text-xs font-bold bg-[#2563EB] text-white">
                  {syncing ? (
                    <RefreshCw className="w-3 h-3 animate-spin" />
                  ) : (
                    `${pendingCount} pendente(s)`
                  )}
                </span>
              ) : (
                <span className="text-xs text-emerald-700 font-medium hidden sm:inline">
                  • Sincronizado
                </span>
              )}
            </div>

            {/* Fundo branco: os botões foram desenhados para fundo claro. */}
            <div className="rounded-xl bg-white">
              <BotaoTamanhoTexto />
            </div>

            {empresaAtiva && (
              <div className="rounded-xl bg-white">
                <SinoNotificacoes empresaId={empresaAtiva.id} />
              </div>
            )}

            {/* User Avatar (no celular não cabe ao lado da loja, do status e do sino; o nome e a
                saída ficam no menu lateral) */}
            <div className="hidden sm:flex items-center gap-2 pl-1">
              <Avatar className="w-9 h-9 border-2 border-white/70">
                <AvatarFallback className="bg-[#1B2430] text-white font-bold text-xs">
                  {user.name ? user.name.slice(0, 2).toUpperCase() : 'U'}
                </AvatarFallback>
              </Avatar>
            </div>
          </div>
        </header>

        {/* Dynamic page container (max 1200px centered) */}
        {/* tabIndex: a área com rolagem precisa ser alcançável pelo teclado (WCAG). */}
        <main
          tabIndex={0}
          data-tutorial="conteudo"
          aria-label="Conteúdo da página"
          className={`flex-1 overflow-y-auto focus:outline-none ${modoApp ? 'p-3 sm:p-4' : 'p-4 sm:p-6 lg:p-8'}`}
        >
          <div className="max-w-[1200px] mx-auto w-full">
            {empresas.length === 0 && location.pathname !== '/empresas' ? (
              // Conta sem nenhuma loja liberada (multiempresa): diz o que fazer.
              <div
                role="alert"
                className="mx-auto max-w-lg rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center space-y-2"
              >
                <p className="text-lg font-bold text-slate-900">
                  Sua conta ainda não tem acesso a nenhuma loja
                </p>
                <p className="text-base text-slate-700">
                  Peça a quem administra a loja para liberar o seu acesso em Cadastro &gt; Usuários,
                  informando o e-mail{' '}
                  {user?.email ? <b>{user.email}</b> : 'da sua conta'}.
                </p>
                <p className="text-sm text-slate-700">
                  É uma loja nova?{' '}
                  <NavLink to="/empresas" className="font-bold text-[#1d4ed8] underline">
                    Cadastre a sua loja
                  </NavLink>
                  .
                </p>
              </div>
            ) : telaBloqueada ? (
              <div
                role="alert"
                className="mx-auto mt-10 max-w-xl space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-6"
              >
                <p className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <ShieldAlert className="h-5 w-5 text-amber-700" />
                  Seu perfil não dá acesso a esta tela
                </p>
                <p className="text-base text-slate-700">
                  Em <b>{empresaAtiva?.nome}</b> o seu perfil é <b>{rotuloDoPerfil(perfil)}</b>. Se
                  precisar, peça ao administrador da loja para mudar o seu perfil em Cadastro &gt;
                  Usuários.
                </p>
                <NavLink to="/" className="inline-block font-bold text-[#1d4ed8] underline">
                  Voltar ao início
                </NavLink>
              </div>
            ) : (
              <Outlet />
            )}
          </div>
        </main>
      </div>
      <TutorialGuia />
      {/* Dentro do app (?app=1) quem oferece o tutorial é o próprio app. */}
      <OfertaTutorial oculta={modoApp} />
    </div>
  )
}
