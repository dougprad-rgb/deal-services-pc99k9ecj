/**
 * Página pública de assinatura (/assinar/:token), aberta pelo cliente no celular.
 *
 * Mostra o documento exatamente como foi gerado (o mesmo cujo hash ficou guardado), deixa o
 * cliente marcar os itens que autoriza, pede nome completo e CPF/CNPJ e a assinatura
 * desenhada na tela. Sem login: o acesso é pelo token do link.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import {
  assinaturaService,
  type AssinaturaPublica,
  type DecisaoAssinatura,
  type ItemAssinatura,
} from '@/services/assinaturas'
import { formatCurrency } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import SenhaDoLink, { pedidoDeSenha, type PedidoDeSenha } from '@/components/SenhaDoLink'
import { CheckCircle2, Eraser, FileSignature, Loader2, ShieldCheck, XCircle } from 'lucide-react'

const chave = (i: { tipo: string; chave: number }) => `${i.tipo}:${i.chave}`

/** Área de assinatura com o dedo ou o mouse; devolve PNG em data URL. */
function QuadroAssinatura({ onMudar }: { onMudar: (png: string) => void }) {
  const tela = useRef<HTMLCanvasElement | null>(null)
  const desenhando = useRef(false)
  const tracos = useRef(0)

  useEffect(() => {
    const c = tela.current
    if (!c) return
    const escala = window.devicePixelRatio || 1
    const r = c.getBoundingClientRect()
    c.width = r.width * escala
    c.height = r.height * escala
    const ctx = c.getContext('2d')!
    ctx.scale(escala, escala)
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#0f172a'
  }, [])

  const ponto = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const r = ev.currentTarget.getBoundingClientRect()
    return { x: ev.clientX - r.left, y: ev.clientY - r.top }
  }

  const limpar = () => {
    const c = tela.current
    if (!c) return
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height)
    tracos.current = 0
    onMudar('')
  }

  return (
    <div className="space-y-1.5">
      <canvas
        ref={tela}
        className="w-full h-56 sm:h-48 rounded-xl border-2 border-dashed border-slate-400 bg-white touch-none"
        onPointerDown={(ev) => {
          ev.currentTarget.setPointerCapture(ev.pointerId)
          desenhando.current = true
          const { x, y } = ponto(ev)
          const ctx = ev.currentTarget.getContext('2d')!
          ctx.beginPath()
          ctx.moveTo(x, y)
        }}
        onPointerMove={(ev) => {
          if (!desenhando.current) return
          const { x, y } = ponto(ev)
          const ctx = ev.currentTarget.getContext('2d')!
          ctx.lineTo(x, y)
          ctx.stroke()
        }}
        onPointerUp={(ev) => {
          if (!desenhando.current) return
          desenhando.current = false
          tracos.current++
          onMudar(tracos.current ? ev.currentTarget.toDataURL('image/png') : '')
        }}
        aria-label="Área para assinar"
      />
      <div className="flex justify-between text-xs text-slate-600">
        <span>Assine com o dedo ou o mouse</span>
        <button
          type="button"
          onClick={limpar}
          className="flex items-center gap-1 hover:text-slate-800"
        >
          <Eraser className="w-3.5 h-3.5" /> Limpar
        </button>
      </div>
    </div>
  )
}

