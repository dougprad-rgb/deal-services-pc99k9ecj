import React, { createContext, useContext, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import type { RecordModel } from 'pocketbase'
import type { Empresa } from '@/types'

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
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<RecordModel | null>(pb.authStore.record)
  const [empresaAtiva, setEmpresaAtiva] = useState<Empresa | null>(null)
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [carregando, setCarregando] = useState<boolean>(true)

  const recarregarEmpresas = async () => {
    try {
      const records = await pb.collection('empresas').getFullList<Empresa>({
        sort: 'nome',
      })
      setEmpresas(records)

      // Se há empresa salva no localStorage ou do usuário
      const savedEmpresaId =
        localStorage.getItem('empresa_ativa_id') || (pb.authStore.record as any)?.empresa_id
      const encontrada = records.find((e) => e.id === savedEmpresaId) || records[0] || null
      setEmpresaAtiva(encontrada)
      if (encontrada) {
        localStorage.setItem('empresa_ativa_id', encontrada.id)
      }
    } catch (err) {
      console.warn('Erro ao carregar empresas:', err)
    }
  }

  useEffect(() => {
    const unsubscribe = pb.authStore.onChange((token, model) => {
      setUser(model)
      if (!model) {
        setEmpresaAtiva(null)
      } else {
        recarregarEmpresas()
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
      // 1. Cria empresa padrão se não existir ou vincula
      let defaultEmpresaId = ''
      try {
        const emp = await pb.collection('empresas').getFirstListItem('slug="demo"')
        defaultEmpresaId = emp.id
      } catch {
        /* intentionally ignored */
      }

      // 2. Cria usuário
      await pb.collection('users').create({
        name: nome,
        email: email,
        password: pass,
        passwordConfirm: pass,
        empresa_id: defaultEmpresaId || undefined,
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
    localStorage.removeItem('empresa_ativa_id')
  }

  const selecionarEmpresa = (empresa: Empresa) => {
    setEmpresaAtiva(empresa)
    localStorage.setItem('empresa_ativa_id', empresa.id)
  }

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
