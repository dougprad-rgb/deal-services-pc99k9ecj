import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Wrench, ShieldCheck, ArrowRight, Loader2, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'

export const Login: React.FC = () => {
  const navigate = useNavigate()
  const { login, cadastrar, user } = useAuth()

  const [isCadastro, setIsCadastro] = useState(false)
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('contato@dealsys.com.br')
  const [password, setPassword] = useState('Dealsys@123')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // If already authenticated, redirect to /
  React.useEffect(() => {
    if (user) {
      navigate('/')
    }
  }, [user, navigate])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg('')
    setLoading(true)

    try {
      if (isCadastro) {
        if (!nome.trim()) {
          setErrorMsg('Por favor, informe seu nome.')
          setLoading(false)
          return
        }
        if (password !== confirmPassword) {
          setErrorMsg('As senhas digitadas não coincidem.')
          setLoading(false)
          return
        }
        if (password.length < 8) {
          setErrorMsg('A senha deve ter no mínimo 8 caracteres.')
          setLoading(false)
          return
        }

        await cadastrar(nome, email, password)
        toast.success('Conta criada com sucesso! Bem-vindo.')
      } else {
        await login(email, password)
        toast.success('Login realizado com sucesso!')
      }
      navigate('/')
    } catch (err: any) {
      console.error(err)
      const msg =
        err?.data?.message || err?.message || 'Falha na autenticação. Verifique suas credenciais.'
      setErrorMsg(msg)
      toast.error('Erro ao acessar a conta.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gradient-to-br from-[#121820] via-[#1B2430] to-[#0D1219] p-4 text-slate-100">
      <div className="w-full max-w-md space-y-6">
        {/* Logo & Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#2563EB] text-white shadow-lg shadow-blue-500/25 mb-2">
            <Wrench className="w-8 h-8 stroke-[2.2]" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Dealsys <span className="text-[#2563EB]">Services</span>
          </h1>
          <p className="text-sm text-slate-500">
            Gestão de pós-venda, recepção veicular e aprovação em tempo real
          </p>
        </div>

        {/* Auth Card */}
        <Card className="border-[#2D3748] bg-[#1E2736]/90 backdrop-blur text-white shadow-2xl rounded-2xl">
          <CardHeader className="pb-4">
            <CardTitle className="text-xl font-bold text-white">
              {isCadastro ? 'Criar nova conta' : 'Acessar sistema'}
            </CardTitle>
            <CardDescription className="text-slate-400 text-sm">
              {isCadastro
                ? 'Preencha os dados abaixo para criar o acesso da sua oficina'
                : 'Entre com seu e-mail e senha cadastrados'}
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-4">
              {errorMsg && (
                <div className="flex items-center gap-2 p-3 text-sm rounded-lg bg-red-950/70 border border-red-800/80 text-red-200">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {isCadastro && (
                <div className="space-y-1.5">
                  <Label htmlFor="nome" className="text-slate-300 text-xs font-semibold">
                    Nome Completo / Consultor
                  </Label>
                  <Input
                    id="nome"
                    type="text"
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Ex: Carlos Mecânico"
                    className="bg-[#121822] border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-[#2563EB]"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-slate-300 text-xs font-semibold">
                  E-mail
                </Label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="bg-[#121822] border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-[#2563EB]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-slate-300 text-xs font-semibold">
                    Senha
                  </Label>
                </div>
                <Input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="bg-[#121822] border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-[#2563EB]"
                />
              </div>

              {isCadastro && (
                <div className="space-y-1.5">
                  <Label htmlFor="confirmPassword" className="text-slate-300 text-xs font-semibold">
                    Confirmar Senha
                  </Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="bg-[#121822] border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-[#2563EB]"
                  />
                </div>
              )}

              {!isCadastro && (
                <div className="p-2.5 rounded-lg bg-[#273244]/60 border border-slate-700/60 text-xs text-slate-300 space-y-1">
                  <div className="flex items-center gap-1.5 font-medium text-slate-200">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Acesso Demo pré-configurado:</span>
                  </div>
                  <div className="text-slate-500 font-mono text-[11px]">
                    contato@dealsys.com.br / Dealsys@123
                  </div>
                </div>
              )}
            </CardContent>

            <CardFooter className="flex flex-col gap-3 pt-2">
              <Button
                type="submit"
                disabled={loading}
                className="w-full h-11 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold transition-all shadow-md shadow-blue-500/20 active:scale-[0.98]"
              >
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <span>{isCadastro ? 'Cadastrar e Acessar' : 'Entrar no Sistema'}</span>
                    <ArrowRight className="w-4 h-4 ml-1.5" />
                  </>
                )}
              </Button>

              <button
                type="button"
                onClick={() => {
                  setIsCadastro(!isCadastro)
                  setErrorMsg('')
                }}
                className="text-xs text-slate-400 hover:text-white transition-colors py-1"
              >
                {isCadastro
                  ? 'Já tem uma conta? Clique aqui para entrar'
                  : 'Primeiro acesso? Crie uma conta agora'}
              </button>
            </CardFooter>
          </form>
        </Card>

        {/* Footer info */}
        <div className="text-center text-xs text-slate-500">
          Dealsys Services • Inspirado em eficiência Acampa • v1.0
        </div>
      </div>
    </div>
  )
}

export default Login
