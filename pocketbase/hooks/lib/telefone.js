/**
 * Celular no formato do WhatsApp: 55 + DDD + 9 dígitos. Cadastros antigos (no Dealernet é
 * comum) guardam o celular com 8 dígitos, sem o 9 da frente; a Meta não encontra esse número.
 * Fixo (começa com 2 a 5) fica como está.
 */
function whatsapp(fone) {
  let d = String(fone || '').replace(/\D/g, '')
  if (d.length >= 10 && d.indexOf('55') !== 0) d = '55' + d
  // 55 + DDD + 8 dígitos começando com 6 a 9: celular antigo, ganha o 9.
  if (d.length === 12 && /^55\d{2}[6-9]/.test(d)) d = d.slice(0, 4) + '9' + d.slice(4)
  return d
}

/** Celular brasileiro completo: 55 + DDD (11 a 99) + 9 + 8 dígitos. */
function valido(numero) {
  return /^55[1-9][1-9]9\d{8}$/.test(String(numero || ''))
}

/** 5516991012787 -> (16) 99101-2787 */
function formatar(numero) {
  const d = String(numero || '').replace(/^55/, '')
  if (d.length === 11) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7)
  if (d.length === 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6)
  return String(numero || '')
}

module.exports = { whatsapp, valido, formatar }
