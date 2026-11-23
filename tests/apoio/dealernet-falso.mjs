/**
 * Dealernet simulado: um servidor SOAP que responde como o aws_oficina.aspx do Workflow.
 * Os testes nunca falam com o Dealernet de verdade (homologação ou produção): gravações como
 * ORCAMENTO, ORDEMSERVICO e VISTORIA só podem ser conferidas aqui.
 *
 * Controle pelos testes (HTTP):
 *   POST /__falso/reiniciar          volta às respostas padrão e limpa as chamadas
 *   POST /__falso/resposta  {operacao, xml}   troca a resposta de uma operação
 *   GET  /__falso/chamadas           [{operacao, corpo}] recebidas desde o reinício
 *
 * Operação sem resposta definida devolve Status 0 ("não simulada"): uma gravação inesperada
 * aparece em /__falso/chamadas e falha o teste que a confere.
 */
import http from 'node:http'

/**
 * Modelos da marca (MODELOVEICULO): 60 versões do Onix (mais de 50: a varredura precisa abrir o
 * prefixo), o Tracker cadastrado depois, um modelo de outra marca cadastrado como CHEVROLET,
 * um cadastro de chassi e uma versão de outra marca.
 */
const MODELOS_FS = [
  ...Array.from({ length: 60 }, (_, i) => ({
    codigo: 9000 + i,
    descricao: `ONIX ${i < 30 ? 'LT' : 'PREMIER'} 1.0 ${String(i).padStart(2, '0')}`,
    familia: 'ONIX',
    familia_codigo: 50,
    marca: 'CHEVROLET',
  })),
  {
    codigo: 9800,
    descricao: 'TRACKER RS 1.2 TURBO',
    familia: 'TRACKER',
    familia_codigo: 51,
    marca: 'CHEVROLET',
    montadora: '1TR1',
  },
  {
    codigo: 9801,
    descricao: 'TRACKER LT 1.0 TURBO',
    familia: '00-1TR2 - Cadastro Automatico',
    familia_codigo: 52,
    marca: 'CHEVROLET',
  },
  { codigo: 9900, descricao: 'JEEP/COMPASS LONGITUDE', familia: '', marca: 'CHEVROLET' },
  { codigo: 9901, descricao: 'Chassi: 9BG123 - Motor: 1', familia: '', marca: 'CHEVROLET' },
  { codigo: 9902, descricao: 'ARGO DRIVE 1.0', familia: 'ARGO', familia_codigo: 60, marca: 'FIAT' },
]

/** Padrão LIKE do SQL Server ("começa com") como expressão regular. */
const comoLike = (padrao) => {
  let re = ''
  for (let i = 0; i < padrao.length; i++) {
    const c = padrao[i]
    if (c === '%') re += '.*'
    else if (c === '_') re += '.'
    else if (c === '[') {
      const fim = padrao.indexOf(']', i + 2)
      let dentro = padrao.slice(i + 1, fim)
      const nega = dentro.startsWith('^')
      if (nega) dentro = dentro.slice(1)
      const escapado = dentro.replace(/[\\\]^]/g, '\\$&').replace(/-(?=.)/g, '-')
      re += (nega ? '[^' : '[') + escapado + ']'
      i = fim
    } else re += c.replace(/[.*+?^${}()|\\]/g, '\\$&')
  }
  return new RegExp('^' + re, 'i')
}

const envelope = (operacao, corpo, classe = 'WS_Oficina') =>
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/"><SOAP-ENV:Body>' +
  `<${classe}.${operacao}Response xmlns="DealerNet">${corpo}</${classe}.${operacao}Response>` +
  '</SOAP-ENV:Body></SOAP-ENV:Envelope>'

const retorno = (status, mensagem, chave = 0) =>
  `<Sdt_oficina_retorno><Status>${status}</Status><Mensagem>${mensagem}</Mensagem><Chave>${chave}</Chave></Sdt_oficina_retorno>`

/** Clientes do cenário: celular atual, celular antigo (8 dígitos) e sem celular. */
export const CLIENTES = {
  100: { nome: 'CLIENTE CELULAR OK', contatos: [['Celular', '16', '991012787']] },
  200: { nome: 'CLIENTE CELULAR ANTIGO', contatos: [['Celular', '34', '99887766']] },
  300: { nome: 'CLIENTE SEM CELULAR', contatos: [['Residencial', '16', '33221100']] },
}

