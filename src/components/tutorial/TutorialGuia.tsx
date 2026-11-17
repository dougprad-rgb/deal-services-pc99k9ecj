import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useTutorial } from '@/components/tutorial/TutorialContext'

type Caixa = { top: number; left: number; width: number; height: number }

const FOLGA = 6
const LARGURA_CARTAO = 360

const seletorDo = (passo: { menu?: string; alvo?: string }) =>
  passo.menu ? `[data-tutorial="menu:${passo.menu}"]` : passo.alvo || ''

/** Elemento visível do seletor (o menu existe duas vezes quando há gaveta no celular). */
function acharAlvo(seletor: string): HTMLElement | null {
  if (!seletor) return null
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(seletor))) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}

/**
 * Camada do tutorial guiado: escurece a tela, deixa iluminado só o alvo do passo e mostra o
 * cartão com a explicação e os botões. No passo de menu, clicar no item iluminado (ou em
 * Próximo) abre a tela; nos demais, o que está iluminado não recebe clique (é só para ver).
 */
export function TutorialGuia() {
  const { passo, indice, total, irPara, sair } = useTutorial()
  const navigate = useNavigate()
  const location = useLocation()
  const [caixa, setCaixa] = useState<Caixa | null>(null)
  const botaoProximo = useRef<HTMLButtonElement>(null)
  const cartao = useRef<HTMLDivElement>(null)
  const [alturaCartao, setAlturaCartao] = useState(220)
  const rolado = useRef(-1)

  // O passo acontece numa tela: vai até ela.
  useEffect(() => {
    if (passo?.rota && location.pathname !== passo.rota) navigate(passo.rota)
  }, [passo, location.pathname, navigate])

  // Passo de menu: o usuário clicou no item iluminado e a tela abriu -> próximo passo.
  const caminhoAnterior = useRef(location.pathname)
  useEffect(() => {
    const mudou = caminhoAnterior.current !== location.pathname
    caminhoAnterior.current = location.pathname
    if (mudou && passo?.menu && passo.menu === location.pathname) irPara(indice + 1)
    // Só reage à troca de tela (voltar para um passo de menu não avança sozinho).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname])

  // Acompanha o alvo: a tela pode ainda estar carregando, rolar ou mudar de tamanho.
  useLayoutEffect(() => {
    if (!passo) return
    const seletor = seletorDo(passo)
    const medir = () => {
      const el = acharAlvo(seletor)
      if (!el) return setCaixa(null)
      if (rolado.current !== indice) {
        rolado.current = indice
        el.scrollIntoView({ block: 'center', inline: 'nearest' })
      }
      const r = el.getBoundingClientRect()
      // Alvo maior que a tela (o conteúdo inteiro): ilumina só a parte visível.
      const top = Math.max(r.top - FOLGA, 4)
      const left = Math.max(r.left - FOLGA, 4)
      const novo = {
        top,
        left,
        width: Math.min(r.right + FOLGA, window.innerWidth - 4) - left,
        height: Math.min(r.bottom + FOLGA, window.innerHeight - 4) - top,
      }
      setCaixa((c) =>
        c &&
        c.top === novo.top &&
        c.left === novo.left &&
        c.width === novo.width &&
        c.height === novo.height
          ? c
          : novo,
      )
    }
    medir()
    const t = window.setInterval(medir, 250)
    window.addEventListener('resize', medir)
    return () => {
      window.clearInterval(t)
      window.removeEventListener('resize', medir)
    }
  }, [passo, indice, location.pathname])

  const ultimo = indice === total - 1
  const avancar = () => {
    if (!passo) return
    if (ultimo) return sair()
    // Passo de menu: abre a tela (a troca de tela avança o passo); já nela, só avança.
    if (passo.menu && location.pathname !== passo.menu) navigate(passo.menu)
    else irPara(indice + 1)
  }

  useEffect(() => {
    if (!passo) return
    botaoProximo.current?.focus()
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') sair()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [passo, indice, sair])

  useLayoutEffect(() => {
    if (cartao.current) setAlturaCartao(cartao.current.offsetHeight)
  }, [passo, indice, caixa])

  if (!passo) return null

  const vw = window.innerWidth
  const vh = window.innerHeight
  const largura = Math.min(LARGURA_CARTAO, vw - 24)
  // Cartão: abaixo do alvo, acima dele, ao lado ou, sem espaço (alvo grande), no rodapé.
  let posicao: { top: number; left: number }
  if (!caixa) {
    posicao = { top: Math.max(12, (vh - alturaCartao) / 2), left: (vw - largura) / 2 }
  } else {
    const centro = Math.min(
      Math.max(12, caixa.left + caixa.width / 2 - largura / 2),
      vw - largura - 12,
    )
    const abaixo = caixa.top + caixa.height + 12
    const acima = caixa.top - alturaCartao - 12
    const direita = caixa.left + caixa.width + 12
    if (abaixo + alturaCartao <= vh - 12) posicao = { top: abaixo, left: centro }
    else if (acima >= 12) posicao = { top: acima, left: centro }
    else if (direita + largura <= vw - 12)
      posicao = {
        top: Math.min(Math.max(12, caixa.top), vh - alturaCartao - 12),
        left: direita,
      }
    else posicao = { top: vh - alturaCartao - 16, left: (vw - largura) / 2 }
  }

  // A camada não pega cliques; as faixas escuras e o cartão, sim (o buraco do menu fica livre).
  const escuro = 'fixed bg-slate-950/70 pointer-events-auto'
  return (
    <div className="fixed inset-0 z-[100] pointer-events-none" data-tutorial-camada>
      {caixa ? (
        <>
          {/* Quatro faixas escuras em volta do alvo: o "buraco" fica iluminado. */}
          <div className={escuro} style={{ top: 0, left: 0, right: 0, height: caixa.top }} />
          <div
            className={escuro}
            style={{ top: caixa.top + caixa.height, left: 0, right: 0, bottom: 0 }}
          />
          <div
            className={escuro}
            style={{ top: caixa.top, left: 0, width: caixa.left, height: caixa.height }}
          />
          <div
            className={escuro}
            style={{
              top: caixa.top,
              left: caixa.left + caixa.width,
              right: 0,
              height: caixa.height,
            }}
          />
          <div
            className={`fixed rounded-xl ring-2 ring-[#60A5FA] ${passo.menu ? '' : 'pointer-events-auto'}`}
            style={caixa}
            aria-hidden
          />
        </>
      ) : (
        <div className={`${escuro} inset-0`} />
      )}

      <div
        ref={cartao}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tutorial-titulo"
        aria-describedby="tutorial-texto"
        className="fixed pointer-events-auto bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-3"
        style={{ ...posicao, width: largura }}
      >
        <p className="text-xs font-bold uppercase tracking-wide text-[#1D4ED8]">
          Tutorial · passo {indice + 1} de {total}
        </p>
        <h2 id="tutorial-titulo" className="text-lg font-extrabold text-[#1B2430]">
          {passo.titulo}
        </h2>
        <p
          id="tutorial-texto"
          className="text-sm text-slate-700 leading-relaxed"
          aria-live="polite"
        >
          {passo.texto}
        </p>
        <div className="flex items-center justify-between gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={sair} className="text-slate-700">
            Sair
          </Button>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => irPara(indice - 1)}
              disabled={indice === 0}
            >
              Voltar
            </Button>
            <Button ref={botaoProximo} size="sm" onClick={avancar}>
              {ultimo ? 'Concluir' : 'Próximo'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
