/**
 * Campo de peça com busca por descrição ou referência no catálogo de produtos do
 * Dealernet (marca da loja). A peça escolhida já vem com o código interno, que é o que
 * o Dealernet usa para dar o preço.
 */
import { useEffect, useState } from 'react'
import { dealernetService } from '@/services/dealernet'
import CampoBusca, { type OpcaoBusca } from '@/components/CampoBusca'

export interface PecaEscolhida {
  referencia: string
  codigo?: number
  descricao?: string
  /** Original pelo Tipo de Produto do Dealernet (null = não se sabe). */
  original?: boolean | null
  tipo?: string
}

interface Props {
  id: string
  empresaId: string
  value: string
  onChange: (valor: string) => void
  onEscolher: (peca: PecaEscolhida) => void
  /** Enter sem escolher na lista: usa o texto como referência. */
  onConfirmarTexto: () => void
}

export default function BuscaPeca({
  id,
  empresaId,
  value,
  onChange,
  onEscolher,
  onConfirmarTexto,
}: Props) {
  const [opcoes, setOpcoes] = useState<OpcaoBusca[]>([])
  const [pecas, setPecas] = useState<Record<string, PecaEscolhida>>({})
  const [carregando, setCarregando] = useState(false)
  const [vazio, setVazio] = useState('Nenhuma peça encontrada.')

  useEffect(() => {
    const termo = value.trim()
    if (termo.length < 2) {
      setOpcoes([])
      return
    }
    let cancelado = false
    const timer = setTimeout(async () => {
      setCarregando(true)
      try {
        const r = await dealernetService.buscarPeca(empresaId, termo)
        if (cancelado) return
        const mapa: Record<string, PecaEscolhida> = {}
        setOpcoes(
          (r.pecas || []).map((p) => {
            const chave = `${p.codigo}-${p.referencia}`
            mapa[chave] = {
              referencia: p.referencia,
              codigo: p.codigo,
              descricao: p.descricao,
              original: p.original ?? null,
              tipo: p.tipo || '',
            }
            return {
              chave,
              titulo: p.referencia,
              subtitulo: p.descricao,
              // Selo pelo Tipo de Produto do Dealernet.
              selo:
                typeof p.original === 'boolean'
                  ? p.original
                    ? { texto: 'Original', tom: 'verde' as const }
                    : { texto: 'Não original', tom: 'ambar' as const }
                  : undefined,
            }
          }),
        )
        setPecas(mapa)
        setVazio(
          r.catalogo?.sincronizando && !r.catalogo.total
            ? 'Carregando o catálogo de peças do Dealernet (cerca de 1 minuto). Tente de novo em seguida.'
            : r.catalogo?.erro && !r.catalogo.total
              ? `Catálogo de peças indisponível: ${r.catalogo.erro}`
              : 'Nenhuma peça encontrada. Enter usa o texto como referência.',
        )
      } catch {
        if (!cancelado) setOpcoes([])
      } finally {
        if (!cancelado) setCarregando(false)
      }
    }, 350)
    return () => {
      cancelado = true
      clearTimeout(timer)
    }
  }, [value, empresaId])

  return (
    <CampoBusca
      id={id}
      value={value}
      onChange={onChange}
      opcoes={opcoes}
      carregando={carregando}
      onEscolher={(o) => onEscolher(pecas[o.chave] ?? { referencia: o.titulo })}
      onConfirmarTexto={onConfirmarTexto}
      placeholder="Referência ou descrição da peça"
      vazio={vazio}
    />
  )
}
