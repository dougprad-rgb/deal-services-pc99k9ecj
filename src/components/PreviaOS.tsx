/**
 * Documento da ordem de serviço para imprimir e assinar: a O.S. como está no Dealernet
 * (serviços, peças, valores) e as avarias registradas no checklist de entrada. O cliente
 * assina autorizando os serviços e confirmando o estado do veículo — à distância (link) ou
 * presencialmente no tablet/celular da loja.
 */
import { useEffect, useMemo, useState } from 'react'
import { dealernetService } from '@/services/dealernet'
import { dealernetOsService } from '@/services/dealernetOs'
import { assinaturaService } from '@/services/assinaturas'
import { formatCurrency } from '@/lib/formatters'
import { dataBr, escapar, ESTILO_FOLHA, imprimirFolha } from '@/lib/documentoImpressao'
import PainelAssinatura from '@/components/PainelAssinatura'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FileText, Loader2 } from 'lucide-react'
import { BotoesImpressao } from '@/components/BotoesImpressao'
import { toast } from 'sonner'

/**
 * Observação padrão da O.S. no Dealernet (ParametroEmpresaOfc_ObservacaoPadraoOS — o mesmo
 * texto em todas as lojas da base), impressa na O.S. de lá.
 */
const OBSERVACAO_PADRAO_OS =
  'Autorizo(amos) a execução dos serviços discriminados nesta O.S. Declaro(amos) não ter ' +
  'deixado objetos, peças ou material de valor que não façam parte integrante ou se ' +
  'constituam acessórios do veículo.'

type DadosOS = Awaited<ReturnType<typeof dealernetService.osDocumento>>

interface Props {
  aberto: boolean
  onFechar: () => void
  empresaId: string
  nomeLoja: string
  agendamentoCodigo: number
  /** KM do atendimento, quando o Dealernet não devolve o da O.S. */
  kmAtendimento: number
  email: string
  telefone: string
  onAssinaturaCriada?: () => void
}

