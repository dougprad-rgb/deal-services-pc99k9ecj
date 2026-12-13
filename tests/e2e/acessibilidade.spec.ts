/**
 * Acessibilidade (WCAG 2.1 AA) de cada tela, com o axe-core: contraste, rótulos de campos e
 * botões, estrutura para leitor de tela. Gera tests/e2e/relatorio-acessibilidade.json com o
 * detalhe; o teste falha só nas violações críticas e sérias.
 */
import AxeBuilder from '@axe-core/playwright'
import { appendFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { SENHA } from '../apoio/ambiente'

// Telas abertas sem login (as demais entram como administrador antes).
const PUBLICAS = ['/login', '/redefinir-senha/link-de-teste']

const TELAS = [
  ...PUBLICAS,
  '/',
  '/agendamentos',
  '/recepcao',
  '/oficina',
  '/orcamentos',
  '/os-dealernet',
  '/relatorio-vendas',
  '/catalogo',
  '/clientes',
  '/empresas',
  '/de-para',
  '/checklist-marca',
  '/integracao',
  '/integracao/email',
  '/integracao/sms',
  '/integracao/whatsapp',
]


async function entrar(page: Page) {
  // Sem a oferta do tutorial do primeiro acesso (tem teste próprio na fumaça).
  await page.addInitScript(() => localStorage.setItem('dealsys:tutorial-oferta-desligada', '1'))
  await page.goto('/login')
  await page.locator('#email').fill('admin.a@teste.dev')
  await page.locator('#password').fill(SENHA)
  await page.getByRole('button', { name: /entrar no sistema/i }).click()
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 })
}


for (const tela of TELAS) {
  test(`acessibilidade ${tela}`, async ({ page }, info) => {
    if (!PUBLICAS.includes(tela)) await entrar(page)
    await page.goto(tela)
    await page.waitForLoadState('networkidle').catch(() => undefined)
    await page.waitForTimeout(1500)
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    // Uma linha JSON por violação (o Playwright reinicia o processo depois de uma falha).
    for (const v of r.violations) {
      const achado = {
        tela: `${tela} (${info.project.name})`,
        regra: v.id,
        impacto: v.impact ?? '',
        ajuda: v.help,
        elementos: v.nodes.length,
        exemplo: v.nodes[0]?.target.join(' ') ?? '',
      }
      appendFileSync(`tests/e2e/relatorio-acessibilidade-${info.project.name}.jsonl`, JSON.stringify(achado) + '\n')
    }
    const graves = r.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
    expect.soft(graves.map((v) => `${v.id} (${v.nodes.length})`), `violações graves em ${tela}`).toEqual([])
  })
}
