/**
 * PDF da O.S. no modelo de impressão do Dealernet (FastService SOLICITACAOIMPRESSAOOS): o
 * sistema web abre o PDF devolvido; o app recebe um link de uso único (o navegador do aparelho
 * não leva o login). Sem a loja configurada no Dealernet, vem a mensagem dele.
 */
import { beforeAll, beforeEach, describe, expect, inject, it } from 'vitest'
import { PB, chamar, entrar, falso } from '../apoio/cliente'

let token = ''
const PDF = '%PDF-1.4\nO.S. 105342 no modelo do Dealernet\n%%EOF'

const resposta = (corpo: string) =>
  '<?xml version="1.0" encoding="utf-8"?><SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/">' +
  '<SOAP-ENV:Body><WS_FastServiceApi.SOLICITACAOIMPRESSAOOSResponse xmlns="DealerNet">' +
  `<Sdt_fsimpressaoosoutlista><SDT_FSImpressaoOSOut>${corpo}</SDT_FSImpressaoOSOut></Sdt_fsimpressaoosoutlista>` +
  '</WS_FastServiceApi.SOLICITACAOIMPRESSAOOSResponse></SOAP-ENV:Body></SOAP-ENV:Envelope>'

const impressao = (dados: Record<string, unknown>) =>
  chamar('/backend/v1/dealernet/os', {
    token,
    corpo: {
      acao: 'impressao',
      empresa_id: inject('lojaA'),
      numero: 105342,
      tipo_os_sigla: 'V1',
      ...dados,
    },
  })

beforeAll(async () => {
  token = await entrar('consultor.a')
})
beforeEach(async () => {
  await falso.reiniciar()
})

describe('PDF da O.S. no modelo do Dealernet', () => {
  it('devolve o PDF do Dealernet (sistema web)', async () => {
    await falso.resposta(
      'SOLICITACAOIMPRESSAOOS',
      resposta(
        `<Status>Sucesso</Status><Mensagem></Mensagem><NomeArquivo>OS_105342.pdf</NomeArquivo>` +
          `<ConteudoBase64>${Buffer.from(PDF).toString('base64')}</ConteudoBase64>`,
      ),
    )
    const r = await impressao({})
    expect(r.dados).toMatchObject({ success: true, nome: 'OS_105342.pdf' })
    expect(Buffer.from(r.dados.pdf, 'base64').toString()).toBe(PDF)
    const chamada = (await falso.chamadas()).find((c) => c.operacao === 'SOLICITACAOIMPRESSAOOS')
    expect(chamada?.corpo).toMatch(/<deal:Os_numero>105342</)
    expect(chamada?.corpo).toMatch(/<deal:Tipoossigla>V1</)
  })

  it('app: link de uso único que abre o PDF uma vez, sem login', async () => {
    await falso.resposta(
      'SOLICITACAOIMPRESSAOOS',
      resposta(
        `<Status>Sucesso</Status><NomeArquivo>OS_105342.pdf</NomeArquivo>` +
          `<ConteudoBase64>${Buffer.from(PDF).toString('base64')}</ConteudoBase64>`,
      ),
    )
    const r = await impressao({ link: true })
    expect(r.dados.success).toBe(true)
    expect(r.dados.pdf).toBeUndefined()
    const primeira = await fetch(PB() + r.dados.url)
    expect(primeira.status).toBe(200)
    expect(primeira.headers.get('content-type')).toContain('application/pdf')
    expect(await primeira.text()).toBe(PDF)
    expect((await fetch(PB() + r.dados.url)).status).toBe(410)
  })

  it('loja não configurada no Dealernet: vem a mensagem dele', async () => {
    await falso.resposta(
      'SOLICITACAOIMPRESSAOOS',
      resposta(
        '<Status>Erro</Status><Mensagem>Empresa não está configurada para utilizar o modelo de OS 39</Mensagem>' +
          '<NomeArquivo /><ConteudoBase64 />',
      ),
    )
    const r = await impressao({})
    expect(r.dados).toMatchObject({
      success: false,
      mensagem: 'Empresa não está configurada para utilizar o modelo de OS 39',
    })
  })
})
