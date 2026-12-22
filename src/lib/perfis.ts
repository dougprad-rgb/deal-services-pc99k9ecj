/**
 * Perfil de usuário por empresa. A mesma tabela existe no servidor
 * (pocketbase/hooks/lib/acesso.js), que é quem garante: aqui ela só decide o que mostrar.
 */
export type Perfil = 'administrador' | 'gerente' | 'consultor' | 'tecnico'

export type Permissao =
  | 'operacao' // dashboard, recepção (checklist), oficina, catálogo (leitura)
  | 'atendimento' // agendamentos, orçamentos, clientes, assinatura, O.S. no Dealernet
  | 'vendas' // relatório de vendas
  | 'cadastros' // editar catálogo e kits, De/Para, checklist por marca
  | 'usuarios' // usuários e perfis da empresa, dados da empresa
  | 'integracao' // integração Dealernet

export const PERFIS: { valor: Perfil; rotulo: string; descricao: string }[] = [
  {
    valor: 'administrador',
    rotulo: 'Administrador',
    descricao: 'Tudo, inclusive usuários, dados da loja e integração Dealernet.',
  },
  {
    valor: 'gerente',
    rotulo: 'Gerente',
    descricao: 'Operação, relatório de vendas, catálogo e kits, De/Para e checklist por marca.',
  },
  {
    valor: 'consultor',
    rotulo: 'Consultor',
    descricao: 'Agendamentos, recepção, oficina, orçamentos, assinatura e clientes.',
  },
  {
    valor: 'tecnico',
    rotulo: 'Técnico',
    descricao: 'Recepção (checklist e fotos) e oficina.',
  },
]

const PERMISSOES: Record<Permissao, Perfil[]> = {
  operacao: ['administrador', 'gerente', 'consultor', 'tecnico'],
  atendimento: ['administrador', 'gerente', 'consultor'],
  vendas: ['administrador', 'gerente'],
  cadastros: ['administrador', 'gerente'],
  usuarios: ['administrador'],
  integracao: ['administrador'],
}

/** Permissão exigida por cada tela do menu. */
export const PERMISSAO_DA_ROTA: Record<string, Permissao> = {
  '/': 'operacao',
  '/agendamentos': 'atendimento',
  '/recepcao': 'operacao',
  '/oficina': 'operacao',
  '/orcamentos': 'atendimento',
  '/os-dealernet': 'operacao',
  '/relatorio-vendas': 'vendas',
  '/catalogo': 'operacao',
  '/tutorial': 'operacao',
  '/clientes': 'atendimento',
  '/empresas': 'operacao',
  '/usuarios': 'usuarios',
  '/de-para': 'cadastros',
  '/checklist-marca': 'cadastros',
  '/cardapios': 'cadastros',
  // Consulta no ERP: todos; trazer para o catálogo é da gestão (conferido na rota).
  '/cadastro/servicos': 'operacao',
  '/cadastro/pecas': 'operacao',
  '/integracao': 'integracao',
  '/integracao/email': 'integracao',
  '/integracao/sms': 'integracao',
  '/integracao/whatsapp': 'integracao',
}

export const rotuloDoPerfil = (p: Perfil | null) => PERFIS.find((x) => x.valor === p)?.rotulo ?? ''

export function perfilPermite(perfil: Perfil | null, permissao: Permissao) {
  return !!perfil && PERMISSOES[permissao].includes(perfil)
}

/** Perfil gravado no usuário para a empresa. Acesso sem perfil (conta antiga) = consultor. */
export function perfilNaEmpresa(
  usuario: { perfis?: Record<string, string>; empresas?: string[]; empresa_id?: string } | null,
  empresaId: string | undefined,
): Perfil | null {
  if (!usuario || !empresaId) return null
  const p = usuario.perfis?.[empresaId] as Perfil | undefined
  if (p && PERMISSOES.operacao.includes(p)) return p
  const temAcesso = usuario.empresa_id === empresaId || !!usuario.empresas?.includes(empresaId)
  return temAcesso ? 'consultor' : null
}
