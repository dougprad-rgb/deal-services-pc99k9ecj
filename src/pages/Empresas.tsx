/**
 * Cadastro > Empresas
 *
 * Cada empresa é uma loja do grupo. O que diferencia esta tela de um CRUD comum:
 * ela também mostra o modelo de checklist que a loja já tem configurado no
 * Dealernet. Esse campo é somente leitura de propósito — quem manda nele é o DMS,
 * e digitar aqui criaria duas verdades para a mesma configuração.
 */
import React, { useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import type { Empresa } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Building2,
  Plus,
  Pencil,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react'
import { toast } from 'sonner'
import { croquiService } from '@/services/croqui'
import UsuariosDaEmpresa from '@/components/UsuariosDaEmpresa'

interface FormularioEmpresa {
  id?: string
  nome: string
  slug: string
  telefone_whatsapp: string
  dominio: string
  codigo_dms: string
  marca: string
  parcelas_sem_juros: string
}

const VAZIO: FormularioEmpresa = {
  nome: '',
  slug: '',
  telefone_whatsapp: '',
  dominio: '',
  codigo_dms: '',
  marca: '',
  parcelas_sem_juros: '',
}

/** Slug entra na URL pública de aprovação: sem acento, sem espaço, sem surpresa. */
function gerarSlug(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

export default function Empresas() {
  const { empresaAtiva, empresas: minhasEmpresas, recarregarEmpresas, pode } = useAuth()
  // Cria loja quem é administrador de alguma (ou ainda não tem nenhuma: a primeira loja).
  const podeCriar =
    minhasEmpresas.length === 0 || minhasEmpresas.some((e) => pode('usuarios', e.id))

  const [lista, setLista] = useState<Empresa[]>([])
  const [carregando, setCarregando] = useState(true)
  const [busca, setBusca] = useState('')
  const [form, setForm] = useState<FormularioEmpresa | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [lendoParametro, setLendoParametro] = useState<string | null>(null)
  const [marcasCatalogo, setMarcasCatalogo] = useState<string[]>([])

  useEffect(() => {
    croquiService
      .modelos('')
      .then((r) => setMarcasCatalogo(r.marcas))
      .catch(() => undefined)
  }, [])

  const carregar = async () => {
    setCarregando(true)
    try {
      const registros = await pb.collection('empresas').getFullList<Empresa>({ sort: 'nome' })
      setLista(registros)
    } catch (err) {
      console.error('Erro ao carregar empresas:', err)
      toast.error('Não foi possível carregar as empresas.')
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    void carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    if (!termo) return lista
    return lista.filter(
      (e) =>
        e.nome.toLowerCase().includes(termo) ||
        e.slug?.toLowerCase().includes(termo) ||
        e.codigo_dms?.toLowerCase().includes(termo),
    )
  }, [lista, busca])

  const abrirNova = () => setForm({ ...VAZIO })

  const abrirEdicao = (e: Empresa) =>
    setForm({
      id: e.id,
      nome: e.nome ?? '',
      slug: e.slug ?? '',
      telefone_whatsapp: e.telefone_whatsapp ?? '',
      dominio: e.dominio ?? '',
      codigo_dms: e.codigo_dms ?? '',
      marca: e.marca ?? '',
      parcelas_sem_juros: e.parcelas_sem_juros ? String(e.parcelas_sem_juros) : '',
    })

  const salvar = async () => {
    if (!form) return

    if (!form.nome.trim()) {
      toast.error('Informe o nome da loja.')
      return
    }

    const slug = form.slug.trim() || gerarSlug(form.nome)

    // Slug duplicado quebra a URL pública de aprovação do orçamento.
    const conflito = lista.find((e) => e.slug === slug && e.id !== form.id)
    if (conflito) {
      toast.error(`O identificador "${slug}" já é usado por ${conflito.nome}.`)
      return
    }

    setSalvando(true)
    try {
      const payload = {
        nome: form.nome.trim(),
        slug,
        telefone_whatsapp: form.telefone_whatsapp.trim(),
        dominio: form.dominio.trim(),
        codigo_dms: form.codigo_dms.trim(),
        marca: form.marca.trim().toUpperCase(),
        parcelas_sem_juros: Math.min(24, parseInt(form.parcelas_sem_juros, 10) || 0),
      }

      if (form.id) {
        await pb.collection('empresas').update(form.id, payload)
        toast.success('Loja atualizada.')
      } else {
        await pb.collection('empresas').create(payload)
        toast.success('Loja cadastrada.')
      }

      setForm(null)
      await carregar()
      await recarregarEmpresas()
    } catch (err) {
      console.error('Erro ao salvar empresa:', err)
      toast.error('Não foi possível salvar a loja.')
    } finally {
      setSalvando(false)
    }
  }

  /** Relê do Dealernet o modelo de checklist que esta loja tem configurado. */
  const lerParametros = async (empresa: Empresa) => {
    setLendoParametro(empresa.id)
    try {
      const resposta = await pb.send<{
        success: boolean
        modelo_checklist?: string | null
        modelo_vistoria?: string | null
        mensagem?: string
      }>('/backend/v1/integracao/parametros', {
        method: 'POST',
        body: { empresa_id: empresa.id },
      })

      if (resposta.success) {
        toast.success(
          `Lido do Dealernet: checklist "${resposta.modelo_checklist || '(vazio)'}", vistoria "${resposta.modelo_vistoria || '(vazio)'}".`,
        )
        await carregar()
      } else {
        toast.error(resposta.mensagem || 'Não foi possível ler os parâmetros.')
      }
    } catch (err) {
      console.error('Erro ao ler parâmetros do DMS:', err)
      toast.error('Falha ao falar com o Dealernet. Verifique a configuração da integração.')
    } finally {
      setLendoParametro(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Empresas</h1>
          <p className="text-sm text-slate-600 mt-1">
            Lojas do grupo. Cada uma tem a sua integração e o seu modelo de checklist no DMS.
          </p>
        </div>
        {podeCriar && (
          <Button onClick={abrirNova} className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white gap-2">
            <Plus className="w-4 h-4" />
            Nova loja
          </Button>
        )}
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Nome, identificador ou código no DMS"
          className="pl-9"
        />
      </div>

      {carregando ? (
        <p className="text-sm text-slate-600">Carregando lojas...</p>
      ) : filtradas.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <p className="text-sm text-slate-600">
            {busca ? 'Nenhuma loja encontrada.' : 'Nenhuma loja cadastrada ainda.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filtradas.map((empresa) => {
            const ativa = empresaAtiva?.id === empresa.id
            const temModelo = !!empresa.modelo_checklist_dms
            // Editar, ler parâmetros do DMS e gerenciar usuários: só o administrador da loja.
            const administra = pode('usuarios', empresa.id)

            return (
              <div
                key={empresa.id}
                className={`bg-white rounded-2xl border p-5 space-y-4 ${
                  ativa ? 'border-[#2563EB] shadow-sm' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-slate-900 truncate">{empresa.nome}</h2>
                      {ativa && (
                        <span className="text-xs font-bold uppercase tracking-wider text-[#2563EB]">
                          em uso
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 truncate">
                      /{empresa.slug}
                      {empresa.codigo_dms ? ` · DMS ${empresa.codigo_dms}` : ''}
                      {empresa.marca ? ` · ${empresa.marca}` : ''}
                    </p>
                  </div>
                  {administra ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => abrirEdicao(empresa)}
                      className="gap-1.5 shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Editar e usuários
                    </Button>
                  ) : (
                    <span className="text-xs text-slate-600 shrink-0">
                      Só o administrador altera
                    </span>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                      Modelo de checklist no DMS
                    </span>
                    {temModelo ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                    )}
                  </div>

                  <p className="text-sm font-bold text-slate-900">
                    {empresa.modelo_checklist_dms || 'não lido'}
                    {empresa.modelo_vistoria_dms && (
                      <span className="ml-2 text-xs font-medium text-slate-600">
                        vistoria {empresa.modelo_vistoria_dms}
                      </span>
                    )}
                  </p>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-600">
                      {empresa.modelo_sincronizado_em
                        ? `lido em ${new Date(empresa.modelo_sincronizado_em).toLocaleString('pt-BR')}`
                        : 'nunca sincronizado'}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      hidden={!administra}
                      disabled={lendoParametro === empresa.id}
                      onClick={() => lerParametros(empresa)}
                      className="h-7 gap-1.5 text-xs"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${lendoParametro === empresa.id ? 'animate-spin' : ''}`}
                      />
                      Ler do DMS
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Dialog open={!!form} onOpenChange={(aberto) => !aberto && setForm(null)}>
        <DialogContent className="bg-white sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form?.id ? 'Editar loja' : 'Nova loja'}</DialogTitle>
            <DialogDescription>
              O modelo de checklist não entra aqui: ele é lido do Dealernet pelo botão "Ler do DMS".
            </DialogDescription>
          </DialogHeader>

          {form && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="nome">Nome da loja</Label>
                <Input
                  id="nome"
                  value={form.nome}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      nome: e.target.value,
                      slug: form.id ? form.slug : gerarSlug(e.target.value),
                    })
                  }
                  placeholder="Milazzo Jaú"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="slug">Identificador</Label>
                  <Input
                    id="slug"
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: gerarSlug(e.target.value) })}
                  />
                  <p className="text-xs text-slate-600">usado na URL pública de aprovação</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="codigo_dms">Código no DMS</Label>
                  <Input
                    id="codigo_dms"
                    value={form.codigo_dms}
                    onChange={(e) => setForm({ ...form, codigo_dms: e.target.value })}
                    placeholder="1"
                  />
                  <p className="text-xs text-slate-600">
                    código da empresa no Dealernet, usado em toda a integração
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="marca_loja">Marca da loja</Label>
                <Input
                  id="marca_loja"
                  list="marcas-catalogo"
                  value={form.marca}
                  onChange={(e) => setForm({ ...form, marca: e.target.value.toUpperCase() })}
                  placeholder="FIAT"
                />
                <datalist id="marcas-catalogo">
                  {marcasCatalogo.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
                <p className="text-xs text-slate-600">
                  montadora da loja: o checklist, os modelos e o croqui partem dela quando o veículo
                  não traz a marca
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="parcelas">Parcelas sem juros</Label>
                <Input
                  id="parcelas"
                  inputMode="numeric"
                  value={form.parcelas_sem_juros}
                  onChange={(e) =>
                    setForm({ ...form, parcelas_sem_juros: e.target.value.replace(/\D/g, '') })
                  }
                  placeholder="Ex.: 6 (em branco: não mostra)"
                  className="w-48"
                />
                <p className="text-xs text-slate-600">
                  No orçamento mostrado ao cliente pelo app: “ou 6x de R$ …” sem juros.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="whats">WhatsApp</Label>
                  <Input
                    id="whats"
                    value={form.telefone_whatsapp}
                    onChange={(e) => setForm({ ...form, telefone_whatsapp: e.target.value })}
                    placeholder="5514999998888"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dominio">Domínio</Label>
                  <Input
                    id="dominio"
                    value={form.dominio}
                    onChange={(e) => setForm({ ...form, dominio: e.target.value })}
                    placeholder="milazzo.com.br"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Multiempresa: usuários e perfis desta loja (só para loja já cadastrada). */}
          {form?.id ? (
            <div className="border-t border-slate-200 pt-4">
              <UsuariosDaEmpresa empresaId={form.id} onMudou={() => void recarregarEmpresas()} />
            </div>
          ) : (
            <p className="text-xs text-slate-600">
              Você será o administrador desta loja assim que ela for cadastrada. Depois, em Editar e
              usuários, dê acesso às outras pessoas com o perfil de cada uma.
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)} disabled={salvando}>
              Cancelar
            </Button>
            <Button
              onClick={salvar}
              disabled={salvando}
              className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white"
            >
              {salvando ? 'Salvando...' : 'Salvar loja'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
