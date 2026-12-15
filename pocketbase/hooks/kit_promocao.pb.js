/**
 * kit_promocao.pb.js — política de desconto do kit, a mesma do Dealernet.
 *
 *  - O desconto do kit fica entre 0 e 100% e não passa do desconto máximo da loja
 *    (empresas.desconto_maximo_percentual, igual à alçada configurada no ERP). Kit antigo acima
 *    do máximo pode ser salvo sem mudar o desconto (ex.: inativar).
 *  - A validade da promoção, se informada, precisa terminar depois de começar.
 *  - Só o administrador da loja muda o desconto máximo.
 *
 * Vale para o app e para o sistema web: a regra fica no servidor, não só na tela.
 * A regra está em lib/kitPromocao.js (handler do PocketBase não enxerga função do arquivo).
 */

onRecordCreateRequest((e) => {
  require(`${__hooks}/lib/kitPromocao.js`).validarKit(e.record)
  e.next()
}, 'kits_catalogo')

onRecordUpdateRequest((e) => {
  require(`${__hooks}/lib/kitPromocao.js`).validarKit(e.record, e.record.original())
  e.next()
}, 'kits_catalogo')

onRecordUpdateRequest((e) => {
  const antes = e.record.original().getFloat('desconto_maximo_percentual')
  const depois = e.record.getFloat('desconto_maximo_percentual')
  if (antes !== depois) {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    if (!acesso.pode(e.auth, e.record.id, 'usuarios'))
      throw new ForbiddenError('Só o administrador da loja muda o desconto máximo.')
    if (depois < 0 || depois > 100)
      throw new BadRequestError('O desconto máximo precisa ficar entre 0 e 100%.')
  }
  e.next()
}, 'empresas')
