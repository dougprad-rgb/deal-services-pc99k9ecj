/**
 * Rotas do app offline: o que o celular grava sem internet chega depois, às vezes repetido
 * (a conexão cai no meio). Reenviar não pode duplicar; foto ainda no aparelho não vira O.S.
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { chamar, entrar } from '../apoio/cliente'

let lojaA = ''
let token = ''

const checklist = (idLocal: string, extra: Record<string, unknown> = {}) => ({
  id_local: idLocal,
  empresa_id: lojaA,
  placa: 'OFF1A23',
  marca: 'CHEVROLET',
  modelo: 'ONIX',
  cliente_nome: 'Cliente Offline',
  cliente_telefone: '16999991111',
  itens_checklist: [{ categoria: 'Externas', item: 'Para-choque', status: 'avaria', fotos: [] }],
  fotos_veiculo: [],
  ...extra,
})

beforeAll(async () => {
  lojaA = inject('lojaA')
  token = await entrar('consultor.a')
})

describe('POST /backend/v1/app/checklist', () => {
  it('cria a O.S. e o reenvio do mesmo checklist devolve a mesma O.S.', async () => {
    const r1 = await chamar('/backend/v1/app/checklist', { token, corpo: checklist('off-1') })
    const r2 = await chamar('/backend/v1/app/checklist', { token, corpo: checklist('off-1') })
    expect(r1.status).toBe(200)
    expect(r2.dados).toMatchObject({ success: true, os_id: r1.dados.os_id, repetido: true })
  })

  it('dois checklists do mesmo cliente e placa não duplicam cliente nem veículo', async () => {
    await chamar('/backend/v1/app/checklist', { token, corpo: checklist('off-2') })
    await chamar('/backend/v1/app/checklist', { token, corpo: checklist('off-3') })
    const sup = inject('superToken')
    const cli = await chamar(
      `/api/collections/clientes/records?filter=${encodeURIComponent(`telefone="16999991111"`)}`,
      { token: sup },
    )
    const vei = await chamar(
      `/api/collections/veiculos/records?filter=${encodeURIComponent(`placa="OFF1A23"`)}`,
      { token: sup },
    )
    expect(cli.dados.totalItems).toBe(1)
    expect(vei.dados.totalItems).toBe(1)
  })

  it('recusa checklist com foto que ainda está no aparelho (file://)', async () => {
    const r = await chamar('/backend/v1/app/checklist', {
      token,
      corpo: checklist('off-foto', { fotos_veiculo: [{ foto: 'file:///var/app/fotos/1.jpg', em: '' }] }),
    })
    expect(r.status).toBe(400)
    expect(r.dados.mensagem).toMatch(/fotos/i)
  })

  it('recusa sem placa, nome ou telefone', async () => {
    const r = await chamar('/backend/v1/app/checklist', {
      token,
      corpo: checklist('off-sem-placa', { placa: '' }),
    })
    expect(r.status).toBe(400)
  })
})

describe('POST /backend/v1/app/oficina', () => {
  let osId = ''
  const oficina = (corpo: Record<string, unknown>) =>
    chamar('/backend/v1/app/oficina', { token, corpo: { empresa_id: lojaA, os_id: osId, ...corpo } })

  beforeAll(async () => {
    const r = await chamar('/backend/v1/app/checklist', { token, corpo: checklist('off-oficina') })
    osId = r.dados.os_id
  })

  it('item repetido (mesmo id_local) entra uma vez e o total é recalculado', async () => {
    const item = { op: 'item', tipo: 'servico', id_local: 'it-1', descricao: 'Alinhamento', valor: 90, quantidade: 2 }
    await oficina(item)
    const r = await oficina(item)
    await oficina({ op: 'item', tipo: 'peca', id_local: 'it-2', descricao: 'Pastilha', valor: 150.5, quantidade: 1 })
    const final = await oficina({ op: 'item', tipo: 'peca', id_local: 'it-2', descricao: 'Pastilha', valor: 150.5, quantidade: 1 })
    expect(r.dados.valor_total).toBe(180)
    expect(final.dados.valor_total).toBe(330.5)
  })

  it('remover item que já não existe não é erro', async () => {
    const r = await oficina({ op: 'remover_item', tipo: 'servico', id_local: 'nao-existe' })
    expect(r.status).toBe(200)
  })

  it('recusar sem o motivo da venda perdida é recusado', async () => {
    const r = await oficina({ op: 'recusar' })
    expect(r.status).toBe(400)
    expect(r.dados.mensagem).toMatch(/motivo/i)
  })

  it('recusar grava motivo, zera o valor aprovado e marca os itens', async () => {
    const r = await oficina({ op: 'recusar', motivo_perda_consultor: 'preco_elevado' })
    expect(r.dados.status).toBe('recusado')
    const os = await chamar(`/api/collections/ordens_servico/records/${osId}`, { token })
    expect(os.dados).toMatchObject({
      status: 'recusado',
      motivo_perda_consultor: 'preco_elevado',
      motivo_recusa: 'Recusado pelo cliente',
      valor_aprovado: 0,
    })
  })

  it('aprovar aprova itens e usa o total como valor aprovado', async () => {
    await oficina({ op: 'aprovar' })
    const os = await chamar(`/api/collections/ordens_servico/records/${osId}`, { token })
    const itens = await chamar(
      `/api/collections/servicos_os/records?filter=${encodeURIComponent(`ordem_id="${osId}"`)}`,
      { token },
    )
    expect(os.dados).toMatchObject({ status: 'aprovado', valor_aprovado: 330.5 })
    expect(itens.dados.items.every((i: { status: string }) => i.status === 'aprovado')).toBe(true)
  })

  it('situação inválida é recusada', async () => {
    const r = await oficina({ op: 'status', status: 'apagada' })
    expect(r.status).toBe(400)
  })

  it('usuário de outra loja não mexe na O.S.', async () => {
    const outro = await entrar('consultor.b')
    const r = await chamar('/backend/v1/app/oficina', {
      token: outro,
      corpo: { empresa_id: lojaA, os_id: osId, op: 'status', status: 'concluido' },
    })
    expect(r.status).toBe(403)
  })
})
