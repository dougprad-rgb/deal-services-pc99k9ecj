import { useCallback, useEffect, useState } from 'react'
import { formatCurrency } from '@/lib/formatters'
import { dealernetOsService } from '@/services/dealernetOs'

/**
 * Total das O.S. abertas no Dealernet (chave → valor), para as listas do Dealsys: a O.S. do
 * checklist fica com R$ 0,00 aqui porque os serviços e as peças estão no Dealernet. Uma
 * consulta por tela; sem Dealernet, a lista segue com os valores locais.
 */
export function useTotaisDealernet(empresaId: string | undefined) {
  const [totais, setTotais] = useState<Map<string, number>>(new Map())

  useEffect(() => {
    if (!empresaId) return
    let vivo = true
    dealernetOsService
      .listar(empresaId, {})
      .then((r) => {
        if (!vivo || !r.success) return
        setTotais(new Map((r.ordens || []).map((o) => [String(o.chave), o.total])))
      })
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [empresaId])

  /** Valor para mostrar: o local; sem ele, o do Dealernet; sem os dois, "—" (não R$ 0,00). */
  const valorDe = useCallback(
    (os: { valor_total?: number; os_dealernet?: string }) => {
      if (os.valor_total) return formatCurrency(os.valor_total)
      const doDealernet = os.os_dealernet ? totais.get(String(os.os_dealernet)) : undefined
      if (doDealernet) return formatCurrency(doDealernet)
      return os.os_dealernet ? '—' : formatCurrency(0)
    },
    [totais],
  )

  return { totais, valorDe }
}
