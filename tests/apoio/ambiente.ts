/**
 * Ambiente efêmero dos testes de integração (globalSetup do Vitest):
 *  - PocketBase real, construído do pocketbase/Dockerfile (mesma imagem de produção), com
 *    banco vazio: todas as migrações rodam do zero;
 *  - Dealernet simulado (tests/apoio/dealernet-falso.mjs) no lugar do Workflow;
 *  - duas lojas (A e B) e usuários com perfis diferentes.
 * Sem variáveis do WhatsApp: nada sai para a Meta.
 */
import path from 'node:path'
import { GenericContainer, TestContainers, Wait, type StartedTestContainer } from 'testcontainers'
import type { TestProject } from 'vitest/node'
import { iniciarDealernetFalso } from './dealernet-falso.mjs'

const SUPER = { email: 'super@teste.dev', senha: 'Super-teste-123' }
export const SENHA = 'Senha-teste-123'

let container: StartedTestContainer | undefined
let falso: { servidor: import('node:http').Server; porta: number } | undefined

async function api(base: string, caminho: string, token: string, corpo?: unknown) {
  const r = await fetch(base + caminho, {
    method: corpo ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: corpo ? JSON.stringify(corpo) : undefined,
  })
  const dados = await r.json()
  if (!r.ok) throw new Error(`${caminho}: HTTP ${r.status} ${JSON.stringify(dados)}`)
  return dados
}

export default async function setup(projeto: TestProject) {
  falso = await iniciarDealernetFalso()
  await TestContainers.exposeHostPorts(falso.porta)

  const imagem = await GenericContainer.fromDockerfile(path.resolve('pocketbase')).build(
    'dealsys-pocketbase-teste',
    { deleteOnExit: false },
  )
  // Teste de carga: mesmo limite de memória de produção (deploy/banco: mem_limit 512m).
  const memoriaGb = Number(process.env.PB_MEMORIA_GB || 0)
  const cpus = Number(process.env.PB_CPUS || 0)
  const limitada = memoriaGb
    ? imagem.withResourcesQuota({ memory: memoriaGb, ...(cpus ? { cpu: cpus } : {}) })
    : imagem
  container = await limitada
    .withEnvironment(process.env.PB_GOMEMLIMIT ? { GOMEMLIMIT: process.env.PB_GOMEMLIMIT } : {})
    .withExposedPorts(8090)
    .withWaitStrategy(Wait.forHttp('/api/health', 8090).forStatusCode(200))
    .withStartupTimeout(120_000)
    .start()
  const base = `http://${container.getHost()}:${container.getMappedPort(8090)}`

  const r = await container.exec([
    'pocketbase', 'superuser', 'upsert', SUPER.email, SUPER.senha, '--dir', '/pb/pb_data',
  ])
  if (r.exitCode !== 0) throw new Error('superuser: ' + r.output)
  const { token: superToken } = await api(base, '/api/collections/_superusers/auth-with-password', '', {
    identity: SUPER.email,
    password: SUPER.senha,
  })

  // Limite de requisições (migração 0038) desligado nos testes funcionais: tudo sai do mesmo
  // IP, muito mais rápido que uma loja. tests/integracao/limitador.test.ts liga e confere.
  await fetch(base + '/api/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: superToken },
    body: JSON.stringify({ rateLimits: { enabled: false } }),
  })

  const criar = (colecao: string, dados: Record<string, unknown>) =>
    api(base, `/api/collections/${colecao}/records`, superToken, dados)

  const lojaA = await criar('empresas', { nome: 'Loja A', slug: 'loja-a', codigo_dms: '3', marca: 'CHEVROLET' })
  const lojaB = await criar('empresas', { nome: 'Loja B', slug: 'loja-b', codigo_dms: '4', marca: 'FIAT' })
  await criar('integracoes_config', {
    empresa_id: lojaA.id,
    provedor: 'dealernet_workflow',
    direcao: 'bidirecional',
    ativo: true,
    url_base_api: `http://host.testcontainers.internal:${falso.porta}/aws_oficina.aspx`,
    usuario_api: 'teste',
    senha_api: 'teste',
    tipo_os_padrao: 2,
  })

  const usuario = (email: string, perfis: Record<string, string>) => {
    const ids = Object.keys(perfis)
    return criar('users', {
      email,
      password: SENHA,
      passwordConfirm: SENHA,
      verified: true,
      name: email.split('@')[0],
      perfis,
      empresas: ids,
      empresa_id: ids[0],
      empresas_gestao: ids.filter((i) => ['administrador', 'gerente'].includes(perfis[i])),
      empresas_admin: ids.filter((i) => perfis[i] === 'administrador'),
    })
  }
  await usuario('admin.a@teste.dev', { [lojaA.id]: 'administrador' })
  await usuario('consultor.a@teste.dev', { [lojaA.id]: 'consultor' })
  await usuario('tecnico.a@teste.dev', { [lojaA.id]: 'tecnico' })
  await usuario('consultor.b@teste.dev', { [lojaB.id]: 'consultor' })

  projeto.provide('pbUrl', base)
  projeto.provide('falsoUrl', `http://localhost:${falso.porta}`)
  projeto.provide('lojaA', lojaA.id)
  projeto.provide('lojaB', lojaB.id)
  projeto.provide('superToken', superToken)
  projeto.provide('containerId', container.getId())

  return async () => {
    await container?.stop()
    falso?.servidor.close()
  }
}

declare module 'vitest' {
  export interface ProvidedContext {
    pbUrl: string
    falsoUrl: string
    lojaA: string
    lojaB: string
    superToken: string
    containerId: string
  }
}
