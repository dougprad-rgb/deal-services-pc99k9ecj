import pb from '@/lib/pocketbase/client'

/** Cardápio por modelo (rota /backend/v1/cardapio; a mesma do app). */
export interface VersaoModelo {
  codigo: number
  descricao: string
  codigo_montadora: string
  /** Família do ERP (FamiliaModelo), quando a loja já sincronizou após passar a trazê-la. */
  familia?: string
  familia_codigo?: number
}

export interface FotoModelo {
  url: string
  /** Página da foto no Wikimedia Commons (autor e licença). */
  pagina: string
  autor: string
  licenca: string
}

export interface ModeloCardapio {
  chave: string
  nome: string
  busca: string
  oculto: boolean
  /** Da versão cadastrada por último para a primeira. */
  versoes: VersaoModelo[]
  /** Código da versão cadastrada por último no Dealernet (maior = mais recente). */
  mais_recente: number
  foto: FotoModelo | null
  foto_situacao: 'pendente' | 'automatica' | 'confirmada' | 'sem_foto'
  pacotes: number
  /** Cardápio que atende o modelo (os pacotes vêm dele). */
  cardapio?: { id: string; nome: string } | null
}

export interface ItemPacote {
  tipo: 'kit'
  codigo: number
  descricao: string
  /** Preço do kit quando o pacote foi salvo (o atual vem do Dealernet). */
  valor: number
}

export interface PacoteCardapio {
  id: string
  modelo_chave: string
  nome: string
  ordem: number
  tipo_os: number
  descricao: string
  itens: ItemPacote[]
  /** Pacote de cardápio: preço do pacote para o modelo (0 = soma dos kits). */
  preco?: number
  /** Cor da coluna do nível (ver CORES_NIVEL). */
  cor?: CorNivel | ''
  /** Parcelas sem juros do nível (0 = as da loja). */
  parcelas?: number
  cardapio?: { id: string; nome: string }
}

export type CorNivel = 'ciano' | 'verde' | 'amarelo' | 'laranja' | 'roxo' | 'cinza'
export const CORES_NIVEL: CorNivel[] = ['ciano', 'verde', 'amarelo', 'laranja', 'roxo', 'cinza']

/** Aba do cardápio (Manutenção, 10.000 km ou 12 meses…) com os itens da montadora do modelo. */
export interface RevisaoDoModelo {
  chave: string
  nome: string
  ordem: number
  fabrica: ItemPacote[]
}

/** Aba do cardápio, como é gravada (os itens da montadora ficam em Cardapio.fabrica). */
export interface RevisaoCardapio {
  chave?: string
  nome: string
  ordem: number
}

/** Pacote dentro de um cardápio (Cadastro › Cardápios). */
export interface PacoteDoCardapio {
  chave?: string
  nome: string
  ordem: number
  tipo_os: number
  descricao: string
  itens: ItemPacote[]
  /** Preço do pacote (0 = soma dos kits no Dealernet). */
  preco: number
  cor?: CorNivel | ''
  parcelas?: number
}

/** Vários modelos com os mesmos pacotes; o preço pode mudar por modelo. */
export interface Cardapio {
  id: string
  nome: string
  ativo: boolean
  /** versoes vazio = todas as versões do modelo. */
  modelos: { chave: string; versoes: number[] }[]
  pacotes: PacoteDoCardapio[]
  /** { modelo: { pacote: preço } } */
  precos: Record<string, Record<string, number>>
  /** Abas: serviços e revisões por km/tempo (vazio = sem abas). */
  revisoes: RevisaoCardapio[]
  /** Itens da montadora: { modelo | '*': { revisão: [kits] } } ('*' = todos os modelos). */
  fabrica: Record<string, Record<string, ItemPacote[]>>
}

export interface ModeloParaCardapio {
  chave: string
  nome: string
  versoes: VersaoModelo[]
  mais_recente: number
}

export interface FotoCandidata extends FotoModelo {
  titulo: string
  largura: number
  altura: number
}

interface Resposta {
  success: boolean
  mensagem?: string
}

