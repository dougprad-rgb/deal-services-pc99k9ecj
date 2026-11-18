/**
 * Notificações da equipe (lib pura): para onde cada uma leva e como mostrar a hora.
 * O app tem as mesmas regras, com as telas dele (dealsys-mobile: src/lib/notificacoes.ts).
 */
export interface DadosNotificacao {
  origem?: 'dealernet' | 'dealsys'
  orcamento?: string
  complementar?: boolean
  agendamento_codigo?: string
  dia?: string
  os_id?: string
  placa?: string
}

export interface Notificacao {
  id: string
  usuario_id: string
  empresa_id: string
  tipo: string
  titulo: string
  mensagem: string
  dados: DadosNotificacao | null
  lida_em: string
  created: string
}

/** Tela do sistema web que abre o assunto da notificação. */
export function rotaDaNotificacao(n: Pick<Notificacao, 'dados'>): string {
  const d = n.dados || {}
  if (d.origem === 'dealernet' && d.agendamento_codigo) {
    const p = new URLSearchParams()
    if (d.dia) p.set('data', d.dia)
    p.set('codigo', d.agendamento_codigo)
    return `/agendamentos?${p.toString()}`
  }
  return '/orcamentos'
}

/** "agora", "há 5 min", "há 3 h", "ontem", "12/11". */
export function quando(iso: string, agora: Date = new Date()): string {
  const t = new Date(iso.replace(' ', 'T'))
  if (Number.isNaN(t.getTime())) return ''
  const min = Math.floor((agora.getTime() - t.getTime()) / 60000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h} h`
  if (h < 48) return 'ontem'
  return t.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}
