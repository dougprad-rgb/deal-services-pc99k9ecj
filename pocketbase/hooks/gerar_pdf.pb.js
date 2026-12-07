/**
 * Folha do orçamento para imprimir/salvar em PDF (só a equipe da loja).
 *
 *  POST /backend/v1/orcamento/{id}/pdf-link   (login) link de uso único, válido por 5 minutos
 *  GET  /backend/v1/orcamento/{id}/pdf?chave=  a folha; a chave só abre uma vez
 *
 * A folha abre numa janela nova (navegador ou app), que não leva o login: por isso o link
 * de uso único, em vez de deixar a rota aberta para quem tiver o id da O.S.
 */
routerAdd(
  'POST',
  '/backend/v1/orcamento/{id}/pdf-link',
  (e) => {
    let ordem
    try {
      ordem = $app.findRecordById('ordens_servico', e.request.pathValue('id'))
    } catch (_) {
      return e.json(404, { error: 'Ordem de serviço não encontrada' })
    }
    if (!require(`${__hooks}/lib/acesso.js`).temAcesso(e.auth, ordem.getString('empresa_id'))) {
      return e.json(403, { error: 'Você não tem acesso a esta empresa.' })
    }
    const chave = $security.randomString(40)
    $app.store().set('pdf:' + chave, JSON.stringify({ id: ordem.id, expira: Date.now() + 300000 }))
    return e.json(200, { url: '/backend/v1/orcamento/' + ordem.id + '/pdf?chave=' + chave })
  },
  $apis.requireAuth(),
)

