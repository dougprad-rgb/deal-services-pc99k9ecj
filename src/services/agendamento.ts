import pb from '@/lib/pocketbase/client'
import type { Agendamento, ChecklistItem } from '@/types'
import { toPocketBaseFilterDate } from '@/lib/formatters'

/** O.S. em que ficou o checklist de um agendamento. */
export interface OsDoChecklist {
  id: string
  /** O checklist ainda pode mudar: o orçamento não saiu de rascunho/em andamento. */
  editavel: boolean
  itens: ChecklistItem[]
  fotos: Array<{ foto: string; em: string }>
}

/** Checklist já feito para o agendamento (o mais recente), ou null. */
export async function osDoChecklist(
  empresaId: string,
  agendamentoId: string,
): Promise<OsDoChecklist | null> {
  try {
    const os = await pb.collection('ordens_servico').getFirstListItem<{
      id: string
      status: string
      itens_checklist?: ChecklistItem[] | null
      fotos_veiculo?: Array<{ foto: string; em: string }> | null
    }>(pb.filter('empresa_id = {:e} && agendamento_id = {:a}', { e: empresaId, a: agendamentoId }), {
      sort: '-created',
    })
    return {
      id: os.id,
      editavel: os.status === 'rascunho' || os.status === 'em_andamento',
      itens: Array.isArray(os.itens_checklist) ? os.itens_checklist : [],
      fotos: Array.isArray(os.fotos_veiculo) ? os.fotos_veiculo : [],
    }
  } catch {
    return null
  }
}

export const agendamentoService = {
  /** Acha o agendamento de hoje pra essa placa (vindo do ERP via integração), se existir.
   * Aceita a placa com ou sem hífen, já que o ERP pode enviar em qualquer um dos dois formatos. */
  async buscarPorPlacaHoje(
    empresaId: string,
    placaComHifen: string,
    placaSemHifen: string,
  ): Promise<Agendamento | null> {
    if (!placaComHifen.trim() && !placaSemHifen.trim()) return null

    // Meia-noite UTC do dia local de hoje — não "new Date(ano,mes,dia)" direto, que
    // pega meia-noite no fuso local e, ao converter pra UTC, desloca o intervalo
    // (ex.: em UTC-3 isso daria 03:00 UTC, perdendo agendamentos gravados à meia-noite UTC).
    const hoje = new Date()
    const inicioDia = new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()))
    const fimDia = new Date(inicioDia.getTime() + 24 * 60 * 60 * 1000)

    try {
      return await pb.collection('agendamentos').getFirstListItem<Agendamento>(
        `empresa_id = "${empresaId}" && (placa = "${placaComHifen}" || placa = "${placaSemHifen}") && status = "agendado" && data_agendada >= "${toPocketBaseFilterDate(inicioDia)}" && data_agendada < "${toPocketBaseFilterDate(fimDia)}"`,
        { sort: '-created' },
      )
    } catch (_) {
      return null
    }
  },

  async marcarComoAtendido(id: string): Promise<void> {
    try {
      await pb.collection('agendamentos').update(id, { status: 'atendido' })
    } catch (_) {
      /* não bloqueia o fluxo da recepção se isso falhar */
    }
  },
}
