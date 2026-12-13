/**
 * Fotos e vídeos no checklist, sem depender de o item estar avariado.
 *
 * O botão abre três opções:
 *   Tirar foto            câmera traseira, em modo foto (celular/tablet)
 *   Escolher da galeria   fotos e vídeos já existentes no aparelho ou no computador
 *   Gravar vídeo          câmera traseira, em modo vídeo
 * No celular/tablet, "tirar foto" e "gravar vídeo" abrem a câmera nativa do aparelho. No
 * computador (MacBook, notebook) o navegador não abre a câmera por esse caminho: abre a
 * câmera dentro do sistema (CameraCaptura), com prévia e permissão do navegador.
 */
import { useRef, useState } from 'react'
import CameraCaptura from '@/components/CameraCaptura'
import { Camera, ImageIcon, Play, Video, X } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ehVideo, fotoService, useTokenArquivos } from '@/services/fotos'

export function BotaoFoto({
  onFotos,
  onVideos,
  rotulo = 'Foto',
  desabilitado,
  className = '',
}: {
  onFotos: (arquivos: File[]) => void
  /** Sem ele, as opções de vídeo não aparecem. */
  onVideos?: (arquivos: File[]) => void
  rotulo?: string
  desabilitado?: boolean
  className?: string
}) {
  const camera = useRef<HTMLInputElement | null>(null)
  const galeria = useRef<HTMLInputElement | null>(null)
  const filmadora = useRef<HTMLInputElement | null>(null)
  const [cameraDoSistema, setCameraDoSistema] = useState<'foto' | 'video' | null>(null)

  // Computador (mouse/trackpad) com câmera acessível pelo navegador: câmera do sistema.
  const usarCameraDoSistema = () =>
    !window.matchMedia('(pointer: coarse)').matches && !!navigator.mediaDevices?.getUserMedia

  const tirarFoto = () =>
    usarCameraDoSistema() ? setCameraDoSistema('foto') : camera.current?.click()
  const gravarVideo = () =>
    usarCameraDoSistema() ? setCameraDoSistema('video') : filmadora.current?.click()

  const receber = (arquivos: File[]) => {
    const fotos = arquivos.filter((a) => a.type.startsWith('image/'))
    const videos = arquivos.filter((a) => a.type.startsWith('video/'))
    if (fotos.length) onFotos(fotos)
    if (videos.length && onVideos) onVideos(videos)
  }

  const entrada = (
    ref: React.MutableRefObject<HTMLInputElement | null>,
    accept: string,
    capture?: 'environment',
  ) => (
    <input
      ref={ref}
      type="file"
      accept={accept}
      capture={capture}
      multiple={!capture}
      className="hidden"
      tabIndex={-1}
      aria-hidden
      onChange={(e) => {
        const arquivos = Array.from(e.target.files || [])
        e.target.value = ''
        if (arquivos.length) receber(arquivos)
      }}
    />
  )

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={desabilitado}>
          <button
            type="button"
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 ${className}`}
            aria-label={`${rotulo}: tirar foto, escolher da galeria${onVideos ? ' ou gravar vídeo' : ''}`}
          >
            <Camera className="w-3.5 h-3.5" aria-hidden />
            <span>{rotulo}</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" collisionPadding={12} className="w-64">
          <DropdownMenuItem onSelect={tirarFoto} className="gap-3 py-3 text-base cursor-pointer">
            <Camera className="w-5 h-5" aria-hidden /> Tirar foto
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => galeria.current?.click()}
            className="gap-3 py-3 text-base cursor-pointer"
          >
            <ImageIcon className="w-5 h-5" aria-hidden />
            Escolher da galeria ou do computador
          </DropdownMenuItem>
          {onVideos && (
            <DropdownMenuItem
              onSelect={gravarVideo}
              className="gap-3 py-3 text-base cursor-pointer"
            >
              <Video className="w-5 h-5" aria-hidden /> Gravar vídeo
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <CameraCaptura
        aberto={!!cameraDoSistema}
        modo={cameraDoSistema ?? 'foto'}
        onFechar={() => setCameraDoSistema(null)}
        onArquivo={(arquivo) => receber([arquivo])}
        onEscolherArquivo={() => galeria.current?.click()}
      />
      {entrada(camera, 'image/*', 'environment')}
      {entrada(galeria, onVideos ? 'image/*,video/*' : 'image/*')}
      {onVideos && entrada(filmadora, 'video/*', 'environment')}
    </>
  )
}

/** Miniaturas de fotos e vídeos (identificados pela extensão), com remover. */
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
      {fotos.map((foto, i) => {
        const video = ehVideo(foto)
        const rotulo = video ? `Vídeo ${i + 1}` : `Foto ${i + 1}`
        return (
          <div key={`${foto}-${i}`} className="relative">
            <a
              href={fotoService.url(foto, token)}
              target="_blank"
              rel="noreferrer"
              aria-label={`Abrir ${rotulo.toLowerCase()}`}
            >
              {video ? (
                <span className="relative block w-20 h-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
                  <video
                    src={`${fotoService.url(foto, token)}#t=0.5`}
                    preload="metadata"
                    muted
                    playsInline
                    className="w-full h-full object-cover opacity-80"
                    aria-label={rotulo}
                  />
                  <span className="absolute inset-0 flex items-center justify-center">
                    <Play className="w-7 h-7 text-white drop-shadow" aria-hidden />
                  </span>
                </span>
              ) : (
                <img
                  src={fotoService.url(foto, token, true)}
                  loading="lazy"
                  alt={rotulo}
                  className="w-20 h-20 object-cover rounded-lg border border-slate-200"
                />
              )}
            </a>
            <button
              type="button"
              onClick={() => onRemover(i)}
              data-compacto
              className="absolute -top-2.5 -right-2.5 w-8 h-8 rounded-full bg-rose-600 text-white flex items-center justify-center shadow ring-2 ring-white"
              aria-label={`Remover ${rotulo.toLowerCase()}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