export default function PreviaOS({
  aberto,
  onFechar,
  empresaId,
  nomeLoja,
  agendamentoCodigo,
  kmAtendimento,
  email,
  telefone,
  onAssinaturaCriada,
}: Props) {
  const [dados, setDados] = useState<DadosOS | null>(null)
  const [abrindoPdf, setAbrindoPdf] = useState(false)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)

  useEffect(() => {
    if (!aberto) return
    let cancelado = false
    setCarregando(true)
    setErro('')
    dealernetService
      .osDocumento(empresaId, agendamentoCodigo)
      .then((r) => {
        if (cancelado) return
        if (!r.success) setErro(r.mensagem || 'Não foi possível ler a O.S. no Dealernet.')
        else setDados(r)
      })
      .catch(() => !cancelado && setErro('Falha ao ler a O.S. no Dealernet.'))
      .finally(() => !cancelado && setCarregando(false))
    return () => {
      cancelado = true
    }
  }, [aberto, empresaId, agendamentoCodigo])

  const cab = dados?.cabecalho
  const km = cab?.km || kmAtendimento
  const os = dados?.os_codigo ?? 0

  const { linhas, total } = useMemo(() => {
    const out: Array<{
      peca: boolean
      referencia: string
      descricao: string
      quantidade: number
      total: number
    }> = []
    let soma = 0
    for (const s of dados?.servicos ?? []) {
      if (s.status === 'CAN') continue
      const ts = s.valor * (s.quantidade || 1) - (s.desconto || 0)
      out.push({
        peca: false,
        referencia: s.referencia,
        descricao: s.descricao,
        quantidade: s.quantidade || 1,
        total: ts,
      })
      soma += ts
      for (const p of s.pecas) {
        if (p.status === 'CAN') continue
        const tp = p.valor * (p.quantidade || 1) - (p.desconto || 0)
        out.push({
          peca: true,
          referencia: p.referencia,
          descricao: p.descricao,
          quantidade: p.quantidade || 1,
          total: tp,
        })
        soma += tp
      }
    }
    return { linhas: out, total: soma }
  }, [dados])

  /** Folha da O.S. (impressão e documento guardado na assinatura). */
  const montarHtml = () => {
    const itens = linhas
      .map(
        (l) => `<tr class="${l.peca ? 'peca' : ''}"><td>${l.peca ? 'Peça' : 'Serviço'}</td>
          <td class="mono">${escapar(l.referencia)}</td><td>${escapar(l.descricao)}</td>
          <td class="n">${escapar(l.quantidade.toLocaleString('pt-BR'))}</td>
          <td class="n">${escapar(formatCurrency(l.total))}</td></tr>`,
      )
      .join('')
    const avarias = (dados?.avarias ?? [])
      .map(
        (a) =>
          `<li><b>${escapar(a.item)}</b>${a.descricao ? ` — ${escapar(a.descricao)}` : ''}${
            a.marcas.length ? ` <i>(${escapar(a.marcas.join('; '))})</i>` : ''
          }</li>`,
      )
      .join('')
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
      <title>Ordem de serviço ${escapar(os)}</title><style>${ESTILO_FOLHA}</style></head><body>
      <div class="topo"><div><h1>Ordem de serviço ${escapar(os)}</h1>
      <div class="loja">${escapar(nomeLoja)}</div></div>
      <div>Abertura: ${escapar(dataBr(cab?.data))}${dados?.consultor ? `<br>Consultor: ${escapar(dados.consultor)}` : ''}</div></div>
      <div class="dados">
        <div><b>Cliente:</b> ${escapar(cab?.cliente_nome)}</div>
        <div><b>CPF/CNPJ:</b> ${escapar(cab?.cliente_documento)}</div>
        <div><b>Veículo:</b> ${escapar(cab?.modelo)}</div>
        <div><b>Placa:</b> ${escapar(cab?.placa)}${km ? ` &nbsp; <b style="min-width:0">Km:</b> ${escapar(km.toLocaleString('pt-BR'))}` : ''}</div>
      </div>
      <h2>Serviços e peças</h2>
      <table><thead><tr><th>Tipo</th><th>Referência</th><th>Descrição</th><th class="n">Qtde</th><th class="n">Valor</th></tr></thead>
      <tbody>${itens || '<tr><td colspan="5">Sem itens.</td></tr>'}</tbody></table>
      <div class="totais"><div class="t"><span>Total previsto</span><span>${escapar(formatCurrency(total))}</span></div></div>
      <h2>Estado do veículo na entrada</h2>
      ${avarias ? `<ul>${avarias}</ul>` : '<p>Nenhuma avaria registrada no checklist de entrada.</p>'}
      ${cab?.observacao ? `<div class="obs"><b>Observação:</b> ${escapar(cab.observacao)}</div>` : ''}
      <div class="obs">${escapar(OBSERVACAO_PADRAO_OS)}</div>
      <div class="ass"><div>${escapar(nomeLoja)}</div><div>Cliente</div></div>
      <div class="marca">© 2026 Dealsys Soluções Ltda — Todos os direitos reservados</div>
      </body></html>`
  }

  const criarAssinatura = async (modo: 'remoto' | 'presencial') => {
    const r = await assinaturaService.criar({
      empresa_id: empresaId,
      tipo: 'os',
      modo,
      referencia: String(os),
      agendamento_codigo: agendamentoCodigo,
      documento_html: montarHtml(),
      itens: [],
      signatario: {
        nome: cab?.cliente_nome || '',
        documento: cab?.cliente_documento || '',
        email,
        telefone,
      },
    })
    onAssinaturaCriada?.()
    return r
  }

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="bg-white sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ordem de serviço {os || ''}</DialogTitle>
          <DialogDescription>
            O.S. como está no Dealernet e o estado do veículo na entrada. Imprima ou colha a
            assinatura do cliente.
          </DialogDescription>
        </DialogHeader>

        {carregando ? (
          <p className="text-sm text-slate-600 flex items-center gap-2 py-6">
            <Loader2 className="w-4 h-4 animate-spin" /> Lendo a O.S. no Dealernet...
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
                  {km ? ` · ${km.toLocaleString('pt-BR')} km` : ''}
                </p>
              </div>
              <div className="text-right text-slate-600">
                <p>Abertura: {dataBr(cab?.data)}</p>
                {dados.consultor && <p>Consultor: {dados.consultor}</p>}
              </div>
            </div>
            <table className="w-full text-xs">
              <tbody>
                {linhas.map((l, i) => (
                  <tr key={i} className="border-b border-slate-100 text-slate-700">
                    <td className={`py-1.5 pr-2 font-mono ${l.peca ? 'pl-4' : 'font-bold'}`}>
                      {l.referencia}
                    </td>
                    <td className="py-1.5 pr-2">{l.descricao}</td>
                    <td className="py-1.5 pr-2 text-right">
                      {l.quantidade.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-1.5 text-right">{formatCurrency(l.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-right text-base font-extrabold text-slate-900">
              Total previsto: {formatCurrency(total)}
            </p>
            <div>
              <p className="font-bold text-slate-900">Estado do veículo na entrada</p>
              {dados.avarias.length ? (
                <ul className="list-disc pl-5 text-slate-700">
                  {dados.avarias.map((a, i) => (
                    <li key={i}>
                      <b>{a.item}</b>
                      {a.descricao ? ` — ${a.descricao}` : ''}
                      {a.marcas.length ? ` (${a.marcas.join('; ')})` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-600">Nenhuma avaria registrada no checklist de entrada.</p>
              )}
            </div>
          </div>
        ) : null}

        {dados && (
          <PainelAssinatura
            criar={criarAssinatura}
            mensagem={(link) =>
              `${nomeLoja ? nomeLoja + ': ' : ''}a ordem de serviço ${os} do seu veículo está pronta para assinatura. Confira e assine pelo link: ${link}`
            }
            assunto={`Ordem de serviço ${os} para assinatura`}
            telefone={telefone}
            email={email}
          />
        )}

        <DialogFooter className="gap-2">
          {/* O mesmo modelo de O.S. que a loja imprime no Dealernet (quando a loja estiver
              configurada lá para o modelo do webservice; senão vale o documento abaixo). */}
          <Button
            variant="outline"
            disabled={!os || abrindoPdf}
            onClick={async () => {
              setAbrindoPdf(true)
              const erro = await dealernetOsService.abrirImpressao(empresaId, os)
              setAbrindoPdf(false)
              if (erro)
                toast.warning('PDF do Dealernet indisponível', {
                  description: `${erro} Use "Imprimir" para o documento do Dealsys.`,
                })
            }}
            className="gap-1.5"
          >
            {abrindoPdf ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
            PDF do Dealernet
          </Button>
          <BotoesImpressao
            imprimir={() => {
              if (!imprimirFolha(montarHtml()))
                toast.error('O navegador bloqueou a janela de impressão. Libere pop-ups.')
            }}
            htmlDoPdf={montarHtml}
            nome={`OS_${os}`}
            desabilitado={!dados}
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
