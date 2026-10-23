/**
 * Etapas do atendimento: mostra em que passo a pessoa está e o que falta, sem precisar
 * entender a tela inteira. Cada etapa leva até a seção dela. Etapas opcionais (orçamento e
 * aprovação) não travam o caminho.
 */
import { Check } from 'lucide-react'

export interface Etapa {
  id: string
  nome: string
  feita: boolean
  opcional?: boolean
  /** Seção da tela (id do elemento) para onde a etapa leva. */
  alvo: string
  /** O que falta, em uma frase (aparece na etapa atual). */
  dica?: string
}

export default function EtapasAtendimento({ etapas }: { etapas: Etapa[] }) {
  // Atual = primeira etapa obrigatória ainda não feita.
  const atual = etapas.findIndex((e) => !e.feita && !e.opcional)
  const ir = (alvo: string) =>
    document.getElementById(alvo)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <nav
      aria-label="Etapas do atendimento"
      className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
    >
      <ol className="flex flex-wrap gap-2">
        {etapas.map((e, i) => {
          const eAtual = i === atual
          return (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => ir(e.alvo)}
                aria-current={eAtual ? 'step' : undefined}
                className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-bold transition-colors ${
                  e.feita
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : eAtual
                      ? 'border-[#2563EB] bg-blue-50 text-[#1d4ed8]'
                      : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                    e.feita
                      ? 'bg-emerald-600 text-white'
                      : eAtual
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-slate-200 text-slate-700'
                  }`}
                  aria-hidden
                >
                  {e.feita ? <Check className="h-4 w-4" /> : i + 1}
                </span>
                {e.nome}
                {e.opcional && !e.feita && (
                  <span className="text-xs font-medium text-slate-600">(opcional)</span>
                )}
                <span className="sr-only">
                  {e.feita ? ' — concluída' : eAtual ? ' — etapa atual' : ''}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {atual >= 0 && etapas[atual].dica && (
        <p className="text-base text-slate-800">
          <b>Próximo passo:</b> {etapas[atual].dica}
        </p>
      )}
      {atual < 0 && <p className="text-base font-bold text-emerald-700">Atendimento concluído.</p>}
    </nav>
  )
}
