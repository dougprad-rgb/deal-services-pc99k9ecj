import pb from '@/lib/pocketbase/client'

/** Cardápio por modelo (rota /backend/v1/cardapio; a mesma do app). */
export interface VersaoModelo {
  codigo: number
  descricao: string
  codigo_montadora: string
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
  pacotes(empresaId: string, modeloChave: string) {
    return chamar<{ pacotes: PacoteCardapio[] }>('pacotes', empresaId, {
      modelo_chave: modeloChave,
    }).then((r) => r.pacotes)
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
}