routerAdd('GET', '/backend/v1/orcamento/{id}/pdf', (e) => {
  const ordemId = e.request.pathValue('id')
  if (!ordemId) {
    return e.json(400, { error: 'ID da ordem não informado' })
  }

  // Link de uso único gerado com login (POST .../pdf-link).
  const chave = String(e.requestInfo().query.chave || '')
  let link = null
  try {
    link = JSON.parse($app.store().get('pdf:' + chave) || 'null')
  } catch (_) {}
  if (chave) $app.store().remove('pdf:' + chave)
  if (!link || link.id !== ordemId || link.expira < Date.now()) {
    return e.json(403, {
      error: 'Link do orçamento vencido ou já usado. Peça o PDF de novo no sistema.',
    })
  }

  let ordem
  try {
    ordem = $app.findRecordById('ordens_servico', ordemId)
  } catch (_) {
    return e.json(404, { error: 'Ordem de serviço não encontrada' })
  }

  // Escapa tudo que vem do banco antes de entrar no HTML (evita XSS: a descrição do item é
  // texto livre gravável por qualquer perfil). Mesma regra de lib/checklist_documento.js.
  const esc = (t) =>
    String(t === undefined || t === null ? '' : t).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    )

  // Obter dados vinculados
  let clienteNome = 'Cliente'
  let clienteTelefone = '-'
  let clienteEmail = '-'
  try {
    const c = $app.findRecordById('clientes', ordem.getString('cliente_id'))
    clienteNome = esc(c.getString('nome'))
    clienteTelefone = esc(c.getString('telefone'))
    clienteEmail = esc(c.getString('email') || '-')
  } catch (_) {}

  let veiculoPlaca = '-'
  let veiculoModelo = '-'
  let veiculoAno = '-'
  let veiculoKm = '-'
  let veiculoCor = '-'
  try {
    const v = $app.findRecordById('veiculos', ordem.getString('veiculo_id'))
    veiculoPlaca = esc(v.getString('placa'))
    veiculoModelo = esc(v.getString('marca') + ' ' + v.getString('modelo'))
    veiculoAno = '' + (v.getInt('ano') || '-')
    veiculoCor = esc(v.getString('cor') || '-')
    // Milhar com ponto (o toLocaleString do JSVM não aceita 'pt-BR').
    veiculoKm = String(v.getInt('quilometragem') || 0).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' km'
  } catch (_) {}

  let empresaNome = 'Oficina Demo Motors'
  let empresaTelefone = '+55 (11) 99999-9999'
  try {
    const emp = $app.findRecordById('empresas', ordem.getString('empresa_id'))
    if (emp.getString('nome')) empresaNome = esc(emp.getString('nome'))
    if (emp.getString('telefone_whatsapp'))
      empresaTelefone = esc(emp.getString('telefone_whatsapp'))
  } catch (_) {}

  // Peças e Serviços
  let pecas = []
  try {
    pecas = $app.findRecordsByFilter('pecas_os', 'ordem_id = {:oid}', 'created', 100, 0, {
      oid: ordem.id,
    })
  } catch (_) {}

  let servicos = []
  try {
    servicos = $app.findRecordsByFilter('servicos_os', 'ordem_id = {:oid}', 'created', 100, 0, {
      oid: ordem.id,
    })
  } catch (_) {}

  let pecasHtml = ''
  let totalPecas = 0
  for (let i = 0; i < pecas.length; i++) {
    const p = pecas[i]
    const qtd = p.getInt('quantidade') || 1
    const unit = p.getFloat('valor_unitario') || 0
    const sub = qtd * unit
    totalPecas += sub
    pecasHtml +=
      '<tr>' +
      "<td style='padding:8px 12px;border-bottom:1px solid #E3E8EF;'>" +
      esc(p.getString('descricao')) +
      '</td>' +
      "<td style='padding:8px 12px;border-bottom:1px solid #E3E8EF;text-align:center;'>" +
      qtd +
      '</td>' +
      "<td style='padding:8px 12px;border-bottom:1px solid #E3E8EF;text-align:right;'>R$ " +
      unit.toFixed(2).replace('.', ',') +
      '</td>' +
      "<td style='padding:8px 12px;border-bottom:1px solid #E3E8EF;text-align:right;font-weight:600;'>R$ " +
      sub.toFixed(2).replace('.', ',') +
      '</td>' +
      '</tr>'
  }

  let servicosHtml = ''
  let totalServicos = 0
  for (let j = 0; j < servicos.length; j++) {
    const s = servicos[j]
    const qtd = s.getInt('quantidade') || 1
    const val = s.getFloat('valor') || 0
    const sub = qtd * val
    totalServicos += sub
    servicosHtml +=
      '<tr>' +
      "<td style='padding:8px 12px;border-bottom:1px solid #E3E8EF;'>" +
      esc(s.getString('descricao')) +
      '</td>' +
      "<td style='padding:8px 12px;border-bottom:1px solid #E3E8EF;text-align:center;'>" +
      qtd +
      '</td>' +
      "<td style='padding:8px 12px;border-bottom:1px solid #E3E8EF;text-align:right;'>R$ " +
      val.toFixed(2).replace('.', ',') +
      '</td>' +
      "<td style='padding:8px 12px;border-bottom:1px solid #E3E8EF;text-align:right;font-weight:600;'>R$ " +
      sub.toFixed(2).replace('.', ',') +
      '</td>' +
      '</tr>'
  }

  const totalGeral = totalPecas + totalServicos

  const html =
    '<!DOCTYPE html>' +
    "<html lang='pt-BR'>" +
    '<head>' +
    "<meta charset='utf-8'/>" +
    '<title>Orçamento O.S. #' +
    ordem.id +
    ' - ' +
    empresaNome +
    '</title>' +
    '<style>' +
    "body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1B2430; background: #fff; margin: 0; padding: 32px; font-size: 14px; }" +
    '.header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #FA1630; padding-bottom: 16px; margin-bottom: 24px; }' +
    '.title { font-size: 24px; font-weight: 800; color: #1B2430; margin: 0; }' +
    '.badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #FFE4E6; color: #FA1630; font-weight: 700; font-size: 12px; text-transform: uppercase; margin-top: 6px; }' +
    '.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 24px; }' +
    '.card { background: #F8FAFC; border: 1px solid #E3E8EF; border-radius: 8px; padding: 16px; }' +
    '.card h3 { margin: 0 0 10px 0; font-size: 14px; text-transform: uppercase; color: #6B7A8F; font-weight: 700; }' +
    'table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }' +
    'th { background: #1B2430; color: #fff; padding: 8px 12px; text-align: left; font-weight: 600; }' +
    '.total-box { margin-top: 24px; padding: 16px; background: #1B2430; color: #fff; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; }' +
    '.print-btn { margin-bottom: 20px; padding: 10px 18px; background: #FA1630; color: #fff; border: none; border-radius: 6px; font-weight: 600; cursor: pointer; }' +
    '@media print { .print-btn { display: none; } }' +
    '</style>' +
    '</head>' +
    '<body>' +
    "<button class='print-btn' onclick='window.print()'>🖨️ Imprimir / Salvar como PDF</button>" +
    "<div class='header'>" +
    '<div>' +
    "<div class='title'>" +
    empresaNome +
    '</div>' +
    "<div style='color:#6B7A8F;margin-top:4px;'>WhatsApp / Contato: " +
    empresaTelefone +
    '</div>' +
    '</div>' +
    "<div style='text-align:right;'>" +
    "<div style='font-size:18px;font-weight:700;'>Orçamento O.S. #" +
    ordem.id.slice(0, 8).toUpperCase() +
    '</div>' +
    "<div class='badge'>" +
    esc(ordem.getString('status').replace('_', ' ')) +
    '</div>' +
    "<div style='color:#6B7A8F;font-size:12px;margin-top:4px;'>Data: " +
    new Date().toLocaleDateString('pt-BR') +
    '</div>' +
    '</div>' +
    '</div>' +
    "<div class='grid'>" +
    "<div class='card'>" +
    '<h3>Dados do Cliente</h3>' +
    '<div><strong>Nome:</strong> ' +
    clienteNome +
    '</div>' +
    '<div><strong>Telefone:</strong> ' +
    clienteTelefone +
    '</div>' +
    '<div><strong>E-mail:</strong> ' +
    clienteEmail +
    '</div>' +
    '</div>' +
    "<div class='card'>" +
    '<h3>Dados do Veículo</h3>' +
    '<div><strong>Modelo:</strong> ' +
    veiculoModelo +
    '</div>' +
    '<div><strong>Placa:</strong> ' +
    veiculoPlaca +
    ' | <strong>Ano:</strong> ' +
    veiculoAno +
    '</div>' +
    '<div><strong>Km:</strong> ' +
    veiculoKm +
    ' | <strong>Cor:</strong> ' +
    veiculoCor +
    '</div>' +
    '</div>' +
    '</div>' +
    "<h3 style='margin:20px 0 8px 0;font-size:16px;'>Serviços / Mão de Obra</h3>" +
    "<table><thead><tr><th>Descrição</th><th style='text-align:center;'>Qtd</th><th style='text-align:right;'>Valor Unit.</th><th style='text-align:right;'>Subtotal</th></tr></thead><tbody>" +
    (servicosHtml ||
      "<tr><td colspan='4' style='padding:12px;text-align:center;color:#6B7A8F;'>Nenhum serviço registrado.</td></tr>") +
    '</tbody></table>' +
    "<h3 style='margin:24px 0 8px 0;font-size:16px;'>Peças e Componentes</h3>" +
    "<table><thead><tr><th>Descrição</th><th style='text-align:center;'>Qtd</th><th style='text-align:right;'>Valor Unit.</th><th style='text-align:right;'>Subtotal</th></tr></thead><tbody>" +
    (pecasHtml ||
      "<tr><td colspan='4' style='padding:12px;text-align:center;color:#6B7A8F;'>Nenhuma peça adicionada.</td></tr>") +
    '</tbody></table>' +
    "<div class='total-box'>" +
    "<div style='font-size:15px;'>Mão de Obra: R$ " +
    totalServicos.toFixed(2).replace('.', ',') +
    ' | Peças: R$ ' +
    totalPecas.toFixed(2).replace('.', ',') +
    '</div>' +
    "<div style='font-size:22px;font-weight:800;color:#FA1630;'>Total: R$ " +
    totalGeral.toFixed(2).replace('.', ',') +
    '</div>' +
    '</div>' +
    "<div style='margin-top:32px;font-size:12px;color:#6B7A8F;text-align:center;border-top:1px solid #E3E8EF;padding-top:16px;'>" +
    'Este documento é uma proposta orçamentária válida por 7 dias corridos. Gerado por ' +
    empresaNome +
    ' via Dealsys Services.' +
    '</div>' +
    '</body>' +
    '</html>'

  return e.html(200, html)
})
