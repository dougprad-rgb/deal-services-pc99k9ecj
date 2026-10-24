import pb from '@/lib/pocketbase/client'
import type { Perfil } from '@/lib/perfis'

/** Usuário com acesso a uma empresa (multiempresa). */
export interface UsuarioComAcesso {
  id: string
  nome: string
  email: string
  perfil: Perfil
  /** É a empresa padrão dessa pessoa. */
  padrao: boolean
  /** É o usuário logado. */
  voce: boolean
}

export const acessoEmpresasService = {
  usuarios(empresaId: string) {
    return pb.send<{ usuarios: UsuarioComAcesso[] }>(`/backend/v1/empresas/${empresaId}/usuarios`, {
      method: 'GET',
    })
  },

  alterar(
    empresaId: string,
    email: string,
    acao: 'incluir' | 'alterar' | 'remover',
    perfil?: Perfil,
  ) {
    return pb.send<{ mensagem: string }>(`/backend/v1/empresas/${empresaId}/usuarios`, {
      method: 'POST',
      body: { email, acao, perfil },
    })
  },
}
