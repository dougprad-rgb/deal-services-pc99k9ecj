import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { PassoTutorial } from '@/lib/tutorial'

interface Tutorial {
  /** Passo em exibição (null: tutorial fechado). */
  passo: PassoTutorial | null
  indice: number
  total: number
  iniciar: (passos: PassoTutorial[]) => void
  irPara: (indice: number) => void
  sair: () => void
}

const Contexto = createContext<Tutorial | null>(null)

/** Estado do tutorial guiado; a camada que escurece a tela é o TutorialGuia. */
export function TutorialProvider({ children }: { children: ReactNode }) {
  const [passos, setPassos] = useState<PassoTutorial[]>([])
  const [indice, setIndice] = useState(0)

  const iniciar = useCallback((lista: PassoTutorial[]) => {
    setIndice(0)
    setPassos(lista)
  }, [])
  const sair = useCallback(() => setPassos([]), [])
  const irPara = useCallback(
    (i: number) => {
      if (i >= passos.length) setPassos([])
      else setIndice(Math.max(0, i))
    },
    [passos.length],
  )

  const valor = useMemo(
    () => ({
      passo: passos[indice] ?? null,
      indice,
      total: passos.length,
      iniciar,
      irPara,
      sair,
    }),
    [passos, indice, iniciar, irPara, sair],
  )
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTutorial() {
  const t = useContext(Contexto)
  if (!t) throw new Error('useTutorial fora do TutorialProvider')
  return t
}
