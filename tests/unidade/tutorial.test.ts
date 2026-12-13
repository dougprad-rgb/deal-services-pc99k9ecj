/** Tutorial guiado: o roteiro de cada perfil só tem as telas que o perfil abre. */
import { describe, expect, it } from 'vitest'
import { PERMISSAO_DA_ROTA, perfilPermite, type Perfil } from '../../src/lib/perfis'
import { TOPICOS, topicosDoPerfil, tutorialDoPerfil } from '../../src/lib/tutorial'

const PERFIS: Perfil[] = ['administrador', 'gerente', 'consultor', 'tecnico']

describe('tutorial por perfil', () => {
  it('técnico vê só a operação; administrador vê tudo', () => {
    expect(topicosDoPerfil('tecnico').map((t) => t.id)).toEqual([
      'painel',
      'recepcao',
      'oficina',
      'catalogo',
    ])
    expect(topicosDoPerfil('administrador')).toHaveLength(TOPICOS.length)
    expect(topicosDoPerfil('consultor').map((t) => t.id)).not.toContain('relatorio')
    expect(topicosDoPerfil('gerente').map((t) => t.id)).not.toContain('integracao')
    expect(tutorialDoPerfil(null)).toEqual([])
  })

  it.each(PERFIS)('%s: nenhum passo leva a uma tela que o perfil não abre', (perfil) => {
    for (const p of tutorialDoPerfil(perfil)) {
      const tela = p.menu ?? p.rota
      if (!tela) continue
      expect(PERMISSAO_DA_ROTA[tela], tela).toBeDefined()
      expect(perfilPermite(perfil, PERMISSAO_DA_ROTA[tela]), `${perfil} em ${tela}`).toBe(true)
    }
  })

  it('começa com as boas-vindas (com o perfil) e termina no menu do tutorial', () => {
    const passos = tutorialDoPerfil('gerente')
    expect(passos[0].texto).toContain('Gerente')
    expect(passos[passos.length - 1].menu).toBe('/tutorial')
    // Todo passo de menu é seguido pela tela que ele abre.
    passos.slice(0, -1).forEach((p, i) => {
      if (p.menu) expect(passos[i + 1].rota, p.titulo).toBe(p.menu)
    })
  })
})
