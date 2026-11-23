/**
 * lib/modelos_dms.js — classifica as colunas de modelo dos parâmetros da oficina do Dealernet
 * (ParametroEmpresaOfc_Modelo...) pelo nome: O.S., checklist, vistoria, orçamento, requisição.
 * Lib pura. O Dealernet não documenta todos os nomes; os conhecidos são
 * ParametroEmpresaOfc_ModeloChecklist e ParametroEmpresaOfc_ModeloVistoria.
 *
 * classificar({ coluna: valor }) → { os, checklist, vistoria, orcamento, requisicao }
 * (o primeiro valor preenchido de cada tipo; '' quando não há).
 */
const REGRAS = [
  ['checklist', /checklist/],
  ['vistoria', /vistoria/],
  ['orcamento', /or[cç]/],
  ['requisicao', /requis/],
  ['os', /modelo_?(os|ordem)|ordemservico/],
]

function classificar(colunas) {
  const out = { os: '', checklist: '', vistoria: '', orcamento: '', requisicao: '' }
  Object.keys(colunas || {}).forEach((nome) => {
    const valor = String(
      colunas[nome] === null || colunas[nome] === undefined ? '' : colunas[nome],
    ).trim()
    if (!valor || valor === 'NULL') return
    const n = nome.toLowerCase().replace(/^parametroempresaofc_/, '')
    const regra = REGRAS.filter((r) => r[1].test(n))[0]
    if (regra && !out[regra[0]]) out[regra[0]] = valor
  })
  return out
}

module.exports = { classificar: classificar }
