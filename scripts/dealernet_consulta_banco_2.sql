-- =====================================================================================
-- Dealernet Workflow - segunda rodada: conteudo das tabelas de controle dos webservices
-- Banco: SQL Server do Workflow (HOMOLOGACAO).
--
-- SOMENTE LEITURA: so SELECT, com leitura sem bloqueio.
--
-- De proposito este script NAO le EmpresaGateway, ParametroEmpresaGeralWebService,
-- ServidorWebService nem WebService: essas tabelas guardam senhas e chaves de acesso.
-- =====================================================================================

SET NOCOUNT ON;
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;

DECLARE @UsuarioWS VARCHAR(60) = 'dealsys.oficina';

-- 1 - Metodos do gateway: codigo interno, descricao e situacao.
-- E a lista que traduz "tmo por marca", "listar marca" etc. para o nome que o
-- webservice espera.
PRINT '1. ControleGateway (metodos do gateway)';
SELECT RTRIM(ControleGateway_Codigo)    AS codigo,
       RTRIM(ControleGateway_Descricao) AS descricao,
       RTRIM(ControleGateway_Situacao)  AS situacao
FROM dbo.ControleGateway WITH (NOLOCK)
ORDER BY 1;

-- 2 - Tabelas aceitas pelo CONSULTA_TABELA.
PRINT '2. IntegracaoTabela (tabelas liberadas para o CONSULTA_TABELA)';
SELECT * FROM dbo.IntegracaoTabela WITH (NOLOCK) ORDER BY 1;

-- 3 - Programas de webservice controlados.
PRINT '3. ControleWebService';
SELECT ControleWebService_Id,
       RTRIM(ControleWebService_PgmName) AS programa,
       ControleWebService_InicioValidacao,
       ControleWebService_FimValidacao
FROM dbo.ControleWebService WITH (NOLOCK)
ORDER BY 1;

-- 4 - O que o usuario dos webservices ja chamou no gateway e se foi liberado.
-- Mostra o nome exato de cada metodo como o Workflow o registra, e quais chamadas
-- das nossas tentativas foram barradas.
PRINT '4. LogGateway do usuario: metodos chamados, liberados ou nao';
SELECT RTRIM(LogGateway_Metodo) AS metodo,
       LogGateway_Grupo         AS grupo,
       LogGateway_Liberado      AS liberado,
       COUNT(*)                 AS chamadas,
       MAX(LogGateway_Data)     AS ultima_chamada
FROM dbo.LogGateway WITH (NOLOCK)
WHERE LogGateway_Usuario = @UsuarioWS
GROUP BY RTRIM(LogGateway_Metodo), LogGateway_Grupo, LogGateway_Liberado
ORDER BY ultima_chamada DESC;

-- 5 - Todos os metodos que ja passaram pelo gateway, de qualquer usuario. Serve para
-- achar como outras integracoes chamam TMO, tabela de preco, kit e tipo de O.S.
PRINT '5. LogGateway: todos os metodos ja usados nesta base';
SELECT RTRIM(LogGateway_Metodo) AS metodo,
       LogGateway_Grupo         AS grupo,
       COUNT(*)                 AS chamadas,
       SUM(CASE WHEN LogGateway_Liberado = 1 THEN 1 ELSE 0 END) AS liberadas,
       MAX(LogGateway_Data)     AS ultima_chamada
FROM dbo.LogGateway WITH (NOLOCK)
GROUP BY RTRIM(LogGateway_Metodo), LogGateway_Grupo
ORDER BY metodo;

-- 6 - Estrutura do LogWS (214 mil linhas): so as colunas, para decidirmos se vale
-- consultar. Nao le o conteudo, que pode trazer dados de clientes.
PRINT '6. Colunas do LogWS e do IntegracaoTabela';
SELECT TABLE_NAME AS tabela, ORDINAL_POSITION AS ordem, COLUMN_NAME AS coluna,
       DATA_TYPE AS tipo, CHARACTER_MAXIMUM_LENGTH AS tamanho
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME IN ('LogWS', 'IntegracaoTabela')
ORDER BY TABLE_NAME, ORDINAL_POSITION;

PRINT 'Fim.';
