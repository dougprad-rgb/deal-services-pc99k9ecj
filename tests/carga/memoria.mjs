import { execFileSync } from 'node:child_process'
import autocannon from 'autocannon'
process.env.PB_MEMORIA_GB = '0.5'; process.env.PB_CPUS = '2'
console.log('GOMEMLIMIT =', process.env.PB_GOMEMLIMIT || '(sem)')
const { default: setup, SENHA } = await import('../apoio/ambiente.ts')
const v = {}; const fim = await setup({ provide: (k, x) => (v[k] = x) })
const rss = (rotulo) => {
  const t = execFileSync('docker', ['exec', v.containerId, 'grep', 'VmRSS', '/proc/1/status']).toString()
  console.log(rotulo.padEnd(42), Math.round(Number(/(\d+)/.exec(t)[1]) / 1024), 'MB')
}
rss('repouso (banco vazio)')
await autocannon({ url: v.pbUrl + '/api/health', connections: 20, duration: 15 })
rss('logo após pico artificial (~29 mil req/s)')
await new Promise((r) => setTimeout(r, 15000))
rss('15 s depois do pico')
const { token } = await (await fetch(v.pbUrl + '/api/collections/users/auth-with-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identity: 'consultor.a@teste.dev', password: SENHA }) })).json()
for (const conexoes of [1, 5, 20]) {
  await autocannon({ url: v.pbUrl + '/backend/v1/dealernet/atendimento', method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: token }, body: JSON.stringify({ acao: 'agendamentos', empresa_id: v.lojaA, data: '2026-10-28' }), connections: conexoes, duration: 8 })
  rss(`agenda com ${conexoes} conexão(ões) simultânea(s)`)
}
await new Promise((r) => setTimeout(r, 15000))
rss('15 s depois, sem carga')
console.log('limite:', execFileSync('docker', ['inspect', v.containerId, '--format', '{{.HostConfig.Memory}}']).toString().trim(), 'bytes')
await fim()