const cliente = (codigo) => {
  const c = CLIENTES[codigo]
  if (!c) return envelope('GETDADOSCLIENTE', '<Sdt_cliente><Codigo>0</Codigo></Sdt_cliente>' + retorno(0, 'Cliente não encontrado'))
  const contatos = c.contatos
    .map(([tipo, ddd, fone]) => `<ContatosItem><DDD>${ddd}</DDD><Fone>${fone}</Fone><TipoTelefone>${tipo}</TipoTelefone></ContatosItem>`)
    .join('')
  return envelope(
    'GETDADOSCLIENTE',
    `<Sdt_cliente><Codigo>${codigo}</Codigo><Nome>${c.nome}</Nome><TipoPessoa>F</TipoPessoa>` +
      `<DocIdentificador>12345678909</DocIdentificador><Email>cliente${codigo}@teste.dev</Email>` +
      `<DataNascimento>1980-01-01</DataNascimento><Contatos>${contatos}</Contatos>` +
      '<Enderecos><EnderecosItem><Logradouro>Rua A</Logradouro><Numero>1</Numero><CEP>14000000</CEP>' +
      '<Bairro>Centro</Bairro><Municipio>Ribeirão Preto</Municipio><Estado_Cod>SP</Estado_Cod></EnderecosItem></Enderecos>' +
      `<Veiculos><VeiculosItem><Codigo>${codigo}0</Codigo><Placa>ABC1D${String(codigo).slice(0, 2)}</Placa>` +
      '<Marca_Descricao>CHEVROLET</Marca_Descricao><ModeloVeiculo_Codigo>55</ModeloVeiculo_Codigo>' +
      '<ModeloVeiculo_Descricao>ONIX</ModeloVeiculo_Descricao><Ano_Modelo>2022</Ano_Modelo><Km>30000</Km></VeiculosItem></Veiculos>' +
      '</Sdt_cliente>',
  )
}

/** Cadastro do FastService: TMOs (tempo e valor da hora) e peças (estoque e 4 preços). */
const TMOS_FS = [
  { codigo: 501, ref: 'REV10', desc: 'REVISAO 10 MIL', tempo: 1.5, hora: 200 },
  { codigo: 502, ref: 'ALIN01', desc: 'ALINHAMENTO', tempo: 0.5, hora: 200 },
]
const PRODUTOS_FS = [
  { codigo: 700, ref: 'FO-100', desc: 'FILTRO DE OLEO', estoque: 7, publico: 50, sugerido: 45, garantia: 40.1234, reposicao: 30 },
]
/** O.S. do cenário (como a consulta real de HML devolve). */
const OS_FS = [
  { chave: 557076, numero: 105338, placa: 'UDX1B20', cliente: 'CAMILA DESTRO' },
  // Finalizada (tipo encerrado): só aparece consultada pela chave, fora das listagens.
  { chave: 557090, numero: 105400, placa: 'FIN0A00', cliente: 'CLIENTE FINALIZADA', encerrada: '2026-11-09T21:59:00', soPorChave: true },
]
const osXml = (o) =>
  `<SDT_FSOrdemServicoOut xmlns="DealerNet"><Chave>${o.chave}</Chave><NumeroOS>${o.numero}</NumeroOS>` +
  `<VeiculoPlaca>${o.placa}</VeiculoPlaca><ModeloVeiculo>PULSE DRIVE</ModeloVeiculo><ClienteNome>${o.cliente}</ClienteNome>` +
  // Como no HML: o FastService devolve o ClienteCodigo zerado (o cliente vem do OFICINAGETSDT).
  '<ClienteCodigo>0</ClienteCodigo><ClienteDocumento>27715276855</ClienteDocumento><Data>2026-10-21T16:42:00</Data><Mensagem />' +
  '<Servicos><Servico><Chave>2425325</Chave><TipoOSSigla>V1</TipoOSSigla><TMOReferencia>0010C21</TMOReferencia>' +
  '<Descricao>1A REVISAO</Descricao><Tempo>0.85</Tempo><ValorUnitario>420.00</ValorUnitario><Quantidade>1.00</Quantidade>' +
  '<Desconto>63.00</Desconto><StatusAutorizacao>Autorizada</StatusAutorizacao><StatusAndamento>Aberto</StatusAndamento>' +
  '<StatusExecucao>Autorizada</StatusExecucao><Cobrar>true</Cobrar>' +
  '<Produtos><Produto><Chave>1</Chave><ProdutoReferencia>MU505</ProdutoReferencia><Descricao>ARREFECEDOR</Descricao>' +
  '<Quantidade>1.00</Quantidade><ValorUnitario>35.89</ValorUnitario><Desconto>0</Desconto></Produto></Produtos>' +
  '<Marcacoes /></Servico></Servicos>' +
  '<TipoOS><TipoOSItem><TipoOS>70</TipoOS><TipoOSSigla>V1</TipoOSSigla><TipoOSClassificacao>Cliente</TipoOSClassificacao>' +
  '<Consultor>CONSULTOR TESTE</Consultor><StatusAndamento>Em Andamento</StatusAndamento><CondicaoPagamento>5</CondicaoPagamento>' +
  (o.encerrada ? `<DataEncerramento>${o.encerrada}</DataEncerramento>` : '') +
  '</TipoOSItem></TipoOS></SDT_FSOrdemServicoOut>'

