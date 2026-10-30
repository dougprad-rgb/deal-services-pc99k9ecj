/**
 * Página do link de "esqueci a senha" (e-mail enviado pelo PocketBase, pedido pelo app ou pelo
 * web): a pessoa cria a nova senha e volta ao login. O link vale 30 minutos e serve uma vez.
 */
import React, { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Loader2, Wrench } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const CAMPO =
  'bg-[#121822] border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-[#2563EB]'

export default function RedefinirSenha() {
  const { token = '' } = useParams()
  const [senha, setSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [pronto, setPronto] = useState(false)

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    setErro('')
    if (senha.length < 8) {
      setErro('A senha precisa ter ao menos 8 caracteres.')
      return
    }
    if (senha !== confirmacao) {
      setErro('As duas senhas não são iguais.')
      return
    }
    setSalvando(true)
    try {
      await pb.collection('users').confirmPasswordReset(token, senha, confirmacao)
      setPronto(true)
    } catch (err: any) {
      setErro(
        err?.status === 429
          ? 'Muitas tentativas seguidas. Aguarde um minuto e tente de novo.'
          : 'Este link expirou ou já foi usado. Peça um novo em "Esqueci a senha", no login.',
      )
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gradient-to-br from-[#121820] via-[#1B2430] to-[#0D1219] p-4 text-slate-100">
      <main className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#2563EB] text-white shadow-lg shadow-blue-500/25 mb-2">
            <Wrench className="w-8 h-8 stroke-[2.2]" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Dealsys <span className="text-[#60A5FA]">Services</span>
          </h1>
        </div>
        <Card className="border-[#2D3748] bg-[#1E2736]/90 text-white shadow-2xl rounded-2xl">
          <CardHeader className="pb-4">
            <CardTitle className="text-xl font-bold text-white">Criar nova senha</CardTitle>
            <CardDescription className="text-slate-300 text-sm">
              Use ao menos 8 caracteres. Depois, entre com a nova senha no app ou no sistema.
            </CardDescription>
          </CardHeader>
          {pronto ? (
            <>
              <CardContent>
                <p role="status" className="flex items-center gap-2 text-sm text-emerald-300">
                  <CheckCircle2 className="w-5 h-5 shrink-0" /> Senha alterada. Já pode entrar com a
                  nova senha.
                </p>
              </CardContent>
              <CardFooter>
                <Button asChild className="w-full h-11 bg-[#2563EB] hover:bg-[#1D4ED8] font-bold">
                  <Link to="/login">Ir para o login</Link>
                </Button>
              </CardFooter>
            </>
          ) : (
            <form onSubmit={salvar}>
              <CardContent className="space-y-4">
                {erro && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 p-3 text-sm rounded-lg bg-red-950/70 border border-red-800/80 text-red-200"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                    <span>{erro}</span>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="nova-senha" className="text-slate-300 text-xs font-semibold">
                    Nova senha
                  </Label>
                  <Input
                    id="nova-senha"
                    type="password"
                    required
                    autoComplete="new-password"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    className={CAMPO}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirmar-senha" className="text-slate-300 text-xs font-semibold">
                    Repita a nova senha
                  </Label>
                  <Input
                    id="confirmar-senha"
                    type="password"
                    required
                    autoComplete="new-password"
                    value={confirmacao}
                    onChange={(e) => setConfirmacao(e.target.value)}
                    className={CAMPO}
                  />
                </div>
              </CardContent>
              <CardFooter className="flex flex-col gap-3 pt-2">
                <Button
                  type="submit"
                  disabled={salvando || !token}
                  className="w-full h-11 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold"
                >
                  {salvando ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Salvar nova senha'}
                </Button>
                <Link to="/login" className="text-xs text-slate-300 hover:text-white py-1">
                  Voltar para o login
                </Link>
              </CardFooter>
            </form>
          )}
        </Card>
      </main>
    </div>
  )
}
