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
  modelo_os_dms: string
  modelo_checklist_dms: string
  modelo_orcamento_dms: string
  modelo_requisicao_dms: string
}

/** Modelos de documento da loja no Dealernet (campo do formulário e rótulo). */
const MODELOS = [
  ['modelo_os_dms', 'Modelo da O.S.', 'O.S.'],
  ['modelo_checklist_dms', 'Modelo do checklist', 'Checklist'],
  ['modelo_orcamento_dms', 'Modelo do orçamento', 'Orçamento'],
  ['modelo_requisicao_dms', 'Modelo da requisição', 'Requisição'],
] as const

const VAZIO: FormularioEmpresa = {
  nome: '',
  slug: '',
  telefone_whatsapp: '',
  dominio: '',
  codigo_dms: '',
  marca: '',
  parcelas_sem_juros: '',
  modelo_os_dms: '',
  modelo_checklist_dms: '',
  modelo_orcamento_dms: '',
  modelo_requisicao_dms: '',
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

  const [buscandoModelos, setBuscandoModelos] = useState(false)
  const buscarModelos = async () => {
    if (!form?.id) return
    setBuscandoModelos(true)
    try {
      const r = await pb.send<{
        success: boolean
        mensagem?: string
        modelos?: { os: string; checklist: string; orcamento: string; requisicao: string }
      }>('/backend/v1/integracao/parametros', { method: 'POST', body: { empresa_id: form.id } })
      if (r.success && r.modelos) {
        const m = r.modelos
        setForm((f) =>
          f
            ? {
                ...f,
                modelo_os_dms: m.os || f.modelo_os_dms,
                modelo_checklist_dms: m.checklist || f.modelo_checklist_dms,
                modelo_orcamento_dms: m.orcamento || f.modelo_orcamento_dms,
                modelo_requisicao_dms: m.requisicao || f.modelo_requisicao_dms,
              }
            : f,
        )
        toast.success(r.mensagem || 'Modelos lidos do Dealernet.')
      } else {
        toast.warning('Não foi possível buscar no Dealernet', {
          description: r.mensagem || 'Digite os modelos no cadastro da loja.',
        })
      }
    } catch {
      toast.warning('Não foi possível buscar no Dealernet', {
        description: 'Digite os modelos no cadastro da loja.',
      })
    } finally {
      setBuscandoModelos(false)
    }
  }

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
      modelo_os_dms: e.modelo_os_dms ?? '',
      modelo_checklist_dms: e.modelo_checklist_dms ?? '',
      modelo_orcamento_dms: e.modelo_orcamento_dms ?? '',
      modelo_requisicao_dms: e.modelo_requisicao_dms ?? '',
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
        modelo_os_dms: form.modelo_os_dms.trim(),
        modelo_checklist_dms: form.modelo_checklist_dms.trim(),
        modelo_orcamento_dms: form.modelo_orcamento_dms.trim(),
        modelo_requisicao_dms: form.modelo_requisicao_dms.trim(),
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

  /** Busca no Dealernet os modelos de documento da loja e grava os que vierem. */
  const lerParametros = async (empresa: Empresa) => {
    setLendoParametro(empresa.id)
    try {
      const resposta = await pb.send<{ success: boolean; mensagem?: string }>(
        '/backend/v1/integracao/parametros',
        { method: 'POST', body: { empresa_id: empresa.id } },
      )
      if (resposta.success) {
        toast.success(resposta.mensagem || 'Modelos lidos do Dealernet.')
        await carregar()
      } else {
        toast.warning('Não foi possível buscar no Dealernet', {
          description: resposta.mensagem || 'Digite os modelos em "Editar e usuários".',
        })
      }
    } catch (err) {
      console.error('Erro ao buscar modelos no Dealernet:', err)
      toast.warning('Não foi possível buscar no Dealernet', {
        description: 'Digite os modelos em "Editar e usuários".',
      })
    } finally {
      setLendoParametro(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Empresas</h1>
          <p className="text-base text-slate-700 mt-1">
            As lojas do grupo. Toque em uma loja para mudar os dados ou as pessoas que usam o
            sistema.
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filtradas.map((empresa) => {
            const ativa = empresaAtiva?.id === empresa.id
            const temModelo = MODELOS.every(([campo]) => !!empresa[campo])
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
                      Modelos no Dealernet
                    </span>
                    {temModelo ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                    )}
                  </div>

                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                    {MODELOS.map(([campo, , curto]) => (
                      <div key={campo} className="min-w-0">
                        <dt className="text-xs text-slate-600">{curto}</dt>
                        <dd className="font-bold text-slate-900 truncate">
                          {empresa[campo] || <span className="font-normal text-slate-600">—</span>}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-600">
                      {empresa.modelo_sincronizado_em
                        ? `lido em ${new Date(empresa.modelo_sincronizado_em).toLocaleString('pt-BR')}`
                        : 'nunca buscado'}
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
                      Buscar no Dealernet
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
              Dados da loja, modelos de documento do Dealernet e as pessoas que usam o sistema.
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

          {/* Modelos de documento no Dealernet: buscados dos parâmetros da oficina ou digitados. */}
          {form && (
            <fieldset className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className="font-bold text-slate-900">Modelos no Dealernet</legend>
                {form.id ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void buscarModelos()}
                    disabled={buscandoModelos}
                    className="gap-1.5"
                  >
                    <RefreshCw className={`w-4 h-4 ${buscandoModelos ? 'animate-spin' : ''}`} />
                    Buscar no Dealernet
                  </Button>
                ) : null}
              </div>
              <p className="text-sm text-slate-700">
                Os modelos de documento que a loja usa no Dealernet. Use “Buscar no Dealernet” para
                preencher; o que não vier, digite.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {MODELOS.map(([campo, rotulo]) => (
                  <div key={campo} className="space-y-1.5">
                    <Label htmlFor={campo}>{rotulo}</Label>
                    <Input
                      id={campo}
                      value={form[campo]}
                      onChange={(e) => setForm({ ...form, [campo]: e.target.value })}
                      placeholder="Ex.: 39"
                    />
                  </div>
                ))}
              </div>
            </fieldset>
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
