import { useEffect, useRef, useState } from 'react'
import { GraduationCap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTutorial } from '@/components/tutorial/TutorialContext'
import { useAuth } from '@/contexts/AuthContext'
import { rotuloDoPerfil } from '@/lib/perfis'
import { topicosDoPerfil, tutorialDoPerfil } from '@/lib/tutorial'

/** Já oferecido a este usuário neste navegador (aceitando ou não, não pergunta de novo). */
const chaveDoUsuario = (id: string) => `dealsys:tutorial-oferecido:${id}`
/** Desliga a oferta neste navegador (os testes de navegador usam). */
export const CHAVE_OFERTA_DESLIGADA = 'dealsys:tutorial-oferta-desligada'

const ler = (chave: string) => {
  try {
    return localStorage.getItem(chave)
  } catch {
    // Sem armazenamento (janela anônima restrita): não oferece, para não repetir a cada tela.
    return '1'
  }
}

/**
 * Primeiro acesso do usuário neste navegador: oferece o tutorial do perfil dele, com a tela
 * escurecida. "Começar" abre o tutorial guiado; "Agora não" fecha. Nos dois casos não pergunta
 * de novo (o tutorial continua em Ajuda › Tutorial).
 */
export function OfertaTutorial({ oculta }: { oculta?: boolean }) {
  const { user, perfil } = useAuth()
  const { passo, iniciar } = useTutorial()
  const [aberta, setAberta] = useState(false)
  const comecar = useRef<HTMLButtonElement>(null)
  const usuarioId = user?.id || ''

  useEffect(() => {
    if (!usuarioId || !perfil || oculta) return
    if (ler(CHAVE_OFERTA_DESLIGADA) || ler(chaveDoUsuario(usuarioId))) return
    setAberta(true)
  }, [usuarioId, perfil, oculta])

  useEffect(() => {
    if (aberta) comecar.current?.focus()
  }, [aberta])

  if (!aberta || passo || !perfil) return null

  const fechar = (fazer: boolean) => {
    try {
      localStorage.setItem(chaveDoUsuario(usuarioId), new Date().toISOString())
    } catch {
      // Sem armazenamento: vale só para esta visita.
    }
    setAberta(false)
    if (fazer) iniciar(tutorialDoPerfil(perfil))
  }
  const passos = tutorialDoPerfil(perfil).length

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-950/70 flex items-center justify-center p-4"
      onKeyDown={(e) => e.key === 'Escape' && fechar(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="oferta-tutorial-titulo"
        aria-describedby="oferta-tutorial-texto"
        className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4"
      >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-blue-50 flex items-center justify-center">
            <GraduationCap className="w-6 h-6 text-[#1D4ED8]" aria-hidden />
          </div>
          <h2 id="oferta-tutorial-titulo" className="text-xl font-extrabold text-[#1B2430]">
            Primeiro acesso? Faça o tutorial
          </h2>
        </div>
        <p id="oferta-tutorial-texto" className="text-sm text-slate-700 leading-relaxed">
          Em poucos minutos o sistema mostra, passo a passo, o básico do que o seu perfil (
          <b>{rotuloDoPerfil(perfil)}</b>) usa: {topicosDoPerfil(perfil).length} assuntos em{' '}
          {passos} passos. Se preferir fazer depois, ele fica no menu, em <b>Ajuda › Tutorial</b>.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => fechar(false)}>
            Agora não
          </Button>
          <Button ref={comecar} onClick={() => fechar(true)}>
            Começar o tutorial
          </Button>
        </div>
      </div>
    </div>
  )
}
