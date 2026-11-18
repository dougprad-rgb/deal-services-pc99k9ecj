import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { quando, rotaDaNotificacao, type Notificacao } from '@/lib/notificacoes'
import { notificacoesService } from '@/services/notificacoes'

/**
 * Sino do cabeçalho: notificações do usuário na loja ativa (ex.: o cliente aprovou o
 * orçamento). Chegam em tempo real, com um aviso na tela; clicar abre o assunto.
 */
export function SinoNotificacoes({ empresaId }: { empresaId: string }) {
  const navigate = useNavigate()
  const [lista, setLista] = useState<Notificacao[]>([])
  const [aberto, setAberto] = useState(false)
  const naoLidas = lista.filter((n) => !n.lida_em).length

  const carregar = useCallback(async () => {
    try {
      setLista(await notificacoesService.listar(empresaId))
    } catch {
      // Sem conexão: fica a lista que já estava.
    }
  }, [empresaId])

  const abrir = useCallback(
    (n: Notificacao) => {
      setAberto(false)
      if (!n.lida_em) {
        setLista((l) =>
          l.map((x) => (x.id === n.id ? { ...x, lida_em: new Date().toISOString() } : x)),
        )
        void notificacoesService.marcarLidas([n.id]).catch(() => {})
      }
      navigate(rotaDaNotificacao(n))
    },
    [navigate],
  )

  useEffect(() => {
    void carregar()
    let desligar: (() => void) | null = null
    let vivo = true
    notificacoesService
      .acompanhar(empresaId, (n) => {
        setLista((l) => [n, ...l.filter((x) => x.id !== n.id)])
        toast.success(n.titulo, {
          description: n.mensagem,
          duration: 10000,
          action: { label: 'Abrir', onClick: () => abrir(n) },
        })
      })
      .then((fn) => {
        if (vivo) desligar = fn
        else fn()
      })
      .catch(() => {})
    // O tempo real cai com a rede: ao voltar para a aba, confere de novo.
    const aoVoltar = () => document.visibilityState === 'visible' && void carregar()
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      vivo = false
      desligar?.()
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [empresaId, carregar, abrir])

  const marcarTodas = async () => {
    setLista((l) => l.map((x) => (x.lida_em ? x : { ...x, lida_em: new Date().toISOString() })))
    await notificacoesService.marcarTodas(empresaId).catch(() => {})
  }

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          className="relative p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
          aria-label={
            naoLidas ? `Notificações: ${naoLidas} não lida(s)` : 'Notificações: nenhuma nova'
          }
          data-tutorial="notificacoes"
        >
          <Bell className="w-4 h-4" />
          {naoLidas > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center">
              {naoLidas > 9 ? '9+' : naoLidas}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(380px,calc(100vw-24px))] p-0 bg-white">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <h2 className="font-extrabold text-[#1B2430]">Notificações</h2>
          {naoLidas > 0 && (
            <button
              onClick={marcarTodas}
              className="text-xs font-semibold text-[#1D4ED8] hover:underline flex items-center gap-1"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Marcar todas como lidas
            </button>
          )}
        </div>
        {lista.length === 0 ? (
          <p className="px-4 py-8 text-sm text-slate-600 text-center">
            Nenhuma notificação. Quando o cliente aprovar um orçamento seu, o aviso aparece aqui.
          </p>
        ) : (
          <ul className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
            {lista.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => abrir(n)}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-50 flex gap-3 ${n.lida_em ? '' : 'bg-blue-50/60'}`}
                >
                  <span
                    className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${n.lida_em ? 'bg-transparent' : 'bg-[#2563EB]'}`}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-bold text-sm text-[#1B2430]">{n.titulo}</span>
                      <span className="text-xs text-slate-500 shrink-0">{quando(n.created)}</span>
                    </span>
                    <span className="block text-sm text-slate-700 mt-0.5">{n.mensagem}</span>
                    {!n.lida_em && <span className="sr-only">Não lida.</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
