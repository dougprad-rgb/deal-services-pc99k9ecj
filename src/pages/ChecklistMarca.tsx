/**
 * Checklist por marca — quais itens do walkaround do Dealernet entram no checklist de
 * cada montadora (ex.: só os itens da Volkswagen).
 *
 * O webservice do Workflow devolve o mesmo walkaround para qualquer marca. Aqui fica a
 * seleção por marca; a Recepção usa a da marca da loja (cadastro da empresa). Marca sem
 * configuração mostra todos os itens do Dealernet.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { dealernetService } from '@/services/dealernet'
import { croquiService } from '@/services/croqui'
import { checklistMarcaService, chaveDaMarca, type ChecklistMarca } from '@/services/checklistMarca'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { ListChecks, Loader2, RefreshCw, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

type Grupo = Awaited<ReturnType<typeof dealernetService.checklistWalkaround>>['grupos'][number]

export default function ChecklistMarcaPage() {
  const { empresaAtiva } = useAuth()
  const empresaId = empresaAtiva?.id
  const marcaLoja = (empresaAtiva?.marca || '').trim().toUpperCase()

  const [marca, setMarca] = useState(marcaLoja)
  const [marcasCatalogo, setMarcasCatalogo] = useState<string[]>([])
  const [configuradas, setConfiguradas] = useState<ChecklistMarca[]>([])
  const [grupos, setGrupos] = useState<Grupo[]>([])
  const [carregandoItens, setCarregandoItens] = useState(false)
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set())
  const [ativo, setAtivo] = useState(true)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!marca && marcaLoja) setMarca(marcaLoja)
  }, [marcaLoja, marca])

  useEffect(() => {
    croquiService
      .modelos('')
      .then((r) => setMarcasCatalogo(r.marcas))
      .catch(() => undefined)
  }, [])

  const carregarConfiguradas = useCallback(async () => {
    try {
      setConfiguradas(await checklistMarcaService.listar())
    } catch (err) {
      console.error(err)
    }
  }, [])

  useEffect(() => {
    void carregarConfiguradas()
  }, [carregarConfiguradas])

  const chave = chaveDaMarca(marca)
  const atual = configuradas.find((c) => c.marca === chave) ?? null

  // Ao trocar de marca, a seleção é a gravada (ou todos marcados, se ainda não há).
  useEffect(() => {
    if (atual) {
      setSelecionados(new Set(atual.itens || []))
      setAtivo(atual.ativo)
    } else {
      setSelecionados(new Set(grupos.flatMap((g) => g.itens.map((i) => i.codigo))))
      setAtivo(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, atual?.id, grupos])

  const carregarItens = useCallback(async () => {
    if (!empresaId) return
    setCarregandoItens(true)
    try {
      const r = await dealernetService.checklistWalkaround(empresaId, chave || 'FIAT', 1)
      if (!r.success) {
        toast.error('Não foi possível ler o walkaround do Dealernet', { description: r.mensagem })
        return
      }
      setGrupos([...r.grupos].sort((a, b) => a.ordem - b.ordem))
    } catch (err) {
      console.error(err)
      toast.error('Falha ao ler o walkaround do Dealernet.')
    } finally {
      setCarregandoItens(false)
    }
  }, [empresaId, chave])

  useEffect(() => {
    void carregarItens()
    // Os itens não mudam por marca no Dealernet: carrega uma vez por empresa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId])

  const total = useMemo(() => grupos.reduce((n, g) => n + g.itens.length, 0), [grupos])

  const alternar = (codigo: number) =>
    setSelecionados((atual) => {
      const novo = new Set(atual)
      if (novo.has(codigo)) novo.delete(codigo)
      else novo.add(codigo)
      return novo
    })

  const alternarGrupo = (g: Grupo, marcar: boolean) =>
    setSelecionados((atual) => {
      const novo = new Set(atual)
      for (const i of g.itens) {
        if (marcar) novo.add(i.codigo)
        else novo.delete(i.codigo)
      }
      return novo
    })

  const salvar = async () => {
    if (!chave) {
      toast.error('Informe a marca.')
      return
    }
    if (selecionados.size === 0) {
      toast.error('Selecione ao menos um item do checklist.')
      return
    }
    setSalvando(true)
    try {
      await checklistMarcaService.salvar(atual?.id, chave, [...selecionados], ativo)
      toast.success(`Checklist da ${chave} salvo com ${selecionados.size} item(ns).`)
      await carregarConfiguradas()
    } catch (err) {
      console.error(err)
      toast.error('Não foi possível salvar o checklist da marca.')
    } finally {
      setSalvando(false)
    }
  }

  const excluir = async () => {
    if (!atual) return
    if (
      !window.confirm(
        `Remover a configuração da ${atual.marca}? O checklist volta a ter todos os itens.`,
      )
    )
      return
    try {
      await checklistMarcaService.excluir(atual.id)
      toast.success('Configuração removida.')
      await carregarConfiguradas()
    } catch (err) {
      console.error(err)
      toast.error('Não foi possível remover a configuração.')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
          <ListChecks className="w-6 h-6 text-[#2563EB]" />
          Checklist por marca
        </h1>
        <p className="text-base text-slate-700 mt-1">
          Escolha quais itens do walkaround do Dealernet entram no checklist de cada marca. A
          Recepção usa o da marca da loja{marcaLoja ? ` (${marcaLoja})` : ''}; marca sem
          configuração mostra todos os itens.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="marca-checklist">Marca</Label>
            <Input
              id="marca-checklist"
              list="marcas-checklist"
              value={marca}
              onChange={(e) => setMarca(e.target.value.toUpperCase())}
              placeholder="VOLKSWAGEN"
              className="w-56"
            />
            <datalist id="marcas-checklist">
              {[...new Set([...configuradas.map((c) => c.marca), ...marcasCatalogo])].map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 pb-2">
            <Switch checked={ativo} onCheckedChange={setAtivo} />
            Ativo
          </label>
          <div className="flex-1" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void carregarItens()}
            disabled={carregandoItens}
            className="gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${carregandoItens ? 'animate-spin' : ''}`} />
            Recarregar do Dealernet
          </Button>
          {atual && (
            <Button variant="outline" size="sm" onClick={excluir} className="gap-1.5">
              <Trash2 className="w-3.5 h-3.5" />
              Remover
            </Button>
          )}
          <Button
            onClick={salvar}
            disabled={salvando || !chave || !total}
            className="gap-1.5 bg-[#2563EB] hover:bg-[#1d4ed8] text-white"
          >
            <Save className="w-4 h-4" />
            {salvando ? 'Salvando...' : 'Salvar'}
          </Button>
        </div>

        <p className="text-xs text-slate-600">
          {chave
            ? atual
              ? `${chave}: ${selecionados.size} de ${total} itens no checklist${atual.ativo ? '' : ' (configuração inativa: valem todos)'}.`
              : `${chave} ainda sem configuração: hoje o checklist mostra todos os ${total} itens. Desmarque o que não é da marca e salve.`
            : 'Informe a marca.'}
        </p>

        {configuradas.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {configuradas.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setMarca(c.marca)}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
                  c.marca === chave
                    ? 'bg-[#1B2430] text-white border-[#1B2430]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {c.marca} · {(c.itens || []).length}
                {c.ativo ? '' : ' (inativa)'}
              </button>
            ))}
          </div>
        )}
      </div>

      {carregandoItens && !grupos.length ? (
        <p className="text-sm text-slate-600 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Lendo o walkaround do Dealernet...
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {grupos.map((g) => {
            const marcados = g.itens.filter((i) => selecionados.has(i.codigo)).length
            return (
              <div
                key={g.codigo}
                className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900">
                    {g.nome}{' '}
                    <span className="text-xs font-medium text-slate-600">
                      {marcados}/{g.itens.length}
                    </span>
                  </p>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={() => alternarGrupo(g, true)}>
                      Todos
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => alternarGrupo(g, false)}>
                      Nenhum
                    </Button>
                  </div>
                </div>
                <div className="space-y-1">
                  {[...g.itens]
                    .sort((a, b) => a.ordem - b.ordem)
                    .map((i) => (
                      <label
                        key={i.codigo}
                        className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selecionados.has(i.codigo)}
                          onChange={() => alternar(i.codigo)}
                          className="mt-0.5"
                        />
                        <span>
                          {i.descricao}
                          {i.critico && (
                            <span className="ml-1 text-xs font-bold text-rose-600">
                              CRÍTICO
                            </span>
                          )}
                        </span>
                      </label>
                    ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
