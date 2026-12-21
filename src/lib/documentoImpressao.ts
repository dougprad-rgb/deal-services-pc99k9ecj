/**
 * Apoio às folhas impressas e assinadas (orçamento e ordem de serviço): escape de HTML,
 * datas e o estilo comum. A folha é HTML puro, sem script, porque é a mesma que vai
 * para o pedido de assinatura (guardada com o hash e exibida ao cliente).
 */

export const escapar = (t: string | number | null | undefined) =>
  String(t ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  )

/** "2026-10-21T16:42:00" -> "21/10/2026" (data vazia do Dealernet, 0001-01-01, vira ''). */
export const dataBr = (iso: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '')
  return m && m[1] !== '0001' ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

export const ESTILO_FOLHA = `
  body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:24px;font-size:12px}
  h1{font-size:18px;margin:0}.loja{font-size:13px;color:#444;margin-top:2px}
  h2{font-size:13px;margin:16px 0 6px;text-transform:uppercase;color:#333}
  .topo{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:12px}
  .dados{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px;margin-bottom:14px}
  .dados b{display:inline-block;min-width:90px}
  table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #ddd;padding:5px 4px;text-align:left;vertical-align:top}
  th{background:#f3f4f6;font-size:11px;text-transform:uppercase}.n{text-align:right;white-space:nowrap}.mono{font-family:monospace}
  tr.peca td:nth-child(3){padding-left:14px}tr.can td{color:#999;text-decoration:line-through}
  .totais{margin-top:12px;margin-left:auto;width:280px}.totais div{display:flex;justify-content:space-between;padding:2px 0}
  .totais .t{font-size:15px;font-weight:bold;border-top:2px solid #111;margin-top:4px;padding-top:6px}
  .obs{margin-top:16px;font-size:11px;color:#444}.ass{margin-top:48px;display:flex;gap:40px}
  .ass div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center;font-size:11px}
  .marca{margin-top:28px;text-align:center;font-size:10px;color:#888}
  @page{margin:14mm}
`

/** Abre a folha em outra janela e chama a impressão. Devolve false se o pop-up foi barrado. */
export function imprimirFolha(html: string): boolean {
  const comImpressao = html.replace(
    '</body>',
    '<script>window.onload=function(){window.print()}</script></body>',
  )
  const janela = window.open('', '_blank', 'width=900,height=700')
  if (!janela) return false
  janela.document.open()
  janela.document.write(comImpressao)
  janela.document.close()
  return true
}
