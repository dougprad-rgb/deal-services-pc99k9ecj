import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import type { RecordModel } from 'pocketbase'
import type { Empresa } from '@/types'
import { perfilNaEmpresa, perfilPermite, type Perfil, type Permissao } from '@/lib/perfis'

interface AuthContextType {
  user: RecordModel | null
  empresaAtiva: Empresa | null
  empresas: Empresa[]
  carregando: boolean
  login: (email: string, pass: string) => Promise<void>
  cadastrar: (nome: string, email: string, pass: string) => Promise<void>
  logout: () => void
  selecionarEmpresa: (empresa: Empresa) => void
  recarregarEmpresas: () => Promise<void>
  /** Perfil do usuário na empresa ativa. */
  perfil: Perfil | null
  /** O perfil na empresa ativa (ou na empresa informada) permite esta ação? */
  pode: (permissao: Permissao, empresaId?: string) => boolean
  /** Tem acesso a loja(s), mas nenhuma está licenciada: acesso bloqueado até falar com o comercial. */
  bloqueioLicenca: boolean
  /** Telefone do comercial, exibido na tela de bloqueio. */
  telefoneComercial: string
}

const TELEFONE_COMERCIAL = '(16) 99101-2787'

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<RecordModel | null>(pb.authStore.record)
  const [empresaAtiva, setEmpresaAtiva] = useState<Empresa | null>(null)
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [bloqueioLicenca, setBloqueioLicenca] = useState<boolean>(false)
  const [telefoneComercial, setTelefoneComercial] = useState<string>(TELEFONE_COMERCIAL)
  const [carregando, setCarregando] = useState<boolean>(true)
  // Uma recarga por vez: chamadas simultâneas esperam a mesma (o SDK cancelaria uma delas e a
  // lista de lojas chegaria vazia — "sem acesso a nenhuma loja").
  const recarregando = useRef<Promise<void> | null>(null)
  // Usuário da sessão atual: a renovação do token (authRefresh) dispara onChange com o mesmo
  // usuário e não deve recarregar as lojas — antes isso virava um laço de requisições.
  const usuarioDaSessao = useRef<string | null>(pb.authStore.record?.id ?? null)

  const recarregarEmpresas = () => {
    recarregando.current ??= buscarEmpresas().finally(() => {
      recarregando.current = null
    })
    return recarregando.current
  }

  const buscarEmpresas = async () => {
    try {
      // Perfis e acessos podem ter mudado (outro administrador alterou): relê o usuário.
      try {
        const r = await pb.collection('users').authRefresh()
        setUser(r.record)
      } catch {
        /* sem rede: segue com o que está salvo */
      }
      const records = await pb.collection('empresas').getFullList<Empresa>({
        sort: 'nome',
        requestKey: null,
      })

      // Licenciamento: o sistema é comercializado, então só as lojas licenciadas operam.
      // A coleção `licencas` é controlada pelo fornecedor (superuser-only), por isso quem diz
      // o que está licenciado é o endpoint da sessão. Se ele falhar (backend antigo sem o hook
      // ou sem rede), seguimos sem bloquear — o guard do backend ainda protege as operações.
      let liberadas = records
      let bloqueio = false
      try {
        const lic = await pb.send<{
          telefone_comercial?: string
          empresas?: { id: string; licenciada: boolean }[]
        }>('/backend/v1/licenca/empresas', { method: 'GET', requestKey: null })
        if (lic?.telefone_comercial) setTelefoneComercial(lic.telefone_comercial)
        const licenciadas = new Set((lic?.empresas || []).filter((x) => x.licenciada).map((x) => x.id))
        liberadas = records.filter((e) => licenciadas.has(e.id))
        // Tem loja, mas nenhuma licenciada: bloqueio de acesso (fale com o comercial).
        bloqueio = records.length > 0 && liberadas.length === 0
      } catch {
        liberadas = records // fail-open no front; o backend continua barrando as operações
      }
      setBloqueioLicenca(bloqueio)
      setEmpresas(liberadas)

      // Se há empresa salva no localStorage ou do usuário
      const savedEmpresaId =
        localStorage.getItem('empresa_ativa_id') || (pb.authStore.record as any)?.empresa_id
      const encontrada = liberadas.find((e) => e.id === savedEmpresaId) || liberadas[0] || null
      setEmpresaAtiva(encontrada)
      if (encontrada) {
        localStorage.setItem('empresa_ativa_id', encontrada.id)
      }
    } catch (err) {
      console.warn('Erro ao carregar empresas:', err)
    }
  }

  useEffect(() => {
    const unsubscribe = pb.authStore.onChange((_token, model) => {
      setUser(model)
      const id = model?.id ?? null
      if (id === usuarioDaSessao.current) return // só renovou o token
      usuarioDaSessao.current = id
      if (!model) {
        setEmpresaAtiva(null)
      } else {
        void recarregarEmpresas()
      }
    })

    if (pb.authStore.isValid && pb.authStore.record) {
      recarregarEmpresas().finally(() => setCarregando(false))
    } else {
      setCarregando(false)
    }

    return () => {
      unsubscribe()
    }
  }, [])

  const login = async (email: string, pass: string) => {
    setCarregando(true)
    try {
      const authData = await pb.collection('users').authWithPassword(email, pass)
      setUser(authData.record)
      await recarregarEmpresas()
    } finally {
      setCarregando(false)
    }
  }

  const cadastrar = async (nome: string, email: string, pass: string) => {
    setCarregando(true)
    try {
      // Multiempresa: a conta nasce sem empresa; o acesso às lojas é dado por quem já
      // administra a loja (Cadastro > Empresas > Usuários com acesso).
      await pb.collection('users').create({
        name: nome,
        email: email,
        password: pass,
        passwordConfirm: pass,
      })

      // 3. Login automático
      await login(email, pass)
    } finally {
      setCarregando(false)
    }
  }

  const logout = () => {
    pb.authStore.clear()
    setUser(null)
    setEmpresaAtiva(null)
    setBloqueioLicenca(false)
    localStorage.removeItem('empresa_ativa_id')
  }

  const selecionarEmpresa = (empresa: Empresa) => {
    setEmpresaAtiva(empresa)
    localStorage.setItem('empresa_ativa_id', empresa.id)
  }

  const perfilDe = (empresaId?: string) =>
    perfilNaEmpresa(
      user as { perfis?: Record<string, string>; empresas?: string[]; empresa_id?: string } | null,
      empresaId,
    )
  const perfil = perfilDe(empresaAtiva?.id)
  const pode = (permissao: Permissao, empresaId?: string) =>
    perfilPermite(empresaId ? perfilDe(empresaId) : perfil, permissao)

  return (
    <AuthContext.Provider
      value={{
        user,
        empresaAtiva,
        empresas,
        carregando,
        login,
        cadastrar,
        logout,
        selecionarEmpresa,
        recarregarEmpresas,
        perfil,
        pode,
        bloqueioLicenca,
        telefoneComercial,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider')
  }
  return context
}
