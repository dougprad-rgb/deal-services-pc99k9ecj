/**
 * Cardápios (Cadastro › Cardápios): um cardápio junta vários modelos da loja (com as versões
 * que ele atende) e os mesmos pacotes (ex.: Pacote 1, 2, 3, Checkup), cada um com kits do
 * Dealernet e preço; o preço pode mudar por modelo.
 *  - modelos: [{ chave, versoes: [código da versão no Dealernet] }] (versoes vazio = todas)
 *  - pacotes: [{ chave, nome, ordem, tipo_os, descricao, itens: [kit], preco }]
 *  - precos:  { [modelo_chave]: { [pacote_chave]: valor } } (vazio = preço do pacote)
 * Modelo que está num cardápio usa os pacotes dele; os pacotes por modelo (cardapio_pacotes)
 * continuam valendo para os modelos fora de qualquer cardápio.
 * Fechada no banco: só a rota de hooks/cardapio.pb.js.
 */
migrate(
  (app) => {
    const empresas = app.findCollectionByNameOrId('empresas')
    app.save(
      new Collection({
        name: 'cardapios',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'empresa_id',
            type: 'relation',
            required: true,
            collectionId: empresas.id,
            maxSelect: 1,
            cascadeDelete: true,
          },
          { name: 'nome', type: 'text', required: true, max: 80 },
          { name: 'ativo', type: 'bool' },
          { name: 'modelos', type: 'json', maxSize: 200000 },
          { name: 'pacotes', type: 'json', maxSize: 300000 },
          { name: 'precos', type: 'json', maxSize: 200000 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE INDEX idx_cardapios_empresa ON cardapios (empresa_id)'],
      }),
    )
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('cardapios'))
  },
)
