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
    const tipo = (codigo, descricao, classe, ativo = true) =>
      `<SDT_FSTipoOSOut xmlns="DealerNet"><TipoOS_Codigo>${codigo}</TipoOS_Codigo>` +
      `<TipoOS_Descricao>${descricao}</TipoOS_Descricao><TipoOS_Status>${ativo}</TipoOS_Status>` +
      `<Classificacao_Descricao>${classe}</Classificacao_Descricao></SDT_FSTipoOSOut>`
    // Só a loja do CNPJ pedido (11222333000181); outro CNPJ não tem tipos.
    const itens = /11222333000181/.test(corpo)
      ? tipo(16, 'E1 - CORTESIA VEICULOS NOVOS', 'Departamento') +
        tipo(2, 'AC - ACESSORIOS CLIENTE', 'Cliente') +
        tipo(5, 'GA - GARANTIA FABRICA', 'Garantia') +
        tipo(99, 'ZZ - DESATIVADO', 'Cliente', false)
      : ''
    return envelope('TIPOOS', `<Sdt_fstipoosout>${itens}</Sdt_fstipoosout>`, 'WS_FastServiceApi')
  },
  USUARIOGET: () =>
    envelope('USUARIOGET', '<Sdt_usuario><Usuario_Nome>CONSULTOR TESTE</Usuario_Nome></Sdt_usuario>' + retorno(1, '')),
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

      const operacao = /WS_(?:Oficina|FastServiceApi)\.([A-Z]+)/.exec(corpo)?.[1] || 'DESCONHECIDA'
      chamadas.push({ operacao, corpo })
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
