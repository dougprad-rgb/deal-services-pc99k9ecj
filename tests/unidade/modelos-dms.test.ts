/**
 * Classificação das colunas de modelo dos parâmetros da oficina do Dealernet
 * (pocketbase/hooks/lib/modelos_dms.js) pelo nome da coluna.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// A lib é CommonJS do PocketBase (JSVM) e o projeto é ESM: avalia com um `module` próprio.
const carregar = (arquivo: string) => {
  const modulo = { exports: {} as Record<string, any> }
  new Function('module', 'exports', readFileSync(arquivo, 'utf8'))(modulo, modulo.exports)
  return modulo.exports
}
const { classificar } = carregar('pocketbase/hooks/lib/modelos_dms.js')

describe('modelos do Dealernet', () => {
  it('reconhece cada tipo de documento pelo nome da coluna', () => {
    expect(
      classificar({
        ParametroEmpresaOfc_ModeloChecklist: 'FIAT01',
        ParametroEmpresaOfc_ModeloVistoria: 12,
        ParametroEmpresaOfc_ModeloOrcamento: '7',
        ParametroEmpresaOfc_ModeloRequisicao: ' 5 ',
        ParametroEmpresaOfc_ModeloOS: 39,
      }),
    ).toEqual({ os: '39', checklist: 'FIAT01', vistoria: '12', orcamento: '7', requisicao: '5' })
  })

  it('aceita o nome por extenso da ordem de serviço', () => {
    expect(classificar({ ParametroEmpresaOfc_ModeloOrdemServico: 4 }).os).toBe('4')
  })

  it('vazio, nulo ou "NULL" não conta; o que não vier fica em branco', () => {
    expect(
      classificar({
        ParametroEmpresaOfc_ModeloChecklist: null,
        ParametroEmpresaOfc_ModeloVistoria: '',
        ParametroEmpresaOfc_ModeloOS: 'NULL',
      }),
    ).toEqual({ os: '', checklist: '', vistoria: '', orcamento: '', requisicao: '' })
    expect(classificar(null).os).toBe('')
  })

  it('coluna que não é de documento é ignorada; o primeiro preenchido vale', () => {
    const m = classificar({
      ParametroEmpresaOfc_ModeloPadrao: 'x',
      ParametroEmpresaOfc_ModeloChecklist: 'A',
      ParametroEmpresaOfc_ModeloChecklistMoto: 'B',
    })
    expect(m.checklist).toBe('A')
    expect(m.os).toBe('')
  })
})
