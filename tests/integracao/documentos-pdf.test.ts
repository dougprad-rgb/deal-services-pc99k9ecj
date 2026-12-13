/**
 * Documento da tela em PDF (sistema web, "Salvar em PDF"): só com login. Sem o gerador de PDF
 * no servidor, a resposta orienta a salvar pela janela de impressão.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { chamar, entrar } from '../apoio/cliente'

let token = ''
beforeAll(async () => {
  token = await entrar('consultor.a')
})

describe('POST /backend/v1/documentos/pdf', () => {
  it('sem login não gera nada', async () => {
    const r = await chamar('/backend/v1/documentos/pdf', {
      corpo: { html: '<p>x</p>', nome: 'OS' },
    })
    expect(r.status).toBe(401)
  })

  it('documento vazio é recusado', async () => {
    const r = await chamar('/backend/v1/documentos/pdf', {
      token,
      corpo: { html: ' ', nome: 'OS' },
    })
    expect(r.status).toBe(400)
  })

  it('sem o gerador de PDF no servidor: orienta "Imprimir" > "Salvar como PDF"', async () => {
    const r = await chamar('/backend/v1/documentos/pdf', {
      token,
      corpo: { html: '<html><body><h1>O.S. 1</h1></body></html>', nome: 'OS_1' },
    })
    // O ambiente de teste não sobe o serviço interno (visao).
    expect(r.status).toBe(503)
    expect(r.dados.mensagem).toMatch(/Salvar como PDF/)
  })
})
