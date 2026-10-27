/**
 * Regras de arquitetura do sistema web (equivalente ao ArchUnit): npm run test:arquitetura
 *
 * Camadas, de cima para baixo:
 *   pages  →  components  →  services  →  lib / types
 * Uma camada só usa as de baixo. "error" quebra o teste; "warn" é dívida medida.
 */
module.exports = {
  forbidden: [
    {
      name: 'sem-ciclos',
      comment: 'Dependência circular: um módulo depende, direta ou indiretamente, de si mesmo.',
      severity: 'error',
      from: { path: '^src' },
      to: { circular: true },
    },
    {
      name: 'tela-nao-importa-tela',
      comment:
        'Uma tela (pages) não usa outra tela: o que é comum vai para components ou services.',
      severity: 'error',
      from: { path: '^src/pages/([^/]+)' },
      to: { path: '^src/pages/', pathNot: '^src/pages/$1' },
    },
    {
      name: 'componente-nao-importa-tela',
      severity: 'error',
      from: { path: '^src/components' },
      to: { path: '^src/pages' },
    },
    {
      name: 'servico-sem-interface',
      comment:
        'services falam com o servidor; não conhecem telas, componentes nem contextos React.',
      severity: 'error',
      from: { path: '^src/services' },
      to: { path: '^src/(pages|components|contexts|hooks)' },
    },
    {
      name: 'lib-pura',
      comment: 'lib são regras e utilitários: não chamam serviços nem usam a interface.',
      severity: 'error',
      from: { path: '^src/lib', pathNot: '^src/lib/pocketbase' },
      to: { path: '^src/(pages|components|contexts|services|hooks)' },
    },
    {
      name: 'tipos-sem-codigo',
      severity: 'error',
      from: { path: '^src/types' },
      to: { path: '^src/(?!types)' },
    },
    {
      name: 'aplicacao-sem-testes',
      comment: 'O código do sistema nunca importa arquivos de teste.',
      severity: 'error',
      from: { path: '^src' },
      to: { path: '^tests' },
    },
    {
      name: 'tela-direto-no-banco',
      comment:
        'Tela chamando o PocketBase direto em vez de um service: dificulta testar e reaproveitar. Dívida medida (warn).',
      severity: 'warn',
      from: { path: '^src/pages' },
      to: { path: '^src/lib/pocketbase/client' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.app.json' },
    reporterOptions: { text: { highlightFocused: true } },
  },
}
