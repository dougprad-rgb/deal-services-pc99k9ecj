/**
 * Fumaça do sistema web: login e cada tela principal abrem sem erro de JavaScript, no
 * computador e no celular. Erro não tratado (pageerror) falha o teste.
 */
import { expect, test, type Page } from '@playwright/test'
import { SENHA } from '../apoio/ambiente'

const TELAS: [string, RegExp][] = [
  ['/', /painel|olá|agendados/i],
  ['/agendamentos', /agend/i],
  ['/recepcao', /recep|checklist/i],
  ['/oficina', /oficina|andamento/i],
  ['/orcamentos', /orçamento/i],
  ['/relatorio-vendas', /vendas|conversão/i],
  ['/catalogo', /catálogo|serviços/i],
  ['/clientes', /clientes/i],
  ['/empresas', /empresa|loja/i],
  ['/de-para', /tipos de o\.s\.|de\/para|códigos/i],
  ['/checklist-marca', /checklist/i],
  ['/integracao', /integra/i],
]

async function entrar(page: Page, usuario: string) {
  await page.goto('/login')
  await page.locator('#email').fill(`${usuario}@teste.dev`)
  await page.locator('#password').fill(SENHA)
  await page.getByRole('button', { name: /entrar no sistema/i }).click()
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 })
}

test.describe('administrador da loja A', () => {
  const errosJs: string[] = []

  test.beforeEach(async ({ page }) => {
    errosJs.length = 0
    page.on('pageerror', (e) => errosJs.push(e.message))
    await entrar(page, 'admin.a')
  })

  for (const [rota, texto] of TELAS) {
    test(`abre ${rota}`, async ({ page }) => {
      await page.goto(rota)
      await expect(page.getByText(texto).first()).toBeVisible({ timeout: 20_000 })
      await page.waitForTimeout(800)
      expect(errosJs, `erros de JavaScript em ${rota}`).toEqual([])
    })
  }
})

test('login com senha errada mostra erro e não entra', async ({ page }) => {
  await page.goto('/login')
  await page.locator('#email').fill('admin.a@teste.dev')
  await page.locator('#password').fill('senha-errada')
  await page.getByRole('button', { name: /entrar no sistema/i }).click()
  await expect(page).toHaveURL(/\/login/)
})

test('rota protegida sem login volta para o login', async ({ page }) => {
  await page.goto('/oficina')
  await expect(page).toHaveURL(/\/login/, { timeout: 15_000 })
})

test('link de aprovação com token errado não mostra o orçamento', async ({ page }) => {
  await page.goto('/o/abc123abc123abc?token=errado')
  await expect(page.getByText(/não encontrado|token|inválido/i).first()).toBeVisible({ timeout: 15_000 })
})

test('depois do login a sessão não fica se renovando sem parar', async ({ page }) => {
  let renovacoes = 0
  page.on('request', (r) => {
    if (r.url().includes('/auth-refresh')) renovacoes++
  })
  await entrar(page, 'admin.a')
  await page.waitForTimeout(5_000)
  expect(renovacoes, 'chamadas a auth-refresh em 5 s').toBeLessThanOrEqual(2)
})

test('administrador com loja nunca vê "sem acesso a nenhuma loja" (10 recargas)', async ({ page }) => {
  await entrar(page, 'admin.a')
  for (let i = 0; i < 10; i++) {
    await page.goto(i % 2 ? '/clientes' : '/checklist-marca')
    await page.waitForTimeout(1_500)
    await expect(page.getByText(/não tem acesso a nenhuma loja/i)).toHaveCount(0)
  }
})

test('cliente aprova parte do orçamento pelo link (sem login)', async ({ page, request }) => {
  const pb = process.env.E2E_PB_URL!
  const loja = process.env.E2E_LOJA_A!
  const login = await request.post(`${pb}/api/collections/users/auth-with-password`, {
    data: { identity: 'consultor.a@teste.dev', password: SENHA },
  })
  const auth = { Authorization: (await login.json()).token }
  const idLocal = `e2e-apr-${test.info().project.name}-${Date.now()}`
  const os = await (
    await request.post(`${pb}/backend/v1/app/checklist`, {
      headers: auth,
      data: { id_local: idLocal, empresa_id: loja, placa: 'E2E1A23', marca: 'FIAT', modelo: 'ARGO', cliente_nome: 'João da Silva', cliente_telefone: '16991112222' },
    })
  ).json()
  for (const [tipo, desc, valor] of [['servico', 'Troca de óleo', 120], ['peca', 'Filtro de ar', 80]] as const) {
    await request.post(`${pb}/backend/v1/app/oficina`, {
      headers: auth,
      data: { empresa_id: loja, os_id: os.os_id, op: 'item', tipo, id_local: `${idLocal}-${tipo}`, descricao: desc, valor, quantidade: 1 },
    })
  }
  const token = (await (await request.get(`${pb}/api/collections/ordens_servico/records/${os.os_id}`, { headers: auth })).json())
    .token_aprovacao

  await page.goto(`/o/${os.os_id}?token=${token}`)
  await expect(page.getByText('Troca de óleo')).toBeVisible({ timeout: 15_000 })

  await page.getByRole('checkbox').last().click() // recusa o filtro
  await page.getByRole('button', { name: /confirmar|aprovar|enviar/i }).last().click()
  await expect(page.getByText(/parte do orçamento|parcial/i).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(/João/).first()).toBeVisible()
  await expect(page.getByText(/da Silva/)).toHaveCount(0) // só o primeiro nome

  const final = await (await request.get(`${pb}/api/collections/ordens_servico/records/${os.os_id}`, { headers: auth })).json()
  expect(final).toMatchObject({ status: 'parcialmente_aprovado', valor_aprovado: 120 })
})
