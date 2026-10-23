import pb from '@/lib/pocketbase/client'
import type { Carroceria, CroquiVista, PerfilModelo } from '@/lib/croquis/carrocerias'

export interface ClassificacaoCroqui {
  carroceria: Carroceria
  /** regra: dicionário de modelos; ia: classificado pela IA; manual: escolhido pelo consultor */
  fonte: 'regra' | 'catalogo' | 'ia' | 'manual'
  /** baixa: palpite; vale o consultor conferir o desenho. */
  certeza: 'alta' | 'baixa'
  motivo: string
  /** Medidas de fábrica do modelo reconhecido; null = desenho padrão da carroceria. */
  perfil: PerfilModelo | null
}

export const croquiService = {
  /** Qual croqui usar para o modelo (regras e memória por modelo, no servidor). */
  classificar(modelo: string, marca: string) {
    return pb.send<ClassificacaoCroqui>('/backend/v1/croqui/classificar', {
      method: 'POST',
      body: { modelo, marca },
    })
  },

  /** Grava a escolha do consultor: passa a valer para o modelo em todas as lojas. */
  corrigir(modelo: string, marca: string, carroceria: Carroceria) {
    return pb.send<ClassificacaoCroqui>('/backend/v1/croqui/classificar', {
      method: 'POST',
      body: { modelo, marca, acao: 'corrigir', carroceria },
    })
  },

  /** Marcas conhecidas e os modelos da marca informada. */
  modelos(marca: string) {
    return pb.send<ModelosDaMarca>('/backend/v1/croqui/modelos', {
      method: 'GET',
      query: { marca },
    })
  },
}

export interface ModelosDaMarca {
  /** Marca reconhecida no catálogo (ex.: "VW" -> "VOLKSWAGEN"), ou null. */
  marca: string | null
  marcas: string[]
  modelos: PerfilModelo[]
}

export type VistaFoto = 'LATERAL_ESQ' | 'LATERAL_DIR' | 'FRENTE' | 'TRASEIRA'

export interface CroquisDoModelo {
  croquis: Partial<Record<VistaFoto, CroquiVista>>
  /** foto: gerado da foto desta vista; espelhado: tirado da lateral oposta. */
  origem: Partial<Record<VistaFoto, 'foto' | 'espelhado'>>
}

/** Reduz a foto no navegador antes de enviar: o serviço de visão trabalha com até 1024 px. */
export async function prepararFoto(arquivo: File, ladoMaximo = 1024): Promise<string> {
  const bitmap = await createImageBitmap(arquivo)
  const escala = Math.min(1, ladoMaximo / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * escala)
  canvas.height = Math.round(bitmap.height * escala)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.88)
}

export const croquiFotoService = {
  /** Croquis já gerados pela foto para este modelo (de qualquer loja). */
  buscarDoModelo(modelo: string) {
    return pb.send<CroquisDoModelo>('/backend/v1/croqui/modelo', {
      method: 'POST',
      body: { modelo },
    })
  },

  /** Gera o croqui da vista a partir da foto (IA própria, no servidor) e grava para o modelo. */
  gerarPelaFoto(dados: {
    modelo: string
    marca: string
    carroceria?: Carroceria | null
    vista: VistaFoto
    imagem: string
    placa?: string
    frenteADireita?: boolean
  }) {
    return pb.send<{ croqui: CroquiVista; avisos: string[] }>('/backend/v1/croqui/foto', {
      method: 'POST',
      body: {
        modelo: dados.modelo,
        marca: dados.marca,
        carroceria: dados.carroceria ?? null,
        vista: dados.vista,
        imagem: dados.imagem,
        placa: dados.placa ?? '',
        frente_a_direita: dados.frenteADireita,
      },
    })
  },
}
