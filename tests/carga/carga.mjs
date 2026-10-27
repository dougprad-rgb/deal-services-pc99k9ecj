/**
 * Teste de carga do servidor (PocketBase + hooks) no ambiente efêmero, com os limites de
 * produção: 512 MB de memória e 2 CPUs (o servidor real é dividido com o DealSysHub).
 * Nunca rode contra produção.
 *
 *   npm run test:carga      (Docker rodando)
 *
 * Cenários (20 s cada): saúde, login, lista de O.S., checklist do app (gravação) e agenda do
 * Dealernet (simulado). Mostra req/s, latência p50/p99, erros e o pico de memória.
 */
import { execFileSync, spawn } from 'node:child_process'
import autocannon from 'autocannon'

process.env.PB_MEMORIA_GB = '0.5'
process.env.PB_CPUS = '2'

// O Node 22.6+ executa o TypeScript do ambiente direto (remove os tipos).
const { default: setup, SENHA } = await import('../apoio/ambiente.ts')
const valores = {}
const encerrar = await setup({ provide: (k, v) => (valores[k] = v) })
const base = valores.pbUrl
const DURACAO = Number(process.env.CARGA_SEGUNDOS || 20)
const CONEXOES = Number(process.env.CARGA_CONEXOES || 20)

const post = async (caminho, corpo, token) => {
  const r = await fetch(base + caminho, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
    body: JSON.stringify(corpo),
  })
  return r.json()
}
const { token } = await post('/api/collections/users/auth-with-password', {
  identity: 'consultor.a@teste.dev',
  password: SENHA,
})

// Volume parecido com uma loja em uso: 300 O.S. com checklist.
const itens = Array.from({ length: 20 }, (_, i) => ({ categoria: 'Externas', item: `Item ${i}`, status: 'ok', fotos: [] }))
for (let i = 0; i < 300; i++) {
  await post('/backend/v1/app/checklist', {
    id_local: `carga-semente-${i}`,
    empresa_id: valores.lojaA,
    placa: `CRG${String(i).padStart(4, '0')}`,
    cliente_nome: `Cliente ${i}`,
    cliente_telefone: `1699${String(i).padStart(7, '0')}`,
    itens_checklist: itens,
  }, token)
}

// Memória real do processo do PocketBase (RSS), lida dentro do container a cada segundo em
// outro processo: o docker stats soma o cache de disco do SQLite, que o sistema libera
// sozinho, e nada aqui pode travar o gerador de carga nem o Dealernet simulado.
let picoMemoria = 0
const stats = spawn('docker', [
  'exec',
  valores.containerId,
  'sh',
  '-c',
  'while true; do grep VmRSS /proc/1/status; sleep 1; done',
])
stats.stdout.on('data', (b) => {
  const m = /VmRSS:\s+(\d+) kB/.exec(b.toString())
  if (m) picoMemoria = Math.max(picoMemoria, Number(m[1]) / 1024)
})

let seq = 0
const CENARIOS = [
  { nome: 'Saúde (/api/health)', opcoes: { url: `${base}/api/health` } },
  {
    nome: 'Login',
    opcoes: {
      url: `${base}/api/collections/users/auth-with-password`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identity: 'consultor.a@teste.dev', password: SENHA }),
    },
  },
  {
    nome: 'Lista de O.S. (50, mais recentes)',
    opcoes: {
      url: `${base}/api/collections/ordens_servico/records?perPage=50&sort=-created&expand=cliente_id,veiculo_id`,
      headers: { Authorization: token },
    },
  },
  {
    nome: 'Checklist do app (gravação)',
    opcoes: {
      url: `${base}/backend/v1/app/checklist`,
      requests: [
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: token },
          setupRequest: (req) => ({
            ...req,
            body: JSON.stringify({
              id_local: `carga-${process.pid}-${seq++}`,
              empresa_id: valores.lojaA,
              placa: 'CRG9999',
              cliente_nome: 'Cliente Carga',
              cliente_telefone: '16999999999',
              itens_checklist: itens,
            }),
          }),
        },
      ],
    },
  },
  {
    nome: 'Agenda do Dealernet (simulado)',
    opcoes: {
      url: `${base}/backend/v1/dealernet/atendimento`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: token },
      body: JSON.stringify({ acao: 'agendamentos', empresa_id: valores.lojaA, data: '2026-10-28' }),
    },
  },
]

const linhas = []
for (const c of CENARIOS) {
  picoMemoria = 0
  const r = await autocannon({ ...c.opcoes, connections: CONEXOES, duration: DURACAO })
  linhas.push({
    cenario: c.nome,
    'req/s': Math.round(r.requests.average),
    'p50 ms': r.latency.p50,
    'p99 ms': r.latency.p99,
    erros: r.errors + r.timeouts + (r.non2xx || 0),
    total: r.requests.total,
    'RSS MB': Math.round(picoMemoria),
    códigos: Object.entries(r.statusCodeStats || {})
      .map(([c, v]) => `${c}:${v.count}`)
      .join(' '),
  })
}
stats.kill()
console.table(linhas)
const estado = JSON.parse(
  execFileSync('docker', ['inspect', valores.containerId, '--format', '{{json .State}}']).toString(),
)
console.log(
  `PocketBase ao final: ${estado.Status}, derrubado por falta de memória (OOM): ${estado.OOMKilled ? 'SIM' : 'não'}, reinícios: ${estado.RestartCount ?? 0}`,
)
await encerrar()
