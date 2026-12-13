/**
 * Fotos do checklist: comprimidas em WebP no próprio aparelho e enviadas como arquivo
 * protegido (coleção fotos_checklist). O checklist guarda só a referência
 * `pbfile:<id>/<arquivo>`; o endereço para exibir é montado na hora, com o token de arquivo
 * do usuário logado (curto, renovado sozinho).
 *
 * Sem conexão (ou se o envio falhar), a foto fica em base64 como antes, para não perder o
 * registro. Fotos antigas (base64 ou endereço direto) continuam valendo.
 */
import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'

const COLECAO = 'fotos_checklist'
const PREFIXO = 'pbfile:'
const LADO_MAXIMO = 1600
const QUALIDADE = 0.72

/** Redimensiona e comprime: WebP quando o navegador gera, senão JPEG. */
function comprimir(arquivo: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(arquivo)
    img.onload = () => {
      const escala = Math.min(1, LADO_MAXIMO / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * escala)
      canvas.height = Math.round(img.height * escala)
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      canvas.toBlob(
        (webp) => {
          // Safari antigo não gera WebP e devolve PNG: aí vai JPEG.
          if (webp && webp.type === 'image/webp') return resolve(webp)
          canvas.toBlob(
            (jpeg) => (jpeg ? resolve(jpeg) : reject(new Error('Falha ao comprimir a foto.'))),
            'image/jpeg',
            0.78,
          )
        },
        'image/webp',
        QUALIDADE,
      )
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Não foi possível ler a imagem.'))
    }
    img.src = url
  })
}

const paraDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const leitor = new FileReader()
    leitor.onload = () => resolve(String(leitor.result))
    leitor.onerror = () => reject(leitor.error)
    leitor.readAsDataURL(blob)
  })

// ------------------------------------------------------------------ token de arquivo
// Um token por aba, compartilhado por todas as fotos; o PocketBase o aceita por ~3 min.
let tokenAtual = ''
let tokenEm = 0
let pedido: Promise<string> | null = null
const ouvintes = new Set<(t: string) => void>()
const VALIDADE_MS = 120_000

async function obterToken(): Promise<string> {
  if (tokenAtual && Date.now() - tokenEm < VALIDADE_MS) return tokenAtual
  if (!pedido) {
    pedido = pb.files
      .getToken()
      .then((t) => {
        tokenAtual = t
        tokenEm = Date.now()
        ouvintes.forEach((f) => f(t))
        return t
      })
      .finally(() => {
        pedido = null
      })
  }
  return pedido
}

/** Token de arquivo atual; renova sozinho enquanto o componente estiver na tela. */
export function useTokenArquivos(): string {
  const [token, setToken] = useState(tokenAtual)
  useEffect(() => {
    ouvintes.add(setToken)
    const renovar = () => {
      if (pb.authStore.isValid) obterToken().catch(() => undefined)
    }
    renovar()
    const timer = setInterval(renovar, VALIDADE_MS / 2)
    return () => {
      ouvintes.delete(setToken)
      clearInterval(timer)
    }
  }, [])
  return token
}

/** Limite do vídeo (o envio ao servidor aceita até 32 MB por pedido). */
export const VIDEO_MAX_MB = 30

/** Referência ou endereço de vídeo (pela extensão do arquivo ou pelo data URL). */
export const ehVideo = (ref: string) =>
  /^data:video\//.test(ref) || /\.(mp4|mov|webm|3gp|m4v)(\?|$)/i.test(ref)

export const fotoService = {
  /**
   * Guarda o vídeo como arquivo protegido, sem compressão. Exige conexão: vídeo é grande
   * demais para ficar no checklist como texto.
   */
  async salvarVideo(
    arquivo: File,
    contexto: { empresaId?: string; origem: 'item' | 'veiculo'; placa?: string },
  ): Promise<string> {
    if (!arquivo.type.startsWith('video/')) throw new Error('O arquivo escolhido não é um vídeo.')
    if (arquivo.size > VIDEO_MAX_MB * 1024 * 1024) {
      throw new Error(
        `Vídeo com ${Math.round(arquivo.size / 1024 / 1024)} MB: o limite é ${VIDEO_MAX_MB} MB. Grave um vídeo mais curto (até uns 30 segundos).`,
      )
    }
    if (!contexto.empresaId || !navigator.onLine) {
      throw new Error('Sem conexão: o vídeo só pode ser enviado com internet.')
    }
    const extensao = (arquivo.name.split('.').pop() || 'mp4').toLowerCase()
    const dados = new FormData()
    dados.append('empresa_id', contexto.empresaId)
    dados.append('origem', contexto.origem)
    dados.append('placa', contexto.placa || '')
    dados.append('arquivo', new File([arquivo], `video.${extensao}`, { type: arquivo.type }))
    const rec = await pb.collection(COLECAO).create(dados)
    return `${PREFIXO}${rec.id}/${rec.arquivo as string}`
  },

  /**
   * Comprime e guarda a foto; devolve a referência para o checklist (`pbfile:...`) ou, sem
   * conexão, a própria imagem em data URL.
   */
  async salvar(
    arquivo: File,
    contexto: { empresaId?: string; origem: 'item' | 'veiculo'; placa?: string },
  ): Promise<string> {
    const blob = await comprimir(arquivo)
    if (contexto.empresaId && navigator.onLine) {
      try {
        const extensao = blob.type === 'image/webp' ? 'webp' : 'jpg'
        const dados = new FormData()
        dados.append('empresa_id', contexto.empresaId)
        dados.append('origem', contexto.origem)
        dados.append('placa', contexto.placa || '')
        dados.append('arquivo', new File([blob], `foto.${extensao}`, { type: blob.type }))
        const rec = await pb.collection(COLECAO).create(dados)
        return `${PREFIXO}${rec.id}/${rec.arquivo as string}`
      } catch (err) {
        console.warn('Foto não enviada; fica no checklist em base64:', err)
      }
    }
    return paraDataUrl(blob)
  },

  /**
   * Endereço para exibir a foto. `pbfile:` e endereços de arquivo do PocketBase recebem o
   * token; data URL volta igual. `miniatura` pede a versão 200x200.
   */
  url(foto: string, token: string, miniatura = false): string {
    if (!foto || foto.startsWith('data:')) return foto
    let base = foto
    if (foto.startsWith(PREFIXO)) {
      const [id, nome] = foto.slice(PREFIXO.length).split('/')
      base = pb.files.getURL({ id, collectionName: COLECAO, collectionId: COLECAO }, nome)
    } else if (!foto.includes('/api/files/')) {
      return foto
    }
    // Miniatura só existe para imagem; vídeo abre o arquivo.
    const params = [
      miniatura && !ehVideo(foto) ? 'thumb=200x200' : '',
      token ? `token=${token}` : '',
    ]
      .filter(Boolean)
      .join('&')
    return params ? `${base}${base.includes('?') ? '&' : '?'}${params}` : base
  },
}
