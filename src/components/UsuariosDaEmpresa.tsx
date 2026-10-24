/**
 * Usuários com acesso a uma empresa (multiempresa): lista, dar acesso pelo e-mail e retirar.
 * Só quem tem acesso à empresa vê e altera essa lista.
 */
import { useCallback, useEffect, useState } from 'react'
import { acessoEmpresasService, type UsuarioComAcesso } from '@/services/acessoEmpresas'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2, UserMinus, UserPlus } from 'lucide-react'
import { toast } from 'sonner'

const erroDe = (err: unknown, padrao: string) =>
  (err as { response?: { mensagem?: string } })?.response?.mensagem || padrao

export default function UsuariosDaEmpresa({
  empresaId,
  onMudou,
}: {
  empresaId: string
  /** Chamado ao mudar o acesso (para recarregar as empresas do usuário logado). */
  onMudou?: () => void
}) {
  const [usuarios, setUsuarios] = useState<UsuarioComAcesso[]>([])
  const [carregando, setCarregando] = useState(true)
  const [email, setEmail] = useState('')
  const [salvando, setSalvando] = useState('')

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      setUsuarios((await acessoEmpresasService.usuarios(empresaId)).usuarios)
    } catch (err) {
      toast.error(erroDe(err, 'Não foi possível carregar os usuários da loja.'))
    } finally {
      setCarregando(false)
    }
  }, [empresaId])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const alterar = async (alvo: string, acao: 'incluir' | 'remover') => {
    const voce = usuarios.find((u) => u.email === alvo)?.voce
    if (acao === 'remover' && voce && !window.confirm('Retirar o SEU acesso a esta loja?')) return
    setSalvando(alvo)
    try {
      const r = await acessoEmpresasService.alterar(empresaId, alvo, acao)
      toast.success(r.mensagem)
      if (acao === 'incluir') setEmail('')
      await carregar()
      onMudou?.()
    } catch (err) {
      toast.error(erroDe(err, 'Não foi possível alterar o acesso.'))
    } finally {
      setSalvando('')
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-bold text-slate-900">Usuários com acesso</p>
        <p className="text-xs text-slate-600">
          Só quem está nesta lista vê os agendamentos, checklists e orçamentos desta loja.
        </p>
      </div>
      {carregando ? (
        <p className="text-sm text-slate-600 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando...
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {usuarios.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0 text-sm">
                <b className="text-slate-900">{u.nome || u.email}</b>
                {u.voce && <span className="text-slate-600"> (você)</span>}
                <span className="block truncate text-xs text-slate-600">{u.email}</span>
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => alterar(u.email, 'remover')}
                disabled={!!salvando}
                className="gap-1.5 shrink-0"
                aria-label={`Retirar acesso de ${u.nome || u.email}`}
              >
                <UserMinus className="w-4 h-4" /> Retirar
              </Button>
            </li>
          ))}
          {usuarios.length === 0 && (
            <li className="px-3 py-2 text-sm text-slate-600">Ninguém tem acesso ainda.</li>
          )}
        </ul>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(ev) => {
          ev.preventDefault()
          if (email.trim()) void alterar(email.trim(), 'incluir')
        }}
      >
        <div className="flex-1 min-w-[200px] space-y-1">
          <Label htmlFor={`acesso-${empresaId}`}>Dar acesso pelo e-mail da conta</Label>
          <Input
            id={`acesso-${empresaId}`}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="consultor@loja.com.br"
          />
        </div>
        <Button type="submit" disabled={!email.trim() || !!salvando} className="gap-1.5">
          <UserPlus className="w-4 h-4" /> Dar acesso
        </Button>
      </form>
    </div>
  )
}
