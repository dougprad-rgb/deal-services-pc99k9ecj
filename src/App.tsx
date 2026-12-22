/* Main App Component - Handles routing (using react-router-dom), query client and other providers */
import { Suspense, lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider } from '@/contexts/AuthContext'
import Index from './pages/Index'
import Login from './pages/Login'
import RedefinirSenha from './pages/RedefinirSenha'
import Recepcao from './pages/Recepcao'
import Agendamentos from './pages/Agendamentos'
import Oficina from './pages/Oficina'
import Orcamentos from './pages/Orcamentos'
import Clientes from './pages/Clientes'
import Empresas from './pages/Empresas'
import Usuarios from './pages/Usuarios'
import DePara from './pages/DePara'
import ChecklistMarca from './pages/ChecklistMarca'
import Cardapios from './pages/Cardapios'
import CadastroErp from './pages/CadastroErp'
import Catalogo from './pages/Catalogo'
import Integracao from './pages/Integracao'
import OsDealernet from './pages/OsDealernet'
import IntegracaoCanal from './pages/IntegracaoCanal'
import AprovacaoPublica from './pages/AprovacaoPublica'
import AssinarDocumento from './pages/AssinarDocumento'
import NotFound from './pages/NotFound'
import Layout from './components/Layout'
import Tutorial from './pages/Tutorial'
import { TutorialProvider } from './components/tutorial/TutorialContext'

// Carregado sob demanda: evita colocar o recharts (~380kB) no bundle principal
// pra todo mundo, já que só quem abre essa tela precisa dele.
const RelatorioVendas = lazy(() => import('./pages/RelatorioVendas'))

const App = () => (
  <BrowserRouter>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        {/* Avisos legíveis: centro do topo (não cobre os botões no celular), mais tempo na
            tela e botão de fechar. */}
        <Sonner
          richColors
          position="top-center"
          closeButton
          duration={7000}
          toastOptions={{ style: { fontSize: '15px' } }}
        />
        <Routes>
          {/* Rota pública de login */}
          <Route path="/login" element={<Login />} />
          <Route path="/redefinir-senha/:token" element={<RedefinirSenha />} />

          {/* Rota pública de aprovação de orçamento (sem autenticação) */}
          <Route path="/o/:id" element={<AprovacaoPublica />} />
          <Route path="/recusar/:id" element={<AprovacaoPublica />} />
          {/* Assinatura digital de documentos pelo cliente (sem autenticação, pelo token) */}
          <Route path="/assinar/:token" element={<AssinarDocumento />} />

          {/* Rotas autenticadas sob o Layout global */}
          <Route
            element={
              <TutorialProvider>
                <Layout />
              </TutorialProvider>
            }
          >
            <Route path="/" element={<Index />} />
            <Route path="/agendamentos" element={<Agendamentos />} />
            <Route path="/recepcao" element={<Recepcao />} />
            <Route path="/oficina" element={<Oficina />} />
            <Route path="/orcamentos" element={<Orcamentos />} />
            <Route
              path="/relatorio-vendas"
              element={
                <Suspense
                  fallback={<div className="p-6 text-sm text-slate-500">Carregando...</div>}
                >
                  <RelatorioVendas />
                </Suspense>
              }
            />
            <Route path="/os-dealernet" element={<OsDealernet />} />
            <Route path="/catalogo" element={<Catalogo />} />
            <Route path="/tutorial" element={<Tutorial />} />
            <Route path="/clientes" element={<Clientes />} />
            <Route path="/empresas" element={<Empresas />} />
            <Route path="/usuarios" element={<Usuarios />} />
            <Route path="/de-para" element={<DePara />} />
            <Route path="/checklist-marca" element={<ChecklistMarca />} />
            <Route path="/cardapios" element={<Cardapios />} />
            <Route
              path="/cadastro/servicos"
              element={<CadastroErp key="servico" tipo="servico" />}
            />
            <Route path="/cadastro/pecas" element={<CadastroErp key="peca" tipo="peca" />} />
            <Route path="/integracao" element={<Integracao />} />
            <Route path="/integracao/email" element={<IntegracaoCanal canal="email" />} />
            <Route path="/integracao/sms" element={<IntegracaoCanal canal="sms" />} />
            <Route path="/integracao/whatsapp" element={<IntegracaoCanal canal="whatsapp" />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </TooltipProvider>
    </AuthProvider>
  </BrowserRouter>
)

export default App
