import { useState } from 'react'
import { Download, Loader2, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { documentosService } from '@/services/documentos'

/**
 * Imprimir e salvar em PDF um documento da tela (O.S., orçamento).
 *
 * O navegador não deixa um site listar as impressoras: "Imprimir" abre a janela de impressão
 * do sistema, que mostra as impressoras instaladas no computador (e o acesso para configurar
 * uma). "Salvar em PDF" gera o arquivo e baixa para o computador.
 */
export function BotoesImpressao({
  imprimir,
  htmlDoPdf,
  nome,
  desabilitado,
}: {
  /** Abre a folha e a janela de impressão do sistema. */
  imprimir: () => void
  /** Documento para o PDF, com as imagens embutidas (o gerador não busca endereços). */
  htmlDoPdf: () => string | Promise<string>
  nome: string
  desabilitado?: boolean
}) {
  const [salvando, setSalvando] = useState(false)

  const salvar = async () => {
    setSalvando(true)
    try {
      await documentosService.salvarPdf(await htmlDoPdf(), nome)
      toast.success('PDF salvo', { description: 'Está na pasta de downloads do computador.' })
    } catch (err) {
      const msg = (err as { response?: { mensagem?: string } })?.response?.mensagem
      toast.error('Não foi possível gerar o PDF', {
        description: msg || 'Use "Imprimir" e escolha "Salvar como PDF" na janela de impressão.',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="flex flex-col items-stretch sm:items-end gap-1.5">
      <div className="flex flex-wrap gap-2 justify-end">
        <Button
          variant="outline"
          onClick={() => void salvar()}
          disabled={desabilitado || salvando}
          className="gap-1.5"
        >
          {salvando ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          Salvar em PDF
        </Button>
        <Button
          onClick={imprimir}
          disabled={desabilitado}
          className="gap-1.5 bg-[#2563EB] hover:bg-[#1d4ed8] text-white"
        >
          <Printer className="w-4 h-4" /> Imprimir
        </Button>
      </div>
      <p className="text-xs text-slate-600 sm:text-right">
        Imprimir abre as impressoras instaladas no computador (e o acesso para configurar uma).
      </p>
    </div>
  )
}
