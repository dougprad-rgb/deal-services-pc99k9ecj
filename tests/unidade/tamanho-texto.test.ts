import { describe, expect, it } from 'vitest'
import { proximoTamanho, TAMANHOS, tamanhoValido } from '../../src/lib/tamanhoTexto'

describe('tamanho do texto', () => {
  it('padrão maior que o do navegador e três níveis crescentes', () => {
    expect(TAMANHOS.map((t) => t.px)).toEqual([17, 19, 21])
  })

  it('o botão passa pelos tamanhos e volta ao normal', () => {
    expect(proximoTamanho('normal')).toBe('grande')
    expect(proximoTamanho('grande')).toBe('maior')
    expect(proximoTamanho('maior')).toBe('normal')
  })

  it('valor guardado inválido vale normal', () => {
    expect(tamanhoValido(null)).toBe('normal')
    expect(tamanhoValido('enorme')).toBe('normal')
    expect(tamanhoValido('grande')).toBe('grande')
  })
})
