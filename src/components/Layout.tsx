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
  Settings,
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
  ShieldAlert,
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
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { toast } from 'sonner'
import { SinoNotificacoes } from '@/components/notificacoes/SinoNotificacoes'
import { OfertaTutorial } from '@/components/tutorial/OfertaTutorial'
import { TutorialGuia } from '@/components/tutorial/TutorialGuia'
import { useTutorial } from '@/components/tutorial/TutorialContext'

// Operação é o que se usa com o carro na porta. Cadastro é o que se mexe de vez
// em quando, sentado — por isso Clientes saiu daqui.
const navItems = [
  { label: 'Dashboard', path: '/', icon: LayoutDashboard },
  { label: 'Agendamentos', path: '/agendamentos', icon: CalendarClock },
  { label: 'Recepção', path: '/recepcao', icon: ClipboardCheck },
  { label: 'Oficina', path: '/oficina', icon: Wrench },
  { label: 'Orçamentos', path: '/orcamentos', icon: FileSpreadsheet },
  { label: 'Relatório de Vendas', path: '/relatorio-vendas', icon: BarChart3 },
  { label: 'Catálogo', path: '/catalogo', icon: BookOpen },
]

const cadastroNavItems = [
  { label: 'Clientes', path: '/clientes', icon: Users },
  { label: 'Empresas', path: '/empresas', icon: Building2 },
  { label: 'Códigos Dealernet (De/Para)', path: '/de-para', icon: ArrowLeftRight },
  { label: 'Checklist por marca', path: '/checklist-marca', icon: ListChecks },
]

