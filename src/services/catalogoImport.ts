import { catalogoService } from '@/services/catalogo'
import type { KitItemPeca, KitItemServico, PecaCatalogo, ServicoCatalogo } from '@/types'
import { extrairDePlanilhas, extrairDeTexto, normalizarTexto } from '@/lib/catalogoImport/extrator'
import type { ItemExtraido, KitDetectado } from '@/lib/catalogoImport/types'
import { parseListaKits, type KitLista } from '@/lib/catalogoImport/listaKits'

export interface ResultadoImportacao {
  kitsCriados: number
  kitsAtualizados: number
  pecasCriadas: number
  pecasAtualizadas: number
  servicosCriados: number
  servicosAtualizados: number
  itensIgnorados: string[]
}

function vazio(): ResultadoImportacao {
  return {
    kitsCriados: 0,
    kitsAtualizados: 0,
    pecasCriadas: 0,
    pecasAtualizadas: 0,
    servicosCriados: 0,
    servicosAtualizados: 0,
    itensIgnorados: [],
  }
}

export const catalogoImportService = {
  /**
   * Lê o arquivo enviado pela montadora (qualquer formato: planilha, CSV, PDF, Word, imagem…),
   * extrai peças/serviços/kits com o motor heurístico (src/lib/catalogoImport) e grava direto
   * no catálogo da empresa — criando o que for novo e atualizando o que já existir pelo nome.
   */
  async importarArquivo(
    file: File,
    empresaId: string,
    progresso?: (etapa: string) => void,
  ): Promise<ResultadoImportacao> {
    const { lerArquivo } = await import('@/lib/catalogoImport/leitorArquivo')
    const conteudo = await lerArquivo(file, progresso)

    // Tabelas primeiro (colunas reconhecidas); se não der, o texto linha a linha.
    let resultado = conteudo.abas.length > 0 ? extrairDePlanilhas(conteudo.abas, file.name) : null
    if (!resultado || resultado.kits.length === 0) {
      const porTexto = extrairDeTexto(conteudo.linhas, file.name)
      if (porTexto.kits.length > 0 || !resultado) resultado = porTexto
    }

    if (resultado.kits.length === 0) {
      throw new Error(
        `Li o arquivo (${conteudo.formato}), mas não reconheci itens com preço. O arquivo precisa ter a descrição e o preço de cada item — em colunas ou em linhas como "descrição ... preço". Se for imagem, envie uma foto nítida e reta da tabela.`,
      )
    }

    progresso?.('Gravando no catálogo...')
    const acc = vazio()
    acc.itensIgnorados = resultado.itensIgnorados

    const [pecasExistentes, servicosExistentes] = await Promise.all([
      catalogoService.listarPecas(empresaId),
      catalogoService.listarServicos(empresaId),
    ])
    const kitsExistentes = await catalogoService.listarKits(empresaId)

    const pecasPorNome = new Map(pecasExistentes.map((p) => [normalizarTexto(p.nome), p]))
    const servicosPorNome = new Map(servicosExistentes.map((s) => [normalizarTexto(s.nome), s]))
    const kitsPorNome = new Map(kitsExistentes.map((k) => [normalizarTexto(k.nome), k]))

    for (const kit of resultado.kits) {
      await processarKit(kit, empresaId, { pecasPorNome, servicosPorNome, kitsPorNome }, acc)
    }

    return acc
  },

  /**
   * Importa kits por LISTA ESTRUTURADA: o arquivo (Excel/CSV) segue o modelo que o sistema
   * fornece para download. A leitura é determinística — uma linha por item, agrupada pelo nome
   * do kit —, preservando nível (fábrica/básico/intermediário/recomendado) e modelos do veículo.
   * Peças/serviços de mesmo nome são reaproveitados (preço atualizado) em vez de duplicados.
   */
  async importarListaKits(
    file: File,
    empresaId: string,
    progresso?: (etapa: string) => void,
  ): Promise<ResultadoImportacao> {
    const { lerArquivo } = await import('@/lib/catalogoImport/leitorArquivo')
    const conteudo = await lerArquivo(file, progresso)

    if (conteudo.abas.length === 0) {
      throw new Error('Envie o modelo preenchido em Excel (.xlsx) ou CSV.')
    }

    const { kits, erros } = parseListaKits(conteudo.abas)
    if (kits.length === 0) {
      throw new Error(
        erros.length > 0
          ? `Nenhum kit válido no arquivo. ${erros.slice(0, 3).join(' ')}`
          : 'Não encontrei as colunas do modelo (Kit, Item, Preço…). Baixe o modelo e preencha a partir dele.',
      )
    }

    progresso?.('Gravando no catálogo...')
    const acc = vazio()
    acc.itensIgnorados = erros

    const [pecasExistentes, servicosExistentes] = await Promise.all([
      catalogoService.listarPecas(empresaId),
      catalogoService.listarServicos(empresaId),
    ])
    const kitsExistentes = await catalogoService.listarKits(empresaId)

    const pecasPorNome = new Map(pecasExistentes.map((p) => [normalizarTexto(p.nome), p]))
    const servicosPorNome = new Map(servicosExistentes.map((s) => [normalizarTexto(s.nome), s]))
    const kitsPorNome = new Map(kitsExistentes.map((k) => [normalizarTexto(k.nome), k]))

    for (const kit of kits) {
      await processarKitLista(kit, empresaId, { pecasPorNome, servicosPorNome, kitsPorNome }, acc)
    }

    return acc
  },
}

