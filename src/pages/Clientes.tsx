import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useRealtime } from '@/hooks/use-realtime'
import type { Cliente, Veiculo, OrdemServico } from '@/types'
import { formatDocumento, formatPhone, formatDate, formatCurrency } from '@/lib/formatters'
import {
  Users,
  Search,
  Plus,
  Car,
  FileSpreadsheet,
  Phone,
  Mail,
  ChevronRight,
  UserCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { toast } from 'sonner'

export const Clientes: React.FC = () => {
  const { empresaAtiva } = useAuth()

  const [clientes, setClientes] = useState<Cliente[]>([])
  const [veiculos, setVeiculos] = useState<Veiculo[]>([])
  const [ordens, setOrdens] = useState<OrdemServico[]>([])
  const [loading, setLoading] = useState(true)
  const [busca, setBusca] = useState('')

  // Modal Novo Cliente
  const [modalNovoAberto, setModalNovoAberto] = useState(false)
  const [nome, setNome] = useState('')
  const [telefone, setTelefone] = useState('')
  const [email, setEmail] = useState('')
  const [documento, setDocumento] = useState('')
  const [salvando, setSalvando] = useState(false)

  // Modal Detalhes do Cliente
  const [clienteSelecionado, setClienteSelecionado] = useState<Cliente | null>(null)

  const carregarDados = async () => {
    if (!empresaAtiva) return
    try {
      const [cls, vcs, ods] = await Promise.all([
        pb.collection('clientes').getFullList<Cliente>({
          filter: `empresa_id = "${empresaAtiva.id}"`,
          sort: 'nome',
        }),
        pb.collection('veiculos').getFullList<Veiculo>({
          filter: `empresa_id = "${empresaAtiva.id}"`,
          sort: 'modelo',
        }),
        pb.collection('ordens_servico').getFullList<OrdemServico>({
          filter: `empresa_id = "${empresaAtiva.id}"`,
          sort: '-created',
        }),
      ])
      setClientes(cls)
      setVeiculos(vcs)
      setOrdens(ods)
    } catch (err) {
      console.warn('Erro ao carregar clientes:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [empresaAtiva])

  useRealtime<Cliente>('clientes', () => {
    carregarDados()
  })

  // Criar novo cliente
  const handleCriarCliente = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!empresaAtiva || !nome.trim() || !telefone.trim()) {
      toast.error('Informe nome e telefone do cliente.')
      return
    }

    setSalvando(true)
    try {
      await pb.collection('clientes').create({
        nome: nome.trim(),
        telefone: telefone.trim(),
        email: email.trim() || undefined,
        documento: [11, 14].includes(documento.replace(/\D/g, '').length)
          ? documento.replace(/\D/g, '')
          : undefined,
        empresa_id: empresaAtiva.id,
      })
      toast.success('Cliente cadastrado com sucesso!')
      setNome('')
      setTelefone('')
      setEmail('')
      setDocumento('')
      setModalNovoAberto(false)
      carregarDados()
    } catch (err) {
      toast.error('Erro ao cadastrar cliente.')
    } finally {
      setSalvando(false)
    }
  }

  // Filtragem
  const clientesFiltrados = clientes.filter((c) => {
    if (!busca.trim()) return true
    const q = busca.toLowerCase()
    return (
      c.nome.toLowerCase().includes(q) ||
      c.telefone.includes(q) ||
      (c.email && c.email.toLowerCase().includes(q))
    )
  })

  return (
    <div className="space-y-6 animate-fade-in pb-16">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B2430] tracking-tight flex items-center gap-2">
            <Users className="w-7 h-7 text-[#2563EB]" />
            Clientes
          </h1>
          <p className="text-base text-slate-700 mt-1">
            Procure o cliente pelo nome, telefone ou placa para ver os carros e os atendimentos dele.
          </p>
        </div>

        <Button
          onClick={() => setModalNovoAberto(true)}
          className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold rounded-xl shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          Novo Cliente
        </Button>
      </div>

      {/* Busca */}
      <div className="bg-white p-4 rounded-2xl border border-[#E3E8EF] shadow-sm flex items-center gap-3">
        <div className="relative w-full max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <Input
            placeholder="Buscar por nome, telefone ou e-mail..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="pl-9 text-xs border-slate-200 rounded-xl"
          />
        </div>
        <span className="text-xs text-slate-500 font-semibold hidden sm:inline">
          Total de {clientesFiltrados.length} cliente(s)
        </span>
      </div>

      {/* Lista de Clientes */}
      <div className="bg-white rounded-2xl border border-[#E3E8EF] shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Carregando clientes...</div>
        ) : clientesFiltrados.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">Nenhum cliente encontrado.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-[#E3E8EF] text-slate-500 text-xs font-bold uppercase">
                <tr>
                  <th className="py-3 px-4">Nome do Cliente</th>
                  <th className="py-3 px-4 hidden md:table-cell">Telefone / WhatsApp</th>
                  <th className="py-3 px-4 hidden md:table-cell">E-mail</th>
                  <th className="py-3 px-4 hidden md:table-cell">Veículos Vinculados</th>
                  <th className="py-3 px-4 hidden md:table-cell">Histórico de O.S.</th>
                  <th className="py-3 px-4 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E8EF]">
                {clientesFiltrados.map((cliente) => {
                  const veiculosDoCliente = veiculos.filter((v) => v.cliente_id === cliente.id)
                  const ordensDoCliente = ordens.filter((o) => o.cliente_id === cliente.id)

                  return (
                    <tr key={cliente.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-slate-900">
                        {cliente.nome}
                        {/* Celular: telefone aqui; as outras colunas ficam ocultas e o botão
                            Ver Perfil continua visível sem rolar a tabela. */}
                        <div className="md:hidden text-xs font-medium text-slate-600 mt-0.5">
                          {cliente.telefone}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 hidden md:table-cell">
                        <div className="flex items-center gap-1.5 text-slate-700 text-xs font-medium">
                          <Phone className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{cliente.telefone}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-500 hidden md:table-cell">
                        {cliente.email || '-'}
                      </td>

                      <td className="py-3.5 px-4 hidden md:table-cell">
                        {veiculosDoCliente.length === 0 ? (
                          <span className="text-xs text-slate-500">Nenhum veículo</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {veiculosDoCliente.map((v) => (
                              <span
                                key={v.id}
                                className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-slate-100 text-[#2563EB] border border-slate-200"
                              >
                                {v.placa} ({v.modelo})
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 hidden md:table-cell">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                          {ordensDoCliente.length} O.S.
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setClienteSelecionado(cliente)}
                          className="h-8 text-xs font-semibold rounded-lg"
                        >
                          Ver Perfil
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Novo Cliente */}
      <Dialog open={modalNovoAberto} onOpenChange={setModalNovoAberto}>
        <DialogContent className="max-w-md bg-white rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Cadastrar Novo Cliente
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCriarCliente} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome Completo *</Label>
              <Input
                required
                placeholder="Ex: Roberto Albuquerque"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Telefone / WhatsApp *</Label>
              <Input
                required
                placeholder="(11) 98765-4321"
                value={telefone}
                onChange={(e) => setTelefone(formatPhone(e.target.value))}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">E-mail (opcional)</Label>
              <Input
                type="email"
                placeholder="cliente@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="novoDocumento" className="text-xs font-semibold text-slate-700">
                CPF ou CNPJ
              </Label>
              <Input
                id="novoDocumento"
                inputMode="numeric"
                placeholder="000.000.000-00"
                value={documento}
                onChange={(e) => setDocumento(formatDocumento(e.target.value))}
                className="text-xs"
              />
              <p className="text-[11px] text-slate-500">
                Os 6 primeiros dígitos são a senha do link do orçamento enviado ao cliente.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setModalNovoAberto(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={salvando}
                className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold"
              >
                {salvando ? 'Salvando...' : 'Salvar Cliente'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: Detalhes do Cliente Selecionado */}
      <Dialog
        open={!!clienteSelecionado}
        onOpenChange={(open) => !open && setClienteSelecionado(null)}
      >
        <DialogContent className="max-w-2xl bg-white rounded-2xl p-6">
          {clienteSelecionado && (
            <div className="space-y-5">
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-700 font-bold">
                    {clienteSelecionado.nome.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <DialogTitle className="text-lg font-bold text-slate-900">
                      {clienteSelecionado.nome}
                    </DialogTitle>
                    <p className="text-xs text-slate-500">
                      {clienteSelecionado.telefone} • {clienteSelecionado.email || 'Sem e-mail'}
                    </p>
                  </div>
                </div>
              </DialogHeader>

              {/* Veículos */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  Veículos Cadastrados
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {veiculos
                    .filter((v) => v.cliente_id === clienteSelecionado.id)
                    .map((v) => (
                      <div
                        key={v.id}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                      >
                        <div className="font-bold font-mono text-[#2563EB]">{v.placa}</div>
                        <div className="font-semibold text-slate-800">
                          {v.marca} {v.modelo}
                        </div>
                        <div className="text-slate-500">
                          {v.ano || '-'} • {v.cor || '-'} •{' '}
                          {v.quilometragem ? `${v.quilometragem} km` : '-'}
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              {/* Histórico O.S. */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  Histórico de Ordens de Serviço
                </span>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {ordens
                    .filter((o) => o.cliente_id === clienteSelecionado.id)
                    .map((o) => (
                      <div
                        key={o.id}
                        className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-bold font-mono text-slate-900">
                            #{o.id.slice(0, 8).toUpperCase()}
                          </span>
                          <span className="text-slate-500 ml-2">{formatDate(o.created)}</span>
                          <div className="text-slate-600 mt-0.5">
                            Status:{' '}
                            <strong className="uppercase">{o.status.replace('_', ' ')}</strong>
                          </div>
                        </div>
                        <span className="font-extrabold text-slate-900 text-sm">
                          {formatCurrency(o.valor_total)}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Clientes
