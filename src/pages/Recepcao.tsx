import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'
import { offlineSync } from '@/services/offlineSync'
import { agendamentoService } from '@/services/agendamento'
import type { ChecklistItem, OrdemServico, Veiculo } from '@/types'
import { formatPhone, formatPlaca } from '@/lib/formatters'
import {
  Check,
  AlertTriangle,
  HelpCircle,
  Car,
  Search,
  Send,
  Save,
  CheckCircle2,
  Clock,
  Plus,
} from 'lucide-react'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import MarcadorAvarias from '@/components/MarcadorAvarias'
import { checklistModeloService } from '@/services/checklistModelo'
import {
  croquiService,
  croquiFotoService,
  prepararFoto,
  type ClassificacaoCroqui,
  type CroquisDoModelo,
  type VistaFoto,
} from '@/services/croqui'
import { CARROCERIAS, type Carroceria } from '@/lib/croquis/carrocerias'

const VISTAS_FOTO: { codigo: VistaFoto; nome: string }[] = [
  { codigo: 'LATERAL_ESQ', nome: 'Lateral esq.' },
  { codigo: 'LATERAL_DIR', nome: 'Lateral dir.' },
  { codigo: 'FRENTE', nome: 'Frente' },
  { codigo: 'TRASEIRA', nome: 'Traseira' },
]
import type { AvariaMarcada, ResolucaoModelo } from '@/types'

// Itens pré-definidos do Checklist inteligente por categorias
const CHECKLIST_DEFAULT: ChecklistItem[] = [
  // Externas
  { categoria: 'Externas', item: 'Para-choque dianteiro', status: 'nao_verificado', fotos: [] },
  { categoria: 'Externas', item: 'Capô e grade frontal', status: 'nao_verificado', fotos: [] },
  {
    categoria: 'Externas',
    item: 'Porta-malas e tampa traseira',
    status: 'nao_verificado',
    fotos: [],
  },
  {
    categoria: 'Externas',
    item: 'Laterais, portas e retrovisores',
    status: 'nao_verificado',
    fotos: [],
  },
  {
    categoria: 'Externas',
    item: 'Vidros, para-brisa e palhetas',
    status: 'nao_verificado',
    fotos: [],
  },
  // Internas
  {
    categoria: 'Internas',
    item: 'Banco do motorista e estofamentos',
    status: 'nao_verificado',
    fotos: [],
  },
  {
    categoria: 'Internas',
    item: 'Painel de instrumentos e hodômetro',
    status: 'nao_verificado',
    fotos: [],
  },
  {
    categoria: 'Internas',
    item: 'Ar-condicionado e ventilação',
    status: 'nao_verificado',
    fotos: [],
  },
  {
    categoria: 'Internas',
    item: 'Cintos de segurança e buzina',
    status: 'nao_verificado',
    fotos: [],
  },
  // Mecânicas
  {
    categoria: 'Mecânicas',
    item: 'Pneus e estepe (desgaste/calibragem)',
    status: 'nao_verificado',
    fotos: [],
  },
  {
    categoria: 'Mecânicas',
    item: 'Nível e aspecto do Óleo do motor',
    status: 'nao_verificado',
    fotos: [],
  },
  {
    categoria: 'Mecânicas',
    item: 'Fluido de freio e pastilhas',
    status: 'nao_verificado',
    fotos: [],
  },
  {
    categoria: 'Mecânicas',
    item: 'Líquido de arrefecimento / radiador',
    status: 'nao_verificado',
    fotos: [],
  },
  { categoria: 'Mecânicas', item: 'Bateria e luzes externas', status: 'nao_verificado', fotos: [] },
]

