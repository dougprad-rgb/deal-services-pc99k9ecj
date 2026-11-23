/**
 * Cadastro › Serviços e Peças com os dados do ERP (Dealernet pelo FastService): consulta só
 * de leitura e "trazer para o catálogo" (grava só no catálogo da loja e no De/Para).
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, dealernet, entrar, falso } from '../apoio/cliente'

let lojaA = ''
let gestor = ''
let consultor = ''
const GRAVACOES = [
  'ORCAMENTO',
  'ORDEMSERVICO',
  'VISTORIA',
  'OFICINAEMAIL',
  'OFICINASMS',
  'AGENDAMENTO',
]

beforeAll(async () => {
  lojaA = inject('lojaA')
  gestor = await entrar('admin.a')
  consultor = await entrar('consultor.a')
})

describe('consulta no ERP', () => {
  it('serviços: TMO com tempo, valor da hora e preço (tempo x hora)', async () => {
    const r = await dealernet(consultor, 'erp_servicos', { empresa_id: lojaA, termo: 'revisao' })
    expect(r.dados.success, JSON.stringify(r.dados)).toBe(true)
    expect(r.dados.itens[0]).toMatchObject({
      codigo: 501,
      referencia: 'REV10',
      tempo: 1.5,
      valor_hora: 200,
      valor: 300,
      catalogo: null,
    })
  })

  it('peças: estoque e preços do ERP', async () => {
    const r = await dealernet(consultor, 'erp_pecas', { empresa_id: lojaA, termo: 'filtro' })
    expect(r.dados.success, JSON.stringify(r.dados)).toBe(true)
    expect(r.dados.itens[0]).toMatchObject({
      codigo: 700,
      referencia: 'FO-100',
      estoque: 7,
      publico: 50,
      catalogo: null,
    })
  })
})

describe('trazer do ERP para o catálogo da loja', () => {
  it('só a gestão traz', async () => {
    const r = await dealernet(consultor, 'erp_trazer', {
      empresa_id: lojaA,
      tipo: 'peca',
      referencia: 'FO-100',
    })
    expect(r.status).toBe(403)
  })

  it('cria a peça e o serviço com o preço do ERP, liga no De/Para e não grava no Dealernet', async () => {
    await falso.reiniciar()
    const p = await dealernet(gestor, 'erp_trazer', {
      empresa_id: lojaA,
      tipo: 'peca',
      referencia: 'FO-100',
    })
    expect(p.dados, JSON.stringify(p.dados)).toMatchObject({ success: true, novo: true })
    expect(p.dados.registro).toMatchObject({ nome: 'FILTRO DE OLEO', preco: 50 })
    const s = await dealernet(gestor, 'erp_trazer', {
      empresa_id: lojaA,
      tipo: 'servico',
      referencia: 'REV10',
    })
    expect(s.dados.registro).toMatchObject({ nome: 'REVISAO 10 MIL', preco: 300 })

    // De novo: atualiza o mesmo registro (não duplica).
    const de_novo = await dealernet(gestor, 'erp_trazer', {
      empresa_id: lojaA,
      tipo: 'peca',
      referencia: 'FO-100',
    })
    expect(de_novo.dados).toMatchObject({ novo: false, registro: { id: p.dados.registro.id } })

    const peca = await chamar(`/api/collections/pecas_catalogo/records/${p.dados.registro.id}`, {
      token: inject('superToken'),
    })
    expect(peca.dados).toMatchObject({ codigo: 'FO-100', origem: 'erp', estoque: 7 })

    // A consulta mostra que já está no catálogo.
    const r = await dealernet(consultor, 'erp_pecas', { empresa_id: lojaA, termo: 'filtro' })
    expect(r.dados.itens[0].catalogo).toMatchObject({ id: p.dados.registro.id })

    const ops = (await falso.chamadas()).map((c: { operacao: string }) => c.operacao)
    expect(ops.filter((o: string) => GRAVACOES.includes(o))).toEqual([])
  })

  it('referência que o ERP não tem: 404', async () => {
    const r = await dealernet(gestor, 'erp_trazer', {
      empresa_id: lojaA,
      tipo: 'peca',
      referencia: 'NAO-EXISTE',
    })
    expect(r.status).toBe(404)
  })
})
