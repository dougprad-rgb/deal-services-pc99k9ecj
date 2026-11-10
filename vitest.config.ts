import { defineConfig } from 'vitest/config'

/**
 *   npm run test:integracao   PocketBase real em container + Dealernet simulado (Docker)
 *   npm run test:arquitetura  regras de arquitetura dos hooks (sem Docker)
 *   tests/unidade             regras puras das telas (sem Docker)
 */
export default defineConfig({
  test: {
    // Também aqui: só dentro do projeto a opção não segurava os arquivos de integração em
    // sequência (testes que dividem o Dealernet simulado falhavam de vez em quando).
    fileParallelism: false,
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
      {
        test: {
          name: 'unidade',
          include: ['tests/unidade/**/*.test.ts'],
        },
      },
    ],
  },
})
