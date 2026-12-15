/**
 * Política de desconto e validade do kit (usada por kit_promocao.pb.js).
 * A mesma regra do app (dealsys-mobile: src/lib/promocaoKit.ts).
 */
/**
 * `original`: o kit antes da alteração (update). Kit antigo acima do máximo atual da loja pode ser
 * salvo (ex.: inativar) sem mexer no desconto; mudar o desconto obedece ao máximo.
 */
function validarKit(r, original) {
  const perc = r.getFloat('desconto_percentual')
  if (perc < 0 || perc > 100)
    throw new BadRequestError('O desconto do kit precisa ficar entre 0 e 100%.')
  const mudouDesconto = !original || original.getFloat('desconto_percentual') !== perc
  let maximo = 0
  try {
    const loja = $app.findRecordById('empresas', r.getString('empresa_id'))
    maximo = loja.getFloat('desconto_maximo_percentual')
  } catch (_) {}
  if (mudouDesconto && maximo > 0 && perc > maximo)
    throw new BadRequestError(
      'O desconto do kit (' +
        perc +
        '%) passa do máximo da loja (' +
        maximo +
        '%), o mesmo do Dealernet. Acima disso o desconto precisa de aprovação no ERP.',
    )
  const inicio = r.getString('validade_inicio')
  const fim = r.getString('validade_fim')
  if (inicio && fim && fim < inicio)
    throw new BadRequestError('A validade da promoção termina antes de começar.')
}

module.exports = { validarKit: validarKit }
