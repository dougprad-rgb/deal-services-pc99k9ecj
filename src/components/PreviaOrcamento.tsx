/**
 * Prévia do orçamento gerado no Dealernet, com envio ao cliente por e-mail, SMS ou WhatsApp
 * (pelo próprio Dealsys; o e-mail leva esta prévia) e impressão.
 *
 * Os dados vêm do orçamento gravado no Dealernet (não da tela): o que se vê aqui é o que
 * o cliente recebe.
 */
import { useEffect, useMemo, useState } from 'react'
import {
  dealernetService,
  type ItensOrcamentoWF,
  type EvidenciaItem,
  type OrcamentoAgendamento,
} from '@/services/dealernet'
import { formatCurrency } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Loader2, Mail, MessageCircle, Smartphone } from 'lucide-react'
import { BotoesImpressao } from '@/components/BotoesImpressao'
import { useConfirmacao } from '@/components/Confirmacao'
import { assinaturaService, type ItemAssinatura } from '@/services/assinaturas'
import { fotoService, useTokenArquivos } from '@/services/fotos'
import { dataBr, escapar } from '@/lib/documentoImpressao'
import PainelAssinatura from '@/components/PainelAssinatura'
import { toast } from 'sonner'

interface Props {
  aberto: boolean
  onFechar: () => void
  empresaId: string
  nomeLoja: string
  agendamentoCodigo: number
  orcamentoCodigo: string
  clienteCodigo: number
  emailPadrao: string
  /** Celular do cliente (DDD + número), para SMS e WhatsApp. */
  telefonePadrao: string
  onEnviado: (orcamentos: OrcamentoAgendamento[]) => void
  /** Pedido de assinatura criado (a tela do agendamento atualiza a situação). */
  onAssinaturaCriada?: () => void
  /** Orçamento complementar: foto(s) e motivo de cada item, mostrados ao cliente. */
  evidencias?: EvidenciaItem[]
}

interface Linha {
  tipo: 'Serviço' | 'Peça'
  referencia: string
  descricao: string
  quantidade: number
  unitario: number
  desconto: number
  total: number
  status: string
}

