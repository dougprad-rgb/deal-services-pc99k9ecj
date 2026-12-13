import { GraduationCap, PlayCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTutorial } from '@/components/tutorial/TutorialContext'
import { useAuth } from '@/contexts/AuthContext'
import { rotuloDoPerfil } from '@/lib/perfis'
import { topicosDoPerfil, tutorialDoPerfil } from '@/lib/tutorial'

/**
 * Ajuda › Tutorial: o tutorial guiado do perfil do usuário na loja ativa. Ao começar, a tela
 * escurece e o sistema conduz passo a passo (components/tutorial/TutorialGuia).
 */
export default function Tutorial() {
  const { perfil, empresaAtiva } = useAuth()
  const { iniciar } = useTutorial()
  const topicos = topicosDoPerfil(perfil)
  const completo = tutorialDoPerfil(perfil)

  return (
    <div className="space-y-6 pb-16">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B2430] tracking-tight flex items-center gap-2">
          <GraduationCap className="w-7 h-7 text-[#2563EB]" />
          Tutorial
        </h1>
        <p className="text-base text-slate-700 mt-1">
          Aprenda o básico do sistema passo a passo. A tela escurece, o tutorial ilumina cada item e
          explica o que fazer.
        </p>
      </div>

      {!perfil ? (
        <p className="text-sm text-slate-700 bg-white border border-[#E3E8EF] rounded-2xl p-5">
          Escolha uma loja para ver o tutorial do seu perfil.
        </p>
      ) : (
        <>
          <section className="bg-white border border-[#E3E8EF] rounded-2xl shadow-sm p-5 space-y-3">
            <h2 className="text-lg font-extrabold text-[#1B2430]">
              Tutorial do perfil {rotuloDoPerfil(perfil)}
            </h2>
            <p className="text-sm text-slate-700">
              Em <b>{empresaAtiva?.nome}</b> o seu perfil é <b>{rotuloDoPerfil(perfil)}</b>. O
              tutorial completo passa por {topicos.length} assunto(s), em {completo.length} passos,
              só com as telas que o seu perfil usa.
            </p>
            <Button onClick={() => iniciar(completo)}>
              <PlayCircle className="w-4 h-4 mr-1.5" />
              Começar o tutorial completo
            </Button>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-[#1B2430]">Ou veja só um assunto</h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {topicos.map((t) => (
                <li
                  key={t.id}
                  className="bg-white border border-[#E3E8EF] rounded-2xl shadow-sm p-4 flex flex-col gap-2"
                >
                  <h3 className="font-bold text-[#1B2430]">{t.titulo}</h3>
                  <p className="text-sm text-slate-600 flex-1">{t.resumo}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() => iniciar(t.passos)}
                    aria-label={`Ver o tutorial de ${t.titulo}`}
                  >
                    <PlayCircle className="w-4 h-4 mr-1.5" />
                    Ver ({t.passos.length} passos)
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
