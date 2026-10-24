/**
 * Usuários de uma empresa (multiempresa com perfil): lista com o perfil de cada um, dar
 * acesso pelo e-mail com um perfil, trocar o perfil e retirar o acesso.
 * Só o administrador da empresa vê e altera essa lista (o servidor confere).
 */
import { useCallback, useEffect, useState } from 'react'
import { acessoEmpresasService, type UsuarioComAcesso } from '@/services/acessoEmpresas'
import { PERFIS, type Perfil } from '@/lib/perfis'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2, UserMinus, UserPlus } from 'lucide-react'
import { toast } from 'sonner'

const erroDe = (err: unknown, padrao: string) =>
  (err as { response?: { mensagem?: string } })?.response?.mensagem || padrao

const classeSelect =
  'h-10 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] disabled:opacity-60'

export default function UsuariosDaEmpresa({
  empresaId,
  onMudou,
}: {
  empresaId: string
  /** Chamado ao mudar o acesso (para recarregar as empresas e o perfil do usuário logado). */
  onMudou?: () => void
}) {
  const [usuarios, setUsuarios] = useState<UsuarioComAcesso[]>([])
  const [carregando, setCarregando] = useState(true)
  const [email, setEmail] = useState('')
  const [perfilNovo, setPerfilNovo] = useState<Perfil>('consultor')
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

  const alterar = async (
    alvo: string,
    acao: 'incluir' | 'alterar' | 'remover',
    perfil?: Perfil,
  ) => {
    const u = usuarios.find((x) => x.email === alvo)
    if (acao === 'remover' && u?.voce && !window.confirm('Retirar o SEU acesso a esta loja?'))
      return
    if (
      acao === 'alterar' &&
      u?.voce &&
      perfil !== 'administrador' &&
      !window.confirm(
        'Você deixará de ser administrador desta loja e não poderá mais mudar perfis. Continuar?',
      )
    ) {
      return
    }
    setSalvando(alvo)
    try {
      const r = await acessoEmpresasService.alterar(empresaId, alvo, acao, perfil)
      toast.success(r.mensagem)
      if (acao === 'incluir') setEmail('')
      await carregar()
      onMudou?.()
    } catch (err) {
      toast.error(erroDe(err, 'Não foi possível alterar o acesso.'))
      await carregar()
    } finally {
      setSalvando('')
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-bold text-slate-900">Usuários e perfis</p>
        <p className="text-xs text-slate-600">
          Só quem está nesta lista vê os dados desta loja. O perfil define o que cada um pode fazer
          aqui; a mesma pessoa pode ter perfis diferentes em lojas diferentes.
        </p>
      </div>

      <details className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
        <summary className="cursor-pointer font-semibold text-slate-800">
          O que cada perfil pode fazer
        </summary>
        <ul className="mt-2 space-y-1">
          {PERFIS.map((p) => (
            <li key={p.valor}>
              <b>{p.rotulo}:</b> {p.descricao}
            </li>
          ))}
        </ul>
      </details>

      {carregando ? (
        <p className="text-sm text-slate-600 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando...
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {usuarios.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0 flex-1 text-sm">
                <b className="text-slate-900">{u.nome || u.email}</b>
                {u.voce && <span className="text-slate-600"> (você)</span>}
                <span className="block truncate text-xs text-slate-600">{u.email}</span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <select
                  className={classeSelect}
                  value={u.perfil}
                  disabled={!!salvando}
                  aria-label={`Perfil de ${u.nome || u.email}`}
                  onChange={(e) => void alterar(u.email, 'alterar', e.target.value as Perfil)}
                >
                  {PERFIS.map((p) => (
                    <option key={p.valor} value={p.valor}>
                      {p.rotulo}
                    </option>
                  ))}
                </select>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => alterar(u.email, 'remover')}
                  disabled={!!salvando}
                  className="gap-1.5"
                  aria-label={`Retirar acesso de ${u.nome || u.email}`}
                >
                  {salvando === u.email ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UserMinus className="w-4 h-4" />
                  )}
                  Retirar
                </Button>
              </div>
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
          if (email.trim()) void alterar(email.trim(), 'incluir', perfilNovo)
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
        <div className="space-y-1">
          <Label htmlFor={`perfil-${empresaId}`}>Perfil</Label>
          <select
            id={`perfil-${empresaId}`}
            className={classeSelect}
            value={perfilNovo}
            onChange={(e) => setPerfilNovo(e.target.value as Perfil)}
          >
            {PERFIS.map((p) => (
              <option key={p.valor} value={p.valor}>
                {p.rotulo}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={!email.trim() || !!salvando} className="gap-1.5">
          <UserPlus className="w-4 h-4" /> Dar acesso
        </Button>
      </form>
    </div>
  )
}
