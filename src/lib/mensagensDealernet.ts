/**
 * Mensagens do Dealernet em linguagem simples. O Dealernet responde com textos técnicos
 * ("Não Existe Cabeçalho do Tipo de OS", "Prazo de Entrega: Preenchimento Obrigatório");
 * aqui viram o que a pessoa precisa fazer. Texto que não casa com nenhuma regra volta igual.
 */
const REGRAS: Array<[RegExp, string | ((...m: string[]) => string)]> = [
  [/\bErro:\s*/g, ''],
  [/Falha ao Gravar Servi[çc]o\.\s*/gi, ''],
  [
    /n[ãa]o existe cabe[çc]alho do tipo de os/i,
    'Escolha o Tipo de O.S. do atendimento e tente de novo.',
  ],
  [
    /(?:n[ãa]o [ée] poss[íi]vel gravar servi[çc]o com )?hora igual a zero\.?/i,
    'Um dos serviços está sem tempo (horas). Informe o tempo do serviço e tente de novo.',
  ],
  [
    /n[ãa]o foi poss[íi]vel determinar o pre[çc]o do produto:?\s*(\d+)\s*([^·\n\r]*?)(?:\s*-\s*Segmento[^·\n\r]*)?(?=$|[·\n\r])/gi,
    (_m, codigo, nome) =>
      `A peça ${nome.trim() || codigo} não tem preço na tabela de preços da loja.`,
  ],
  [/n[ãa]o foi encontrado pre[çc]o v[áa]lido para o produto[^·\n\r]*/gi, ''],
  [/\s*·?\s*-?\s*Segmento de Mercado do Cliente[^·\n\r]*/gi, ''],
  [
    /^\s*([^:]{3,60}):\s*Preenchimento Obrigat[óo]rio\.?/i,
    (_m, campo) => `O Dealernet exige o campo "${campo.trim()}". Preencha e tente de novo.`,
  ],
  [
    /problemas no envio do e-?mail/i,
    'O Dealernet não conseguiu enviar o e-mail agora. Envie por WhatsApp ou imprima.',
  ],
  [
    /falha ao contatar o dealernet[^]*/i,
    'Sem comunicação com o Dealernet agora. Verifique a internet e tente de novo em instantes.',
  ],
  [
    /dealernet retornou http (\d+)[^]*/i,
    (_m, codigo) =>
      `O Dealernet está fora do ar no momento (erro ${codigo}). Tente de novo em instantes.`,
  ],
]

export function traduzirMensagemDealernet(texto: string | undefined | null): string {
  if (!texto) return texto ?? ''
  let saida = texto
  for (const [regra, troca] of REGRAS) {
    saida =
      typeof troca === 'string' ? saida.replace(regra, troca) : saida.replace(regra, troca as never)
  }
  saida = saida
    .replace(/\s*·\s*-\s*(?=·|$)/g, ' · ')
    .replace(/\.{2,}/g, '.')
    .replace(/(\s*·\s*){2,}/g, ' · ')
    .replace(/^\s*·\s*|\s*·\s*$/g, '')
    .trim()
  if (saida !== texto) console.info('[Dealernet] mensagem original:', texto)
  return saida || texto
}
