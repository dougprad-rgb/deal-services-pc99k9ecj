/**
 * Câmera dentro do sistema, para computadores (MacBook, notebook com webcam).
 *
 * No celular, o campo de arquivo com `capture` abre a câmera nativa. No computador o
 * navegador ignora esse pedido e abre o seletor de arquivos; por isso aqui a câmera é aberta
 * pelo próprio navegador (pede permissão), com prévia, foto ou gravação de vídeo, conferência
 * antes de usar e escolha da câmera (ex.: a do Mac ou o iPhone como câmera).
 *
 * Exige conexão segura (https) ou localhost, como toda câmera no navegador.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Camera, Circle, FolderOpen, RotateCcw, Square, Check } from 'lucide-react'

/** Gravação curta: cabe no limite de envio de vídeo (30 MB) com folga. */
const SEGUNDOS_MAX = 60
const BITS_POR_SEGUNDO = 2_500_000

interface Props {
  aberto: boolean
  modo: 'foto' | 'video'
  onFechar: () => void
  onArquivo: (arquivo: File) => void
  /** Sem câmera ou sem permissão: abre o seletor de arquivos no lugar. */
  onEscolherArquivo: () => void
}

/** Formato de gravação que o navegador suporta (Safari grava mp4; Chrome/Firefox, webm). */
function formatoDeVideo(): { mime: string; extensao: string } {
  const opcoes = [
    { mime: 'video/mp4;codecs=avc1,mp4a.40.2', extensao: 'mp4' },
    { mime: 'video/mp4', extensao: 'mp4' },
    { mime: 'video/webm;codecs=vp9,opus', extensao: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', extensao: 'webm' },
    { mime: 'video/webm', extensao: 'webm' },
  ]
  for (const o of opcoes) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(o.mime)) return o
  }
  return { mime: '', extensao: 'webm' }
}

/** Mensagem clara para cada motivo de a câmera não abrir. */
function explicarErro(err: unknown): string {
  const nome = (err as { name?: string })?.name
  if (nome === 'NotAllowedError' || nome === 'SecurityError')
    return 'O acesso à câmera foi bloqueado. Clique no ícone de câmera na barra de endereço do navegador, escolha "Permitir" e tente de novo.'
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError')
    return 'Nenhuma câmera foi encontrada neste computador.'
  if (nome === 'NotReadableError')
    return 'A câmera está sendo usada por outro programa (ex.: chamada de vídeo). Feche-o e tente de novo.'
  if (!window.isSecureContext)
    return 'A câmera só funciona em conexão segura (https). Peça ao suporte para publicar o sistema com https.'
  return 'Não foi possível abrir a câmera.'
}

