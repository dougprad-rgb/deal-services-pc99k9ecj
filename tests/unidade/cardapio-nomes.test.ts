/**
 * Regras locais do cardápio por modelo (pocketbase/hooks/lib/cardapio_nomes.js), com casos
 * reais do cadastro de modelos do Dealernet (HML).
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// A lib é CommonJS do PocketBase (JSVM) e o projeto é ESM: avalia com um `module` próprio.
const carregar = (arquivo: string) => {
  const modulo = { exports: {} as Record<string, any> }
  new Function('module', 'exports', readFileSync(arquivo, 'utf8'))(modulo, modulo.exports)
  return modulo.exports
}
const n = carregar('pocketbase/hooks/lib/cardapio_nomes.js')

const versao = (descricao: string, familia = '', codigo = 1, marca = '') => ({
  codigo,
  descricao,
  familia,
  familia_codigo: familia ? 10 : 0,
  codigo_montadora: '',
  marca,
})

describe('nome do modelo', () => {
  it.each([
    [versao('TORO VOLCANO 1.3T FLEX', 'FIAT TORO (226)'), 'Fiat Toro'],
    [versao('SIENA 1.0 MPI', 'PALIO / SIENA (178)'), 'Fiat Palio'],
    [versao('EX01 DUCATO CARGO 2.2 DS', '00-295AGB7-555 - Cadastro Automatico'), 'Fiat Ducato'],
    [versao('I/FIAT DUCATO MB LUXO 16', '529 - Cadastro Automático'), 'Fiat Ducato'],
    [versao('NOVA STRADA FREEDOM CD 1.3', 'NOVA STRADA'), 'Fiat Strada'],
    [versao('Mobi Like 1.0 N3 GSE Flex', '00-341AGW0-556 - Cadastro Automatico'), 'Fiat Mobi'],
    [
      versao('DUCATO AMBULANCIA SA 2.3 DIESEL 4P', 'DUCATO AMBULANCIA SA 2.3 DIESEL 4P'),
      'Fiat Ducato',
    ],
    [versao('PULSE ABARTH TURBO 270 AT', 'PULSE ABARTH'), 'Fiat Pulse Abarth'],
    [versao('UNO WAY 1.0', 'UNO'), 'Fiat Uno'],
    [versao('GRAND SIENA 1.6', 'NOVO SIENA-197'), 'Fiat Siena'],
    [versao('500 CULT 1.4 FLEX', ''), 'Fiat 500'],
    [versao('147 C/ CL', 'FIAT 147'), 'Fiat 147'],
    [versao('FIORINO FURGÃO 1.0', ''), 'Fiat Fiorino'],
  ])('%o -> %s', (v, nome) => {
    expect(n.modeloComercial(v, 'FIAT')?.nome).toBe(nome)
  })

  it('cadastro de chassi e "A CLASSIFICAR" não viram modelo', () => {
    expect(n.modeloComercial(versao('Chassi: 9BD376AL4 - Motor: 4635'), 'FIAT')).toBeNull()
    expect(n.modeloComercial(versao('A CLASSIFICAR', 'A CLASSIFICAR'), 'FIAT')).toBeNull()
    expect(n.modeloComercial(versao('COR-CINZA', ''), 'FIAT')).toBeNull()
    expect(n.modeloComercial(versao('ALCOOL', ''), 'FIAT')).toBeNull()
  })

  it('marca de sigla fica em maiúsculas', () => {
    expect(n.modeloComercial(versao('SONG PRO DM-I GS', 'BYD SONG PRO'), 'BYD')?.nome).toBe(
      'BYD Song Pro',
    )
  })
})

describe('só modelos da marca da loja', () => {
  it.each([
    ['JEEP/AVENGER ALTIT HYB', ''],
    ['RAM/RAMPAGE RT FLEX', 'RAM'],
    ['NOVO RENEGADE SPORT AT6 1.8', '611 - Cadastro Automático'],
    ['COMMANDER OVERLAND T270', 'COMMANDER'],
    ['RAM 3500 LIMITED LONGHORN', '573 - Cadastro Automático'],
  ])('%s fica fora da FIAT', (descricao, familia) => {
    expect(n.daMarca(versao(descricao, familia), 'FIAT')).toBe(false)
  })

  it('importado da própria marca (I/FIAT) e marca diferente no Dealernet', () => {
    expect(n.daMarca(versao('I/FIAT TITANO RANCH'), 'FIAT')).toBe(true)
    expect(n.daMarca(versao('TORO', '', 1, 'JEEP'), 'FIAT')).toBe(false)
  })
})

describe('agrupar', () => {
  it('junta pelo nome, só da marca, com o cadastro mais recente primeiro', () => {
    const grupos = n.agrupar(
      [
        versao('ARGO DRIVE 1.0', 'FIAT ARGO', 9000),
        versao('TORO ENDURANCE', 'FIAT TORO (226)', 5000),
        versao('EX01 TORO VOLCANO', '00-2262SW2 - Cadastro Automatico', 9700),
        versao('JEEP/AVENGER ALTIT HYB', '', 9800),
        versao('Chassi: 9BD - Motor: 1', '', 9900),
      ],
      'FIAT',
    )
    expect(grupos.map((g: { nome: string }) => g.nome)).toEqual(['Fiat Toro', 'Fiat Argo'])
    expect(grupos[0].versoes.map((v: { codigo: number }) => v.codigo)).toEqual([9700, 5000])
    expect(grupos[0].mais_recente).toBe(9700)
  })
})

describe('fotos do Commons', () => {
  const foto = (titulo: string, extra = {}) => ({
    titulo,
    url: 'https://upload.wikimedia.org/x.jpg',
    largura: 1600,
    altura: 1000,
    licenca: 'CC BY-SA 4.0',
    autor: 'Autor',
    pagina: 'https://commons.wikimedia.org/wiki/File:x.jpg',
    ...extra,
  })

  it('prefere o carro inteiro por fora e descarta interior, motor, outra licença e retrato', () => {
    const lista = n.ordenarFotos(
      [
        foto('Fiat Toro interior.jpg'),
        foto('Fiat Toro engine.jpg'),
        foto('2022 Fiat Toro Volcano front.jpg'),
        foto('Fiat Toro rear.jpg'),
        foto('Fiat Toro vertical.jpg', { largura: 800, altura: 1200 }),
        foto('Fiat Toro sem licença.jpg', { licenca: 'Copyrighted' }),
        foto('Fiat Strada 2021.jpg'),
        foto('Fiat Toro Esercito Italiano.jpg'),
      ],
      'Fiat Toro',
      2026,
    )
    expect(lista.map((f: { titulo: string }) => f.titulo)).toEqual([
      '2022 Fiat Toro Volcano front.jpg',
      'Fiat Toro rear.jpg',
    ])
  })

  it('foto de ano recente vale mais que a antiga', () => {
    const lista = n.ordenarFotos(
      [foto('Fiat Scudo 2008 front.jpg'), foto('Fiat Scudo 2024 front.jpg')],
      'Fiat Scudo',
      2026,
    )
    expect(lista[0].titulo).toBe('Fiat Scudo 2024 front.jpg')
  })

  it('crédito do autor sem HTML', () => {
    expect(n.textoSimples('<a href="x">João &amp; Maria</a>')).toBe('João & Maria')
  })
})

describe('corte de 2 anos', () => {
  const hoje = '2026-11-10T12:00:00Z'
  it('sem histórico usa o código inicial da loja; sem nada, mostra tudo', () => {
    expect(n.corteRecente([], 8849, hoje, 2)).toBe(8849)
    expect(n.corteRecente(null, 0, hoje, 2)).toBe(0)
  })
  it('com varredura de 2 anos atrás ou mais, usa o maior código daquela época', () => {
    const marcos = [
      { data: '2024-10-01', codigo: 8800 },
      { data: '2024-11-09', codigo: 8849 },
      { data: '2025-06-01', codigo: 9300 },
    ]
    expect(n.corteRecente(marcos, 1, hoje, 2)).toBe(8849)
  })
  it('um marco por dia', () => {
    const m = n.novoMarco([{ data: '2026-11-10', codigo: 1 }], hoje, 10243)
    expect(m).toEqual([{ data: '2026-11-10', codigo: 10243 }])
  })
})
