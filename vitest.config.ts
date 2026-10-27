import { defineConfig } from 'vitest/config'

/**
 *   npm run test:integracao   PocketBase real em container + Dealernet simulado (Docker)
 *   npm run test:arquitetura  regras de arquitetura dos hooks (sem Docker)
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'integracao',
          include: ['tests/integracao/**/*.test.ts'],
          globalSetup: ['tests/apoio/ambiente.ts'],
          testTimeout: 30_000,
          hookTimeout: 300_000,
          // Um PocketBase só para todos os arquivos: rodar em sequência evita disputa nos dados.
          fileParallelism: false,
        },
      },
      {
        test: {
          name: 'arquitetura',
          include: ['tests/arquitetura/**/*.test.ts'],
        },
      },
    ],
  },
})
