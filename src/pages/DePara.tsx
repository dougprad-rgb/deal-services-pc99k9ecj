/**
 * De/Para — liga o código do Dealernet ao que existe no sistema.
 *
 * O webservice do Workflow não lista tipos de O.S. nem kits. Esta tabela é a relação que o
 * menu Agendamentos usa: o tipo de O.S. que precifica o atendimento e os kits sugeridos
 * para o veículo (marca, modelo, ano e km).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import type { DePara, TipoDePara } from '@/types'
import { deParaService, tipoDoKit } from '@/services/dePara'
import { catalogoService } from '@/services/catalogo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ArrowLeftRight, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

const TIPOS: { valor: TipoDePara; rotulo: string; codigo: string; exemplo: string }[] = [
  { valor: 'tipo_os', rotulo: 'Tipos de O.S.', codigo: 'Código do Tipo de O.S.', exemplo: '2' },
  { valor: 'kit', rotulo: 'Kits', codigo: 'Código do kit', exemplo: '120' },
  { valor: 'servico', rotulo: 'Serviços (TMO)', codigo: 'Referência do TMO', exemplo: '0010C21' },
  { valor: 'peca', rotulo: 'Peças', codigo: 'Referência da peça', exemplo: '55282942' },
]

const SEM_VINCULO = '__nenhum__'

interface Formulario {
  id?: string
  codigo_dealernet: string
  descricao: string
  registro_id: string
  marca: string
  modelo: string
  ano_inicial: string
  ano_final: string
  km: string
  padrao: boolean
  /** Kit: '' (automático pela km), 'obrigatorio' ou 'opcional'. */
  kit_tipo: '' | 'obrigatorio' | 'opcional'
  midia_url: string
  ativo: boolean
}

const VAZIO: Formulario = {
  codigo_dealernet: '',
  descricao: '',
  registro_id: '',
  marca: '',
  modelo: '',
  ano_inicial: '',
  ano_final: '',
  km: '',
  padrao: false,
  kit_tipo: '',
  midia_url: '',
  ativo: true,
}

