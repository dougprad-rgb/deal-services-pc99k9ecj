import type { MotivoPerda } from '@/types'

/**
 * Formata uma Date para o formato que o PocketBase espera em filtros contra campos
 * date/autodate ("YYYY-MM-DD HH:MM:SS.sssZ", com espaço). `date.toISOString()` sozinho
 * (formato com "T") faz o filtro silenciosamente não bater com nada — comparação
 * >=/< sempre retorna vazio apesar do valor existir.
 */
export const toPocketBaseFilterDate = (date: Date): string => date.toISOString().replace('T', ' ')

export const formatCurrency = (val: number | undefined | null): string => {
  const num = typeof val === 'number' ? val : 0
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(num)
}

export const formatPhone = (val: string): string => {
  if (!val) return ''
  const digits = val.replace(/\D/g, '')
  if (digits.length <= 10) {
    return digits.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3')
  }
  return digits.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3')
}

/** CPF (000.000.000-00) ou CNPJ (00.000.000/0000-00) enquanto digita. */
export const formatDocumento = (val: string): string => {
  const d = val.replace(/\D/g, '').slice(0, 14)
  if (d.length <= 11)
    return d
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
}

export const formatPlaca = (val: string): string => {
  if (!val) return ''
  const clean = normalizarPlaca(val)
  if (clean.length > 3) {
    return clean.slice(0, 3) + '-' + clean.slice(3, 7)
  }
  return clean
}

/**
 * Forma canônica da placa para GRAVAR e COMPARAR: maiúsculas, sem hífen, espaço ou pontuação
 * ("abc-1d23" e "ABC1D23" viram "ABC1D23"). Pela regra nacional uma placa é um único veículo;
 * gravar sempre normalizada faz o índice único de `veiculos.placa` barrar qualquer duplicata.
 * Para EXIBIR use formatPlaca.
 */
export const normalizarPlaca = (val: string | undefined | null): string =>
  (val || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

export const formatDate = (dateStr: string | undefined | null): string => {
  if (!dateStr) return '-'
  try {
    const d = new Date(dateStr)
    return d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch (_) {
    return dateStr
  }
}

export const MOTIVOS_PERDA_LABELS: Record<MotivoPerda, string> = {
  preco_elevado: 'Preço elevado',
  concorrencia: 'Foi para a concorrência',
  cliente_desistiu: 'Cliente desistiu do reparo',
  sem_prazo: 'Sem prazo disponível',
  divergencia_diagnostico: 'Cliente não concordou com o diagnóstico',
  sem_peca_disponivel: 'Peça/serviço sem disponibilidade',
  outro: 'Outro',
}

export const getStatusBadgeInfo = (status: string) => {
  switch (status) {
    case 'rascunho':
      return { label: 'Rascunho', color: 'bg-slate-100 text-slate-700 border-slate-300' }
    case 'em_andamento':
      return { label: 'Em Andamento', color: 'bg-blue-50 text-blue-700 border-blue-200' }
    case 'aguardando_pecas':
      return { label: 'Aguardando Peças', color: 'bg-amber-50 text-amber-700 border-amber-200' }
    case 'pronto_para_orcamento':
      return {
        label: 'Pronto p/ Orçamento',
        color: 'bg-purple-50 text-purple-700 border-purple-200',
      }
    case 'aguardando_aprovacao':
      return {
        label: 'Aguardando Aprovação',
        color: 'bg-orange-50 text-orange-700 border-orange-200',
      }
    case 'aprovado':
      return { label: 'Aprovado', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
    case 'recusado':
      return { label: 'Recusado', color: 'bg-red-50 text-red-700 border-red-200' }
    case 'parcialmente_aprovado':
      return {
        label: 'Parcialmente Aprovado',
        color: 'bg-amber-50 text-amber-700 border-amber-200',
      }
    case 'concluido':
      return { label: 'Concluído', color: 'bg-gray-100 text-gray-800 border-gray-300' }
    default:
      return { label: status, color: 'bg-slate-50 text-slate-600 border-slate-200' }
  }
}
