/**
 * Cadastro > Usuários
 *
 * Quem usa o sistema em cada loja e com qual perfil. O acesso é por loja (multiempresa): a
 * mesma pessoa pode ter perfis diferentes em lojas diferentes, por isso a tela escolhe
 * primeiro a loja e então mostra os usuários dela.
 *
 * Só o administrador da loja gerencia os usuários (o servidor confere). O cadastro da loja
 * em si fica em Cadastro > Empresas.
 */
import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import UsuariosDaEmpresa from '@/components/UsuariosDaEmpresa'
import { Label } from '@/components/ui/label'
import { Users, Building2 } from 'lucide-react'

const classeSelect =
  'h-10 w-full max-w-sm rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]'

export default function Usuarios() {
  const { empresas, empresaAtiva, recarregarEmpresas, pode } = useAuth()

  // Só as lojas que o usuário administra: quem não é administrador não gerencia ninguém.
  const administradas = useMemo(
    () => empresas.filter((e) => pode('usuarios', e.id)),
    [empresas, pode],
  )

  const [empresaId, setEmpresaId] = useState('')
  useEffect(() => {
    // Começa pela loja em uso (se administrada) ou pela primeira administrada.
    if (administradas.length === 0) {
      setEmpresaId('')
      return
    }
    setEmpresaId((atual) => {
      if (atual && administradas.some((e) => e.id === atual)) return atual
      const ativaAdministrada = administradas.find((e) => e.id === empresaAtiva?.id)
      return (ativaAdministrada || administradas[0]).id
    })
  }, [administradas, empresaAtiva?.id])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Usuários</h1>
        <p className="text-base text-slate-700 mt-1">
          As pessoas que usam o sistema e o perfil de cada uma. O acesso é por loja — escolha a
          loja para ver e alterar quem tem acesso a ela.
        </p>
      </div>

      {administradas.length === 0 ? (
        <div className="mx-auto max-w-lg rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center space-y-2">
          <Users className="mx-auto h-8 w-8 text-amber-600" />
          <p className="text-lg font-bold text-slate-900">
            Você não administra nenhuma loja
          </p>
          <p className="text-base text-slate-700">
            Só o administrador de uma loja gerencia os usuários dela. Peça a quem administra a sua
            loja para dar o acesso, ou cadastre uma loja nova em Cadastro &gt; Empresas (você vira o
            administrador dela).
          </p>
        </div>
      ) : (
        <>
          {/* Com mais de uma loja administrada, escolhe qual. Com uma só, mostra o nome fixo. */}
          {administradas.length > 1 ? (
            <div className="space-y-1.5">
              <Label htmlFor="loja-usuarios">Loja</Label>
              <select
                id="loja-usuarios"
                className={classeSelect}
                value={empresaId}
                onChange={(e) => setEmpresaId(e.target.value)}
              >
                {administradas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Building2 className="h-4 w-4 text-[#2563EB]" />
              {administradas[0].nome}
            </p>
          )}

          {empresaId && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <UsuariosDaEmpresa
                key={empresaId}
                empresaId={empresaId}
                onMudou={() => void recarregarEmpresas()}
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}
