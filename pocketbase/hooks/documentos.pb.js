/**
 * documentos.pb.js — documento da tela (O.S., orçamento, checklist) em PDF, para o sistema web
 * salvar no computador. O app gera o PDF no próprio aparelho (expo-print).
 *
 *  POST /backend/v1/documentos/pdf  { html, nome }  (login)  → { nome, pdf (base64) }
 *
 * A conversão é do serviço interno (visao, WeasyPrint), que não busca nada fora do documento.
 */
routerAdd(
  'POST',
  '/backend/v1/documentos/pdf',
  (e) => {
    const body = e.requestInfo().body || {}
    const html = String(body.html || '')
    if (!html.trim()) return e.json(400, { mensagem: 'Documento vazio.' })
    if (html.length > 5000000) return e.json(400, { mensagem: 'Documento grande demais.' })
    const nome =
      String(body.nome || 'documento')
        .replace(/[^\w.\- ]+/g, '')
        .trim()
        .slice(0, 80) || 'documento'
    const visao = ($os.getenv('VISAO_URL') || 'http://visao:8000').replace(/\/+$/, '')
    let r
    try {
      r = $http.send({
        url: visao + '/documentos/html-pdf',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html: html }),
        timeout: 60,
      })
    } catch (_) {
      return e.json(503, {
        mensagem:
          'O gerador de PDF está desligado neste servidor. Use "Imprimir" e escolha "Salvar como PDF".',
      })
    }
    if (r.statusCode !== 200 || !r.json || !r.json.pdf) {
      return e.json(502, { mensagem: 'Não foi possível gerar o PDF.' })
    }
    return e.json(200, { nome: nome.replace(/\.pdf$/i, '') + '.pdf', pdf: r.json.pdf })
  },
  $apis.requireAuth(),
)
