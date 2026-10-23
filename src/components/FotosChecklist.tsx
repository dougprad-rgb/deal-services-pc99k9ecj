/**
 * Fotos no checklist, sem depender de o item estar avariado: botão que abre a câmera (no
 * celular/tablet) ou o seletor de arquivos, e as miniaturas com opção de remover.
 */
import { useRef } from 'react'
import { Camera, X } from 'lucide-react'
import { fotoService, useTokenArquivos } from '@/services/fotos'

export function BotaoFoto({
  onFotos,
  rotulo = 'Foto',
  desabilitado,
  className = '',
}: {
  onFotos: (arquivos: File[]) => void
  rotulo?: string
  desabilitado?: boolean
  className?: string
}) {
  const entrada = useRef<HTMLInputElement | null>(null)
  return (
    <>
      <button
        type="button"
        onClick={() => entrada.current?.click()}
        disabled={desabilitado}
        className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 ${className}`}
        title="Tirar ou anexar foto"
      >
        <Camera className="w-3.5 h-3.5" />
        <span>{rotulo}</span>
      </button>
      <input
        ref={entrada}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={(e) => {
          const arquivos = Array.from(e.target.files || [])
          e.target.value = ''
          if (arquivos.length) onFotos(arquivos)
        }}
      />
    </>
  )
}

export function MiniaturasFotos({
  fotos,
  onRemover,
}: {
  fotos: string[]
  onRemover: (indice: number) => void
}) {
  const token = useTokenArquivos()
  if (!fotos.length) return null
  return (
    <div className="flex flex-wrap gap-2">
      {fotos.map((foto, i) => (
        <div key={i} className="relative">
          <a href={fotoService.url(foto, token)} target="_blank" rel="noreferrer">
            <img
              src={fotoService.url(foto, token, true)}
              loading="lazy"
              alt={`Foto ${i + 1}`}
              className="w-20 h-20 object-cover rounded-lg border border-slate-200"
            />
          </a>
          <button
            type="button"
            onClick={() => onRemover(i)}
            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow"
            aria-label={`Remover foto ${i + 1}`}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      ))}
    </div>
  )
}
