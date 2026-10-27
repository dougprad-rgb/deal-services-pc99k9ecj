/**
 * Pedido de assinatura digital de um documento (orçamento ou O.S.), em dois modos:
 *
 *   Enviar ao cliente   link para o cliente assinar no celular dele (copiar, WhatsApp,
 *                       e-mail ou QR Code para ele ler na hora).
 *   Assinar agora       presencial: abre a página de assinatura neste aparelho (tablet ou
 *                       celular da loja) para o consultor entregar ao cliente.
 */
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Button } from '@/components/ui/button'
import { linkDeAssinatura } from '@/services/assinaturas'
import { Copy, FileSignature, Mail, MessageCircle, Send, Tablet } from 'lucide-react'
import { toast } from 'sonner'

interface Props {
  /** Cria o pedido (o pendente anterior é substituído): token e a dica da senha do link. */
  criar: (modo: 'remoto' | 'presencial') => Promise<{ token: string; senha_dica?: string }>
  /** Texto da mensagem ao cliente; recebe o link. */
  mensagem: (link: string) => string
  assunto: string
  telefone: string
  email: string
  desabilitado?: boolean
}

export default function PainelAssinatura({
  criar,
  mensagem,
  assunto,
  telefone,
  email,
  desabilitado,
}: Props) {
  const [criando, setCriando] = useState<'' | 'remoto' | 'presencial'>('')
  const [link, setLink] = useState('')
  const [qr, setQr] = useState('')

  useEffect(() => {
    if (!link) return setQr('')
    QRCode.toDataURL(link, { width: 220, margin: 1 })
      .then(setQr)
      .catch(() => setQr(''))
  }, [link])

  const [dica, setDica] = useState('')
  // A mensagem ao cliente leva a dica da senha do link (nunca a senha).
  const textoAoCliente = (l: string) =>
    mensagem(l) + (dica ? `\n\nPara abrir, use como senha ${dica}.` : '')

  const pedir = async (modo: 'remoto' | 'presencial') => {
    // Presencial: a janela é aberta no clique, para o navegador não bloquear.
    const janela = modo === 'presencial' ? window.open('', '_blank') : null
    setCriando(modo)
    try {
      const { token, senha_dica } = await criar(modo)
      setDica(senha_dica || '')
      const url = linkDeAssinatura(token) + (modo === 'presencial' ? '?presencial=1' : '')
      setLink(linkDeAssinatura(token))
      if (modo === 'presencial') {
        if (janela) janela.location.href = url
        else window.location.assign(url)
        toast.success('Assinatura aberta: entregue o aparelho ao cliente.')
      } else {
        toast.success('Link de assinatura criado. Envie ao cliente.')
      }
    } catch (err) {
      janela?.close()
      console.error(err)
      toast.error('Não foi possível criar o pedido de assinatura.')
    } finally {
      setCriando('')
    }
  }

  const fone = (() => {
    let d = telefone.replace(/\D/g, '')
    if (d.length >= 10 && !d.startsWith('55')) d = '55' + d
    return d
  })()

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => pedir('remoto')}
          disabled={desabilitado || !!criando}
          className="gap-1.5"
        >
          <Send className="w-4 h-4" />
          {criando === 'remoto' ? 'Criando...' : 'Assinatura: enviar ao cliente'}
        </Button>
        <Button
          variant="outline"
          onClick={() => pedir('presencial')}
          disabled={desabilitado || !!criando}
          className="gap-1.5"
        >
          <Tablet className="w-4 h-4" />
          {criando === 'presencial' ? 'Abrindo...' : 'Assinar agora (presencial)'}
        </Button>
      </div>

      {link && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs flex flex-wrap gap-3">
          {qr && (
            <img
              src={qr}
              alt="QR Code do link de assinatura"
              className="w-32 h-32 rounded bg-white p-1 shrink-0"
            />
          )}
          <div className="flex-1 min-w-[200px] space-y-2">
            <p className="font-bold text-slate-800 flex items-center gap-1.5">
              <FileSignature className="w-3.5 h-3.5" /> Link de assinatura
            </p>
            <p className="font-mono break-all text-slate-700">{link}</p>
            {dica && (
              <p className="font-semibold text-slate-800">
                O cliente abre o link com a senha: {dica}.
              </p>
            )}
            <p className="text-slate-600">
              O cliente pode ler o QR Code com o celular dele para assinar aqui na loja.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => {
                  void navigator.clipboard?.writeText(link)
                  toast.success('Link copiado.')
                }}
              >
                <Copy className="w-3.5 h-3.5" /> Copiar
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={fone.length < 12}
                onClick={() =>
                  window.open(
                    `https://wa.me/${fone}?text=${encodeURIComponent(textoAoCliente(link))}`,
                    '_blank',
                  )
                }
              >
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={!email.includes('@')}
                onClick={() =>
                  window.open(
                    `mailto:${email.trim()}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(textoAoCliente(link))}`,
                  )
                }
              >
                <Mail className="w-3.5 h-3.5" /> E-mail
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
