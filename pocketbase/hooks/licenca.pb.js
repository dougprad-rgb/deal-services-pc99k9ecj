/**
 * Licenciamento (ver lib/licenca.js e migration 0056). A coleção `licencas` é superuser-only,
 * então o front não a lê direto: este endpoint diz, para o usuário autenticado, quais das
 * empresas dele estão licenciadas. O login usa isso para liberar o acesso ou mostrar o
 * bloqueio "Fale com o comercial".
 *
 *  GET /backend/v1/licenca/empresas
 *      -> { success, telefone_comercial, empresas: [{ id, licenciada }], alguma_licenciada }
 */
routerAdd(
  'GET',
  '/backend/v1/licenca/empresas',
  (e) => {
    const acesso = require(`${__hooks}/lib/acesso.js`)
    const licenca = require(`${__hooks}/lib/licenca.js`)
    const ids = acesso.empresasDoUsuario(e.auth) || []
    const empresas = ids.map((id) => ({ id: id, licenciada: licenca.empresaLicenciada(id) }))
    return e.json(200, {
      success: true,
      telefone_comercial: licenca.TELEFONE_COMERCIAL,
      empresas: empresas,
      alguma_licenciada: empresas.some((x) => x.licenciada),
    })
  },
  $apis.requireAuth(),
)
