/**
 * Regras de arquitetura dos hooks do PocketBase (pocketbase/hooks), lidas do código-fonte.
 * Cada regra nasceu de um defeito real:
 *  - globais: a rota do WhatsApp usava `$secrets`, que não existe — falhava sempre;
 *  - escopo: a rota de aprovação usava uma função declarada fora do handler — o PocketBase
 *    roda cada handler isolado, e a rota respondia 400;
 *  - rotas abertas: rota nova sem login precisa estar na lista abaixo, com o motivo.
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const PASTA = 'pocketbase/hooks'
const arquivo = (nome: string) =>
  ts.createSourceFile(nome, readFileSync(nome, 'utf8'), ts.ScriptTarget.Latest, true)

const hooks = readdirSync(PASTA)
  .filter((f) => f.endsWith('.pb.js'))
  .map((f) => path.join(PASTA, f))
const libs = readdirSync(path.join(PASTA, 'lib')).map((f) => path.join(PASTA, 'lib', f))

/** Globais que o PocketBase (JSVM) oferece aos hooks. */
const GLOBAIS = ['$app', '$apis', '$os', '$security', '$http', '$mails', '$filesystem', '$template', '$dbx', '$tokens', '$filepath']

/** Funções que registram hooks: as únicas chamadas permitidas no nível de cima do arquivo. */
const REGISTRO = /^(routerAdd|routerUse|cronAdd|migrate|on[A-Z]\w*)$/

/** Rotas sem login de propósito: método + caminho -> motivo. */
const ROTAS_PUBLICAS: Record<string, string> = {
  'GET /backend/v1/aprovacao/{id}': 'cliente abre o orçamento pelo link (token + senha do link)',
  'POST /backend/v1/aprovacao/{id}': 'cliente decide pelo link (token + senha do link)',
  'GET /backend/v1/assinatura-publica/{token}': 'cliente abre o documento (token + senha do link)',
  'POST /backend/v1/assinatura-publica/{token}/assinar': 'cliente assina (token + senha do link)',
  'POST /backend/v1/assinatura-publica/{token}/recusar': 'cliente recusa (token + senha do link)',
  'GET /backend/v1/whatsapp/webhook': 'verificação do webhook pela Meta (token de verificação)',
  'POST /backend/v1/whatsapp/webhook': 'eventos da Meta',
  'POST /backend/v1/integracao/receber': 'Dealernet envia eventos (chave de API no cabeçalho X-API-Key)',
  'GET /backend/v1/orcamento/{id}/pdf': 'link de uso único (5 min) gerado com login em .../pdf-link',
  'GET /backend/v1/dealernet/os-pdf':
    'PDF da O.S. do Dealernet: link de uso único (5 min) gerado com login (impressao, link: true)',
}

function rotas() {
  const lista: { chave: string; login: boolean; arquivo: string }[] = []
  for (const f of hooks) {
    const visitar = (n: ts.Node) => {
      if (ts.isCallExpression(n) && n.expression.getText() === 'routerAdd') {
        const [metodo, caminho, , ...middlewares] = n.arguments
        lista.push({
          chave: `${metodo.getText().replace(/'/g, '')} ${caminho.getText().replace(/'/g, '')}`,
          login: middlewares.some((m) => /requireAuth|requireSuperuserAuth/.test(m.getText())),
          arquivo: f,
        })
      }
      ts.forEachChild(n, visitar)
    }
    visitar(arquivo(f))
  }
  return lista
}

describe('hooks do PocketBase', () => {
  it.each([...hooks, ...libs])('%s usa só globais que existem no PocketBase', (f) => {
    const usados = [...new Set(readFileSync(f, 'utf8').match(/\$[a-zA-Z]+\b/g) ?? [])]
    expect(usados.filter((g) => !GLOBAIS.includes(g))).toEqual([])
  })

  it.each(hooks)('%s não declara nada fora dos handlers (o PocketBase isola cada um)', (f) => {
    const fora = arquivo(f).statements.filter((s) => {
      if (!ts.isExpressionStatement(s) || !ts.isCallExpression(s.expression)) return true
      return !REGISTRO.test(s.expression.expression.getText())
    })
    expect(fora.map((s) => s.getText().split('\n')[0])).toEqual([])
  })

  it.each(libs)('%s é biblioteca: exporta funções e não registra rotas', (f) => {
    const texto = readFileSync(f, 'utf8')
    expect(texto).toMatch(/module\.exports\s*=/)
    expect(texto).not.toMatch(/\brouterAdd\(|\bcronAdd\(|\bon[A-Z]\w*\(\s*\(/)
  })

  it('rota sem login só se estiver na lista de rotas públicas (com o motivo)', () => {
    const abertas = rotas()
      .filter((r) => !r.login && !ROTAS_PUBLICAS[r.chave])
      .map((r) => `${r.chave} (${r.arquivo})`)
    expect(abertas).toEqual([])
  })
})
