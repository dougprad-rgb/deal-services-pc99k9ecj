import { defineConfig } from 'vitest/config'

/**
 * Testes de integração: PocketBase real em container + Dealernet simulado.
 *   npm run test:integracao   (precisa do Docker rodando)
 */
export default defineConfig({
  test: {
    include: ['tests/integracao/**/*.test.ts'],
    globalSetup: ['tests/apoio/ambiente.ts'],
    testTimeout: 30_000,
    hookTimeout: 300_000,
    // Um PocketBase só para todos os arquivos: rodar em sequência evita disputa nos dados.
    fileParallelism: false,
  },
})
