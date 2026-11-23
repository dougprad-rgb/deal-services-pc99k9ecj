/**
 * Detalhe da O.S. do Dealernet: serviços (com a situação no DMS), apontamento do mecânico
 * (iniciar, pausar e finalizar) e, para a gestão, encerramento e nota fiscal.
 */
import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileText,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatCurrency } from '@/lib/formatters'
import {
  dealernetOsService,
  type Apontamento,
  type CondicaoPagamento,
  type MotivoParada,
  type NotaDaOS,
  type OSDealernet,
  type Produtivo,
  type ServicoOS,
} from '@/services/dealernetOs'

const CHAVE_PRODUTIVO = 'dealsys:produtivo'

const hora = (iso: string) => {
  if (!iso) return ''
  // Só a data (ex.: emissão da nota): dd/mm sem converter fuso (meia-noite UTC viraria 21h do
  // dia anterior).
  const soData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (soData) return `${soData[3]}/${soData[2]}`
  const d = new Date(iso.replace(' ', 'T'))
  return isNaN(d.getTime())
    ? iso
    : d.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
}

interface Props {
  empresaId: string
  os: OSDealernet | null
  gestao: boolean
  onFechar: (mudou: boolean) => void
}

/** Serviço já fechado no Dealernet (andamento "Encerrado", "Cancelado"…): não há o que apontar. */
const servicoEncerrado = (andamento: string) =>
  /^(encerrad|cancelad|conclu|finalizad)/i.test(andamento.trim())

// A nota fiscal não é emitida pelo Dealsys: com o tipo encerrado ela fica pendente no Dealernet
// e quem fatura emite lá (a emissão automática ao encerrar fica para depois).
type AcaoGestao = 'encerrar' | 'faturar' | 'cancelar' | 'reabrir'

/** Textos da confirmação e do retorno de cada ação de gestão. */
const GESTAO: Record<AcaoGestao, { titulo: string; aviso: string; botao: string; feito: string }> =
  {
    encerrar: {
      titulo: 'Encerrar a O.S. no Dealernet?',
      aviso:
        'A O.S. é encerrada no Dealernet no Tipo de O.S. e na condição de pagamento escolhidos. A nota fiscal fica solicitada e é emitida no Dealernet.',
      botao: 'Encerrar',
      feito: 'O.S. encerrada.',
    },
    faturar: {
      titulo: 'Faturar a O.S. no Dealernet?',
      aviso:
        'O faturamento é feito pelo webservice de faturamento do Dealernet, com o Tipo de O.S. e a condição de pagamento escolhidos. Gera documento fiscal e títulos: confira os serviços e os valores antes.',
      botao: 'Faturar',
      feito: 'O.S. faturada.',
    },
    cancelar: {
      titulo: 'Cancelar a O.S. no Dealernet?',
      aviso:
        'A O.S. é cancelada no Dealernet no Tipo de O.S. escolhido. Os serviços deixam de ser executados e cobrados.',
      botao: 'Cancelar O.S.',
      feito: 'O.S. cancelada.',
    },
    reabrir: {
      titulo: 'Reabrir a O.S. no Dealernet?',
      aviso:
        'A O.S. volta a ficar aberta no Dealernet no Tipo de O.S. escolhido, para alterar serviços ou peças.',
      botao: 'Reabrir',
      feito: 'O.S. reaberta.',
    },
  }

