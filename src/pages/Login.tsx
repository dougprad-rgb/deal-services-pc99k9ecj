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
import { Wrench, ArrowRight, Loader2, AlertCircle, Eye, EyeOff } from 'lucide-react'
import { toast } from 'sonner'
import pb from '@/lib/pocketbase/client'

export const Login: React.FC = () => {
  const navigate = useNavigate()
  const { login, cadastrar, user } = useAuth()

  const [isCadastro, setIsCadastro] = useState(false)
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  // "Esqueci a senha": pede o link de redefinição por e-mail.
  const [esqueci, setEsqueci] = useState(false)
  const [linkEnviado, setLinkEnviado] = useState(false)
  // Mostrar/ocultar a senha digitada.
  const [verSenha, setVerSenha] = useState(false)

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

  const pedirLink = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg('')
    if (!email.trim().includes('@')) {
      setErrorMsg('Informe o e-mail da sua conta.')
      return
    }
    setLoading(true)
    try {
      await pb.collection('users').requestPasswordReset(email.trim())
      setLinkEnviado(true)
    } catch (err: any) {
      setErrorMsg(
        err?.status === 429
          ? 'Muitos pedidos seguidos. Aguarde um minuto e tente de novo.'
          : 'Não foi possível enviar o link agora. Tente de novo em instantes.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center overflow-hidden bg-[#0D1219] p-4 text-slate-100">
      {/* Fundo comercial: oficina de pós-venda. Fica atrás de uma sobreposição escura para
          manter o contraste do cartão e dos textos. */}
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/login-bg.jpg')" }}
        aria-hidden
      />
      <div
        className="absolute inset-0 bg-gradient-to-br from-[#0D1219]/92 via-[#121820]/88 to-[#0D1219]/96"
        aria-hidden
      />
      <div className="relative z-10 w-full max-w-md space-y-6">
        {/* Logo & Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#2563EB] text-white shadow-lg shadow-blue-500/25 mb-2">
            <Wrench className="w-8 h-8 stroke-[2.2]" />
          </div>
          <h1
            className="text-3xl font-extrabold tracking-tight text-white"
            style={{ textShadow: '0 2px 10px rgba(0,0,0,0.85), 0 0 22px rgba(37,99,235,0.55)' }}
          >
            Dealsys Services
          </h1>
          <p
            className="text-sm text-slate-200"
            style={{ textShadow: '0 1px 6px rgba(0,0,0,0.9)' }}
          >
            Gestão de pós-venda, recepção veicular e aprovação em tempo real
          </p>
        </div>

        {/* Auth Card */}
        <Card className="border-[#2D3748] bg-[#1E2736]/90 backdrop-blur text-white shadow-2xl rounded-2xl">
          <CardHeader className="pb-4">
            <CardTitle className="text-xl font-bold text-white">
              {esqueci ? 'Esqueci a senha' : isCadastro ? 'Criar nova conta' : 'Acessar sistema'}
            </CardTitle>
            <CardDescription className="text-slate-400 text-sm">
              {esqueci
                ? 'Enviaremos um link para você criar uma nova senha'
                : isCadastro
                  ? 'Preencha os dados abaixo para criar o acesso da sua oficina'
                  : 'Entre com seu e-mail e senha cadastrados'}
            </CardDescription>
          </CardHeader>

          {esqueci ? (
            <form onSubmit={pedirLink}>
              <CardContent className="space-y-4">
                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 p-3 text-sm rounded-lg bg-red-950/70 border border-red-800/80 text-red-200"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                    <span>{errorMsg}</span>
                  </div>
                )}
                {linkEnviado ? (
                  <p role="status" className="text-sm text-slate-200">
                    Se <b>{email.trim()}</b> tiver conta, você vai receber em instantes um e-mail
                    com o link para criar uma nova senha. Confira também a caixa de spam.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="email-reset" className="text-slate-300 text-xs font-semibold">
                      E-mail da conta
                    </Label>
                    <Input
                      id="email-reset"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seu@email.com"
                      className="bg-[#121822] border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-[#2563EB]"
                    />
                  </div>
                )}
              </CardContent>
              <CardFooter className="flex flex-col gap-3 pt-2">
                {!linkEnviado && (
                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full h-11 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin mr-2" />
                        <span>Enviando...</span>
                      </>
                    ) : (
                      'Enviar link'
                    )}
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEsqueci(false)
                    setLinkEnviado(false)
                    setErrorMsg('')
                  }}
                  className="text-xs text-slate-300 hover:text-white transition-colors py-1"
                >
                  Voltar para o login
                </button>
              </CardFooter>
            </form>
          ) : (
            <form onSubmit={handleSubmit}>
              <CardContent className="space-y-4">
                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 p-3 text-sm rounded-lg bg-red-950/70 border border-red-800/80 text-red-200"
                  >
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
                    autoFocus
                    autoComplete="email"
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
                    {!isCadastro && (
                      <button
                        type="button"
                        onClick={() => {
                          setEsqueci(true)
                          setLinkEnviado(false)
                          setErrorMsg('')
                        }}
                        className="text-xs font-semibold text-[#93C5FD] hover:text-white"
                      >
                        Esqueci a senha
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={verSenha ? 'text' : 'password'}
                      required
                      autoComplete={isCadastro ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Digite sua senha"
                      className="bg-[#121822] border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-[#2563EB] pr-11"
                    />
                    <button
                      type="button"
                      onClick={() => setVerSenha((v) => !v)}
                      aria-label={verSenha ? 'Ocultar senha' : 'Mostrar senha'}
                      aria-pressed={verSenha}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-white"
                    >
                      {verSenha ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                {isCadastro && (
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="confirmPassword"
                      className="text-slate-300 text-xs font-semibold"
                    >
                      Confirmar Senha
                    </Label>
                    <Input
                      id="confirmPassword"
                      type={verSenha ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita a senha"
                      className="bg-[#121822] border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-[#2563EB]"
                    />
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
                    <>
                      <Loader2 className="w-5 h-5 animate-spin mr-2" />
                      <span>{isCadastro ? 'Cadastrando...' : 'Entrando...'}</span>
                    </>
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
          )}
        </Card>

        {/* Footer info */}
        <div
          className="text-center text-xs text-slate-300"
          style={{ textShadow: '0 1px 6px rgba(0,0,0,0.9)' }}
        >
          Dealsys Services · v1.0 · © 2026 Dealsys Soluções Ltda
        </div>
      </div>
    </div>
  )
}

export default Login
