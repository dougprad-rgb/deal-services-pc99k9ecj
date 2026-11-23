import { useState } from 'react'
import { toast } from 'sonner'
import {
  aplicarTamanho,
  lerTamanho,
  proximoTamanho,
  TAMANHOS,
  type TamanhoTexto,
} from '@/lib/tamanhoTexto'

/**
 * Botão "Aa" do cabeçalho: cada clique aumenta o texto (Normal → Grande → Muito grande →
 * Normal). Fica guardado neste navegador.
 */
export function BotaoTamanhoTexto() {
  const [tamanho, setTamanho] = useState<TamanhoTexto>(lerTamanho)
  const atual = TAMANHOS.find((t) => t.id === tamanho) ?? TAMANHOS[0]
  const proximo = TAMANHOS.find((t) => t.id === proximoTamanho(tamanho)) ?? TAMANHOS[0]

  const trocar = () => {
    aplicarTamanho(proximo.id)
    setTamanho(proximo.id)
    toast(`Tamanho do texto: ${proximo.rotulo}`)
  }

  return (
    <button
      type="button"
      onClick={trocar}
      className="h-11 min-w-11 px-2 rounded-xl border border-slate-200 text-slate-800 hover:bg-slate-50 font-bold flex items-center justify-center gap-0.5"
      aria-label={`Tamanho do texto: ${atual.rotulo}. Clique para ${proximo.id === 'normal' ? 'voltar ao normal' : `mudar para ${proximo.rotulo}`}.`}
      title="Tamanho do texto"
      data-tutorial="tamanho-texto"
    >
      <span className="text-sm leading-none">A</span>
      <span className="text-lg leading-none">a</span>
      {tamanho !== 'normal' && (
        <span className="text-[0.65rem] leading-none text-[#1D4ED8] ml-0.5">
          {tamanho === 'grande' ? '+' : '++'}
        </span>
      )}
    </button>
  )
}
