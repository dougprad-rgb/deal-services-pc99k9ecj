/**
 * Licença por empresa (coleção `licencas`, controlada pelo fornecedor — ver migration 0056).
 *
 * O sistema é comercializado: cada empresa só opera com uma licença ativa. As leituras
 * continuam livres (o usuário vê suas empresas e dados), mas as operações são bloqueadas
 * quando a empresa está sem licença — ver exigirLicenca() usado nos endpoints operacionais.
 *
 * Contato comercial exibido no bloqueio: (16) 99101-2787.
 */

var TELEFONE_COMERCIAL = '(16) 99101-2787'

/** AAAA-MM-DD de hoje (comparação lexical com o campo date). */
function hoje() {
  return new Date().toISOString().slice(0, 10)
}

/**
 * A empresa tem licença ativa?
 * Licenciada = existe registro com status 'ativa' e (validade vazia OU validade >= hoje).
 * Em qualquer erro de consulta retorna false (fail-closed: sem licença comprovada, não opera).
 */
function empresaLicenciada(empresaId) {
  if (!empresaId) return false
  var lic = null
  try {
    lic = $app.findFirstRecordByFilter('licencas', "empresa_id = {:e} && status = 'ativa'", {
      e: String(empresaId),
    })
  } catch (_) {
    return false // sem registro ativo (ou falha de consulta) = não licenciada
  }
  if (!lic) return false
  var validade = (lic.getString('validade') || '').slice(0, 10)
  if (!validade) return true // sem validade = sem expiração
  return validade >= hoje()
}

/**
 * Guard para endpoints operacionais. Se a empresa não estiver licenciada, devolve uma
 * resposta HTTP 402 e o chamador deve retorná-la imediatamente; caso contrário devolve null.
 *
 *   const semLic = licenca.exigirLicenca(e, empresaId)
 *   if (semLic) return semLic
 */
function exigirLicenca(e, empresaId) {
  if (empresaLicenciada(empresaId)) return null
  return e.json(402, {
    success: false,
    licenca_inativa: true,
    telefone_comercial: TELEFONE_COMERCIAL,
    mensagem:
      'Sua empresa não está licenciada. Fale com o comercial: ' + TELEFONE_COMERCIAL + '.',
  })
}

module.exports = {
  TELEFONE_COMERCIAL: TELEFONE_COMERCIAL,
  empresaLicenciada: empresaLicenciada,
  exigirLicenca: exigirLicenca,
}
