/**
 * Limite de requisições por IP (estava desligado: o login aceitava tentativas sem limite e um
 * robô levava o PocketBase perto do limite de memória). Ajustado para lojas em que vários
 * funcionários saem pelo mesmo IP. Quem está logado tem limites bem maiores que o visitante.
 *
 * O IP é o do cliente: nginx -> Caddy -> PocketBase passam o X-Forwarded-For
 * (hooks/producao.pb.js). Ajustes finos: painel do PocketBase > Settings > Rate limits.
 */
const REGRAS = [
  // Login e cadastro de visitante: 10 tentativas por minuto.
  { label: '*:auth', audience: '@guest', duration: 60, maxRequests: 10 },
  { label: '*:create', audience: '@guest', duration: 60, maxRequests: 10 },
  // Links do cliente (aprovação e assinatura); a senha do link já bloqueia após 5 erros.
  { label: '/backend/v1/aprovacao/', audience: '@guest', duration: 60, maxRequests: 30 },
  { label: '/backend/v1/assinatura-publica/', audience: '@guest', duration: 60, maxRequests: 30 },
  // Visitante em geral.
  { label: '/api/', audience: '@guest', duration: 10, maxRequests: 100 },
  { label: '/backend/', audience: '@guest', duration: 10, maxRequests: 60 },
  // Equipe logada: generoso (vários aparelhos da loja sincronizando pelo mesmo IP).
  { label: '/api/', audience: '@auth', duration: 10, maxRequests: 1000 },
  { label: '/backend/', audience: '@auth', duration: 10, maxRequests: 500 },
]

migrate(
  (app) => {
    const s = app.settings()
    s.rateLimits.enabled = true
    s.rateLimits.rules = REGRAS
    app.save(s)
  },
  (app) => {
    const s = app.settings()
    s.rateLimits.enabled = false
    app.save(s)
  },
)
