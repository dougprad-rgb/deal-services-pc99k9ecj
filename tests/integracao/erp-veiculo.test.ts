/**
 * Recepção: veículo e proprietário consultados no ERP (FastService VEICULO e PESSOA com
 * Acao LST) e cadastro no ERP pelo clique (PESSOA e VEICULO com Acao INC).
 */
import { beforeAll, describe, expect, inject, it } from 'vitest'
import { dealernet, entrar, falso } from '../apoio/cliente'

let lojaA = ''
let consultor = ''
let tecnico = ''
const ops = async () => (await falso.chamadas()).map((c: { operacao: string; corpo: string }) => c)

beforeAll(async () => {
  lojaA = inject('lojaA')
  consultor = await entrar('consultor.a')
  tecnico = await entrar('tecnico.a')
})

describe('consulta no ERP', () => {
  it('pela placa: veículo, anos e proprietário, só com LST', async () => {
    await falso.reiniciar()
    const r = await dealernet(consultor, 'erp_veiculo', { empresa_id: lojaA, placa: 'TED-0E44' })
    expect(r.dados, JSON.stringify(r.dados)).toMatchObject({
      success: true,
      encontrado: true,
      veiculo: {
        codigo: 389264,
        chassi: 'LC0C76C47S0023214',
        marca: 'BYD',
        ano_codigo: 91,
        ano_modelo: 2025,
        cor: 'TIME GREY',
        km: 50000,
        cliente_codigo: 11618,
      },
      cliente: {
        codigo: 11618,
        nome: 'ARVAL BRASIL LTDA',
        documento: '04008900000136',
        telefone: '1130001000',
      },
    })
    const chamadas = await ops()
    const acoes = chamadas
      .filter((c: { operacao: string }) => ['VEICULO', 'PESSOA'].includes(c.operacao))
      .map((c: { corpo: string }) => /Acao>([A-Z]*)</.exec(c.corpo)?.[1])
    expect(acoes).toEqual(['LST', 'LST'])
  })

  it('pelo chassi também; placa desconhecida: não encontrado', async () => {
    const r = await dealernet(consultor, 'erp_veiculo', {
      empresa_id: lojaA,
      chassi: 'LC0C76C47S0023214',
    })
    expect(r.dados.veiculo.placa).toBe('TED0E44')
    const n = await dealernet(consultor, 'erp_veiculo', { empresa_id: lojaA, placa: 'XYZ9Z99' })
    expect(n.dados).toMatchObject({ success: true, encontrado: false })
  })
})

describe('cadastro no ERP', () => {
  const novo = {
    cliente: { nome: 'Maria Souza', documento: '529.982.247-25', telefone: '(16) 99101-2787' },
    veiculo: { placa: 'NEW1A23', modelo_codigo: 77, ano_modelo: 2025, cor: 'grey', km: 1200 },
  }

  it('o técnico não cadastra', async () => {
    const r = await dealernet(tecnico, 'erp_cadastrar_veiculo', { empresa_id: lojaA, ...novo })
    expect(r.status).toBe(403)
  })

  it('cliente novo e veículo: PESSOA INC e VEICULO INC com ano e cor do ERP', async () => {
    await falso.reiniciar()
    const r = await dealernet(consultor, 'erp_cadastrar_veiculo', { empresa_id: lojaA, ...novo })
    expect(r.dados, JSON.stringify(r.dados)).toMatchObject({
      success: true,
      cliente_novo: true,
      cliente: { nome: 'MARIA SOUZA', documento: '52998224725' },
      veiculo: { placa: 'NEW1A23', ano_codigo: 91, modelo_codigo: 77 },
    })
    const chamadas = await ops()
    const inc = chamadas.filter((c: { corpo: string }) => /Acao>INC</.test(c.corpo))
    expect(inc.map((c: { operacao: string }) => c.operacao)).toEqual(['PESSOA', 'VEICULO'])
    const veiculo = inc[1].corpo
    expect(veiculo).toMatch(/VeiculoAno_Codigo>91</)
    expect(veiculo).toMatch(/Veiculo_CorExterna>742</)
    expect(veiculo).toMatch(/Cliente_Documento>52998224725</)
    expect(inc[0].corpo).toMatch(/Pessoa_Telefone_DDD>16</)

    // Agora o ERP tem o veículo: a consulta acha e o novo cadastro é recusado.
    const de_novo = await dealernet(consultor, 'erp_cadastrar_veiculo', {
      empresa_id: lojaA,
      ...novo,
    })
    expect(de_novo.status).toBe(409)
  })

  it('cliente que já existe no ERP: só o veículo é incluído', async () => {
    await falso.reiniciar()
    const r = await dealernet(consultor, 'erp_cadastrar_veiculo', {
      empresa_id: lojaA,
      cliente: { nome: 'ARVAL', documento: '04.008.900/0001-36' },
      veiculo: { chassi: '9BWZZZ377VT004251', modelo_codigo: 55, ano_modelo: 2024 },
    })
    expect(r.dados).toMatchObject({
      success: true,
      cliente_novo: false,
      cliente: { codigo: 11618 },
    })
    const inc = (await ops()).filter((c: { corpo: string }) => /Acao>INC</.test(c.corpo))
    expect(inc.map((c: { operacao: string }) => c.operacao)).toEqual(['VEICULO'])
  })

  it('faltando dados: diz o que falta e não chama o ERP', async () => {
    await falso.reiniciar()
    const r = await dealernet(consultor, 'erp_cadastrar_veiculo', {
      empresa_id: lojaA,
      cliente: { nome: '', documento: '123' },
      veiculo: { placa: 'AB1' },
    })
    expect(r.status).toBe(400)
    expect(r.dados.mensagem).toMatch(/CPF ou CNPJ.*nome.*placa ou chassi.*modelo no ERP.*ano/)
    expect((await ops()).length).toBe(0)
  })
})