// Integração: Dealernet e os canais de envio ao cliente (e-mail, SMS e WhatsApp).
const integracaoNavItems = [
  { label: 'Dealernet', path: '/integracao', icon: ArrowLeftRight },
  { label: 'E-mail (SMTP)', path: '/integracao/email', icon: Mail },
  { label: 'SMS', path: '/integracao/sms', icon: MessageSquare },
  { label: 'WhatsApp', path: '/integracao/whatsapp', icon: MessageCircle },
]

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
  const { user, empresaAtiva, empresas, logout, selecionarEmpresa, carregando, perfil, pode } =
    useAuth()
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

  // Menu conforme o perfil na loja ativa: some o que o perfil não pode abrir.
  const permitido = (path: string) => pode(PERMISSAO_DA_ROTA[path] ?? 'operacao')
  const operacaoVisivel = navItems.filter((i) => permitido(i.path))
  const cadastroVisivel = cadastroNavItems.filter((i) => permitido(i.path))
  const integracaoVisivel = integracaoNavItems.filter((i) => permitido(i.path))
  const permissaoDaTela: Permissao | undefined = PERMISSAO_DA_ROTA[location.pathname]
  const telaBloqueada = !!empresaAtiva && !!permissaoDaTela && !pode(permissaoDaTela)

  const renderLink = (item: { label: string; path: string; icon: typeof Users }) => {
    const Icon = item.icon
    const isActive = location.pathname === item.path
    return (
      <NavLink
        key={item.path}
        to={item.path}
        data-tutorial={`menu:${item.path}`}
        onClick={() => setMobileMenuOpen(false)}
        className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium text-sm transition-all duration-150 ${
          isActive
            ? 'bg-[#2563EB] text-white shadow-md shadow-blue-600/30 font-semibold'
            : 'text-slate-300 hover:bg-[#253243] hover:text-white'
        }`}
      >
        <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
        <span>{item.label}</span>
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
          className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all duration-150 ${
            nivel === 1 ? 'font-bold' : 'font-medium'
          } ${ativo ? 'text-white' : 'text-slate-300 hover:bg-[#253243] hover:text-white'}`}
        >
          <Icone className={`w-4 h-4 ${ativo ? 'text-[#60A5FA]' : 'text-slate-400'}`} />
          <span className="flex-1 text-left">{rotulo}</span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform ${aberto ? 'rotate-180' : ''}`}
          />
        </button>
        {aberto && (
          <div id={`menu-${g}`} className="ml-4 mt-1 pl-2 border-l border-slate-700 space-y-1">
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
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#1B2430] text-slate-100 flex flex-col transition-transform duration-300 ease-in-out lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } ${modoApp ? 'hidden' : ''}`}
      >
        {/* Top Branding + menus: só a lista de menus rola (o rodapé fica sempre visível). */}
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="h-16 shrink-0 flex items-center justify-between px-5 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#2563EB] flex items-center justify-center text-white shadow-md shadow-blue-500/30">
                <Wrench className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div>
                <span className="font-extrabold text-lg tracking-tight text-white">
                  Dealsys <span className="text-[#60A5FA]">Services</span>
                </span>
                <span className="block text-xs text-slate-400 font-semibold tracking-wider uppercase">
                  Pós-Venda Automotivo
                </span>
              </div>
            </div>
            <button
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fechar menu"
              className="lg:hidden text-slate-400 hover:text-white p-1 rounded-md"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Nav links */}
          <nav
            aria-label="Menu principal"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-1.5"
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
            <div className="pt-2 mt-2 border-t border-slate-800 space-y-1">
              <p className="px-3.5 pt-1 text-xs font-bold uppercase tracking-wider text-slate-400">
                Ajuda
              </p>
              {renderLink({ label: 'Tutorial', path: '/tutorial', icon: GraduationCap })}
            </div>
          </nav>
        </div>

        {/* Footer Area: Empresa / Config / User */}
        <div className="shrink-0 p-3 border-t border-slate-800 space-y-2">
          {/* Active Empresa Badge */}
          <div
            data-tutorial="perfil"
            className="bg-[#131B24] p-2.5 rounded-xl border border-slate-800 flex items-center gap-2.5"
          >
            <div className="w-8 h-8 rounded-lg bg-[#243142] flex items-center justify-center text-slate-300 shrink-0">
              <Building2 className="w-4 h-4 text-[#2563EB]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">
                {empresaAtiva?.nome || 'Nenhuma loja selecionada'}
              </p>
              <p className="text-xs text-slate-400 truncate">
                {perfil ? `Seu perfil: ${rotuloDoPerfil(perfil)}` : 'Escolha a loja no topo'}
              </p>
            </div>
          </div>

          {/* User profile & Logout */}
          <div className="flex items-center justify-between pt-1 px-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar className="w-8 h-8 border border-slate-700">
                <AvatarFallback className="bg-[#2563EB] text-white font-bold text-xs">
                  {(user.name || user.email || '?').slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-200 truncate">
                  {user.name || user.email}
                </p>
                <p className="text-xs text-slate-400 truncate">{user.email}</p>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={logout}
              title="Sair do sistema"
              className="text-slate-400 hover:text-red-400 hover:bg-red-500/10 h-8 w-8 rounded-lg"
            >
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </aside>

      {/* Main Content Layout */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header */}
        <header
          className={`h-16 bg-white border-b border-[#E3E8EF] px-4 sm:px-6 flex items-center justify-between z-10 shrink-0 ${modoApp ? 'hidden' : ''}`}
        >
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Empresa Selector Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors text-left">
                  <Building2 className="w-4 h-4 text-[#2563EB]" />
                  <span className="text-sm font-semibold text-slate-800 max-w-[140px] sm:max-w-[200px] truncate">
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
          <div className="flex items-center gap-2 sm:gap-3">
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

            {empresaAtiva && <SinoNotificacoes empresaId={empresaAtiva.id} />}

            {/* User Avatar */}
            <div className="flex items-center gap-2 pl-1">
              <Avatar className="w-9 h-9 border border-slate-200">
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
                  Peça a quem administra a loja para liberar o seu acesso em Cadastro &gt; Empresas
                  &gt; Usuários e perfis, informando o e-mail{' '}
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
                  Empresas &gt; Usuários e perfis.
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
