/**
 * Cardápio por modelo (Catálogo):
 *  - cardapio_modelos: modelos comerciais da loja, montados das versões do Dealernet
 *    (MODELOVEICULO), com a foto do Wikimedia Commons (autor e licença) escolhida pelas regras
 *    ou confirmada pelo gestor;
 *  - cardapio_pacotes: pacotes em níveis (ex.: Essencial, Recomendado, Completo) de cada
 *    modelo, com kits do Dealernet;
 *  - empresas.cardapio_codigo_inicial: o cardápio mostra os modelos com versão cadastrada a
 *    partir deste código do Dealernet (o código cresce com a data de cadastro; ~2 anos);
 *  - empresas.cardapio_marcos: [{ data, codigo }] de cada varredura completa, para o corte de
 *    2 anos passar a ser calculado sozinho.
 * Fechadas no banco: só a rota de hooks/cardapio.pb.js.
 */
migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    const empresa = {
      name: 'empresa_id',
      type: 'relation',
      required: true,
      collectionId: empresas.id,
      maxSelect: 1,
      cascadeDelete: true,
    }
    const fechada = {
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    }
    const datas = [
      { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ]

    app.save(
      new Collection(
        Object.assign({}, fechada, {
          name: 'cardapio_modelos',
          type: 'base',
          fields: [
            empresa,
            { name: 'chave', type: 'text', required: true, max: 120 },
            { name: 'nome', type: 'text', max: 120 },
            { name: 'nome_manual', type: 'bool' },
            { name: 'busca', type: 'text', max: 120 },
            { name: 'oculto', type: 'bool' },
            { name: 'versoes', type: 'json', maxSize: 400000 },
            { name: 'foto_url', type: 'url' },
            { name: 'foto_pagina', type: 'url' },
            { name: 'foto_autor', type: 'text', max: 300 },
            { name: 'foto_licenca', type: 'text', max: 100 },
            {
              name: 'foto_situacao',
              type: 'select',
              values: ['pendente', 'automatica', 'confirmada', 'sem_foto'],
              maxSelect: 1,
            },
            { name: 'foto_mensagem', type: 'text', max: 300 },
          ].concat(datas),
          indexes: [
            'CREATE UNIQUE INDEX idx_cardapio_modelos_chave ON cardapio_modelos (empresa_id, chave)',
          ],
        }),
      ),
    )

    if (!empresas.fields.getByName('cardapio_codigo_inicial')) {
      empresas.fields.add(
        new NumberField({ name: 'cardapio_codigo_inicial', onlyInt: true, min: 0 }),
      )
    }
    if (!empresas.fields.getByName('cardapio_marcos')) {
      empresas.fields.add(new JSONField({ name: 'cardapio_marcos', maxSize: 20000 }))
    }
    app.save(empresas)

    app.save(
      new Collection(
        Object.assign({}, fechada, {
          name: 'cardapio_pacotes',
          type: 'base',
          fields: [
            empresa,
            { name: 'modelo_chave', type: 'text', required: true, max: 120 },
            { name: 'nome', type: 'text', required: true, max: 40 },
            { name: 'ordem', type: 'number', onlyInt: true },
            { name: 'tipo_os', type: 'number', onlyInt: true },
            { name: 'descricao', type: 'text', max: 300 },
            { name: 'itens', type: 'json', maxSize: 100000 },
          ].concat(datas),
          indexes: [
            'CREATE INDEX idx_cardapio_pacotes_modelo ON cardapio_pacotes (empresa_id, modelo_chave)',
          ],
        }),
      ),
    )
  },
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    empresas.fields.removeByName('cardapio_codigo_inicial')
    empresas.fields.removeByName('cardapio_marcos')
    app.save(empresas)
    app.delete(app.findCollectionByNameOrId('cardapio_pacotes'))
    app.delete(app.findCollectionByNameOrId('cardapio_modelos'))
  },
)
