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
  ['/os-dealernet', /o\.s\. do dealernet/i],
  ['/relatorio-vendas', /vendas|conversão/i],
  ['/catalogo', /catálogo|serviços/i],
  ['/clientes', /clientes/i],
  ['/empresas', /empresa|loja/i],
  ['/de-para', /tipos de o\.s\.|de\/para|códigos/i],
  ['/checklist-marca', /checklist/i],
  ['/integracao', /integra/i],
  ['/integracao/email', /e-mail \(smtp\)/i],
  ['/integracao/sms', /provedor de sms/i],
  ['/integracao/whatsapp', /api oficial do whatsapp/i],
]

async function entrar(page: Page, usuario: string) {
  // Sem a oferta do tutorial do primeiro acesso (tem teste próprio no fim do arquivo).
  await page.addInitScript(() => localStorage.setItem('dealsys:tutorial-oferta-desligada', '1'))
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
  // Sem CPF/CNPJ no cadastro: a senha são os 4 últimos dígitos do celular.
  await expect(page.getByText(/4 últimos dígitos do seu celular/)).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Troca de óleo')).toHaveCount(0)
  await page.getByLabel('Senha do link').fill('1111')
  await page.getByRole('button', { name: 'Abrir' }).click()
  await expect(page.getByText(/Senha incorreta\. Restam 4/)).toBeVisible()
  await page.getByLabel('Senha do link').fill('2222')
  await page.getByRole('button', { name: 'Abrir' }).click()
  await expect(page.getByText('Troca de óleo')).toBeVisible({ timeout: 15_000 })

  await page.getByRole('checkbox').last().click() // recusa o filtro
  await page.getByRole('button', { name: /confirmar|aprovar|enviar/i }).last().click()
  await expect(page.getByText(/parte do orçamento|parcial/i).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(/João/).first()).toBeVisible()
  await expect(page.getByText(/da Silva/)).toHaveCount(0) // só o primeiro nome

  const final = await (await request.get(`${pb}/api/collections/ordens_servico/records/${os.os_id}`, { headers: auth })).json()
  expect(final).toMatchObject({ status: 'parcialmente_aprovado', valor_aprovado: 120 })
})

test('cliente abre o link de assinatura com os 6 primeiros dígitos do CPF', async ({ page, request }) => {
  const pb = process.env.E2E_PB_URL!
  const login = await request.post(`${pb}/api/collections/users/auth-with-password`, {
    data: { identity: 'consultor.a@teste.dev', password: SENHA },
  })
  const pedido = await (
    await request.post(`${pb}/backend/v1/assinaturas`, {
      headers: { Authorization: (await login.json()).token },
      data: {
        empresa_id: process.env.E2E_LOJA_A,
        tipo: 'os',
        modo: 'remoto',
        referencia: `E2E-${test.info().project.name}-${Date.now()}`,
        documento_html: '<html><body><h1>Ordem de serviço 4242</h1></body></html>',
        itens: [],
        signatario: { nome: 'Carlos Pereira', documento: '987.654.321-00' },
      },
    })
  ).json()

  await page.goto(`/assinar/${pedido.token}`)
  await expect(page.getByText(/6 primeiros dígitos do seu CPF ou CNPJ/)).toBeVisible({ timeout: 15_000 })
  await page.getByLabel('Senha do link').fill('987654')
  await page.getByRole('button', { name: 'Abrir' }).click()
  await expect(page.frameLocator('iframe').getByText('Ordem de serviço 4242').or(page.getByText('Ordem de serviço 4242')).first()).toBeVisible({ timeout: 15_000 })
})

test('nenhuma tela transborda para os lados no celular', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular', 'só no celular')
  await entrar(page, 'admin.a')
  for (const [rota] of TELAS) {
    await page.goto(rota)
    await page.waitForTimeout(1500)
    const vazando = await page.evaluate(() => {
      const largura = document.documentElement.clientWidth
      return [...document.querySelectorAll('button, a, input, select')]
        .filter((el) => {
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.right > largura + 1
        })
        .map((el) => (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30))
    })
    expect(vazando, `controles fora da tela em ${rota}`).toEqual([])
  }
})

test('Agenda: tipo de O.S. escolhido pelo nome (lista do Dealernet), agrupado', async ({ page }, info) => {
  await entrar(page, 'admin.a')
  await page.goto('/agendamentos')
  await page.locator('#tipo-os').click()
  await expect(page.getByRole('option', { name: 'AC - ACESSORIOS CLIENTE' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Garantia', { exact: true })).toBeVisible()
  await expect(page.getByRole('option', { name: /DESATIVADO/ })).toHaveCount(0)
  await page.getByRole('option', { name: 'AC - ACESSORIOS CLIENTE' }).click()
  await expect(page.locator('#tipo-os')).toContainText('AC - ACESSORIOS CLIENTE')
  await page.screenshot({ path: `test-results/tour/${info.project.name}-agenda-tipo.png` })
  await page.goto('/')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `test-results/tour/${info.project.name}-painel.png` })
})

test('primeiro acesso oferece o tutorial uma vez; "Agora não" não pergunta de novo', async ({
  page,
}) => {
  await page.goto('/login')
  await page.locator('#email').fill('consultor.a@teste.dev')
  await page.locator('#password').fill(SENHA)
  await page.getByRole('button', { name: /entrar no sistema/i }).click()
  const oferta = page.getByRole('dialog', { name: /primeiro acesso/i })
  await expect(oferta).toBeVisible({ timeout: 20_000 })
  await expect(oferta).toContainText('Consultor')
  await oferta.getByRole('button', { name: 'Agora não' }).click()
  await expect(oferta).toBeHidden()
  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Menu principal' })).toBeVisible()
  await expect(oferta).toBeHidden()
})

test('"Começar o tutorial" na oferta abre o tutorial guiado do perfil', async ({ page }) => {
  await page.goto('/login')
  await page.locator('#email').fill('tecnico.a@teste.dev')
  await page.locator('#password').fill(SENHA)
  await page.getByRole('button', { name: /entrar no sistema/i }).click()
  await page.getByRole('button', { name: 'Começar o tutorial' }).click({ timeout: 20_000 })
  const guia = page.getByRole('dialog', { name: /bem-vindo/i })
  await expect(guia).toContainText('Técnico')
  await expect(guia).toContainText(/passo 1 de \d+/i)
  // O técnico não recebe passo de Agendamentos (não abre essa tela).
  await expect(guia).not.toContainText('Agendamentos')
})
