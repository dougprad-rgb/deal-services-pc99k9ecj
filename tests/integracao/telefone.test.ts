/** Regra do celular para WhatsApp/SMS (pocketbase/hooks/lib/telefone.js), sem servidor. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// O arquivo é CommonJS do PocketBase (module.exports): carregado como o goja carrega.
const modulo = { exports: {} as Record<string, (v: string) => any> }
new Function('module', readFileSync('pocketbase/hooks/lib/telefone.js', 'utf8'))(modulo)
const { whatsapp, valido, formatar } = modulo.exports

describe('telefone para WhatsApp', () => {
  it.each([
    ['(16) 99101-2787', '5516991012787'],
    ['+55 16 99101-2787', '5516991012787'],
    ['(34) 9988-7766', '5534999887766'], // celular antigo: ganha o 9
    ['553499887766', '5534999887766'],
    ['(16) 3322-1100', '551633221100'], // fixo: fica como está
    ['', ''],
  ])('%s -> %s', (entrada, saida) => {
    expect(whatsapp(entrada)).toBe(saida)
  })

  it('celular válido só com 55 + DDD + 9 + 8 dígitos', () => {
    expect(valido('5516991012787')).toBe(true)
    expect(valido('551633221100')).toBe(false)
    expect(valido('5501991012787')).toBe(false)
  })

  it('formata para mostrar ao consultor', () => {
    expect(formatar('5516991012787')).toBe('(16) 99101-2787')
  })
})