describe('cores do ERP', () => {
  it('pela descrição digitada e as que vêm na descrição do modelo', async () => {
    const r = await dealernet(consultor, 'erp_cores', {
      empresa_id: lojaA,
      termo: 'grey',
      modelo_descricao: 'BYD KING DM-i - BYD KING GS 18.3 kWh - Time Grey - Black',
    })
    expect(r.dados, JSON.stringify(r.dados)).toMatchObject({ success: true })
    expect(r.dados.cores.map((c: { descricao: string }) => c.descricao)).toEqual([
      'GREY',
      'TIME GREY',
    ])
    expect(r.dados.do_modelo).toEqual([
      expect.objectContaining({ codigo: 1483, descricao: 'TIME GREY' }),
    ])
  })
})

describe('cor recusada pelo ERP para o modelo', () => {
  it('mensagem sem o "inseridos com sucesso", corrigir = cor; sem a cor, cadastra', async () => {
    await falso.reiniciar()
    const dados = {
      empresa_id: lojaA,
      cliente: { nome: 'ARVAL', documento: '04008900000136' },
      veiculo: { placa: 'COR1A23', modelo_codigo: 55, ano_modelo: 2024, cor: 'GREY' },
    }
    const r = await dealernet(consultor, 'erp_cadastrar_veiculo', dados)
    expect(r.dados.success).toBe(false)
    expect(r.dados.corrigir).toBe('cor')
    expect(r.dados.mensagem).not.toMatch(/inseridos com sucesso/)
    expect(r.dados.mensagem).toMatch(/Cor Externa do Veículo não cadastrada para o Modelo/)

    const sem = await dealernet(consultor, 'erp_cadastrar_veiculo', { ...dados, sem_cor: true })
    expect(sem.dados, JSON.stringify(sem.dados)).toMatchObject({ success: true })
    const inc = (await ops()).filter(
      (c: { operacao: string; corpo: string }) =>
        c.operacao === 'VEICULO' && /Acao>INC</.test(c.corpo),
    )
    expect(inc[inc.length - 1].corpo).toMatch(/Veiculo_CorExterna>0</)
  })
})

describe('placa inválida', () => {
  it('não chega ao ERP', async () => {
    await falso.reiniciar()
    const r = await dealernet(consultor, 'erp_cadastrar_veiculo', {
      empresa_id: lojaA,
      cliente: { nome: 'ARVAL', documento: '04008900000136' },
      veiculo: { placa: 'FWD-FUW6', modelo_codigo: 77, ano_modelo: 2024 },
    })
    expect(r.status).toBe(400)
    expect(r.dados.mensagem).toMatch(/placa válida/)
    expect((await ops()).length).toBe(0)
  })
})

describe('situação no ERP: novo ou usado pelo ano', () => {
  const corpoDe = async (classe: string) =>
    (await ops()).filter(
      (c: { operacao: string; corpo: string }) =>
        c.operacao === 'VEICULO' && c.corpo.includes(`${classe}.VEICULO`),
    )

  it('ano anterior ao atual: cadastra e grava Veiculo_Status U no aws_oficina', async () => {
    await falso.reiniciar()
    const r = await dealernet(consultor, 'erp_cadastrar_veiculo', {
      empresa_id: lojaA,
      cliente: { nome: 'ARVAL', documento: '04008900000136' },
      veiculo: { placa: 'USA1D23', modelo_codigo: 77, ano_modelo: 2014, ano_fabricacao: 2014 },
    })
    expect(r.dados, JSON.stringify(r.dados)).toMatchObject({
      success: true,
      situacao: 'U',
      aviso: '',
    })
    const oficina = await corpoDe('WS_Oficina')
    expect(oficina).toHaveLength(1)
    expect(oficina[0].corpo).toMatch(/Veiculo_Status>U</)
    expect(oficina[0].corpo).toMatch(/Veiculo_Placa>USA1D23</)
    expect(oficina[0].corpo).toMatch(/VeiculoProprietario_PessoaCod>11618</)
  })

  it('ano atual (ou modelo do ano seguinte): fica novo, sem chamar o aws_oficina', async () => {
    await falso.reiniciar()
    const atual = new Date().getFullYear()
    const r = await dealernet(consultor, 'erp_cadastrar_veiculo', {
      empresa_id: lojaA,
      cliente: { nome: 'ARVAL', documento: '04008900000136' },
      veiculo: {
        placa: 'NOV1D23',
        modelo_codigo: 77,
        ano_modelo: atual + 1,
        ano_fabricacao: atual,
      },
    })
    expect(r.dados).toMatchObject({ success: true, situacao: 'N' })
    expect(await corpoDe('WS_Oficina')).toHaveLength(0)
  })

  it('corrige um veículo que já existe (ex.: cadastrado como novo)', async () => {
    await falso.reiniciar()
    const r = await dealernet(consultor, 'erp_veiculo_situacao', {
      empresa_id: lojaA,
      placa: 'TED0E44',
      situacao: 'U',
    })
    expect(r.dados, JSON.stringify(r.dados)).toMatchObject({
      success: true,
      situacao: 'U',
      veiculo: 389264,
    })
    const t = await dealernet(tecnico, 'erp_veiculo_situacao', {
      empresa_id: lojaA,
      placa: 'TED0E44',
    })
    expect(t.status).toBe(403)
  })
})