async function chamar<T>(acao: string, empresaId: string, dados: Record<string, unknown> = {}) {
  try {
    const r = await pb.send<Resposta & T>('/backend/v1/cardapio', {
      method: 'POST',
      body: { acao, empresa_id: empresaId, ...dados },
    })
    if (!r.success) throw new Error(r.mensagem || 'Não foi possível concluir.')
    return r
  } catch (err) {
    const dados = (err as { response?: Resposta })?.response
    if (dados && typeof dados.mensagem === 'string') throw new Error(dados.mensagem)
    throw err
  }
}

export const cardapioService = {
  /**
   * `atualizar`: o gestor pede a lista de novo ao Dealernet. `todos`: inclui os modelos sem
   * versão cadastrada nos últimos 2 anos.
   */
  modelos(empresaId: string, atualizar = false, todos = false) {
    return chamar<{
      marca: string
      parcelas_sem_juros: number
      modelos: ModeloCardapio[]
      sem_foto: number
      aviso: string
      /** Corte de "recente" em código do Dealernet (0 = mostrando todos). */
      corte: number
      /** Modelos antigos que ficaram de fora. */
      antigos: number
    }>('modelos', empresaId, { atualizar, todos })
  },
  /** Níveis (pacotes) e abas de revisão do modelo (revisões vazio = cardápio sem abas). */
  pacotes(empresaId: string, modeloChave: string) {
    return chamar<{ pacotes: PacoteCardapio[]; revisoes?: RevisaoDoModelo[] }>(
      'pacotes',
      empresaId,
      { modelo_chave: modeloChave },
    ).then((r) => ({ pacotes: r.pacotes, revisoes: r.revisoes || [] }))
  },
  /** Busca fotos no Wikimedia Commons para os modelos sem foto (parte por vez). */
  buscarFotos(empresaId: string) {
    return chamar<{ feitas: number; restantes: number }>('fotos', empresaId)
  },
  fotoOpcoes(empresaId: string, modeloChave: string, busca?: string) {
    return chamar<{ busca: string; fotos: FotoCandidata[] }>('foto_opcoes', empresaId, {
      modelo_chave: modeloChave,
      busca,
    })
  },
  definirFoto(empresaId: string, modeloChave: string, foto: FotoModelo | null) {
    return chamar<{ modelo: ModeloCardapio }>('foto_definir', empresaId, {
      modelo_chave: modeloChave,
      ...(foto ? { foto } : { sem_foto: true }),
    }).then((r) => r.modelo)
  },
  salvarModelo(
    empresaId: string,
    modeloChave: string,
    dados: { nome?: string; busca?: string; oculto?: boolean },
  ) {
    return chamar<{ modelo: ModeloCardapio }>('modelo_salvar', empresaId, {
      modelo_chave: modeloChave,
      ...dados,
    }).then((r) => r.modelo)
  },
  salvarPacote(empresaId: string, pacote: Omit<PacoteCardapio, 'id'> & { id?: string }) {
    return chamar<{ pacote: PacoteCardapio }>('pacote_salvar', empresaId, pacote).then(
      (r) => r.pacote,
    )
  },
  excluirPacote(empresaId: string, id: string) {
    return chamar<object>('pacote_excluir', empresaId, { id })
  },
  /** Cardápios da loja e os modelos que podem entrar neles. */
  cardapios(empresaId: string) {
    return chamar<{
      marca: string
      loja: string
      cardapios: Cardapio[]
      modelos: ModeloParaCardapio[]
    }>('cardapios', empresaId)
  },
  /** Cria ou altera; os campos ausentes ficam como estão. */
  salvarCardapio(empresaId: string, dados: Partial<Omit<Cardapio, 'id'>> & { id?: string }) {
    return chamar<{ cardapio: Cardapio }>('cardapio_salvar', empresaId, dados).then(
      (r) => r.cardapio,
    )
  },
  excluirCardapio(empresaId: string, id: string) {
    return chamar<object>('cardapio_excluir', empresaId, { id })
  },
}
