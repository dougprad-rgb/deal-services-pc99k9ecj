/* Main App Component - Handles routing (using react-router-dom), query client and other providers */
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider } from '@/contexts/AuthContext'
import Index from './pages/Index'
import Login from './pages/Login'
import Recepcao from './pages/Recepcao'
import Oficina from './pages/Oficina'
import Orcamentos from './pages/Orcamentos'
import Clientes from './pages/Clientes'
import Catalogo from './pages/Catalogo'
import Integracao from './pages/Integracao'
import AprovacaoPublica from './pages/AprovacaoPublica'
import NotFound from './pages/NotFound'
import Layout from './components/Layout'

const App = () => (
  <BrowserRouter>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner richColors position="top-right" />
        <Routes>
          {/* Rota pública de login */}
          <Route path="/login" element={<Login />} />

          {/* Rota pública de aprovação de orçamento (sem autenticação) */}
          <Route path="/o/:id" element={<AprovacaoPublica />} />
          <Route path="/recusar/:id" element={<AprovacaoPublica />} />

          {/* Rotas autenticadas sob o Layout global */}
          <Route element={<Layout />}>
            <Route path="/" element={<Index />} />
            <Route path="/recepcao" element={<Recepcao />} />
            <Route path="/oficina" element={<Oficina />} />
            <Route path="/orcamentos" element={<Orcamentos />} />
            <Route path="/catalogo" element={<Catalogo />} />
            <Route path="/clientes" element={<Clientes />} />
            <Route path="/integracao" element={<Integracao />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </TooltipProvider>
    </AuthProvider>
  </BrowserRouter>
)

export default App
