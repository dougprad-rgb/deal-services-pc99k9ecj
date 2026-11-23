/**
 * lib/checklist_documento.js — o checklist de entrada vai junto da assinatura da O.S.: o cliente
 * (ou o condutor que deixou o veículo) assina a O.S. e as condições do veículo na chegada, com
 * as avarias. Montado no servidor a partir do checklist gravado (o que se assina é o gravado).
 *
 *  resumo(itens)          → { avarias, grupos } para a tela de assinatura do app
 *  juntar(html, itens)    → documento da O.S. com a seção do checklist (assinatura e PDF)
 *  hash(os)               → identifica o checklist assinado (alterado depois, pede nova)
 */

const esc = (t) =>
  String(t === undefined || t === null ? '' : t).replace(/[&<>"]/g, (c) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
  })

/** Rótulo da resposta do item (opção do Dealernet, ou OK/Avaria/Não verificado). */
function rotuloDaResposta(i) {
  const op = (i.opcoes || []).filter((o) => o.codigo === i.resposta)[0]
  if (op) return op.rotulo
  if (i.status === 'avaria') return 'Avaria'
  if (i.status === 'nao_verificado') return 'Não verificado'
  return 'OK'
}

function resumo(itens) {
  const lista = (itens || []).filter((i) => i && i.item)
  const avarias = lista
    .filter((i) => i.status === 'avaria')
    .map((i) => ({
      item: i.item,
      grupo: i.grupo || i.categoria || '',
      resposta: rotuloDaResposta(i),
      descricao: i.descricao || '',
      marcas: (i.marcacoes || []).map(
        (m) => m.regiao + ' (' + String(m.tipo || '').toLowerCase() + ')',
      ),
      fotos: (i.fotos || []).length,
    }))
  const grupos = []
  lista.forEach((i) => {
    const nome = i.grupo || i.categoria || 'Itens'
    let g = grupos.filter((x) => x.nome === nome)[0]
    if (!g) {
      g = { nome: nome, itens: [] }
      grupos.push(g)
    }
    g.itens.push({
      item: i.item,
      resposta: rotuloDaResposta(i),
      avaria: i.status === 'avaria',
      descricao: i.descricao || '',
    })
  })
  return { avarias: avarias, grupos: grupos }
}

/**
 * Seção do checklist de entrada para juntar ao documento da O.S. que o cliente assina: as
 * avarias encontradas na chegada e todos os itens verificados, com a resposta.
 */
function secao(itens) {
  const r = resumo(itens)
  const linhaAvaria = (a) =>
    '<tr><td><b>' +
    esc(a.item) +
    '</b><br><small>' +
    esc(a.grupo) +
    '</small></td><td>' +
    esc(a.resposta) +
    '</td><td>' +
    esc(
      [a.descricao]
        .concat(a.marcas)
        .filter((x) => x)
        .join('; '),
    ) +
    (a.fotos ? ' <small>(' + a.fotos + ' foto(s))</small>' : '') +
    '</td></tr>'
  const grupos = r.grupos
    .map(
      (g) =>
        '<tr><th colspan="2" style="text-align:left;background:#f1f5f9">' +
        esc(g.nome) +
        '</th></tr>' +
        g.itens
          .map(
            (i) =>
              '<tr' +
              (i.avaria ? ' style="color:#b45309;font-weight:bold"' : '') +
              '><td>' +
              esc(i.item) +
              (i.descricao ? ' <small>— ' + esc(i.descricao) + '</small>' : '') +
              '</td><td>' +
              esc(i.resposta) +
              '</td></tr>',
          )
          .join(''),
    )
    .join('')
  const tabela = 'width:100%;border-collapse:collapse;font-size:12px'
  const cel = ' style="border:1px solid #cbd5e1;padding:4px;vertical-align:top"'
  return (
    '<section data-checklist style="margin-top:20px;page-break-before:always">' +
    '<h2 style="font-size:16px">Checklist de inspeção do veículo — entrada</h2>' +
    '<h3 style="font-size:14px">Avarias registradas na entrada (' +
    r.avarias.length +
    ')</h3>' +
    (r.avarias.length
      ? (
          '<table style="' +
          tabela +
          '"><tr><th>Item</th><th>Situação</th><th>Observação</th></tr>' +
          r.avarias.map(linhaAvaria).join('') +
          '</table>'
        ).replace(/<(td|th)>/g, '<$1' + cel + '>')
      : '<p>Nenhuma avaria registrada.</p>') +
    '<h3 style="font-size:14px">Itens verificados</h3>' +
    ('<table style="' + tabela + '">' + grupos + '</table>').replace(
      /<(td|th)([ >])/g,
      (m, t, f) => '<' + t + (f === '>' ? cel + '>' : cel + ' '),
    ) +
    '<p>Declaro ter <b>deixado</b> o veículo na concessionária nas condições informadas neste checklist de inspeção.</p>' +
    '</section>'
  )
}

/** Junta a seção do checklist ao documento HTML (antes do fim do corpo). */
function juntar(documentoHtml, itens) {
  const s = secao(itens)
  const i = documentoHtml.lastIndexOf('</body>')
  return i >= 0 ? documentoHtml.slice(0, i) + s + documentoHtml.slice(i) : documentoHtml + s
}

/** Identifica o conteúdo do checklist: alterado depois de assinado, pede nova assinatura. */
function hash(os) {
  return $security.sha256(os.getString('itens_checklist') || '[]')
}

module.exports = {
  resumo: resumo,
  secao: secao,
  juntar: juntar,
  hash: hash,
  rotuloDaResposta: rotuloDaResposta,
}