export function DetalheOS({ empresaId, os: osDaLista, gestao, onFechar }: Props) {
  const [os, setOs] = useState<OSDealernet | null>(null)
  const [notas, setNotas] = useState<NotaDaOS[]>([])
  const [apontamentos, setApontamentos] = useState<Apontamento[]>([])
  const [produtivos, setProdutivos] = useState<Produtivo[]>([])
  const [motivos, setMotivos] = useState<MotivoParada[]>([])
  const [condicoes, setCondicoes] = useState<CondicaoPagamento[]>([])
  const [carregando, setCarregando] = useState(false)
  const [abrindoPdf, setAbrindoPdf] = useState(false)
  const [ocupado, setOcupado] = useState('')
  const [mudou, setMudou] = useState(false)
  const [filtroMecanico, setFiltroMecanico] = useState('')
  const [produtivo, setProdutivo] = useState<Produtivo | null>(null)
  const [tipoOs, setTipoOs] = useState('')
  const [condicao, setCondicao] = useState('')
  const [faturamentoWs, setFaturamentoWs] = useState(false)
  const [confirmar, setConfirmar] = useState<AcaoGestao | null>(null)
  const [resultado, setResultado] = useState<{
    ok: boolean
    mensagem: string
    valores?: { total: number; impostos: number; cliente: number; seguradora: number } | null
    pendencias?: string[]
    /** Texto pronto para o suporte da concessionária (recusa do Dealernet). */
    suporte?: string
  } | null>(null)

  const aberta = !!osDaLista

  // Detalhe sempre lido de novo no Dealernet; tabelas de apoio, uma vez.
  useEffect(() => {
    if (!osDaLista) return
    let cancelado = false
    setOs(osDaLista)
    setResultado(null)
    setMudou(false)
    setCarregando(true)
    void (async () => {
      try {
        const [d, a] = await Promise.all([
          dealernetOsService.detalhe(empresaId, osDaLista.chave),
          produtivos.length ? Promise.resolve(null) : dealernetOsService.apoio(empresaId),
        ])
        if (cancelado) return
        if (d.success) {
          setOs(d.os)
          setNotas(d.notas)
          setApontamentos(d.apontamentos)
          const t = d.os.tipos[0]
          setTipoOs(t ? String(t.tipo) : '')
          setCondicao(t?.condicao_pagamento ? String(t.condicao_pagamento) : '')
        } else toast.error(d.mensagem || 'Não foi possível ler a O.S.')
        if (a?.success) {
          setProdutivos(a.produtivos)
          setMotivos(a.motivos)
          setCondicoes(a.condicoes)
          setFaturamentoWs(!!a.faturamento_ws)
          try {
            const salvo = Number(localStorage.getItem(CHAVE_PRODUTIVO) || 0)
            setProdutivo(a.produtivos.find((p) => p.codigo === salvo) || null)
          } catch {
            // Sem armazenamento: o mecânico escolhe de novo.
          }
        }
      } finally {
        if (!cancelado) setCarregando(false)
      }
    })()
    return () => {
      cancelado = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [osDaLista?.chave, empresaId])

  const mecanicos = useMemo(() => {
    const f = filtroMecanico.trim().toUpperCase()
    return (f ? produtivos.filter((p) => p.nome.toUpperCase().includes(f)) : produtivos).slice(
      0,
      60,
    )
  }, [produtivos, filtroMecanico])

  const escolherMecanico = (codigo: string) => {
    const p = produtivos.find((x) => String(x.codigo) === codigo) || null
    setProdutivo(p)
    try {
      if (p) localStorage.setItem(CHAVE_PRODUTIVO, String(p.codigo))
    } catch {
      // Sem armazenamento: só não lembra na próxima vez.
    }
  }

  const apos = (
    r: { success: boolean; mensagem?: string; apontamentos?: Apontamento[] },
    ok: string,
  ) => {
    if (r.apontamentos) setApontamentos(r.apontamentos)
    if (r.success) {
      toast.success(ok)
      setMudou(true)
    } else toast.error(r.mensagem || 'O Dealernet recusou.')
  }

  const iniciar = async (sv: ServicoOS) => {
    if (!os || !produtivo) return
    setOcupado(`iniciar-${sv.chave}`)
    try {
      apos(
        await dealernetOsService.iniciar(empresaId, os, sv, produtivo),
        `${sv.descricao}: iniciado.`,
      )
    } finally {
      setOcupado('')
    }
  }

  const parar = async (a: Apontamento, motivo: MotivoParada) => {
    setOcupado(`parar-${a.id}`)
    try {
      apos(
        await dealernetOsService.parar(empresaId, a.id, motivo),
        motivo.tipo === 'FIM'
          ? 'Serviço finalizado no Dealernet.'
          : 'Pausa registrada no Dealernet.',
      )
    } finally {
      setOcupado('')
    }
  }

  const reenviar = async (a: Apontamento) => {
    setOcupado(`reenviar-${a.id}`)
    try {
      apos(
        await dealernetOsService.reenviar(empresaId, a.id),
        'Apontamento registrado no Dealernet.',
      )
    } finally {
      setOcupado('')
    }
  }

  const descartar = async (a: Apontamento) => {
    const texto = `Descartar o apontamento de ${a.produtivo_nome}? O período não foi gravado no Dealernet e sai da lista.`
    if (!window.confirm(texto)) return
    setOcupado(`descartar-${a.id}`)
    try {
      apos(await dealernetOsService.descartar(empresaId, a.id), 'Apontamento descartado.')
    } finally {
      setOcupado('')
    }
  }

  const executarGestao = async () => {
    if (!os || !confirmar) return
    const acao = confirmar
    setConfirmar(null)
    setOcupado(acao)
    try {
      const r = await dealernetOsService[acao](empresaId, os, Number(tipoOs), Number(condicao))
      setResultado({
        ok: r.success,
        mensagem: r.mensagem || (r.success ? GESTAO[acao].feito : 'O Dealernet recusou.'),
        suporte: r.suporte,
      })
      const novas = (r as { notas?: NotaDaOS[] }).notas
      if (novas?.length) setNotas(novas)
      if (r.success) setMudou(true)
    } finally {
      setOcupado('')
    }
  }

  const motivosFim = motivos.filter((m) => m.tipo === 'FIM')
  const motivosPausa = motivos.filter((m) => m.tipo !== 'FIM')

  return (
    <Sheet open={aberta} onOpenChange={(v) => !v && onFechar(mudou)}>
      <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle>
            O.S. {os?.numero} · {os?.placa}
          </SheetTitle>
          <SheetDescription>
            {os?.cliente_nome} · {os?.modelo}
          </SheetDescription>
        </SheetHeader>

        {!os ? null : (
          <div className="space-y-5 py-4">
            <div className="flex flex-wrap gap-1.5">
              {os.tipos.map((t) => (
                <Badge key={t.sigla} variant="outline">
                  {t.sigla} · {t.situacao || '—'}
                  {t.consultor ? ` · ${t.consultor}` : ''}
                </Badge>
              ))}
              <Badge variant="outline">Total {formatCurrency(os.total)}</Badge>
              {/* A O.S. no modelo de impressão do Dealernet (o mesmo que a loja imprime lá). */}
              <Button
                variant="outline"
                size="sm"
                className="h-6 gap-1 px-2 text-xs"
                disabled={abrindoPdf}
                onClick={async () => {
                  setAbrindoPdf(true)
                  const erro = await dealernetOsService.abrirImpressao(empresaId, os.chave)
                  setAbrindoPdf(false)
                  if (erro) toast.warning('PDF do Dealernet indisponível', { description: erro })
                }}
              >
                {abrindoPdf ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <FileText className="w-3 h-3" />
                )}
                PDF do Dealernet
              </Button>
            </div>
            {os.observacao && <p className="text-sm text-slate-700">{os.observacao}</p>}
            {carregando && (
              <p className="flex items-center gap-2 text-xs text-slate-600">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Atualizando no Dealernet…
              </p>
            )}

            {/* Mecânico do apontamento */}
            <section className="rounded-xl border border-slate-200 p-3 space-y-2">
              <p className="text-sm font-bold text-slate-900">Mecânico</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="filtro-mecanico" className="text-xs text-slate-700">
                    Buscar pelo nome
                  </Label>
                  <Input
                    id="filtro-mecanico"
                    value={filtroMecanico}
                    onChange={(e) => setFiltroMecanico(e.target.value)}
                    placeholder="Digite parte do nome"
                    className="h-9"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mecanico" className="text-xs text-slate-700">
                    Quem executa
                  </Label>
                  <Select
                    value={produtivo ? String(produtivo.codigo) : ''}
                    onValueChange={escolherMecanico}
                  >
                    <SelectTrigger id="mecanico" className="h-9">
                      <SelectValue placeholder="Escolha o mecânico" />
                    </SelectTrigger>
                    <SelectContent>
                      {mecanicos.map((p) => (
                        <SelectItem key={p.codigo} value={String(p.codigo)}>
                          {p.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </section>

            {/* Serviços */}
            <section className="space-y-2">
              <p className="text-sm font-bold text-slate-900">Serviços ({os.servicos.length})</p>
              {os.servicos.map((sv) => {
                const doServico = apontamentos.filter((a) => a.servico_chave === sv.chave)
                const emExecucao = doServico.find((a) => a.situacao === 'em_andamento')
                const comErro = doServico.filter((a) => a.situacao === 'erro')
                const autorizado = /^autorizad/i.test(sv.autorizacao)
                const encerrado = servicoEncerrado(sv.andamento)
                return (
                  <div key={sv.chave} className="rounded-xl border border-slate-200 p-3 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{sv.descricao}</p>
                        <p className="text-xs text-slate-600">
                          {sv.referencia} · {sv.tempo} h ·{' '}
                          {formatCurrency(sv.valor * sv.quantidade - sv.desconto)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="outline">{sv.autorizacao || '—'}</Badge>
                        <Badge variant="outline">{sv.andamento || '—'}</Badge>
                      </div>
                    </div>
                    {sv.pecas.length > 0 && (
                      <ul className="text-xs text-slate-600 list-disc pl-4">
                        {sv.pecas.map((p) => (
                          <li key={p.chave}>
                            {p.descricao} ({p.referencia}) × {p.quantidade}
                          </li>
                        ))}
                      </ul>
                    )}

                    {emExecucao ? (
                      <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 space-y-2">
                        <p className="text-xs text-amber-900">
                          Em execução por <b>{emExecucao.produtivo_nome}</b> desde{' '}
                          {hora(emExecucao.inicio)}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {motivosPausa.length > 0 && (
                            <Select
                              onValueChange={(c) => {
                                const m = motivosPausa.find((x) => String(x.codigo) === c)
                                if (m) void parar(emExecucao, m)
                              }}
                            >
                              <SelectTrigger
                                className="h-8 w-56 bg-white"
                                aria-label="Pausar com o motivo"
                              >
                                <Pause className="w-3.5 h-3.5 mr-1" />
                                <SelectValue placeholder="Pausar (motivo)" />
                              </SelectTrigger>
                              <SelectContent>
                                {motivosPausa.map((m) => (
                                  <SelectItem key={m.codigo} value={String(m.codigo)}>
                                    {m.descricao}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                          <Button
                            size="sm"
                            onClick={() => motivosFim[0] && void parar(emExecucao, motivosFim[0])}
                            disabled={!motivosFim.length || ocupado === `parar-${emExecucao.id}`}
                            className="gap-1.5"
                          >
                            <Square className="w-3.5 h-3.5" /> Finalizar
                          </Button>
                        </div>
                      </div>
                    ) : encerrado ? (
                      <p className="text-xs text-slate-600">
                        Serviço {sv.andamento.toLowerCase()} no Dealernet.
                      </p>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void iniciar(sv)}
                        disabled={!produtivo || !autorizado || ocupado === `iniciar-${sv.chave}`}
                        className="gap-1.5"
                        title={
                          !autorizado
                            ? 'Serviço ainda não autorizado pelo cliente'
                            : !produtivo
                              ? 'Escolha o mecânico acima'
                              : undefined
                        }
                      >
                        <Play className="w-3.5 h-3.5" /> Iniciar
                      </Button>
                    )}
                    {comErro.map((a) => (
                      <div
                        key={a.id}
                        className="flex flex-wrap items-center gap-2 text-xs text-red-700"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" /> {a.produtivo_nome}: {a.mensagem}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void reenviar(a)}
                          disabled={ocupado === `reenviar-${a.id}`}
                          className="gap-1 h-7"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Reenviar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void descartar(a)}
                          disabled={ocupado === `descartar-${a.id}`}
                          className="gap-1 h-7 text-slate-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Descartar
                        </Button>
                      </div>
                    ))}
                    {doServico.filter((a) => a.situacao === 'enviado').length > 0 && (
                      <p className="text-xs text-slate-600">
                        {doServico
                          .filter((a) => a.situacao === 'enviado')
                          .map(
                            (a) =>
                              `${a.produtivo_nome} ${hora(a.inicio)}–${hora(a.fim)} (${a.motivo_descricao || a.motivo_tipo})`,
                          )
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                )
              })}
            </section>

            {/* Notas */}
            <section className="space-y-1">
              <p className="text-sm font-bold text-slate-900">Notas fiscais</p>
              {notas.length === 0 ? (
                <p className="text-xs text-slate-600">Nenhuma nota emitida para esta O.S.</p>
              ) : (
                notas.map((n) => (
                  <p key={`${n.serie}-${n.numero}`} className="text-xs text-slate-700">
                    NF {n.numero}/{n.serie} · {n.natureza} · {hora(n.emitida_em)} · {n.situacao} ·{' '}
                    {formatCurrency(n.valor_servico + n.valor_produto - n.valor_desconto)}
                  </p>
                ))
              )}
            </section>

            {/* Gestão: encerramento e nota */}
            {gestao && (
              <section className="rounded-xl border border-slate-300 p-3 space-y-3">
                <p className="text-sm font-bold text-slate-900">Encerramento</p>
                {!os.assinada && (
                  <p className="text-xs font-semibold text-red-700">
                    Falta a assinatura da O.S. pelo cliente: sem ela o Tipo de O.S. não é encerrado.
                    Colete a assinatura no app (tela da O.S. ou do atendimento).
                  </p>
                )}
                {os.tipos.some((t) => t.encerrada_em) && notas.length === 0 && (
                  <p className="text-xs text-amber-800">
                    Nota fiscal solicitada: o Tipo de O.S. está encerrado e a nota é emitida no
                    Dealernet. Ela aparece em “Notas fiscais” assim que for gerada.
                  </p>
                )}
                {os.servicos.length > 0 &&
                  os.servicos.every((sv) => servicoEncerrado(sv.andamento)) && (
                    <p className="text-xs text-emerald-800">
                      Todos os serviços estão encerrados no Dealernet: pode encerrar o Tipo de O.S.
                    </p>
                  )}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="tipo-encerrar" className="text-xs text-slate-700">
                      Tipo de O.S.
                    </Label>
                    <Select value={tipoOs} onValueChange={setTipoOs}>
                      <SelectTrigger id="tipo-encerrar" className="h-9">
                        <SelectValue placeholder="Escolha" />
                      </SelectTrigger>
                      <SelectContent>
                        {os.tipos.map((t) => (
                          <SelectItem key={t.tipo} value={String(t.tipo)}>
                            {t.sigla} · {t.situacao}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="condicao" className="text-xs text-slate-700">
                      Condição de pagamento
                    </Label>
                    <Select value={condicao} onValueChange={setCondicao}>
                      <SelectTrigger id="condicao" className="h-9">
                        <SelectValue placeholder="Escolha" />
                      </SelectTrigger>
                      <SelectContent>
                        {condicoes.map((c) => (
                          <SelectItem key={c.codigo} value={String(c.codigo)}>
                            {c.descricao}
                            {c.gera_titulo ? ' (gera título)' : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setConfirmar('encerrar')}
                    disabled={!tipoOs || !condicao || !!ocupado || !os.assinada}
                    title={!os.assinada ? 'Falta a assinatura da O.S. pelo cliente' : undefined}
                  >
                    {ocupado === 'encerrar' && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
                    Encerrar O.S.
                  </Button>
                </div>
                {faturamentoWs && (
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <p className="text-xs text-slate-700">
                      Pelo webservice de faturamento do Dealernet (aws_faturamento):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={() => setConfirmar('faturar')}
                        disabled={!tipoOs || !condicao || !!ocupado}
                      >
                        {ocupado === 'faturar' && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
                        Faturar O.S.
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => setConfirmar('reabrir')}
                        disabled={!tipoOs || !condicao || !!ocupado}
                      >
                        {ocupado === 'reabrir' && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
                        Reabrir O.S.
                      </Button>
                      <Button
                        variant="outline"
                        className="border-red-300 text-red-700 hover:bg-red-50 hover:text-red-800"
                        onClick={() => setConfirmar('cancelar')}
                        disabled={!tipoOs || !condicao || !!ocupado}
                      >
                        {ocupado === 'cancelar' && (
                          <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                        )}
                        Cancelar O.S.
                      </Button>
                    </div>
                  </div>
                )}
                {resultado && (
                  <div
                    role="status"
                    className={`rounded-lg p-3 text-sm space-y-1 ${
                      resultado.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-red-50 text-red-800'
                    }`}
                  >
                    <p className="flex items-center gap-1.5 font-semibold">
                      {resultado.ok ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" />
                      )}
                      {resultado.mensagem}
                    </p>
                    {resultado.valores && (
                      <p>
                        Total {formatCurrency(resultado.valores.total)} · impostos{' '}
                        {formatCurrency(resultado.valores.impostos)} · cliente{' '}
                        {formatCurrency(resultado.valores.cliente)}
                      </p>
                    )}
                    {(resultado.pendencias || []).map((p) => (
                      <p key={p}>• {p}</p>
                    ))}
                    {resultado.suporte && (
                      <div className="mt-2 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold">Detalhes para o suporte</p>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 bg-white"
                            onClick={() => {
                              void navigator.clipboard
                                .writeText(resultado.suporte || '')
                                .then(() => toast.success('Copiado: cole na mensagem ao suporte.'))
                                .catch(() => toast.error('Não foi possível copiar.'))
                            }}
                          >
                            <Copy className="w-3.5 h-3.5" /> Copiar
                          </Button>
                        </div>
                        <pre className="whitespace-pre-wrap rounded-md bg-white p-2 text-xs text-slate-800 border border-red-200">
                          {resultado.suporte}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        <AlertDialog open={!!confirmar} onOpenChange={(v) => !v && setConfirmar(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmar && GESTAO[confirmar].titulo}</AlertDialogTitle>
              <AlertDialogDescription>
                {confirmar && GESTAO[confirmar].aviso}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Voltar</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => void executarGestao()}
                className={confirmar === 'cancelar' ? 'bg-red-600 hover:bg-red-700' : undefined}
              >
                {confirmar && GESTAO[confirmar].botao}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  )
}