interface Mapas {
  pecasPorNome: Map<string, PecaCatalogo>
  servicosPorNome: Map<string, ServicoCatalogo>
  kitsPorNome: Map<string, { id: string; nome: string }>
}

async function resolverPeca(
  item: ItemExtraido,
  empresaId: string,
  mapas: Mapas,
  acc: ResultadoImportacao,
): Promise<KitItemPeca> {
  const chave = normalizarTexto(item.nome)
  const existente = mapas.pecasPorNome.get(chave)

  if (existente) {
    const atualizado = await catalogoService.atualizarPeca(existente.id, {
      preco: item.preco,
      codigo: item.codigo || existente.codigo,
      fabricante: item.fabricante || existente.fabricante,
      unidade: item.unidade || existente.unidade,
    })
    mapas.pecasPorNome.set(chave, atualizado)
    acc.pecasAtualizadas++
    return {
      peca_id: atualizado.id,
      nome: atualizado.nome,
      preco: atualizado.preco,
      quantidade: item.quantidade,
    }
  }

  const criada = await catalogoService.criarPeca({
    nome: item.nome,
    codigo: item.codigo,
    fabricante: item.fabricante,
    unidade: item.unidade || 'un',
    preco: item.preco,
    ativo: true,
    empresa_id: empresaId,
  })
  mapas.pecasPorNome.set(chave, criada)
  acc.pecasCriadas++
  return { peca_id: criada.id, nome: criada.nome, preco: criada.preco, quantidade: item.quantidade }
}

async function resolverServico(
  item: ItemExtraido,
  empresaId: string,
  mapas: Mapas,
  acc: ResultadoImportacao,
): Promise<KitItemServico> {
  const chave = normalizarTexto(item.nome)
  const existente = mapas.servicosPorNome.get(chave)

  if (existente) {
    const atualizado = await catalogoService.atualizarServico(existente.id, { preco: item.preco })
    mapas.servicosPorNome.set(chave, atualizado)
    acc.servicosAtualizados++
    return {
      servico_id: atualizado.id,
      nome: atualizado.nome,
      preco: atualizado.preco,
      quantidade: item.quantidade,
    }
  }

  const criado = await catalogoService.criarServico({
    nome: item.nome,
    categoria: 'outros',
    preco: item.preco,
    ativo: true,
    empresa_id: empresaId,
  })
  mapas.servicosPorNome.set(chave, criado)
  acc.servicosCriados++
  return {
    servico_id: criado.id,
    nome: criado.nome,
    preco: criado.preco,
    quantidade: item.quantidade,
  }
}