export default function DeParaPage() {
  const { empresaAtiva } = useAuth()
  const empresaId = empresaAtiva?.id

  const [tipo, setTipo] = useState<TipoDePara>('tipo_os')
  const [lista, setLista] = useState<DePara[]>([])
  const [carregando, setCarregando] = useState(true)
  const [busca, setBusca] = useState('')
  const [form, setForm] = useState<Formulario | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [itensSistema, setItensSistema] = useState<{ id: string; nome: string }[]>([])

  const info = TIPOS.find((t) => t.valor === tipo)!

  const carregar = useCallback(async () => {
    if (!empresaId) return
    setCarregando(true)
    try {
      setLista(await deParaService.listar(empresaId))
    } catch (err) {
      console.error('Erro ao carregar de/para:', err)
      toast.error('Não foi possível carregar o de/para.')
    } finally {
      setCarregando(false)
    }
  }, [empresaId])

  useEffect(() => {
    carregar()
  }, [carregar])

  // "O que tem no sistema": o catálogo do tipo escolhido. Tipo de O.S. não tem catálogo.
  useEffect(() => {
    if (!empresaId || tipo === 'tipo_os') {
      setItensSistema([])
      return
    }
    const buscar =
      tipo === 'kit'
        ? catalogoService.listarKits(empresaId)
        : tipo === 'servico'
          ? catalogoService.listarServicos(empresaId)
          : catalogoService.listarPecas(empresaId)
    buscar
      .then((itens) => setItensSistema(itens.map((i) => ({ id: i.id, nome: i.nome }))))
      .catch(() => setItensSistema([]))
  }, [empresaId, tipo])

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return lista
      .filter((d) => d.tipo === tipo)
      .filter(
        (d) =>
          !termo ||
          d.codigo_dealernet.toLowerCase().includes(termo) ||
          d.descricao.toLowerCase().includes(termo) ||
          (d.registro_nome || '').toLowerCase().includes(termo) ||
          (d.marca || '').toLowerCase().includes(termo) ||
          (d.modelo || '').toLowerCase().includes(termo),
      )
  }, [lista, tipo, busca])

  const editar = (d: DePara) =>
    setForm({
      id: d.id,
      codigo_dealernet: d.codigo_dealernet,
      descricao: d.descricao,
      registro_id: d.registro_id || '',
      marca: d.marca || '',
      modelo: d.modelo || '',
      ano_inicial: d.ano_inicial ? String(d.ano_inicial) : '',
      ano_final: d.ano_final ? String(d.ano_final) : '',
      km: d.km ? String(d.km) : '',
      padrao: !!d.padrao,
      kit_tipo: d.kit_tipo || '',
      midia_url: d.midia_url || '',
      ativo: d.ativo,
    })

  const salvar = async () => {
    if (!form || !empresaId) return
    const codigo = form.codigo_dealernet.trim()
    const descricao = form.descricao.trim()
    if (!codigo || !descricao) {
      toast.error('Informe o código do Dealernet e a descrição.')
      return
    }
    const duplicado = lista.find(
      (d) =>
        d.tipo === tipo &&
        d.id !== form.id &&
        d.codigo_dealernet.toLowerCase() === codigo.toLowerCase(),
    )
    if (duplicado) {
      toast.error(`O código ${codigo} já está cadastrado como "${duplicado.descricao}".`)
      return
    }

    if (form.midia_url.trim() && !/^https:\/\//i.test(form.midia_url.trim())) {
      toast.error('O link do vídeo ou foto precisa começar com https://')
      return
    }

    setSalvando(true)
    try {
      const kit = tipo === 'kit'
      await deParaService.salvar(form.id, {
        empresa_id: empresaId,
        tipo,
        codigo_dealernet: codigo,
        descricao,
        registro_id: form.registro_id,
        registro_nome: itensSistema.find((i) => i.id === form.registro_id)?.nome || '',
        marca: kit ? form.marca.trim() : '',
        modelo: kit ? form.modelo.trim() : '',
        ano_inicial: kit ? parseInt(form.ano_inicial, 10) || 0 : 0,
        ano_final: kit ? parseInt(form.ano_final, 10) || 0 : 0,
        km: kit ? parseInt(form.km, 10) || 0 : 0,
        padrao: tipo === 'tipo_os' && form.padrao,
        kit_tipo: kit ? form.kit_tipo : '',
        midia_url: kit || tipo === 'servico' ? form.midia_url.trim() : '',
        ativo: form.ativo,
      })

      // Só um tipo de O.S. pode ser o padrão.
      if (tipo === 'tipo_os' && form.padrao) {
        const outros = lista.filter(
          (d) =>
            d.tipo === 'tipo_os' && d.padrao && d.id !== form.id && d.codigo_dealernet !== codigo,
        )
        await Promise.all(outros.map((d) => deParaService.salvar(d.id, { padrao: false })))
      }

      toast.success('De/para salvo.')
      setForm(null)
      await carregar()
    } catch (err) {
      console.error('Erro ao salvar de/para:', err)
      toast.error('Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  const excluir = async (d: DePara) => {
    if (!window.confirm(`Excluir o de/para ${d.codigo_dealernet} — ${d.descricao}?`)) return
    try {
      await deParaService.excluir(d.id)
      toast.success('De/para excluído.')
      await carregar()
    } catch (err) {
      console.error('Erro ao excluir de/para:', err)
      toast.error('Não foi possível excluir.')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">De/Para</h1>
          <p className="text-sm text-slate-600 mt-1">
            Relaciona os códigos do Dealernet com o que existe no sistema. É daqui que o menu
            Agendamentos tira os tipos de O.S. e os kits sugeridos para cada veículo.
          </p>
        </div>
        <Button
          onClick={() => setForm({ ...VAZIO })}
          className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white gap-2"
        >
          <Plus className="w-4 h-4" />
          Novo de/para
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {TIPOS.map((t) => (
          <button
            key={t.valor}
            type="button"
            onClick={() => setTipo(t.valor)}
            className={`text-sm font-bold rounded-full px-4 py-1.5 border transition-colors ${
              tipo === t.valor
                ? 'bg-[#2563EB] border-[#2563EB] text-white'
                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
            }`}
          >
            {t.rotulo}
            <span className="ml-1.5 opacity-70">
              {lista.filter((d) => d.tipo === t.valor).length}
            </span>
          </button>
        ))}
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Código, descrição, marca ou modelo"
            className="pl-9"
          />
        </div>
      </div>

      {carregando ? (
        <p className="text-sm text-slate-600">Carregando...</p>
      ) : filtrados.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <ArrowLeftRight className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <p className="text-sm text-slate-600">
            {busca ? 'Nenhum de/para encontrado.' : `Nenhum de/para de ${info.rotulo} ainda.`}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-bold text-slate-600 border-b border-slate-200">
                <th className="px-4 py-3">Dealernet</th>
                <th className="px-4 py-3">Descrição</th>
                {tipo !== 'tipo_os' && <th className="px-4 py-3">No sistema</th>}
                {tipo === 'kit' && <th className="px-4 py-3">Aplicação</th>}
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3 w-24" />
              </tr>
            </thead>
            <tbody>
              {filtrados.map((d) => (
                <tr key={d.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-3 font-mono font-bold text-slate-900">
                    {d.codigo_dealernet}
                  </td>
                  <td className="px-4 py-3 text-slate-800">{d.descricao}</td>
                  {tipo !== 'tipo_os' && (
                    <td className="px-4 py-3 text-slate-600">{d.registro_nome || '—'}</td>
                  )}
                  {tipo === 'kit' && (
                    <td className="px-4 py-3 text-slate-600">
                      {[
                        d.marca,
                        d.modelo,
                        d.ano_inicial || d.ano_final
                          ? `${d.ano_inicial || '…'}–${d.ano_final || '…'}`
                          : '',
                        d.km ? `${d.km.toLocaleString('pt-BR')} km` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Qualquer veículo'}
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-xs font-bold ${
                          tipoDoKit(d) === 'obrigatorio'
                            ? 'bg-blue-50 text-blue-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {tipoDoKit(d) === 'obrigatorio' ? 'Obrigatório' : 'Opcional'}
                        {!d.kit_tipo ? ' (pela km)' : ''}
                      </span>
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-bold ${d.ativo ? 'text-emerald-700' : 'text-slate-600'}`}
                    >
                      {d.ativo ? 'Ativo' : 'Inativo'}
                    </span>
                    {d.padrao && (
                      <span className="text-xs font-bold text-[#2563EB]"> · Padrão</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => editar(d)}
                        className="text-slate-600 hover:text-slate-700 p-1.5"
                        title="Editar"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => excluir(d)}
                        className="text-slate-600 hover:text-rose-600 p-1.5"
                        title="Excluir"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!form} onOpenChange={(aberto) => !aberto && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {form?.id ? 'Editar' : 'Novo'} de/para — {info.rotulo}
            </DialogTitle>
            <DialogDescription>
              {tipo === 'kit'
                ? 'Marca, modelo, ano e km dizem para quais veículos o kit é sugerido. Campo em branco não restringe.'
                : 'O código é o mesmo cadastrado no Dealernet Workflow.'}
            </DialogDescription>
          </DialogHeader>

          {form && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="dp-codigo">{info.codigo}</Label>
                  <Input
                    id="dp-codigo"
                    value={form.codigo_dealernet}
                    onChange={(e) => setForm({ ...form, codigo_dealernet: e.target.value })}
                    placeholder={info.exemplo}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1.5 col-span-2">
                  <Label htmlFor="dp-descricao">Descrição</Label>
                  <Input
                    id="dp-descricao"
                    value={form.descricao}
                    onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                    placeholder={tipo === 'tipo_os' ? 'Cliente' : 'Revisão 10.000 km'}
                  />
                </div>
              </div>

              {(tipo === 'servico' || tipo === 'kit') && (
                <div className="space-y-1.5">
                  <Label htmlFor="dp-midia">Vídeo ou foto para o cliente (link)</Label>
                  <Input
                    id="dp-midia"
                    type="url"
                    value={form.midia_url}
                    onChange={(e) => setForm({ ...form, midia_url: e.target.value })}
                    placeholder="Ex.: https://youtu.be/... ou link de uma imagem"
                  />
                  <p className="text-xs text-slate-600">
                    Aparece com um ▶ no orçamento do app (modo cliente), para mostrar o serviço.
                  </p>
                </div>
              )}

              {tipo !== 'tipo_os' && (
                <div className="space-y-1.5">
                  <Label htmlFor="dp-registro">Item no sistema (catálogo)</Label>
                  <Select
                    value={form.registro_id || SEM_VINCULO}
                    onValueChange={(v) =>
                      setForm({ ...form, registro_id: v === SEM_VINCULO ? '' : v })
                    }
                  >
                    <SelectTrigger id="dp-registro">
                      <SelectValue placeholder="Sem vínculo" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SEM_VINCULO}>Sem vínculo</SelectItem>
                      {itensSistema.map((i) => (
                        <SelectItem key={i.id} value={i.id}>
                          {i.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {tipo === 'kit' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="dp-marca">Marca</Label>
                      <Input
                        id="dp-marca"
                        value={form.marca}
                        onChange={(e) => setForm({ ...form, marca: e.target.value })}
                        placeholder="FIAT"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="dp-modelo">Modelo</Label>
                      <Input
                        id="dp-modelo"
                        value={form.modelo}
                        onChange={(e) => setForm({ ...form, modelo: e.target.value })}
                        placeholder="STRADA 1.3"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="dp-ano-ini">Ano inicial</Label>
                      <Input
                        id="dp-ano-ini"
                        inputMode="numeric"
                        value={form.ano_inicial}
                        onChange={(e) =>
                          setForm({ ...form, ano_inicial: e.target.value.replace(/\D/g, '') })
                        }
                        placeholder="2021"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="dp-ano-fim">Ano final</Label>
                      <Input
                        id="dp-ano-fim"
                        inputMode="numeric"
                        value={form.ano_final}
                        onChange={(e) =>
                          setForm({ ...form, ano_final: e.target.value.replace(/\D/g, '') })
                        }
                        placeholder="2026"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="dp-km">Km da revisão</Label>
                      <Input
                        id="dp-km"
                        inputMode="numeric"
                        value={form.km}
                        onChange={(e) =>
                          setForm({ ...form, km: e.target.value.replace(/\D/g, '') })
                        }
                        placeholder="10000"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="dp-kit-tipo">Tipo do kit na venda</Label>
                    <select
                      id="dp-kit-tipo"
                      value={form.kit_tipo}
                      onChange={(e) =>
                        setForm({ ...form, kit_tipo: e.target.value as Formulario['kit_tipo'] })
                      }
                      className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="">Automático: com km é revisão obrigatória</option>
                      <option value="obrigatorio">Revisão obrigatória (programada)</option>
                      <option value="opcional">Opcional (serviço adicional)</option>
                    </select>
                  </div>
                </>
              )}

              <div className="flex flex-wrap items-center gap-6">
                <div className="flex items-center gap-2">
                  <Switch
                    id="dp-ativo"
                    checked={form.ativo}
                    onCheckedChange={(v) => setForm({ ...form, ativo: v })}
                  />
                  <Label htmlFor="dp-ativo">Ativo</Label>
                </div>
                {tipo === 'tipo_os' && (
                  <div className="flex items-center gap-2">
                    <Switch
                      id="dp-padrao"
                      checked={form.padrao}
                      onCheckedChange={(v) => setForm({ ...form, padrao: v })}
                    />
                    <Label htmlFor="dp-padrao">Padrão nos agendamentos</Label>
                  </div>
                )}
              </div>
            </div>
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
              {salvando ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