const campo = (corpo, nome) => new RegExp(`<deal:${nome}>([^<]*)</deal:${nome}>`).exec(corpo)?.[1] ?? ''
const itensDe = (corpo, nome) => {
  const bloco = new RegExp(`<deal:${nome}>(.*?)</deal:${nome}>`).exec(corpo)?.[1] ?? ''
  return [...bloco.matchAll(/<deal:item>([^<]*)<\/deal:item>/g)].map((m) => m[1])
}

const agendamento = (codigo, status, clienteCodigo, placa) =>
  `<SDT_Agendamento><Agendamento_Codigo>${codigo}</Agendamento_Codigo><Agendamento_Data>2026-10-28T08:00:00</Agendamento_Data>` +
  `<Agendamento_Placa>${placa}</Agendamento_Placa><Agendamento_Status>${status}</Agendamento_Status>` +
  `<Agendamento_KM>30000</Agendamento_KM><Agendamento_PessoaCod>${clienteCodigo}</Agendamento_PessoaCod>` +
  '<Agendamento_UsuarioCodResponsavel>7</Agendamento_UsuarioCodResponsavel>' +
  '<Tmo><TmoItem><TMO_Codigo>1</TMO_Codigo><TMO_Referencia>REV10</TMO_Referencia><TMO_Descricao>REVISAO 10 MIL</TMO_Descricao></TmoItem></Tmo>' +
  '</SDT_Agendamento>'