async function processarKit(
  kit: KitDetectado,
  empresaId: string,
  mapas: Mapas,
  acc: ResultadoImportacao,
): Promise<void> {
  const itensServicos: KitItemServico[] = []
  const itensPecas: KitItemPeca[] = []

  for (const item of kit.itens) {
    if (item.tipo === 'servico') {
      itensServicos.push(await resolverServico(item, empresaId, mapas, acc))
    } else {
      itensPecas.push(await resolverPeca(item, empresaId, mapas, acc))
    }
  }

  const precoTotal =
    Math.round(
      ([...itensServicos, ...itensPecas].reduce((soma, it) => soma + it.preco * it.quantidade, 0) +
        Number.EPSILON) *
        100,
    ) / 100

  const chaveKit = normalizarTexto(kit.nome)
  const existente = mapas.kitsPorNome.get(chaveKit)

  if (existente) {
    await catalogoService.atualizarKit(existente.id, {
      categoria: kit.categoria,
      itens_servicos: itensServicos,
      itens_pecas: itensPecas,
      preco_total: precoTotal,
    })
    acc.kitsAtualizados++
  } else {
    const novo = await catalogoService.criarKit({
      nome: kit.nome,
      categoria: kit.categoria,
      itens_servicos: itensServicos,
      itens_pecas: itensPecas,
      desconto_percentual: 0,
      preco_total: precoTotal,
      ativo: true,
      empresa_id: empresaId,
    })
    mapas.kitsPorNome.set(chaveKit, { id: novo.id, nome: novo.nome })
    acc.kitsCriados++
  }
}

/** Soma de preço × quantidade de uma lista de itens, arredondada em 2 casas. */
function somarItens(itens: Array<{ preco: number; quantidade: number }>): number {
  const bruto = itens.reduce((soma, it) => soma + it.preco * it.quantidade, 0)
  return Math.round((bruto + Number.EPSILON) * 100) / 100
}

/**
 * Grava um kit vindo da LISTA ESTRUTURADA: resolve cada item no catálogo (criando/atualizando
 * peça ou serviço pelo nome), mantém o nível de cada item e os modelos do kit.
 */
async function processarKitLista(
  kit: KitLista,
  empresaId: string,
  mapas: Mapas,
  acc: ResultadoImportacao,
): Promise<void> {
  const itensServicos: KitItemServico[] = []
  const itensPecas: KitItemPeca[] = []

  for (const item of kit.itens) {
    const base: ItemExtraido = {
      tipo: item.tipo,
      nome: item.nome,
      codigo: item.codigo,
      preco: item.preco,
      quantidade: item.quantidade,
    }
    if (item.tipo === 'servico') {
      const resolvido = await resolverServico(base, empresaId, mapas, acc)
      itensServicos.push({ ...resolvido, nivel: item.nivel })
    } else {
      const resolvido = await resolverPeca(base, empresaId, mapas, acc)
      itensPecas.push({ ...resolvido, nivel: item.nivel })
    }
  }

  const precoTotal = somarItens([...itensServicos, ...itensPecas])
  const chaveKit = normalizarTexto(kit.nome)
  const existente = mapas.kitsPorNome.get(chaveKit)

  if (existente) {
    await catalogoService.atualizarKit(existente.id, {
      categoria: kit.categoria,
      itens_servicos: itensServicos,
      itens_pecas: itensPecas,
      preco_total: precoTotal,
      modelos: kit.modelos,
    })
    acc.kitsAtualizados++
  } else {
    const novo = await catalogoService.criarKit({
      nome: kit.nome,
      categoria: kit.categoria,
      itens_servicos: itensServicos,
      itens_pecas: itensPecas,
      desconto_percentual: 0,
      preco_total: precoTotal,
      ativo: true,
      empresa_id: empresaId,
      modelos: kit.modelos,
    })
    mapas.kitsPorNome.set(chaveKit, { id: novo.id, nome: novo.nome })
    acc.kitsCriados++
  }
}