/** 12345678901 -> 123.456.789-01; 12345678000190 -> 12.345.678/0001-90. */
function mascararDocumento(valor: string) {
  const d = valor.replace(/\D/g, '').slice(0, 14)
  if (d.length <= 11)
    return d
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
  return d
    .replace(/(\d{2})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2')
}

function Tela({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#F5F7FA] px-4 py-6">
      <div className="mx-auto max-w-2xl space-y-4">{children}</div>
    </div>
  )
}

export default function AssinarDocumento() {
  const { token = '' } = useParams()
  // Presencial: aberto pelo consultor no tablet/celular da loja e entregue ao cliente.
  const [params] = useSearchParams()
  const presencial = params.get('presencial') === '1'
  const [doc, setDoc] = useState<AssinaturaPublica | null>(null)
  const [erro, setErro] = useState('')
  const [autorizados, setAutorizados] = useState<Set<string>>(new Set())
  const [nome, setNome] = useState('')
  const [documento, setDocumento] = useState('')
  const [imagem, setImagem] = useState('')
  const [aceite, setAceite] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [recusando, setRecusando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [fim, setFim] = useState<'' | 'assinado' | 'recusado'>('')
  // Senha do link (CPF/CNPJ ou celular); a equipe logada (presencial) não precisa.
  const [senha, setSenha] = useState('')
  const [pedido, setPedido] = useState<PedidoDeSenha | null>(null)
  const [conferindo, setConferindo] = useState(false)

  const abrir = (tentativa: string) => {
    setConferindo(true)
    assinaturaService
      .publica(token, tentativa)
      .then((d) => {
        setSenha(tentativa)
        setPedido(null)
        setDoc(d)
        setNome(d.signatario_nome || '')
        setAutorizados(new Set(d.itens.map(chave)))
      })
      .catch((err) => {
        const p = pedidoDeSenha(err)
        if (p) setPedido(p)
        else setErro('Link inválido ou indisponível.')
      })
      .finally(() => setConferindo(false))
  }

  useEffect(() => {
    abrir('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  // Serviços com as peças logo abaixo.
  const grupos = useMemo(() => {
    const itens = doc?.itens ?? []
    return itens
      .filter((i) => i.tipo === 'S')
      .map((s) => ({
        servico: s,
        pecas: itens.filter((p) => p.tipo === 'P' && p.servico === s.chave),
      }))
  }, [doc])

  const total = (doc?.itens ?? [])
    .filter((i) => autorizados.has(chave(i)))
    .reduce((t, i) => t + i.valor, 0)

  const alternar = (item: ItemAssinatura) =>
    setAutorizados((atual) => {
      const novo = new Set(atual)
      const k = chave(item)
      const marcar = !novo.has(k)
      if (marcar) novo.add(k)
      else novo.delete(k)
      // Serviço desmarcado leva junto as peças dele.
      if (item.tipo === 'S' && !marcar) {
        for (const p of doc?.itens ?? []) if (p.servico === item.chave) novo.delete(chave(p))
      }
      return novo
    })

  // O que falta para liberar o botão Assinar, dito em palavras.
  const faltando = [
    !nome.trim() || !nome.trim().includes(' ') ? 'nome completo' : '',
    documento.replace(/\D/g, '').length < 11 ? 'CPF ou CNPJ' : '',
    !imagem ? 'desenhar a assinatura' : '',
    !aceite ? 'marcar que leu e concorda' : '',
  ].filter(Boolean)

  const assinar = async () => {
    setErro('')
    setEnviando(true)
    try {
      const decisoes: DecisaoAssinatura[] = (doc?.itens ?? []).map((i) => ({
        tipo: i.tipo,
        chave: i.chave,
        autorizado: autorizados.has(chave(i)),
      }))
      await assinaturaService.assinar(token, { nome, documento, imagem, aceite, decisoes, senha })
      setFim('assinado')
    } catch (err) {
      setErro(
        (err as { response?: { mensagem?: string } })?.response?.mensagem ||
          'Não foi possível registrar a assinatura.',
      )
    } finally {
      setEnviando(false)
    }
  }

  const recusar = async () => {
    setEnviando(true)
    try {
      await assinaturaService.recusar(token, motivo, senha)
      setFim('recusado')
    } catch (err) {
      setErro(
        (err as { response?: { mensagem?: string } })?.response?.mensagem ||
          'Não foi possível registrar a recusa.',
      )
    } finally {
      setEnviando(false)
    }
  }

  if (pedido && !doc)
    return (
      <Tela>
        <SenhaDoLink pedido={pedido} enviando={conferindo} onEnviar={abrir} />
      </Tela>
    )

  if (!doc && !erro)
    return (
      <Tela>
        <p className="text-sm text-slate-600 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando o documento...
        </p>
      </Tela>
    )

  if (!doc)
    return (
      <Tela>
        <p className="text-sm text-rose-700">{erro}</p>
      </Tela>
    )

  const nomeDoc = doc.tipo === 'os' ? 'Ordem de serviço' : 'Orçamento'
  const encerrado = fim || (doc.status !== 'pendente' ? doc.status : '')
  if (encerrado) {
    const textos: Record<string, string> = {
      assinado: presencial
        ? 'Documento assinado. Obrigado! Devolva o aparelho ao consultor.'
        : 'Documento assinado. Obrigado! A loja já recebeu a sua resposta.',
      recusado: presencial
        ? 'Recusa registrada. Devolva o aparelho ao consultor.'
        : 'Recusa registrada. A loja já foi avisada.',
      expirado: 'Este link expirou. Peça um novo à loja.',
      cancelado: 'Este pedido foi substituído ou cancelado pela loja.',
      inexistente: 'Link inválido.',
    }
    return (
      <Tela>
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
          {encerrado === 'assinado' ? (
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
          ) : (
            <XCircle className="w-10 h-10 text-slate-600 mx-auto" />
          )}
          <p className="font-bold text-slate-900">
            {doc.loja} · {nomeDoc} {doc.referencia}
          </p>
          <p className="text-sm text-slate-600">{textos[encerrado] ?? ''}</p>
          {presencial && (
            <Button variant="outline" onClick={() => window.close()} className="mt-2">
              Fechar
            </Button>
          )}
        </div>
      </Tela>
    )
  }

  return (
    <Tela>
      <div className="flex items-center gap-2">
        <FileSignature className="w-6 h-6 text-[#2563EB]" />
        <div>
          <p className="font-extrabold text-slate-900">
            {doc.loja} · {nomeDoc} {doc.referencia}
          </p>
          <p className="text-xs text-slate-600">
            Válido para assinatura até{' '}
            {doc.expira_em ? new Date(doc.expira_em).toLocaleDateString('pt-BR') : '—'}
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <iframe
          title="Documento"
          srcDoc={doc.documento_html}
          sandbox=""
          className="w-full h-[60vh] bg-white"
        />
      </div>

      {grupos.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <p className="text-sm font-bold text-slate-900">Itens que você autoriza</p>
          {doc.documento_html.includes('data-evidencias') && (
            <p className="rounded-lg bg-amber-50 p-2 text-sm text-slate-800">
              Veja no documento acima as <b>fotos</b> que mostram por que cada item é necessário.
              Desmarque o que você não autoriza.
            </p>
          )}
          {grupos.map(({ servico, pecas }) => (
            <div key={servico.chave} className="space-y-1">
              <label className="flex items-start gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={autorizados.has(chave(servico))}
                  onChange={() => alternar(servico)}
                />
                <span className="flex-1">{servico.descricao || servico.referencia}</span>
                <span className="text-slate-600">{formatCurrency(servico.valor)}</span>
              </label>
              {pecas.map((p) => (
                <label key={p.chave} className="flex items-start gap-2 pl-6 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={autorizados.has(chave(p))}
                    disabled={!autorizados.has(chave(servico))}
                    onChange={() => alternar(p)}
                  />
                  <span className="flex-1">
                    {p.descricao || p.referencia} × {p.quantidade}
                  </span>
                  <span>{formatCurrency(p.valor)}</span>
                </label>
              ))}
            </div>
          ))}
          <p className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-slate-900">
            <span>Total autorizado</span>
            <span>{formatCurrency(total)}</span>
          </p>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 text-base">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="nome" className="text-base">
              Nome completo
            </Label>
            <Input
              id="nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              autoComplete="name"
              className="h-12 text-base"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="doc" className="text-base">
              CPF ou CNPJ
            </Label>
            <Input
              id="doc"
              inputMode="numeric"
              value={documento}
              onChange={(e) => setDocumento(mascararDocumento(e.target.value))}
              placeholder={
                doc.signatario_documento_final
                  ? `termina em ${doc.signatario_documento_final}`
                  : '000.000.000-00'
              }
              className="h-12 text-base"
            />
          </div>
        </div>
        <QuadroAssinatura onMudar={setImagem} />
        <label className="flex items-start gap-3 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 shrink-0"
            checked={aceite}
            onChange={(e) => setAceite(e.target.checked)}
          />
          <span>{doc.aceite_texto}</span>
        </label>
        {erro && (
          <p
            role="alert"
            className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-base text-rose-800"
          >
            {erro}
          </p>
        )}
        {faltando.length > 0 && (
          <p className="text-sm text-slate-700">
            <b>Para assinar, falta:</b> {faltando.join(', ')}.
          </p>
        )}
        <Button
          onClick={assinar}
          disabled={enviando || faltando.length > 0}
          className="w-full h-14 text-lg bg-[#2563EB] hover:bg-[#1d4ed8] text-white font-bold gap-2"
        >
          {enviando ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ShieldCheck className="w-4 h-4" />
          )}
          Assinar
        </Button>
        {!recusando ? (
          <button
            type="button"
            onClick={() => setRecusando(true)}
            className="w-full py-3 text-center text-base text-slate-700 underline"
          >
            {doc.tipo === 'os'
              ? 'Não autorizo esta ordem de serviço'
              : 'Não autorizo este orçamento'}
          </button>
        ) : (
          <div className="space-y-2">
            <Textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Motivo (opcional)"
              rows={2}
            />
            <Button variant="outline" onClick={recusar} disabled={enviando} className="w-full">
              Confirmar recusa
            </Button>
          </div>
        )}
        <details className="text-xs text-slate-600">
          <summary className="cursor-pointer py-2">Detalhes técnicos</summary>
          <p className="break-all">Identificador do documento (SHA-256): {doc.documento_hash}</p>
        </details>
      </div>
    </Tela>
  )
}
