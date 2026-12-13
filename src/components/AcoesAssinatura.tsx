/**
 * Ações de um documento já assinado pelo cliente: baixar o PDF assinado (com o certificado)
 * e levar ao Dealernet — a assinatura na O.S./orçamento e o PDF nos documentos
 * digitalizados. Mostra o resultado de cada envio.
 */
import { useState } from 'react'
import { assinaturaService, type Assinatura } from '@/services/assinaturas'
import { dealernetService } from '@/services/dealernet'
import { Button } from '@/components/ui/button'
import { CheckCircle2, Download, UploadCloud } from 'lucide-react'
import { toast } from 'sonner'

interface Props {
  assinatura: Assinatura
  empresaId: string
  onAtualizado: () => void
}

export default function AcoesAssinatura({ assinatura: a, empresaId, onAtualizado }: Props) {
  const [baixando, setBaixando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const assinaturaOk = !!a.dealernet_assinatura_em
  const documentoOk = !!a.dealernet_documento_em

  const baixar = async () => {
    setBaixando(true)
    try {
      await assinaturaService.baixarPdf(a.id)
    } catch (err) {
      console.error(err)
      toast.error('Não foi possível gerar o PDF assinado.')
    } finally {
      setBaixando(false)
    }
  }

  const enviar = async () => {
    setEnviando(true)
    try {
      // Só o que ainda não foi: não regrava a assinatura que já entrou no Dealernet.
      const etapa = assinaturaOk ? 'documento' : documentoOk ? 'assinatura' : undefined
      const r = await dealernetService.assinaturaDealernet(empresaId, a.id, etapa)
      for (const parte of [r.assinatura, r.documento]) {
        if (!parte) continue
        if (parte.success) toast.success(parte.mensagem)
        else toast.error('Envio ao Dealernet', { description: parte.mensagem, duration: 12000 })
      }
      onAtualizado()
    } catch (err) {
      console.error(err)
      toast.error('Falha ao enviar ao Dealernet.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="w-full space-y-1 text-xs">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={baixar}
          disabled={baixando}
          className="gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          {baixando ? 'Gerando...' : 'PDF assinado'}
        </Button>
        {!(assinaturaOk && documentoOk) && (
          <Button
            variant="outline"
            size="sm"
            onClick={enviar}
            disabled={enviando}
            className="gap-1.5"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            {enviando ? 'Enviando...' : 'Enviar ao Dealernet'}
          </Button>
        )}
      </div>
      {(a.dealernet_assinatura_msg || assinaturaOk) && (
        <p className={assinaturaOk ? 'text-emerald-700' : 'text-rose-700'}>
          {assinaturaOk && <CheckCircle2 className="inline w-3 h-3 mr-1" />}
          Assinatura no Dealernet: {a.dealernet_assinatura_msg}
        </p>
      )}
      {(a.dealernet_documento_msg || documentoOk) && (
        <p className={documentoOk ? 'text-emerald-700' : 'text-amber-700'}>
          {documentoOk && <CheckCircle2 className="inline w-3 h-3 mr-1" />}
          Documentos digitalizados: {a.dealernet_documento_msg}
        </p>
      )}
    </div>
  )
}