export const Recepcao: React.FC = () => {
  const navigate = useNavigate()
  const { empresaAtiva } = useAuth()

  // Formulário Veículo & Cliente
  const [placa, setPlaca] = useState('')
  const [marca, setMarca] = useState('')
  const [modelo, setModelo] = useState('')
  const [ano, setAno] = useState('')
  const [cor, setCor] = useState('')
  // Croqui do checklist: tipo de carroceria identificado pelo nome do modelo, no servidor.
  const [croqui, setCroqui] = useState<ClassificacaoCroqui | null>(null)
  const [identificandoCroqui, setIdentificandoCroqui] = useState(false)
  // Croquis gerados pela foto para este modelo (IA própria, serviço de visão).
  const [croquisModelo, setCroquisModelo] = useState<CroquisDoModelo>({ croquis: {}, origem: {} })
  const [gerandoVista, setGerandoVista] = useState<VistaFoto | null>(null)
  const [frenteADireita, setFrenteADireita] = useState(false)
  const [km, setKm] = useState('')
  const [clienteNome, setClienteNome] = useState('')
  const [clienteTelefone, setClienteTelefone] = useState('')
  const [clienteEmail, setClienteEmail] = useState('')

  // Consultor responsável (vem do agendamento sincronizado do ERP, se existir)
  const [consultorNome, setConsultorNome] = useState<string | null>(null)
  const [agendamentoId, setAgendamentoId] = useState<string | null>(null)

  // Checklist items
  const [checklist, setChecklist] = useState<ChecklistItem[]>(CHECKLIST_DEFAULT)
  // Modelo vindo do parâmetro que a loja já tem configurado no Dealernet.
  const [resolucao, setResolucao] = useState<ResolucaoModelo | null>(null)
  const [activeTabCat, setActiveTabCat] = useState<'Externas' | 'Internas' | 'Mecânicas'>(
    'Externas',
  )
  const [salvando, setSalvando] = useState(false)

  // Lista dos veículos recepcionados hoje
  const [recepcionadosHoje, setRecepcionadosHoje] = useState<OrdemServico[]>([])
  const [loadingHoje, setLoadingHoje] = useState(false)

  // Carregar lista de hoje
  const carregarHoje = async () => {
    if (!empresaAtiva) return
    setLoadingHoje(true)
    try {
      const records = await pb.collection('ordens_servico').getFullList<OrdemServico>({
        filter: `empresa_id = "${empresaAtiva.id}"`,
        sort: '-created',
        expand: 'veiculo_id,cliente_id',
      })
      setRecepcionadosHoje(records)
    } catch (err) {
      console.warn('Erro ao carregar recepcionados:', err)
    } finally {
      setLoadingHoje(false)
    }
  }

  useEffect(() => {
    carregarHoje()
  }, [empresaAtiva])

  // Busca automática ao digitar placa (se já existe veículo cadastrado)
  const handlePlacaChange = async (val: string) => {
    const formatted = formatPlaca(val)
    setPlaca(formatted)

    const cleanPlaca = formatted.replace('-', '').trim()
    if (cleanPlaca.length >= 7 && empresaAtiva) {
      try {
        const veiculos = await pb.collection('veiculos').getList<Veiculo>(1, 1, {
          filter: `placa = "${formatted}" || placa = "${cleanPlaca}"`,
          expand: 'cliente_id',
        })

        if (veiculos.items.length > 0) {
          const v = veiculos.items[0]
          setMarca(v.marca || '')
          setModelo(v.modelo || '')
          setAno(v.ano ? String(v.ano) : '')
          setCor(v.cor || '')
          setKm(v.quilometragem ? String(v.quilometragem) : '')

          const cl = v.expand?.cliente_id
          if (cl) {
            setClienteNome(cl.nome || '')
            setClienteTelefone(cl.telefone || '')
            setClienteEmail(cl.email || '')
          }
          toast.info('Veículo já cadastrado encontrado! Dados preenchidos.')
        }
      } catch {
        /* intentionally ignored */
      }

      // Busca agendamento de hoje pra essa placa (vindo do ERP) pra atribuir o consultor
      try {
        const agendamento = await agendamentoService.buscarPorPlacaHoje(
          empresaAtiva.id,
          formatted,
          cleanPlaca,
        )
        if (agendamento) {
          setConsultorNome(agendamento.consultor_nome)
          setAgendamentoId(agendamento.id)
          toast.info(`Agendamento encontrado — consultor: ${agendamento.consultor_nome}`)
        } else {
          setConsultorNome(null)
          setAgendamentoId(null)
        }
      } catch {
        /* intentionally ignored */
      }
    }
  }

  /**
   * Carrega o modelo de checklist da loja. A lista de itens deixa de ser fixa no
   * código e passa a vir do layout que o parâmetro do Dealernet apontou.
   * Se nada resolver, continuamos com a lista padrão — a recepção não para
   * porque um de-para não foi cadastrado.
   */
  useEffect(() => {
    let cancelado = false

    const carregar = async () => {
      try {
        const resultado = await checklistModeloService.resolver(empresaAtiva)
        if (cancelado) return

        setResolucao(resultado)

        const itens = resultado.modelo?.itens
        if (itens && itens.length > 0) {
          setChecklist(
            itens.map((i) => ({
              categoria: i.categoria,
              item: i.item,
              status: 'nao_verificado' as const,
              fotos: [],
              marcacoes: [],
            })),
          )
        }
      } catch (err) {
        console.warn('Não foi possível resolver o modelo de checklist:', err)
      }
    }

    void carregar()
    return () => {
      cancelado = true
    }
  }, [empresaAtiva])

  // Manipulação de status do checklist
  const handleStatusChange = (index: number, newStatus: ChecklistItem['status']) => {
    setChecklist((prev) => {
      const copy = [...prev]
      copy[index] = {
        ...copy[index],
        status: newStatus,
      }
      return copy
    })
  }

  // Descrição da avaria
  const handleDescricaoChange = (index: number, desc: string) => {
    setChecklist((prev) => {
      const copy = [...prev]
      copy[index] = {
        ...copy[index],
        descricao: desc,
      }
      return copy
    })
  }

  /**
   * Foto real da câmera, comprimida antes de entrar no estado.
   * Foto de celular tem vários MB; na rede da oficina isso não sobe, e a fila
   * offline fica entupida. 1600px a 78% dá evidência legível a ~200 KB.
   */
  const comprimirFoto = (arquivo: File, larguraMax = 1600, qualidade = 0.78): Promise<string> =>
    new Promise((resolve, reject) => {
      const img = new Image()
      const url = URL.createObjectURL(arquivo)

      img.onload = () => {
        const escala = Math.min(1, larguraMax / img.width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * escala)
        canvas.height = Math.round(img.height * escala)
        canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
        URL.revokeObjectURL(url)
        resolve(canvas.toDataURL('image/jpeg', qualidade))
      }

      img.onerror = () => {
        URL.revokeObjectURL(url)
        reject(new Error('Não foi possível ler a imagem.'))
      }

      img.src = url
    })

  const handleAddFotoAvaria = async (index: number, arquivo: File, vista: string) => {
    const item = checklist[index]
    const curFotos = item.fotos || []
    if (curFotos.length >= 5) {
      toast.warning('Limite máximo de 5 fotos por item atingido.')
      return
    }

    try {
      const dataUrl = await comprimirFoto(arquivo)
      setChecklist((prev) => {
        const copy = [...prev]
        // Vista de cada foto, no mesmo índice de `fotos`.
        const vistas = [...(copy[index].fotos_vistas || [])]
        vistas.length = curFotos.length
        vistas.push(vista)
        copy[index] = { ...copy[index], fotos: [...curFotos, dataUrl], fotos_vistas: vistas }
        return copy
      })
      toast.success('Foto anexada.')
    } catch {
      toast.error('Não foi possível processar a foto.')
    }
  }

  /** Marcas feitas sobre a foto desta avaria. */
  // Identifica a carroceria quando o consultor para de digitar o modelo.
  useEffect(() => {
    const nomeModelo = modelo.trim()
    if (nomeModelo.length < 2) {
      setCroqui(null)
      setCroquisModelo({ croquis: {}, origem: {} })
      return
    }
    let cancelado = false
    const timer = setTimeout(async () => {
      setIdentificandoCroqui(true)
      try {
        const [r, doModelo] = await Promise.all([
          croquiService.classificar(nomeModelo, marca.trim()),
          croquiFotoService.buscarDoModelo(nomeModelo).catch(() => null),
        ])
        if (!cancelado) {
          setCroqui(r)
          setCroquisModelo(doModelo ?? { croquis: {}, origem: {} })
        }
      } catch (err) {
        // Sem servidor (offline) o consultor escolhe o desenho na mão.
        console.warn('Não foi possível identificar a carroceria:', err)
      } finally {
        if (!cancelado) setIdentificandoCroqui(false)
      }
    }, 600)
    return () => {
      cancelado = true
      clearTimeout(timer)
    }
  }, [modelo, marca])

  /** Gera o croqui desta vista a partir da foto e passa a valer para o modelo. */
  const gerarCroquiPelaFoto = async (vista: VistaFoto, arquivo: File) => {
    if (!modelo.trim()) {
      toast.error('Informe o modelo do veículo antes de gerar o croqui.')
      return
    }
    setGerandoVista(vista)
    try {
      const imagem = await prepararFoto(arquivo)
      const lateral = vista === 'LATERAL_ESQ' || vista === 'LATERAL_DIR'
      const r = await croquiFotoService.gerarPelaFoto({
        modelo: modelo.trim(),
        marca: marca.trim(),
        carroceria: croqui?.carroceria,
        vista,
        imagem,
        placa,
        // Padrão: na lateral esquerda a frente fica à esquerda da foto; na direita, à direita.
        frenteADireita: lateral ? (vista === 'LATERAL_DIR') !== frenteADireita : undefined,
      })
      // Recarrega: a lateral oposta, se não tiver foto, passa a sair espelhada desta.
      const doModelo = await croquiFotoService.buscarDoModelo(modelo.trim()).catch(() => null)
      setCroquisModelo(
        doModelo ?? {
          croquis: { ...croquisModelo.croquis, [vista]: r.croqui },
          origem: { ...croquisModelo.origem, [vista]: 'foto' },
        },
      )
      toast.success('Croqui gerado pela foto.', {
        description: r.avisos.length ? r.avisos.join(' ') : undefined,
      })
    } catch (err) {
      const mensagem =
        (err as { response?: { mensagem?: string } })?.response?.mensagem ||
        'Não foi possível gerar o croqui pela foto.'
      toast.error(mensagem)
    } finally {
      setGerandoVista(null)
    }
  }

  const escolherCarroceria = async (carroceria: Carroceria) => {
    setCroqui({ carroceria, fonte: 'manual', certeza: 'alta', motivo: 'Escolhido pelo consultor.' })
    if (!modelo.trim()) return
    try {
      await croquiService.corrigir(modelo.trim(), marca.trim(), carroceria)
    } catch (err) {
      console.warn('Não foi possível gravar a carroceria escolhida:', err)
    }
  }

  const handleMarcacoesChange = (index: number, marcacoes: AvariaMarcada[]) => {
    setChecklist((prev) => {
      const copy = [...prev]
      copy[index] = { ...copy[index], marcacoes }
      return copy
    })
  }

  const handleRemoverFoto = (itemIndex: number, fotoIndex: number) => {
    setChecklist((prev) => {
      const copy = [...prev]
      const fotos = [...(copy[itemIndex].fotos || [])]
      fotos.splice(fotoIndex, 1)
      const fotosVistas = [...(copy[itemIndex].fotos_vistas || [])]
      fotosVistas.splice(fotoIndex, 1)

      // Apagar a foto 2 não pode deixar a marca da foto 3 apontando para o vazio:
      // marcas daquela foto somem, as seguintes recuam um índice.
      const marcacoes = (copy[itemIndex].marcacoes || [])
        .filter((m) => m.foto_index !== fotoIndex)
        .map((m) =>
          m.foto_index !== undefined && m.foto_index > fotoIndex
            ? { ...m, foto_index: m.foto_index - 1 }
            : m,
        )

      copy[itemIndex] = { ...copy[itemIndex], fotos, fotos_vistas: fotosVistas, marcacoes }
      return copy
    })
  }

  // Salvar Recepção (Rascunho ou Enviar para Oficina)
  const handleSalvar = async (enviarParaOficina: boolean) => {
    if (!placa.trim() || !clienteNome.trim() || !clienteTelefone.trim()) {
      toast.error('Preencha pelo menos a Placa do veículo, Nome do cliente e Telefone.')
      return
    }

    if (!empresaAtiva) {
      toast.error('Nenhuma oficina/empresa selecionada.')
      return
    }

    setSalvando(true)

    const statusOS = enviarParaOficina ? 'em_andamento' : 'rascunho'
    const payload = {
      empresa_id: empresaAtiva.id,
      placa: placa.toUpperCase(),
      marca,
      modelo,
      ano: ano ? parseInt(ano, 10) : undefined,
      cor,
      quilometragem: km ? parseInt(km, 10) : undefined,
      cliente_nome: clienteNome,
      cliente_telefone: clienteTelefone,
      cliente_email: clienteEmail,
      itens_checklist: checklist,
      status: statusOS,
      data_entrada: new Date().toISOString(),
    }

    // Se estiver offline, enfileira no IndexedDB / SyncManager
    if (!offlineSync.isOnline()) {
      offlineSync.enqueue('recepcao', payload)
      toast.warning(
        'Você está offline. A recepção foi salva localmente e será enviada assim que a conexão retornar!',
      )
      resetForm()
      setSalvando(false)
      return
    }

    try {
      // 1. Cria ou atualiza cliente
      let clienteId = ''
      try {
        const clExistente = await pb
          .collection('clientes')
          .getFirstListItem(`empresa_id = "${empresaAtiva.id}" && telefone = "${clienteTelefone}"`)
        clienteId = clExistente.id
      } catch (_) {
        const novoCl = await pb.collection('clientes').create({
          nome: clienteNome,
          telefone: clienteTelefone,
          email: clienteEmail || undefined,
          empresa_id: empresaAtiva.id,
        })
        clienteId = novoCl.id
      }

      // 2. Cria ou atualiza veículo
      let veiculoId = ''
      try {
        const vExistente = await pb
          .collection('veiculos')
          .getFirstListItem(`placa = "${placa.toUpperCase()}"`)
        veiculoId = vExistente.id
      } catch (_) {
        const novoV = await pb.collection('veiculos').create({
          placa: placa.toUpperCase(),
          marca,
          modelo,
          ano: ano ? parseInt(ano, 10) : undefined,
          cor,
          quilometragem: km ? parseInt(km, 10) : undefined,
          cliente_id: clienteId,
          empresa_id: empresaAtiva.id,
        })
        veiculoId = novoV.id
      }

      // 3. Cria Ordem de Serviço
      const randomToken =
        Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)
      await pb.collection('ordens_servico').create({
        status: statusOS,
        veiculo_id: veiculoId,
        cliente_id: clienteId,
        empresa_id: empresaAtiva.id,
        data_entrada: new Date().toISOString(),
        itens_checklist: checklist,
        valor_total: 0,
        token_aprovacao: randomToken,
        status_envio_whatsapp: 'pendente',
        consultor_nome: consultorNome || undefined,
        agendamento_id: agendamentoId || undefined,
      })

      if (agendamentoId) {
        agendamentoService.marcarComoAtendido(agendamentoId)
      }

      toast.success(
        enviarParaOficina
          ? 'Recepção concluída e O.S. enviada para a fila da oficina!'
          : 'Rascunho da recepção salvo com sucesso!',
      )

      resetForm()
      await carregarHoje()

      if (enviarParaOficina) {
        navigate('/oficina')
      }
    } catch (err: any) {
      console.error('Erro ao salvar recepção:', err)
      toast.error('Erro ao salvar no servidor. Salvando na fila offline...')
      offlineSync.enqueue('recepcao', payload)
    } finally {
      setSalvando(false)
    }
  }

  const resetForm = () => {
    setPlaca('')
    setMarca('')
    setModelo('')
    setAno('')
    setCor('')
    setKm('')
    setClienteNome('')
    setClienteTelefone('')
    setClienteEmail('')
    setChecklist(CHECKLIST_DEFAULT)
    setConsultorNome(null)
    setAgendamentoId(null)
  }

  const avariasCount = checklist.filter((i) => i.status === 'avaria').length

  return (
    <div className="space-y-8 animate-fade-in pb-16">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B2430] tracking-tight">
          Recepção do Veículo & Checklist
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Entrada ágil, verificação inteligente com registro de avarias e fotos.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Coluna 1 & 2: Formulário e Checklist */}
        <div className="lg:col-span-2 space-y-6">
          {/* Card: Dados do Veículo e Cliente */}
          <Card className="rounded-2xl border-[#E3E8EF] shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Car className="w-5 h-5 text-[#2563EB]" />
                Identificação do Veículo & Cliente
              </CardTitle>
              {consultorNome && (
                <span className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold w-fit">
                  Consultor (via agendamento): {consultorNome}
                </span>
              )}
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              {/* Linha 1: Placa, Marca, Modelo */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="placa" className="text-xs font-semibold text-slate-700">
                    Placa do Veículo *
                  </Label>
                  <div className="relative">
                    <Input
                      id="placa"
                      placeholder="ABC-1234"
                      value={placa}
                      onChange={(e) => handlePlacaChange(e.target.value)}
                      maxLength={8}
                      className="font-mono uppercase font-bold text-base tracking-wider border-slate-300 focus-visible:ring-[#2563EB]"
                    />
                    <Search className="w-4 h-4 text-slate-400 absolute right-3 top-3 pointer-events-none" />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="marca" className="text-xs font-semibold text-slate-700">
                    Marca
                  </Label>
                  <Input
                    id="marca"
                    placeholder="Ex: Volkswagen, Fiat, Toyota"
                    value={marca}
                    onChange={(e) => setMarca(e.target.value)}
                    className="border-slate-300"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="modelo" className="text-xs font-semibold text-slate-700">
                    Modelo
                  </Label>
                  <Input
                    id="modelo"
                    placeholder="Ex: Gol 1.6, Corolla, Argo"
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value)}
                    className="border-slate-300"
                  />
                </div>
              </div>

              {/* Croqui usado no checklist de avarias */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-700">Croqui do checklist:</span>
                <select
                  aria-label="Tipo de carroceria do croqui"
                  value={croqui?.carroceria ?? ''}
                  onChange={(e) =>
                    e.target.value && escolherCarroceria(e.target.value as Carroceria)
                  }
                  className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs"
                >
                  <option value="" disabled>
                    {identificandoCroqui ? 'Identificando...' : 'Informe o modelo'}
                  </option>
                  {CARROCERIAS.map((c) => (
                    <option key={c.valor} value={c.valor}>
                      {c.nome}
                    </option>
                  ))}
                </select>
                {croqui && (
                  <span
                    className={croqui.certeza === 'baixa' ? 'text-amber-700' : 'text-slate-500'}
                  >
                    {croqui.fonte === 'manual'
                      ? 'escolhido pelo consultor'
                      : croqui.certeza === 'baixa'
                        ? 'palpite pelo nome: confira o desenho'
                        : 'identificado pelo modelo'}
                  </span>
                )}
              </div>

              {/* Croqui do modelo gerado pela foto (IA própria) */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-2">
                <p className="text-xs text-slate-600">
                  <b className="text-slate-700">Croqui do modelo pela foto:</b> fotografe cada vista
                  do carro inteiro, de lado ou de frente, e a IA desenha o croqui deste modelo. Fica
                  valendo para os próximos veículos do mesmo modelo.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {VISTAS_FOTO.map((v) => {
                    const origem = croquisModelo.origem[v.codigo]
                    return (
                      <label
                        key={v.codigo}
                        className={`cursor-pointer text-xs font-semibold rounded-md border px-2.5 py-1.5 ${
                          origem === 'foto'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        } ${gerandoVista ? 'opacity-60 pointer-events-none' : ''}`}
                        title={
                          origem === 'foto'
                            ? 'Gerado pela foto. Toque para refazer.'
                            : origem === 'espelhado'
                              ? 'Espelhado da lateral oposta. Toque para gerar pela foto.'
                              : 'Toque para fotografar esta vista.'
                        }
                      >
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => {
                            const arquivo = e.target.files?.[0]
                            if (arquivo) gerarCroquiPelaFoto(v.codigo, arquivo)
                            e.target.value = ''
                          }}
                        />
                        {gerandoVista === v.codigo ? 'Gerando...' : v.nome}
                        {origem === 'foto' ? ' ✓' : origem === 'espelhado' ? ' (espelhado)' : ''}
                      </label>
                    )
                  })}
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-500 ml-1">
                    <input
                      type="checkbox"
                      checked={frenteADireita}
                      onChange={(e) => setFrenteADireita(e.target.checked)}
                    />
                    frente do carro do lado oposto na foto
                  </label>
                </div>
              </div>

              {/* Linha 2: Ano, Cor, Km */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="ano" className="text-xs font-semibold text-slate-700">
                    Ano de Fabricação
                  </Label>
                  <Input
                    id="ano"
                    type="number"
                    placeholder="Ex: 2021"
                    value={ano}
                    onChange={(e) => setAno(e.target.value)}
                    className="border-slate-300"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="cor" className="text-xs font-semibold text-slate-700">
                    Cor
                  </Label>
                  <Input
                    id="cor"
                    placeholder="Ex: Prata, Preto, Branco"
                    value={cor}
                    onChange={(e) => setCor(e.target.value)}
                    className="border-slate-300"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="km" className="text-xs font-semibold text-slate-700">
                    Quilometragem (KM)
                  </Label>
                  <Input
                    id="km"
                    type="number"
                    placeholder="Ex: 45000"
                    value={km}
                    onChange={(e) => setKm(e.target.value)}
                    className="border-slate-300"
                  />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-2">
                  Dados do Cliente / Proprietário
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="clNome" className="text-xs font-semibold text-slate-700">
                      Nome do Cliente *
                    </Label>
                    <Input
                      id="clNome"
                      placeholder="Ex: João da Silva"
                      value={clienteNome}
                      onChange={(e) => setClienteNome(e.target.value)}
                      className="border-slate-300"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="clTel" className="text-xs font-semibold text-slate-700">
                      Telefone / WhatsApp *
                    </Label>
                    <Input
                      id="clTel"
                      placeholder="(11) 98765-4321"
                      value={clienteTelefone}
                      onChange={(e) => setClienteTelefone(formatPhone(e.target.value))}
                      className="border-slate-300"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="clEmail" className="text-xs font-semibold text-slate-700">
                      E-mail (opcional)
                    </Label>
                    <Input
                      id="clEmail"
                      type="email"
                      placeholder="joao@email.com"
                      value={clienteEmail}
                      onChange={(e) => setClienteEmail(e.target.value)}
                      className="border-slate-300"
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Card: Checklist Inteligente */}
          <Card className="rounded-2xl border-[#E3E8EF] shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  Checklist de Inspeção Inteligente
                </CardTitle>
                <p className="text-xs text-slate-500 mt-0.5">
                  Assinale o estado de cada componente. Ao marcar avaria, informe o detalhe e tire
                  foto.
                </p>
              </div>

              {avariasCount > 0 && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{avariasCount} avaria(s)</span>
                </div>
              )}
            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              {/* Abas das Categorias */}
              {resolucao && (
                <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                    {resolucao.modelo?.nome || 'Checklist padrão'}
                  </span>
                  <span className="text-slate-400">definido por {resolucao.origem}</span>
                  {resolucao.pendencias.length > 0 && (
                    <span
                      className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200"
                      title={resolucao.pendencias.join(' · ')}
                    >
                      cadastro pendente no de-para
                    </span>
                  )}
                </div>
              )}

              <div className="flex border-b border-slate-200">
                {(['Externas', 'Internas', 'Mecânicas'] as const).map((cat) => {
                  const isActive = activeTabCat === cat
                  const countInCat = checklist.filter((i) => i.categoria === cat).length
                  const avariasInCat = checklist.filter(
                    (i) => i.categoria === cat && i.status === 'avaria',
                  ).length

                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveTabCat(cat)}
                      className={`py-2 px-4 font-semibold text-xs sm:text-sm border-b-2 transition-all flex items-center gap-2 ${
                        isActive
                          ? 'border-[#2563EB] text-[#2563EB]'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <span>{cat}</span>
                      <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600">
                        {countInCat}
                      </span>
                      {avariasInCat > 0 && <span className="w-2 h-2 rounded-full bg-amber-500" />}
                    </button>
                  )
                })}
              </div>

              {/* Itens da Categoria Ativa */}
              <div className="space-y-3">
                {checklist.map((item, index) => {
                  if (item.categoria !== activeTabCat) return null

                  return (
                    <div
                      key={item.item}
                      className={`p-3.5 rounded-xl border transition-all ${
                        item.status === 'avaria'
                          ? 'border-amber-300 bg-amber-50/40'
                          : item.status === 'ok'
                            ? 'border-emerald-200 bg-emerald-50/20'
                            : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <span className="font-semibold text-sm text-slate-900">{item.item}</span>

                        {/* Botões de Ação OK / Avaria / Não verificado */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStatusChange(index, 'ok')}
                            className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                              item.status === 'ok'
                                ? 'bg-emerald-600 text-white shadow-sm'
                                : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>OK</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleStatusChange(index, 'avaria')}
                            className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                              item.status === 'avaria'
                                ? 'bg-amber-600 text-white shadow-sm'
                                : 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Avaria</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleStatusChange(index, 'nao_verificado')}
                            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                              item.status === 'nao_verificado'
                                ? 'bg-slate-700 text-white shadow-sm'
                                : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                            }`}
                            title="Não verificado"
                          >
                            <HelpCircle className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Sub-formulário caso seja Avaria */}
                      {item.status === 'avaria' && (
                        <div className="mt-3 pt-3 border-t border-amber-200/80 space-y-3">
                          <div className="space-y-1">
                            <Label className="text-xs font-semibold text-amber-900">
                              Descrição da avaria ou observação:
                            </Label>
                            <Textarea
                              placeholder="Descreva o dano, risco, amassado ou anomalia encontrada..."
                              value={item.descricao || ''}
                              onChange={(e) => handleDescricaoChange(index, e.target.value)}
                              rows={2}
                              className="text-xs bg-white border-amber-300 focus-visible:ring-amber-500"
                            />
                          </div>

                          {/* Marcação sobre a foto: a peça sai do ponto tocado */}
                          <MarcadorAvarias
                            vistas={resolucao?.modelo?.vistas || []}
                            fotos={item.fotos || []}
                            marcacoes={item.marcacoes || []}
                            onChange={(marcacoes) => handleMarcacoesChange(index, marcacoes)}
                            fotosVistas={item.fotos_vistas}
                            onAdicionarFoto={(arquivo, vista) =>
                              handleAddFotoAvaria(index, arquivo, vista)
                            }
                            onRemoverFoto={(fIdx) => handleRemoverFoto(index, fIdx)}
                            carroceria={croqui?.carroceria ?? null}
                            croquisDoModelo={croquisModelo.croquis}
                          />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>

          {/* Botões de Ação Final */}
          <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={salvando}
              onClick={() => handleSalvar(false)}
              className="w-full sm:w-auto h-11 border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold rounded-xl"
            >
              <Save className="w-4 h-4 mr-2" />
              Salvar Rascunho
            </Button>

            <Button
              type="button"
              disabled={salvando}
              onClick={() => handleSalvar(true)}
              className="w-full sm:flex-1 h-11 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold rounded-xl shadow-md shadow-blue-500/25 active:scale-[0.98] transition-all"
            >
              <Send className="w-4 h-4 mr-2" />
              Enviar para Oficina (Iniciar Diagnóstico)
            </Button>
          </div>
        </div>

        {/* Coluna 3: Lista de Veículos Recepcionados Hoje */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-500" />
              Recepcionados Recentemente
            </h2>
          </div>

          <div className="space-y-3">
            {loadingHoje ? (
              <div className="p-6 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200">
                Carregando histórico...
              </div>
            ) : recepcionadosHoje.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 bg-white rounded-2xl border border-slate-200">
                Nenhum veículo recepcionado nesta oficina ainda hoje.
              </div>
            ) : (
              recepcionadosHoje.slice(0, 6).map((os) => {
                const veiculo = os.expand?.veiculo_id
                const cliente = os.expand?.cliente_id

                return (
                  <div
                    key={os.id}
                    className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow space-y-2"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="font-mono text-xs font-bold text-[#2563EB]">
                          {veiculo ? veiculo.placa : 'O.S. #' + os.id.slice(0, 6)}
                        </span>
                        <div className="font-bold text-slate-900 text-sm">
                          {veiculo ? `${veiculo.marca} ${veiculo.modelo}` : 'Veículo'}
                        </div>
                        <div className="text-xs text-slate-500">{cliente?.nome || 'Cliente'}</div>
                      </div>

                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 uppercase">
                        {os.status.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-400 pt-1 border-t border-slate-100">
                      <span>
                        {new Date(os.created).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => navigate('/oficina')}
                        className="h-7 text-xs text-slate-700 font-semibold"
                      >
                        Abrir O.S. →
                      </Button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default Recepcao
