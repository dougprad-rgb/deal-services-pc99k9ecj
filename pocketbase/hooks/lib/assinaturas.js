/**
 * lib/assinaturas.js — apoio às rotas de assinatura digital (assinaturas.pb.js).
 */

/** Só dígitos; CPF (11) ou CNPJ (14) com dígitos verificadores corretos. */
function documentoValido(doc) {
  const d = String(doc || '').replace(/\D/g, '')
  if (/^(\d)\1+$/.test(d)) return false
  const digito = (base, pesos) => {
    let soma = 0
    for (let i = 0; i < pesos.length; i++) soma += parseInt(base[i], 10) * pesos[i]
    const r = soma % 11
    return r < 2 ? 0 : 11 - r
  }
  if (d.length === 11) {
    const p1 = [10, 9, 8, 7, 6, 5, 4, 3, 2]
    const p2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]
    return digito(d, p1) === +d[9] && digito(d, p2) === +d[10]
  }
  if (d.length === 14) {
    const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const p2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    return digito(d, p1) === +d[12] && digito(d, p2) === +d[13]
  }
  return false
}

const TEXTO_ACEITE = {
  orcamento:
    'Declaro que li o documento acima, que as informações de identificação são verdadeiras e ' +
    'que concordo com os itens que marquei como autorizados. Reconheço esta assinatura ' +
    'eletrônica como válida para todos os fins.',
  os:
    'Declaro que li a ordem de serviço acima, autorizo a execução dos serviços nela descritos ' +
    'e confirmo o estado do veículo na entrada, inclusive as avarias registradas. As ' +
    'informações de identificação são verdadeiras e reconheço esta assinatura eletrônica ' +
    'como válida para todos os fins.',
}

/** Texto do termo para o tipo de documento. */
function textoAceite(tipo) {
  return TEXTO_ACEITE[tipo] || TEXTO_ACEITE.orcamento
}

function pedidoDoToken(token) {
  let rec = null
  try {
    rec = $app.findFirstRecordByData('assinaturas', 'token', String(token || ''))
  } catch (_) {}
  if (!rec) return { rec: null, status: 'inexistente' }
  let status = rec.getString('status')
  const expira = rec.getDateTime('expira_em')
  if (status === 'pendente' && !expira.isZero() && Date.now() > expira.unix() * 1000) {
    status = 'expirado'
  }
  return { rec: rec, status: status }
}

module.exports = {
  documentoValido: documentoValido,
  textoAceite: textoAceite,
  pedidoDoToken: pedidoDoToken,
}
