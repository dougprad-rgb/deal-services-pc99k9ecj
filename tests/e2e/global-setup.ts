/**
 * Playwright: o mesmo ambiente efêmero dos testes de integração (PocketBase em container e
 * Dealernet simulado) e o sistema web (Vite) apontando para ele, na porta 5199.
 */
import { createServer } from 'vite'
import setupAmbiente from '../apoio/ambiente'

export const PORTA_WEB = 5199

export default async function globalSetup() {
  const valores: Record<string, string> = {}
  const encerrarAmbiente = await setupAmbiente({
    provide: (chave: string, valor: string) => (valores[chave] = valor),
  } as never)

  process.env.VITE_POCKETBASE_URL = valores.pbUrl
  process.env.E2E_PB_URL = valores.pbUrl
  process.env.E2E_LOJA_A = valores.lojaA
  const web = await createServer({ server: { port: PORTA_WEB, strictPort: true }, logLevel: 'error' })
  await web.listen()

  return async () => {
    await web.close()
    await encerrarAmbiente()
  }
}
