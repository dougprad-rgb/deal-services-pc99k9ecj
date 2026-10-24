/**
 * producao.pb.js — ajustes de quando o PocketBase roda atrás do proxy (docker-compose.producao.yml).
 *
 *  ATRAS_DE_PROXY=1  o IP do cliente vem do X-Forwarded-For posto pelo Caddy (sem isso, todas
 *                    as assinaturas registrariam o IP do proxy).
 *  FRONTEND_URL      endereço público, usado pelo PocketBase nos e-mails (Application URL).
 *
 * Em desenvolvimento nenhuma das duas está definida e nada muda.
 */
onBootstrap((e) => {
  e.next()
  const proxy = $os.getenv('ATRAS_DE_PROXY') === '1'
  const url = ($os.getenv('FRONTEND_URL') || '').replace(/\/+$/, '')
  if (!proxy && !url) return
  try {
    const s = $app.settings()
    let mudou = false
    if (proxy && s.trustedProxy.headers.indexOf('X-Forwarded-For') < 0) {
      s.trustedProxy.headers = ['X-Forwarded-For']
      s.trustedProxy.useLeftmostIP = false
      mudou = true
    }
    if (url && s.meta.appURL !== url) {
      s.meta.appURL = url
      mudou = true
    }
    if (mudou) $app.save(s)
  } catch (err) {
    console.log('[producao] não foi possível ajustar as configurações: ' + err)
  }
})