export default function PreviaOrcamento({
  aberto,
  onFechar,
  empresaId,
  nomeLoja,
  agendamentoCodigo,
  orcamentoCodigo,
  clienteCodigo,
  emailPadrao,
  telefonePadrao,
  onEnviado,
  onAssinaturaCriada,
  evidencias = [],
}: Props) {
  const tokenArquivos = useTokenArquivos()
  const [confirmar, dialogoConfirmacao] = useConfirmacao()
  const [dados, setDados] = useState<ItensOrcamentoWF | null>(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [email, setEmail] = useState(emailPadrao)
  const [telefone, setTelefone] = useState(telefonePadrao)
  const [enviando, setEnviando] = useState<'' | 'email' | 'sms' | 'whatsapp'>('')
  // Celular conferido no cadastro atual do Dealernet (a cópia da agenda pode estar velha).
  const [avisoTelefone, setAvisoTelefone] = useState('')
  const [telefoneDealernet, setTelefoneDealernet] = useState('')

  useEffect(() => {
    if (!aberto) return
    setEmail(emailPadrao)
    setTelefone(telefonePadrao)
    setAvisoTelefone('')
    let cancelado = false
    dealernetService
      .telefoneCliente(empresaId, clienteCodigo)
      .then((t) => {
        if (cancelado || !t.success) return
        setTelefone(t.telefone.replace(/^55/, ''))
        setTelefoneDealernet(t.telefone_dealernet.replace(/^55/, ''))
        setAvisoTelefone(
          t.situacao !== 'ok' && !t.corrigido
            ? `${t.mensagem} Digite o celular correto para enviar.`
            : t.corrigido
              ? `Celular corrigido no Dealsys; no Dealernet o cadastro ainda está com ${
                  t.telefone_dealernet.replace(/^55/, '') || 'nenhum celular'
                }.`
              : '',
        )
      })
      .catch(() => undefined)
    setCarregando(true)
    setErro('')
    dealernetService
      .itensOrcamento(empresaId, agendamentoCodigo, orcamentoCodigo)
      .then((r) => {
        if (cancelado) return
        if (!r.success) setErro(r.mensagem || 'Não foi possível ler o orçamento no Dealernet.')
        else {
          setDados(r)
          if (!emailPadrao && r.cabecalho?.cliente_email) setEmail(r.cabecalho.cliente_email)
        }
      })
      .catch(() => !cancelado && setErro('Falha ao ler o orçamento no Dealernet.'))
      .finally(() => !cancelado && setCarregando(false))
    return () => {
      cancelado = true
    }
  }, [
    aberto,
    empresaId,
    agendamentoCodigo,
    orcamentoCodigo,
    clienteCodigo,
    emailPadrao,
    telefonePadrao,
  ])

  // Uma linha por serviço e por peça; item não autorizado fica fora do total.
  const { linhas, maoDeObra, pecas, total, temStatus } = useMemo(() => {
    const out: Linha[] = []
    let mo = 0
    let pc = 0
    for (const s of dados?.servicos ?? []) {
      const ts = s.valor * (s.quantidade || 1) - (s.desconto || 0)
      out.push({
        tipo: 'Serviço',
        referencia: s.referencia,
        descricao: s.descricao,
        quantidade: s.quantidade || 1,
        unitario: s.valor,
        desconto: s.desconto || 0,
        total: ts,
        status: s.status,
      })
      if (s.status !== 'CAN') mo += ts
      for (const p of s.pecas) {
        const tp = p.valor * (p.quantidade || 1) - (p.desconto || 0)
        out.push({
          tipo: 'Peça',
          referencia: p.referencia,
          descricao: p.descricao,
          quantidade: p.quantidade || 1,
          unitario: p.valor,
          desconto: p.desconto || 0,
          total: tp,
          status: p.status,
        })
        if (p.status !== 'CAN') pc += tp
      }
    }
    return {
      linhas: out,
      maoDeObra: mo,
      pecas: pc,
      total: mo + pc,
      temStatus: out.some((l) => l.status && l.status !== 'PEN'),
    }
  }, [dados])

  const cab = dados?.cabecalho
  const rotuloStatus = (s: string) =>
    s === 'AUT' ? 'Autorizado' : s === 'CAN' ? 'Não autorizado' : 'Pendente'

  /** Folha do orçamento (impressão e e-mail enviado pelo sistema). */
  const montarHtml = (paraImprimir: boolean, fotos: Record<string, string> = {}) => {
    // Complementar: por que cada item é necessário (motivo e fotos).
    const secaoEvidencias = evidencias.length
      ? `<div data-evidencias style="margin-top:18px"><h2 style="font-size:14px;margin:0 0 6px">Por que estes itens são necessários</h2>${evidencias
          .map(
            (
              ev,
            ) => `<div style="border:1px solid #ddd;border-radius:6px;padding:8px;margin-bottom:8px;page-break-inside:avoid">
              <b>${escapar(ev.referencia)}</b> ${escapar(ev.descricao)}
              ${ev.motivo ? `<div style="margin:4px 0">${escapar(ev.motivo)}</div>` : ''}
              <div>${ev.fotos
                .map((f) =>
                  fotos[f]
                    ? `<img src="${fotos[f]}" alt="Foto do item ${escapar(ev.referencia)}" style="max-width:240px;max-height:180px;margin:4px 6px 0 0;border:1px solid #ccc;border-radius:4px">`
                    : '',
                )
                .join('')}</div></div>`,
          )
          .join('')}</div>`
      : ''
    const linhasHtml = linhas
      .map(
        (l) => `<tr class="${l.status === 'CAN' ? 'can' : ''} ${l.tipo === 'Peça' ? 'peca' : ''}">
          <td>${escapar(l.tipo)}</td><td class="mono">${escapar(l.referencia)}</td>
          <td>${escapar(l.descricao)}</td><td class="n">${escapar(l.quantidade.toLocaleString('pt-BR'))}</td>
          <td class="n">${escapar(formatCurrency(l.unitario))}</td>
          <td class="n">${l.desconto ? escapar(formatCurrency(l.desconto)) : '—'}</td>
          <td class="n">${escapar(formatCurrency(l.total))}</td>
          ${temStatus ? `<td>${escapar(rotuloStatus(l.status))}</td>` : ''}</tr>`,
      )
      .join('')
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
      <title>Orçamento ${escapar(orcamentoCodigo)}</title>
      <style>
        body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:24px;font-size:12px}
        h1{font-size:18px;margin:0}.loja{font-size:13px;color:#444;margin-top:2px}
        .topo{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:12px}
        .dados{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px;margin-bottom:14px}
        .dados b{display:inline-block;min-width:90px}
        table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #ddd;padding:5px 4px;text-align:left;vertical-align:top}
        th{background:#f3f4f6;font-size:11px;text-transform:uppercase}.n{text-align:right;white-space:nowrap}.mono{font-family:monospace}
        tr.peca td:nth-child(3){padding-left:14px}tr.can td{color:#999;text-decoration:line-through}
        .totais{margin-top:12px;margin-left:auto;width:280px}.totais div{display:flex;justify-content:space-between;padding:2px 0}
        .totais .t{font-size:15px;font-weight:bold;border-top:2px solid #111;margin-top:4px;padding-top:6px}
        .obs{margin-top:16px;font-size:11px;color:#444}.ass{margin-top:48px;display:flex;gap:40px}
        .ass div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center;font-size:11px}
        .marca{margin-top:28px;text-align:center;font-size:10px;color:#888}
        @page{margin:14mm}
      </style></head><body>
      <div class="topo"><div><h1>Orçamento ${escapar(orcamentoCodigo)}${cab?.complementar ? ' (complementar)' : ''}</h1>
      <div class="loja">${escapar(nomeLoja)}</div></div>
      <div>Emissão: ${escapar(dataBr(cab?.data || ''))}<br>Validade: ${escapar(dataBr(cab?.validade || ''))}</div></div>
      <div class="dados">
        <div><b>Cliente:</b> ${escapar(cab?.cliente_nome || '')}</div>
        <div><b>CPF/CNPJ:</b> ${escapar(cab?.cliente_documento || '')}</div>
        <div><b>Veículo:</b> ${escapar(cab?.modelo || '')}</div>
        <div><b>Placa:</b> ${escapar(cab?.placa || '')}${cab?.km ? ` &nbsp; <b style="min-width:0">Km:</b> ${escapar(cab.km.toLocaleString('pt-BR'))}` : ''}</div>
      </div>
      <table><thead><tr><th>Tipo</th><th>Referência</th><th>Descrição</th><th class="n">Qtde</th>
      <th class="n">Unitário</th><th class="n">Desconto</th><th class="n">Total</th>${temStatus ? '<th>Situação</th>' : ''}</tr></thead>
      <tbody>${linhasHtml}</tbody></table>
      <div class="totais"><div><span>Mão de obra</span><span>${escapar(formatCurrency(maoDeObra))}</span></div>
      <div><span>Peças</span><span>${escapar(formatCurrency(pecas))}</span></div>
      <div class="t"><span>Total</span><span>${escapar(formatCurrency(total))}</span></div></div>
      ${secaoEvidencias}
      ${cab?.observacao ? `<div class="obs"><b>Observação:</b> ${escapar(cab.observacao)}</div>` : ''}
      <div class="obs">Valores sujeitos a alteração após a validade do orçamento.</div>
      <div class="ass"><div>${escapar(nomeLoja)}</div><div>Cliente</div></div>
      <div class="marca">© 2026 Dealsys Soluções Ltda — Todos os direitos reservados</div>
      ${paraImprimir ? '<script>window.onload=function(){window.print()}</script>' : ''}
      </body></html>`
    return html
  }

  /** Endereço de cada foto com o token do usuário (impressão, na hora). */
  const fotosComToken = () =>
    Object.fromEntries(
      evidencias.flatMap((ev) => ev.fotos.map((f) => [f, fotoService.url(f, tokenArquivos)])),
    )

  /**
   * Fotos embutidas no documento (data URL, até 900px): o documento assinado e o e-mail
   * levam as fotos dentro dele — o cliente vê sem login e o hash da assinatura cobre as fotos.
   */
  const fotosEmbutidas = async (): Promise<Record<string, string>> => {
    const saida: Record<string, string> = {}
    for (const ev of evidencias) {
      for (const f of ev.fotos) {
        try {
          const blob = await (await fetch(fotoService.url(f, tokenArquivos))).blob()
          const img = await createImageBitmap(blob)
          const escala = Math.min(1, 900 / Math.max(img.width, img.height))
          const c = document.createElement('canvas')
          c.width = Math.round(img.width * escala)
          c.height = Math.round(img.height * escala)
          c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height)
          saida[f] = c.toDataURL('image/jpeg', 0.78)
        } catch {
          // Foto que não carregou fica de fora (o restante do documento segue).
        }
      }
    }
    return saida
  }

  const imprimir = () => {
    if (!dados) return
    const html = montarHtml(true, fotosComToken())
    const janela = window.open('', '_blank', 'width=900,height=700')
    if (!janela) {
      toast.error('O navegador bloqueou a janela de impressão. Libere pop-ups para este site.')
      return
    }
    janela.document.open()
    janela.document.write(html)
    janela.document.close()
  }

  const enviar = async (canal: 'email' | 'sms' | 'whatsapp') => {
    if (canal === 'email' && !email.trim().includes('@')) {
      toast.error('Informe o e-mail do cliente.')
      return
    }
    if (canal !== 'email' && telefone.replace(/\D/g, '').length < 10) {
      toast.error('Informe o celular do cliente com DDD.')
      return
    }
    // Confirma antes de falar com o cliente: para quem vai e por onde.
    const nomeCanal = { email: 'e-mail', sms: 'SMS', whatsapp: 'WhatsApp' }[canal]
    const ok = await confirmar({
      titulo: `Enviar o orçamento por ${nomeCanal}?`,
      texto: 'O cliente recebe o link para ver o orçamento, marcar o que autoriza e assinar.',
      resumo: [
        `Orçamento ${orcamentoCodigo}`,
        `Para: ${canal === 'email' ? email.trim() : telefone}`,
      ],
      confirmar: `Enviar por ${nomeCanal}`,
    })
    if (!ok) return
    // WhatsApp sem API abre o link: a janela abre ainda no clique de confirmar (antes da
    // resposta) para o navegador não bloquear.
    const janela = canal === 'whatsapp' ? window.open('', '_blank') : null
    setEnviando(canal)
    try {
      const r = await dealernetService.enviarOrcamento(
        empresaId,
        agendamentoCodigo,
        orcamentoCodigo,
        clienteCodigo,
        canal === 'email'
          ? {
              canal,
              email: email.trim(),
              html: dados ? montarHtml(false, await fotosEmbutidas()) : undefined,
            }
          : { canal, telefone },
      )
      if (r.orcamentos?.length) onEnviado(r.orcamentos)
      if (canal === 'whatsapp' && r.link && r.via !== 'api') {
        if (janela) janela.location.href = r.link
        else window.open(r.link, '_blank')
      } else if (janela) {
        janela.close()
      }
      if (r.success) toast.success(r.mensagem)
      else
        toast.error(
          canal === 'email'
            ? 'O e-mail não foi enviado'
            : canal === 'sms'
              ? 'O SMS não foi enviado'
              : 'O WhatsApp não foi enviado',
          { description: r.mensagem, duration: 12000 },
        )
    } catch (err) {
      console.error(err)
      janela?.close()
      toast.error('Falha ao enviar o orçamento.')
    } finally {
      setEnviando('')
    }
  }

  /**
   * Pedido de assinatura digital: guarda a folha do orçamento (com o hash) e os itens que o
   * cliente pode autorizar; devolve o token do link.
   */
  const criarAssinatura = async (modo: 'remoto' | 'presencial') => {
    const itens: ItemAssinatura[] = []
    for (const sv of dados?.servicos ?? []) {
      if (sv.status === 'CAN') continue
      itens.push({
        tipo: 'S',
        chave: sv.chave,
        referencia: sv.referencia,
        descricao: sv.descricao,
        quantidade: sv.quantidade || 1,
        valor: sv.valor * (sv.quantidade || 1) - (sv.desconto || 0),
      })
      for (const p of sv.pecas) {
        if (p.status === 'CAN') continue
        itens.push({
          tipo: 'P',
          chave: p.chave,
          referencia: p.referencia,
          descricao: p.descricao,
          quantidade: p.quantidade || 1,
          valor: p.valor * (p.quantidade || 1) - (p.desconto || 0),
          servico: sv.chave,
        })
      }
    }
    const r = await assinaturaService.criar({
      empresa_id: empresaId,
      tipo: 'orcamento',
      modo,
      referencia: orcamentoCodigo,
      agendamento_codigo: agendamentoCodigo,
      documento_html: montarHtml(false, await fotosEmbutidas()),
      itens,
      signatario: {
        nome: cab?.cliente_nome || '',
        documento: cab?.cliente_documento || '',
        email: email.trim(),
        telefone,
      },
    })
    onAssinaturaCriada?.()
    return r
  }

  return (
    <>
      {dialogoConfirmacao}
      <Dialog open={aberto} onOpenChange={(a) => !a && onFechar()}>
        <DialogContent className="bg-white sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Orçamento {orcamentoCodigo}
              {cab?.complementar ? ' (complementar)' : ''}
            </DialogTitle>
            <DialogDescription>
              Prévia do orçamento gravado no Dealernet. O envio ao cliente por e-mail, SMS ou
              WhatsApp sai pelo Dealsys; ou imprima.
            </DialogDescription>
          </DialogHeader>

          {carregando ? (
            <p className="text-sm text-slate-600 flex items-center gap-2 py-6">
              <Loader2 className="w-4 h-4 animate-spin" />
              Lendo o orçamento no Dealernet...
            </p>
          ) : erro ? (
            <p className="text-sm text-rose-700 py-4">{erro}</p>
          ) : dados ? (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <p className="font-bold text-slate-900">{nomeLoja}</p>
                  <p className="text-slate-600">
                    {cab?.cliente_nome}
                    {cab?.cliente_documento ? ` · ${cab.cliente_documento}` : ''}
                  </p>
                  <p className="text-slate-600">
                    {cab?.modelo} · <span className="font-mono">{cab?.placa}</span>
                    {cab?.km ? ` · ${cab.km.toLocaleString('pt-BR')} km` : ''}
                  </p>
                </div>
                <div className="text-right text-slate-600">
                  <p>Emissão: {dataBr(cab?.data || '')}</p>
                  <p>Validade: {dataBr(cab?.validade || '')}</p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-600 border-b border-slate-200">
                      <th className="py-1.5 pr-2">Referência</th>
                      <th className="py-1.5 pr-2">Descrição</th>
                      <th className="py-1.5 pr-2 text-right">Qtde</th>
                      <th className="py-1.5 pr-2 text-right">Unitário</th>
                      <th className="py-1.5 pr-2 text-right">Desconto</th>
                      <th className="py-1.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.map((l, i) => (
                      <tr
                        key={i}
                        className={`border-b border-slate-100 ${
                          l.status === 'CAN' ? 'text-slate-600 line-through' : 'text-slate-700'
                        }`}
                      >
                        <td
                          className={`py-1.5 pr-2 font-mono ${l.tipo === 'Peça' ? 'pl-4' : 'font-bold'}`}
                        >
                          {l.referencia}
                        </td>
                        <td className="py-1.5 pr-2">
                          {l.descricao}
                          {temStatus && l.status !== 'PEN' && (
                            <span className="ml-1 text-xs uppercase text-slate-600 no-underline">
                              ({rotuloStatus(l.status)})
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 pr-2 text-right">
                          {l.quantidade.toLocaleString('pt-BR')}
                        </td>
                        <td className="py-1.5 pr-2 text-right">{formatCurrency(l.unitario)}</td>
                        <td className="py-1.5 pr-2 text-right">
                          {l.desconto ? formatCurrency(l.desconto) : '—'}
                        </td>
                        <td className="py-1.5 text-right">{formatCurrency(l.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="ml-auto w-64 space-y-0.5 text-slate-700">
                <p className="flex justify-between">
                  <span>Mão de obra</span>
                  <span>{formatCurrency(maoDeObra)}</span>
                </p>
                <p className="flex justify-between">
                  <span>Peças</span>
                  <span>{formatCurrency(pecas)}</span>
                </p>
                <p className="flex justify-between border-t border-slate-300 pt-1 text-base font-extrabold text-slate-900">
                  <span>Total</span>
                  <span>{formatCurrency(total)}</span>
                </p>
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-2 border-t border-slate-200 pt-3 sm:grid-cols-2">
            <div className="flex gap-2">
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e-mail do cliente"
                aria-label="E-mail do cliente"
                className="h-9 flex-1"
              />
              <Button
                variant="outline"
                onClick={() => enviar('email')}
                disabled={!!enviando || !dados}
                className="gap-1.5"
              >
                <Mail className="w-4 h-4" />
                {enviando === 'email' ? 'Enviando...' : 'E-mail'}
              </Button>
            </div>
            {avisoTelefone && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                {avisoTelefone}
              </p>
            )}
            {telefoneDealernet && telefone.replace(/\D/g, '') !== telefoneDealernet && (
              <p className="text-xs text-slate-500">
                O número novo fica salvo no Dealsys para este cliente. Atualize também o cadastro no
                Dealernet: o webservice dele não permite alterar o telefone pelo sistema.
              </p>
            )}
            <div className="flex gap-2">
              <Input
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                placeholder="celular com DDD"
                aria-label="Celular do cliente"
                inputMode="tel"
                className="h-9 flex-1"
              />
              <Button
                variant="outline"
                onClick={() => enviar('sms')}
                disabled={!!enviando || !dados}
                className="gap-1.5"
              >
                <Smartphone className="w-4 h-4" />
                {enviando === 'sms' ? 'Enviando...' : 'SMS'}
              </Button>
              <Button
                variant="outline"
                onClick={() => enviar('whatsapp')}
                disabled={!!enviando || !dados}
                className="gap-1.5"
              >
                <MessageCircle className="w-4 h-4" />
                {enviando === 'whatsapp' ? 'Enviando...' : 'WhatsApp'}
              </Button>
            </div>
          </div>
          {dados && evidencias.length > 0 && (
            <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
              <p className="text-sm font-bold text-slate-900">
                Por que estes itens são necessários (vai para o cliente)
              </p>
              {evidencias.map((ev) => (
                <div key={ev.referencia} className="rounded-lg bg-white p-2 text-sm">
                  <p className="text-slate-900">
                    <b className="font-mono">{ev.referencia}</b> {ev.descricao}
                  </p>
                  {ev.motivo && <p className="text-slate-700">{ev.motivo}</p>}
                  <div className="mt-1 flex flex-wrap gap-2">
                    {ev.fotos.map((f) => (
                      <a
                        key={f}
                        href={fotoService.url(f, tokenArquivos)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <img
                          src={fotoService.url(f, tokenArquivos, true)}
                          alt={`Foto do item ${ev.referencia}`}
                          className="h-20 w-20 rounded-lg border border-slate-200 object-cover"
                        />
                      </a>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {dados && (
            <PainelAssinatura
              criar={criarAssinatura}
              mensagem={(link) =>
                `${nomeLoja ? nomeLoja + ': ' : ''}seu orçamento ${orcamentoCodigo} está pronto para assinatura digital. Confira os itens, marque o que autoriza e assine pelo link: ${link}`
              }
              assunto={`Orçamento ${orcamentoCodigo} para assinatura`}
              telefone={telefone}
              email={email}
            />
          )}
          <DialogFooter className="gap-2">
            <BotoesImpressao
              imprimir={imprimir}
              htmlDoPdf={async () => montarHtml(false, await fotosEmbutidas())}
              nome={`Orcamento_${orcamentoCodigo}`}
              desabilitado={!dados}
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