export default function CameraCaptura({
  aberto,
  modo,
  onFechar,
  onArquivo,
  onEscolherArquivo,
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const fluxo = useRef<MediaStream | null>(null)
  const gravador = useRef<MediaRecorder | null>(null)
  const partes = useRef<Blob[]>([])
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [cameraId, setCameraId] = useState('')
  const [erro, setErro] = useState('')
  const [pronta, setPronta] = useState(false)
  const [gravando, setGravando] = useState(false)
  const [segundos, setSegundos] = useState(0)
  const [resultado, setResultado] = useState<{ arquivo: File; url: string } | null>(null)

  const desligar = useCallback(() => {
    gravador.current?.state === 'recording' && gravador.current.stop()
    fluxo.current?.getTracks().forEach((t) => t.stop())
    fluxo.current = null
    setPronta(false)
  }, [])

  const ligar = useCallback(
    async (id?: string) => {
      desligar()
      setErro('')
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: id
            ? { deviceId: { exact: id }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            : { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: modo === 'video',
        })
        fluxo.current = s
        if (videoRef.current) {
          videoRef.current.srcObject = s
          await videoRef.current.play().catch(() => undefined)
        }
        setPronta(true)
        // Depois da permissão, a lista de câmeras vem com os nomes.
        const lista = (await navigator.mediaDevices.enumerateDevices()).filter(
          (d) => d.kind === 'videoinput',
        )
        setCameras(lista)
        setCameraId(s.getVideoTracks()[0]?.getSettings().deviceId || id || '')
      } catch (err) {
        setErro(explicarErro(err))
      }
    },
    [desligar, modo],
  )

  useEffect(() => {
    if (!aberto) return
    setResultado(null)
    setSegundos(0)
    if (!navigator.mediaDevices?.getUserMedia) {
      setErro(explicarErro(null))
      return
    }
    void ligar()
    return () => desligar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, modo])

  // Cronômetro da gravação, com parada automática no tempo máximo.
  useEffect(() => {
    if (!gravando) return
    const t = setInterval(() => {
      setSegundos((s) => {
        if (s + 1 >= SEGUNDOS_MAX) pararGravacao()
        return s + 1
      })
    }, 1000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gravando])

  const tirarFoto = () => {
    const v = videoRef.current
    if (!v || !v.videoWidth) return
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d')?.drawImage(v, 0, 0)
    c.toBlob(
      (blob) => {
        if (!blob) return
        const arquivo = new File([blob], `foto-${Date.now()}.jpg`, { type: 'image/jpeg' })
        setResultado({ arquivo, url: URL.createObjectURL(blob) })
      },
      'image/jpeg',
      0.92,
    )
  }

  const iniciarGravacao = () => {
    if (!fluxo.current) return
    const { mime, extensao } = formatoDeVideo()
    partes.current = []
    const g = new MediaRecorder(fluxo.current, {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: BITS_POR_SEGUNDO,
    })
    g.ondataavailable = (e) => e.data.size && partes.current.push(e.data)
    g.onstop = () => {
      // O tipo do arquivo vai sem os codecs (o servidor confere "video/webm", "video/mp4").
      const tipo = (g.mimeType || mime || 'video/webm').split(';')[0]
      const blob = new Blob(partes.current, { type: tipo })
      const arquivo = new File([blob], `video-${Date.now()}.${extensao}`, { type: tipo })
      setResultado({ arquivo, url: URL.createObjectURL(blob) })
    }
    gravador.current = g
    g.start(1000)
    setSegundos(0)
    setGravando(true)
  }

  function pararGravacao() {
    if (gravador.current?.state === 'recording') gravador.current.stop()
    setGravando(false)
  }

  const usar = () => {
    if (!resultado) return
    onArquivo(resultado.arquivo)
    URL.revokeObjectURL(resultado.url)
    setResultado(null)
    onFechar()
  }

  const refazer = () => {
    if (resultado) URL.revokeObjectURL(resultado.url)
    setResultado(null)
    setSegundos(0)
  }

  const fechar = () => {
    pararGravacao()
    desligar()
    if (resultado) URL.revokeObjectURL(resultado.url)
    setResultado(null)
    onFechar()
  }

  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && fechar()}>
      <DialogContent className="bg-white sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{modo === 'foto' ? 'Tirar foto' : 'Gravar vídeo'}</DialogTitle>
          <DialogDescription>
            {modo === 'foto'
              ? 'Enquadre o veículo e clique em "Tirar foto". Você confere antes de usar.'
              : `Clique em "Gravar" e depois em "Parar". Máximo de ${SEGUNDOS_MAX} segundos.`}
          </DialogDescription>
        </DialogHeader>

        {erro ? (
          <div role="alert" className="space-y-3">
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-base text-amber-900">
              {erro}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void ligar(cameraId || undefined)} className="h-11 gap-2">
                <RotateCcw className="w-4 h-4" /> Tentar de novo
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  fechar()
                  onEscolherArquivo()
                }}
                className="h-11 gap-2"
              >
                <FolderOpen className="w-4 h-4" /> Escolher um arquivo
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-xl bg-slate-900 aspect-video">
              {/* Câmera ao vivo sempre ligada (só some enquanto confere o resultado). */}
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-contain ${resultado ? 'hidden' : ''}`}
                aria-label="Imagem da câmera"
              />
              {resultado &&
                (modo === 'foto' ? (
                  <img
                    src={resultado.url}
                    alt="Foto tirada"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <video
                    src={resultado.url}
                    controls
                    playsInline
                    className="h-full w-full object-contain"
                    aria-label="Vídeo gravado"
                  />
                ))}
              {!pronta && !resultado && (
                <p className="absolute inset-0 flex items-center justify-center text-base text-white">
                  Abrindo a câmera... se o navegador perguntar, clique em "Permitir".
                </p>
              )}
              {gravando && (
                <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 text-sm font-bold text-white">
                  <Circle className="h-3 w-3 fill-white" aria-hidden /> Gravando {mmss(segundos)}
                </span>
              )}
            </div>

            {cameras.length > 1 && !resultado && !gravando && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                Câmera:
                <select
                  value={cameraId}
                  onChange={(e) => {
                    setCameraId(e.target.value)
                    void ligar(e.target.value)
                  }}
                  className="h-10 flex-1 rounded-md border border-slate-300 bg-white px-2 text-sm"
                >
                  {cameras.map((c, i) => (
                    <option key={c.deviceId} value={c.deviceId}>
                      {c.label || `Câmera ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              {resultado ? (
                <>
                  <Button variant="outline" onClick={refazer} className="h-12 gap-2 text-base">
                    <RotateCcw className="w-4 h-4" />
                    {modo === 'foto' ? 'Tirar outra' : 'Gravar de novo'}
                  </Button>
                  <Button onClick={usar} className="h-12 gap-2 text-base font-bold">
                    <Check className="w-5 h-5" />
                    {modo === 'foto' ? 'Usar esta foto' : 'Usar este vídeo'}
                  </Button>
                </>
              ) : modo === 'foto' ? (
                <Button
                  onClick={tirarFoto}
                  disabled={!pronta}
                  className="h-12 gap-2 text-base font-bold"
                >
                  <Camera className="w-5 h-5" /> Tirar foto
                </Button>
              ) : gravando ? (
                <Button
                  onClick={pararGravacao}
                  className="h-12 gap-2 text-base font-bold bg-rose-600 hover:bg-rose-700"
                >
                  <Square className="w-5 h-5 fill-white" /> Parar
                </Button>
              ) : (
                <Button
                  onClick={iniciarGravacao}
                  disabled={!pronta}
                  className="h-12 gap-2 text-base font-bold bg-rose-600 hover:bg-rose-700"
                >
                  <Circle className="w-5 h-5 fill-white" /> Gravar
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
