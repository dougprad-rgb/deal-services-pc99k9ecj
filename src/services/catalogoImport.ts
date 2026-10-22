import { catalogoService } from '@/services/catalogo'
import type { KitItemPeca, KitItemServico, PecaCatalogo, ServicoCatalogo } from '@/types'
import { extrairDePlanilhas, extrairDeTexto, normalizarTexto } from '@/lib/catalogoImport/extrator'
import type { ItemExtraido, KitDetectado } from '@/lib/catalogoImport/types'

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

function extensao(nomeArquivo: string): string {
  const partes = nomeArquivo.toLowerCase().split('.')
  return partes.length > 1 ? partes[partes.length - 1] : ''
}

export const catalogoImportService = {
  /**
   * Lê um arquivo Excel/PDF enviado pela montadora, extrai peças/serviços/kits
   * com o motor heurístico (src/lib/catalogoImport) e grava direto no catálogo
   * da empresa — criando o que for novo e atualizando o que já existir pelo nome.
   */
  async importarArquivo(file: File, empresaId: string): Promise<ResultadoImportacao> {
    const ext = extensao(file.name)

    let resultado
    if (ext === 'xlsx' || ext === 'xls') {
      const { parseExcel } = await import('@/lib/catalogoImport/excelParser')
      const sheets = await parseExcel(file)
      resultado = extrairDePlanilhas(sheets, file.name)
    } else if (ext === 'pdf') {
      const { parsePdf } = await import('@/lib/catalogoImport/pdfParser')
      const linhas = await parsePdf(file)
      resultado = extrairDeTexto(linhas, file.name)
    } else {
      throw new Error('Formato não suportado. Envie um arquivo .xlsx, .xls ou .pdf.')
    }

    if (resultado.kits.length === 0) {
      throw new Error(
        'Não consegui reconhecer uma tabela de itens neste arquivo. Verifique se ele tem colunas de nome e preço (Excel) ou linhas no formato "descrição ... preço" (PDF), ou cadastre manualmente.',
      )
    }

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
    return { peca_id: atualizado.id, nome: atualizado.nome, preco: atualizado.preco, quantidade: item.quantidade }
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
  return { servico_id: criado.id, nome: criado.nome, preco: criado.preco, quantidade: item.quantidade }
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
      ([...itensServicos, ...itensPecas].reduce(
        (soma, it) => soma + it.preco * it.quantidade,
        0,
      ) +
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