const PADRAO = {
  AGENDAMENTOCONSULTAR: () =>
    envelope(
      'AGENDAMENTOCONSULTAR',
      '<Sdt_agendamentolista>' +
        agendamento(9001, 'CON', 100, 'ABC1D10') +
        agendamento(9002, 'AGE', 200, 'ABC1D20') +
        agendamento(9003, 'CAN', 300, 'ABC1D30') +
        '</Sdt_agendamentolista>' +
        retorno(1, ''),
    ),
  GETDADOSCLIENTE: (corpo) => cliente(Number(/<deal:Codigo>(\d+)</.exec(corpo)?.[1] || 0)),
  EMPRESAGET: (corpo) =>
    /<deal:Empresain>3</.test(corpo)
      ? envelope(
          'EMPRESAGET',
          '<Sdt_empresadados><Empresa_Codigo>3</Empresa_Codigo><Empresa_Nome>LOJA A</Empresa_Nome>' +
            '<Empresa_DocIdentificador>11222333000181</Empresa_DocIdentificador></Sdt_empresadados>' +
            retorno(1, ''),
        )
      : envelope('EMPRESAGET', retorno(0, 'Empresa não encontrada')),
  TIPOOS: (corpo) => {
    const tipo = (codigo, descricao, classe, preco, ativo = true) =>
      `<SDT_FSTipoOSOut xmlns="DealerNet"><TipoOS_Codigo>${codigo}</TipoOS_Codigo>` +
      `<TipoOS_Sigla>${descricao.split(' ')[0]}</TipoOS_Sigla>` +
      `<TipoOS_Descricao>${descricao}</TipoOS_Descricao><TipoOS_Status>${ativo}</TipoOS_Status>` +
      `<Classificacao_Descricao>${classe}</Classificacao_Descricao>` +
      `<Empresas><Empresa><Empresa_Nome>LOJA A</Empresa_Nome><TipoPreco>${preco}</TipoPreco></Empresa></Empresas>` +
      '</SDT_FSTipoOSOut>'
    // Só a loja do CNPJ pedido (11222333000181); outro CNPJ não tem tipos.
    const itens = /11222333000181/.test(corpo)
      ? tipo(16, 'E1 - CORTESIA VEICULOS NOVOS', 'Departamento', 'Preço de Custo + Impostos') +
        tipo(2, 'AC - ACESSORIOS CLIENTE', 'Cliente', 'Preço Público') +
        tipo(5, 'GA - GARANTIA FABRICA', 'Garantia', 'Preço Garantia') +
        tipo(99, 'ZZ - DESATIVADO', 'Cliente', 'Preço Público', false)
      : ''
    return envelope('TIPOOS', `<Sdt_fstipoosout>${itens}</Sdt_fstipoosout>`, 'WS_FastServiceApi')
  },
  // FastService: TMO, PRODUTO e KIT (consultas). Referências chegam em lista (<item>).
  TMO: (corpo) => {
    const refs = itensDe(corpo, 'TMO_Referencia')
    const desc = campo(corpo, 'TMO_Descricao').toUpperCase()
    const sigla = campo(corpo, 'TipoOS_Sigla')
    const achados = TMOS_FS.filter(
      (t) => refs.includes(t.ref) || (desc && t.desc.includes(desc)),
    )
    const item = (t) =>
      `<SDT_FSTMOOut xmlns="DealerNet"><TMO_Codigo>${t.codigo}</TMO_Codigo><TMO_Referencia>${t.ref}</TMO_Referencia>` +
      `<TMO_Descricao>${t.desc}</TMO_Descricao><Tempo>${t.tempo}</Tempo>` +
      // Sem o Tipo de O.S., o valor vem zerado (como no Dealernet).
      `<Valor>${sigla ? t.hora : 0}</Valor><Cobrar>true</Cobrar>` +
      `<Mensagem>${sigla ? '' : 'É preciso informar o Tipo de OS'}</Mensagem></SDT_FSTMOOut>`
    const vazio =
      '<SDT_FSTMOOut xmlns="DealerNet"><TMO_Codigo>0</TMO_Codigo><Mensagem>Pesquisa não retornou dados</Mensagem></SDT_FSTMOOut>'
    return envelope(
      'TMO',
      `<Sdt_fstmooutlista>${achados.length ? achados.map(item).join('') : vazio}</Sdt_fstmooutlista>`,
      'WS_FastServiceApi',
    )
  },
  PRODUTO: (corpo) => {
    const refs = itensDe(corpo, 'ProdutoReferencia')
    const codigo = Number(campo(corpo, 'ProdutoCodigo') || 0)
    const desc = campo(corpo, 'ProdutoDescricao').toUpperCase()
    const achados = PRODUTOS_FS.filter(
      (p) => refs.includes(p.ref) || p.codigo === codigo || (desc && p.desc.includes(desc)),
    )
    const item = (p) =>
      `<SDT_FSProdutoOut xmlns="DealerNet"><ProdutoCodigo>${p.codigo}</ProdutoCodigo><ProdutoReferencia>${p.ref}</ProdutoReferencia>` +
      `<ProdutoDescricao>${p.desc}</ProdutoDescricao><ProdutoMarca_Sigla>CHEVROLET</ProdutoMarca_Sigla>` +
      `<QuantidadeDisponivel>${p.estoque}</QuantidadeDisponivel><PrecoPublico>${p.publico}</PrecoPublico>` +
      `<PrecoSugerido>${p.sugerido}</PrecoSugerido><PrecoGarantia>${p.garantia}</PrecoGarantia>` +
      `<PrecoReposicao>${p.reposicao}</PrecoReposicao><Mensagem /></SDT_FSProdutoOut>`
    return envelope(
      'PRODUTO',
      `<Sdt_fsprodutooutlista>${achados.map(item).join('')}</Sdt_fsprodutooutlista>`,
      'WS_FastServiceApi',
    )
  },
  KIT: (corpo) => {
    const codigo = Number(campo(corpo, 'Kit_Codigo') || 0)
    const descricao = campo(corpo, 'Kit_Descricao').toUpperCase()
    // Lista: "%%%%" traz todos; outro texto, os que o contêm (como no FastService).
    if (!codigo && descricao) {
      const kitSimples = (cod, nome, valor) =>
        `<SDT_FSKitOut.Item xmlns="DealerNet"><Kit_Codigo>${cod}</Kit_Codigo><Kit_Descricao>${nome}</Kit_Descricao>` +
        `<Kit_Valor>${valor}</Kit_Valor><GrupoKit_Descricao>REVISÃO</GrupoKit_Descricao><Mensagem />` +
        '<Servico><ServicoItem><KitTMO_TMOCod>501</KitTMO_TMOCod><KitTMO_TMODes>REVISAO 10 MIL</KitTMO_TMODes>' +
        `<KitTMO_TMOReferencia>REV10</KitTMO_TMOReferencia><KitTMO_Tempo>1.50</KitTMO_Tempo><KitTMO_Valor>${valor}</KitTMO_Valor>` +
        '<KitTMO_PrecoFechado>false</KitTMO_PrecoFechado></ServicoItem></Servico></SDT_FSKitOut.Item>'
      const todos = [
        [300, 'REVISAO 10.000 KM ONIX', '300.00'],
        [301, 'LIMPEZA DE BICOS', '120.00'],
      ].filter(([, nome]) => descricao === '%%%%' || nome.includes(descricao))
      return envelope(
        'KIT',
        `<Sdt_fskitout>${todos.map(([c, n, v]) => kitSimples(c, n, v)).join('')}</Sdt_fskitout>`,
        'WS_FastServiceApi',
      )
    }
    // Kit 246: soma dos itens (66,40 + 8,90) diferente do valor do kit (85): preço fechado.
    const kit =
      codigo === 246
        ? '<SDT_FSKitOut.Item xmlns="DealerNet"><Kit_Codigo>246</Kit_Codigo><Kit_Descricao>LIMPEZA SISTEMA FREIOS</Kit_Descricao>' +
          '<Kit_Valor>85.00</Kit_Valor><Kit_MarcaDesc>CHEVROLET</Kit_MarcaDesc><Mensagem />' +
          '<Servico><ServicoItem><KitTMO_TMOCod>142210</KitTMO_TMOCod><KitTMO_TMODes>LIMPEZA DO FREIO</KitTMO_TMODes>' +
          '<KitTMO_TMOReferencia>MU511S</KitTMO_TMOReferencia><KitTMO_Tempo>1.00</KitTMO_Tempo><KitTMO_Cobrar>true</KitTMO_Cobrar>' +
          '<KitTMO_PrecoFechado>false</KitTMO_PrecoFechado><KitTMO_Valor>66.40</KitTMO_Valor><Mensagem />' +
          '<Produto><ProdutoItem><KitTMOProduto_ProdutoCod>417156</KitTMOProduto_ProdutoCod>' +
          '<KitTMOProduto_ProdutoDes>LIMPA FREIO</KitTMOProduto_ProdutoDes><KitTMOProduto_ProdutoRef>MU511</KitTMOProduto_ProdutoRef>' +
          '<KitTMOProduto_Quantidade>1.00</KitTMOProduto_Quantidade><KitTMOProduto_Valor>8.90</KitTMOProduto_Valor>' +
          '</ProdutoItem></Produto></ServicoItem></Servico></SDT_FSKitOut.Item>'
        : '<SDT_FSKitOut.Item xmlns="DealerNet"><Kit_Codigo>0</Kit_Codigo><Mensagem>Pesquisa não retornou dados</Mensagem></SDT_FSKitOut.Item>'
    return envelope('KIT', `<Sdt_fskitout>${kit}</Sdt_fskitout>`, 'WS_FastServiceApi')
  },
  // O.S. do Dealernet (fase 1 a 3): consultas pelo FastService; gravações pelo aws_oficina.
  // Modelos (FastService): filtro de descrição é o LIKE do SQL Server com "%" no fim (aceita
  // [lista], [^lista], % e _) e no máximo 50 por consulta, como o Dealernet.
  MODELOVEICULO: (corpo) => {
    const descricao = campo(corpo, 'ModeloVeiculo_Descricao').toUpperCase()
    const marca = campo(corpo, 'Marca_Descricao').toUpperCase()
    if (!descricao && !marca) {
      return envelope(
        'MODELOVEICULO',
        '<Sdt_fsmodeloveiculoout><SDT_FSModeloVeiculoOut xmlns="DealerNet"><ModeloVeiculo_Codigo>0</ModeloVeiculo_Codigo>' +
          '<Mensagem>Deve ser usado pelo menos um parâmetro para pesquisa de Modelo de Veículo</Mensagem>' +
          '</SDT_FSModeloVeiculoOut></Sdt_fsmodeloveiculoout>',
        'WS_FastServiceApi',
      )
    }
    const lista = MODELOS_FS.filter(
      (v) => (!marca || v.marca === marca) && comoLike(descricao).test(v.descricao.toUpperCase()),
    )
      // O Dealernet não devolve em ordem alfabética.
      .sort((a, b) => b.codigo - a.codigo)
      .slice(0, 50)
    const xml = lista
      .map(
        (v) =>
          `<SDT_FSModeloVeiculoOut xmlns="DealerNet"><ModeloVeiculo_Codigo>${v.codigo}</ModeloVeiculo_Codigo>` +
          `<ModeloMontadora_Codigo>${v.montadora || ''}</ModeloMontadora_Codigo>` +
          `<ModeloVeiculo_Descricao>${v.descricao}</ModeloVeiculo_Descricao>` +
          `<FamiliaModelo_Codigo>${v.familia_codigo || 0}</FamiliaModelo_Codigo>` +
          `<FamiliaModelo_Descricao>${v.familia || ''}</FamiliaModelo_Descricao>` +
          `<Marca_Descricao>${v.marca}</Marca_Descricao><Mensagem /></SDT_FSModeloVeiculoOut>`,
      )
      .join('')
    return envelope(
      'MODELOVEICULO',
      `<Sdt_fsmodeloveiculoout>${xml}</Sdt_fsmodeloveiculoout>`,
      'WS_FastServiceApi',
    )
  },
  // FastService: serviços dos agendamentos do dia, com Tipo de O.S. e peças (o
  // AGENDAMENTOCONSULTAR do aws_oficina não traz nenhum dos dois). Formato do HML.
  AGENDAMENTOCONSULTA: (corpo) => {
    if (!/<deal:NroDocumento>11222333000181</.test(corpo)) {
      return envelope('AGENDAMENTOCONSULTA', '<Sdt_fsagendamentooutlista />', 'WS_FastServiceApi')
    }
    return envelope(
      'AGENDAMENTOCONSULTA',
      '<Sdt_fsagendamentooutlista><SDT_FSAgendamentoOut xmlns="DealerNet"><Chave>9001</Chave>' +
        '<VeiculoPlaca>ABC1D10</VeiculoPlaca><Servicos>' +
        '<Servico><Chave>1</Chave><TipoOS>70</TipoOS><TipoOSSigla>V1</TipoOSSigla><TMO>1</TMO>' +
        '<TMOReferencia>REV10</TMOReferencia><Descricao>REVISAO 10 MIL</Descricao><Tempo>1.50</Tempo>' +
        '<ValorUnitario>420.0000</ValorUnitario><Quantidade>1.00</Quantidade><KitCodigo>0</KitCodigo>' +
        '<Produtos><Produto><Chave>9</Chave><TipoOS>70</TipoOS><Produto>608465</Produto>' +
        '<ProdutoReferencia>52141158</ProdutoReferencia><Descricao>RADIADOR OLEO C</Descricao>' +
        '<ValorUnitario>4219.8600</ValorUnitario><Quantidade>2.00</Quantidade></Produto></Produtos>' +
        '</Servico></Servicos></SDT_FSAgendamentoOut></Sdt_fsagendamentooutlista>',
      'WS_FastServiceApi',
    )
  },
  ORDEMSERVICOCONSULTA: (corpo) => {
    const chave = Number(campo(corpo, 'Chave') || 0)
    const numero = Number(campo(corpo, 'NumeroOS') || 0)
    const docs = itensDe(corpo, 'Documentos').length || /<deal:NroDocumento>/.test(corpo)
    if (!docs) {
      return envelope(
        'ORDEMSERVICOCONSULTA',
        '<Sdt_fsordemservicooutlista><SDT_FSOrdemServicoOut xmlns="DealerNet"><NumeroOS>0</NumeroOS>' +
          '<Mensagem>Obrigatório informar os Documentos das Empresas a serem consultadas</Mensagem>' +
          '</SDT_FSOrdemServicoOut></Sdt_fsordemservicooutlista>',
        'WS_FastServiceApi',
      )
    }
    // Como o Dealernet: fora a busca por chave, a data inicial é obrigatória.
    if (!chave && !campo(corpo, 'DataInicial')) {
      return envelope(
        'ORDEMSERVICOCONSULTA',
        '<Sdt_fsordemservicooutlista><SDT_FSOrdemServicoOut xmlns="DealerNet"><NumeroOS>0</NumeroOS>' +
          '<Mensagem>Data Inicial não pode ser superior a Data Final</Mensagem>' +
          '</SDT_FSOrdemServicoOut></Sdt_fsordemservicooutlista>',
        'WS_FastServiceApi',
      )
    }
    const lista = OS_FS.filter(
      (o) => (chave ? o.chave === chave : !o.soPorChave) && (!numero || o.numero === numero),
    )
    return envelope(
      'ORDEMSERVICOCONSULTA',
      `<Sdt_fsordemservicooutlista>${lista.map(osXml).join('')}</Sdt_fsordemservicooutlista>`,
      'WS_FastServiceApi',
    )
  },
  NOTAFISCALOS: () =>
    envelope(
      'NOTAFISCALOS',
      '<Sdt_fsnotafiscalosout><SDT_FSNotaFiscalOSOut xmlns="DealerNet"><OS><OS_Codigo>557076</OS_Codigo><TipoOS>' +
        '<TipoOSItem><TipoOS>V1</TipoOS><Mensagem /><NotaFiscal><Item><Movimento>S</Movimento><Natureza>SERVICO</Natureza>' +
        '<NumeroNF>9001</NumeroNF><SerieNF>1</SerieNF><DataEmissao>2026-10-30T10:00:00</DataEmissao>' +
        '<ValorServico>357.00</ValorServico><ValorProduto>35.89</ValorProduto><ValorDesconto>0</ValorDesconto>' +
        '<StatusNF>Autorizada</StatusNF></Item></NotaFiscal></TipoOSItem></TipoOS></OS></SDT_FSNotaFiscalOSOut></Sdt_fsnotafiscalosout>',
      'WS_FastServiceApi',
    ),
  USUARIOS: () =>
    envelope(
      'USUARIOS',
      '<Sdt_fsusuariosout><SDT_FSUsuariosOut xmlns="DealerNet"><Usuario_Codigo>77</Usuario_Codigo>' +
        '<Usuario_Nome>MECANICO TESTE</Usuario_Nome><Usuario_Identificador>mecanico</Usuario_Identificador>' +
        '<Usuario_DocIdentificador>11122233344</Usuario_DocIdentificador></SDT_FSUsuariosOut>' +
        // Mecânico de outra loja (empresa padrão 4): a lista do Dealernet vem com todas.
        '<SDT_FSUsuariosOut xmlns="DealerNet"><Usuario_Codigo>88</Usuario_Codigo>' +
        '<Usuario_Nome>MECANICO OUTRA LOJA</Usuario_Nome><Usuario_Identificador>outra</Usuario_Identificador>' +
        '<Usuario_DocIdentificador>55566677788</Usuario_DocIdentificador></SDT_FSUsuariosOut></Sdt_fsusuariosout>',
      'WS_FastServiceApi',
    ),
  MOTIVOPARADA: (corpo) => {
    const tipo = campo(corpo, 'Tipo')
    const m = { FIM: [2, 'SERVIÇO FINALIZADO'], TMP: [1, 'PARADA TEMPORÁRIA'], PAR: [3, 'FALTA DE PEÇAS'] }[tipo]
    return envelope(
      'MOTIVOPARADA',
      `<Sdt_fsmotivoparadaout><SDT_FSMotivoParadaOut xmlns="DealerNet"><Codigo>${m[0]}</Codigo>` +
        `<Descricao>${m[1]}</Descricao><Ativo>true</Ativo><Tipo>${tipo}</Tipo></SDT_FSMotivoParadaOut></Sdt_fsmotivoparadaout>`,
      'WS_FastServiceApi',
    )
  },
  CONDICAOPAGAMENTO: () =>
    envelope(
      'CONDICAOPAGAMENTO',
      '<Sdt_fscondicaopagamentoout><SDT_FSCondicaoPagamentoOut xmlns="DealerNet"><CondicaoPagamento_Codigo>5</CondicaoPagamento_Codigo>' +
        '<CondicaoPagamento_Descricao>A VISTA</CondicaoPagamento_Descricao><CondicaoPagamento_GeraTitulo>false</CondicaoPagamento_GeraTitulo>' +
        '</SDT_FSCondicaoPagamentoOut></Sdt_fscondicaopagamentoout>',
      'WS_FastServiceApi',
    ),
  OFICINAGETSDT: () =>
    envelope('OFICINAGETSDT', '<Sdt_oficina><Chave>557076</Chave><Cliente>11618</Cliente></Sdt_oficina>' + retorno(1, '')),
  OFICINAMARCACAO: () => envelope('OFICINAMARCACAO', retorno(1, 'Marcação gravada')),
  OFICINAENCERRA: () => envelope('OFICINAENCERRA', retorno(1, 'O.S. encerrada')),
  NFOFICINA: () =>
    envelope(
      'NFOFICINA',
      '<Sdt_nfoficina><OutPut><Erro>false</Erro><IsDescontoPendente>false</IsDescontoPendente>' +
        '<isAutorizacaoFinanceiraPendente>false</isAutorizacaoFinanceiraPendente><MSG_Retorno>Nota gerada</MSG_Retorno>' +
        '<Valores><NotaFiscal_ValorTotalImpostos>40.10</NotaFiscal_ValorTotalImpostos><NotaFiscal_ValorTotalNotas>392.89</NotaFiscal_ValorTotalNotas>' +
        '<Cliente_Valor>392.89</Cliente_Valor><Seguradora_Valor>0</Seguradora_Valor><TotalGeral>392.89</TotalGeral></Valores>' +
        '<isPendenteRecebimentoCaixa>true</isPendenteRecebimentoCaixa></OutPut></Sdt_nfoficina>' +
        retorno(1, ''),
    ),
  OSFATURAR: () => envelope('OSFATURAR', retorno(1, 'O.S. faturada'), 'WS_Faturamento'),
  OSCANCELA: () => envelope('OSCANCELA', retorno(1, 'O.S. cancelada'), 'WS_Faturamento'),
  OSREABRIR: () => envelope('OSREABRIR', retorno(1, 'O.S. reaberta'), 'WS_Faturamento'),
  USUARIOGET: () =>
    envelope('USUARIOGET', '<Sdt_usuario><Usuario_Nome>CONSULTOR TESTE</Usuario_Nome></Sdt_usuario>' + retorno(1, '')),
  // Produtivos liberados para agendamento na loja: só o 77 (o 88 é de outra loja).
  AGENDAMENTOOCUPACAOPRODUTIVO: () =>
    envelope(
      'AGENDAMENTOOCUPACAOPRODUTIVO',
      '<Sdt_fsagendamentoocupacaooutlista><SDT_FSAgendamentoOcupacaoOut xmlns="DealerNet">' +
        '<EmpresaDocumento>11222333000144</EmpresaDocumento><Usuarios><UsuariosItem>' +
        '<UsuarioCodigo>77</UsuarioCodigo><UsuarioNome>MECANICO TESTE</UsuarioNome>' +
        '<UsuarioPerfil>PRODUTIVO</UsuarioPerfil></UsuariosItem></Usuarios>' +
        '</SDT_FSAgendamentoOcupacaoOut></Sdt_fsagendamentoocupacaooutlista>',
      'WS_FastServiceApi',
    ),
}

