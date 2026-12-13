import { useCallback, useRef, useState, type JSX } from 'react'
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

export interface PedidoConfirmacao {
  titulo: string
  /** O que vai acontecer, em uma ou duas frases. */
  texto: string
  /** Linhas de resumo (para quem vai, o quê, quanto). */
  resumo?: string[]
  /** Texto do botão de confirmar (o verbo da ação). */
  confirmar?: string
}

/**
 * Confirmação antes de uma ação que grava no Dealernet ou fala com o cliente. Uso:
 *   const [confirmar, dialogo] = useConfirmacao()
 *   if (!(await confirmar({ titulo, texto, resumo }))) return
 *   ... e renderize {dialogo}
 */
export function useConfirmacao(): [(p: PedidoConfirmacao) => Promise<boolean>, JSX.Element] {
  const [pedido, setPedido] = useState<PedidoConfirmacao | null>(null)
  const resolver = useRef<((ok: boolean) => void) | null>(null)

  const confirmar = useCallback(
    (p: PedidoConfirmacao) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve
        setPedido(p)
      }),
    [],
  )
  const fechar = (ok: boolean) => {
    resolver.current?.(ok)
    resolver.current = null
    setPedido(null)
  }

  const dialogo = (
    <AlertDialog open={!!pedido} onOpenChange={(aberto) => !aberto && fechar(false)}>
      <AlertDialogContent className="bg-white max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-xl">{pedido?.titulo}</AlertDialogTitle>
          <AlertDialogDescription className="text-base text-slate-700">
            {pedido?.texto}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {pedido?.resumo?.length ? (
          <ul className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1 text-base text-slate-900">
            {pedido.resumo.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        ) : null}
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel className="h-12 text-base" onClick={() => fechar(false)}>
            Voltar
          </AlertDialogCancel>
          <AlertDialogAction
            className="h-12 text-base bg-[#2563EB] hover:bg-[#1D4ED8]"
            onClick={() => fechar(true)}
          >
            {pedido?.confirmar || 'Confirmar'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
  return [confirmar, dialogo]
}
