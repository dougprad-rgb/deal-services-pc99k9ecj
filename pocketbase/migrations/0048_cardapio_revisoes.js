/**
 * Cardápios por revisão (vale para qualquer marca):
 *  - revisoes: [{ chave, nome, ordem }] — abas do cardápio, como Manutenção, Funilaria,
 *    Garantia e as revisões por km/tempo (10.000 km ou 12 meses, 20.000 km…), com o nome e o
 *    intervalo que a loja usa;
 *  - fabrica:  { [modelo_chave | '*']: { [revisao_chave]: [kit] } } — itens da montadora de
 *    cada revisão (mão de obra e peças), que entram em todos os níveis. '*' vale para os
 *    modelos sem lista própria.
 * Os pacotes ganham `cor` (cor da coluna do nível) e `parcelas` (0 = as da loja).
 */
migrate(
  (app) => {
    const c = app.findCollectionByNameOrId('cardapios')
    if (!c.fields.getByName('revisoes'))
      c.fields.add(new JSONField({ name: 'revisoes', maxSize: 20000 }))
    if (!c.fields.getByName('fabrica'))
      c.fields.add(new JSONField({ name: 'fabrica', maxSize: 2000000 }))
    app.save(c)
  },
  (app) => {
    const c = app.findCollectionByNameOrId('cardapios')
    c.fields.removeByName('revisoes')
    c.fields.removeByName('fabrica')
    app.save(c)
  },
)