let respostas = {}
let chamadas = []

export function iniciarDealernetFalso(porta = 0) {
  const servidor = http.createServer((req, res) => {
    let corpo = ''
    req.on('data', (p) => (corpo += p))
    req.on('end', () => {
      const url = req.url || ''
      const json = (status, dados) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(dados))
      }
      if (url.startsWith('/__falso/reiniciar')) {
        respostas = {}
        chamadas = []
        return json(200, { ok: true })
      }
      if (url.startsWith('/__falso/resposta')) {
        const { operacao, xml } = JSON.parse(corpo || '{}')
        respostas[operacao] = xml
        return json(200, { ok: true })
      }
      if (url.startsWith('/__falso/chamadas')) return json(200, chamadas)

      const operacao = /WS_(?:Oficina|FastServiceApi|Faturamento)\.([A-Z]+)/.exec(corpo)?.[1] || 'DESCONHECIDA'
      chamadas.push({ operacao, corpo, caminho: url })
      const xml =
        respostas[operacao] ??
        PADRAO[operacao]?.(corpo) ??
        envelope(operacao, retorno(0, `Operação ${operacao} não simulada`))
      res.writeHead(200, { 'Content-Type': 'text/xml; charset=utf-8' })
      res.end(xml)
    })
  })
  return new Promise((ok) =>
    servidor.listen(porta, '0.0.0.0', () => ok({ servidor, porta: servidor.address().port })),
  )
}
