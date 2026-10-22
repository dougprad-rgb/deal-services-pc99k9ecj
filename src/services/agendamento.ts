import pb from '@/lib/pocketbase/client'
import type { Agendamento } from '@/types'
import { toPocketBaseFilterDate } from '@/lib/formatters'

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
