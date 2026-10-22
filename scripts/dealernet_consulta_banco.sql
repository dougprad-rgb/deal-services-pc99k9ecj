-- =====================================================================================
-- Dealernet Workflow - consultas de descoberta para a integracao do Dealsys Services
-- Banco: SQL Server do Workflow. Rodar primeiro na HOMOLOGACAO.
--
-- SOMENTE LEITURA: nas tabelas do Workflow o script so faz SELECT; nao cria, altera nem
-- apaga nada. A unica coisa que ele cria e uma tabela temporaria (#achados) na tempdb,
-- que some ao final ou ao fechar a conexao.
-- Usa leitura sem bloqueio (READ UNCOMMITTED) para nao travar quem esta usando o sistema.
--
-- O que ele responde:
-- Parte 1 - onde o Workflow guarda os webservices liberados ao usuario, os metodos do
--         QUERYRETURN e as tabelas aceitas pelo CONSULTA_TABELA (nomes internos).
-- Parte 2 - tipos de O.S. (codigo, sigla, descricao) e em quais empresas valem.
-- Parte 3 - kits, com marca, familia/modelo, km e itens (TMO e pecas).
-- Parte 4 - estrutura das tabelas encontradas, para montarmos as consultas definitivas.
--
-- Como usar: ajuste as tres variaveis abaixo e execute o script inteiro. Cada bloco e
-- independente; se uma tabela nao existir com o nome previsto, o bloco apenas avisa.
-- Envie de volta os resultados das Partes 1 e 4 (ou todos, se puder).
-- =====================================================================================

SET NOCOUNT ON;
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;

DECLARE @Empresa        INT          = 3;                   -- codigo da empresa no Workflow
DECLARE @UsuarioWS      VARCHAR(60)  = 'dealsys.oficina';   -- usuario dos webservices
DECLARE @TextoProcurado VARCHAR(60)  = 'ListarMarca';       -- nome de um WS liberado ao usuario

-- -------------------------------------------------------------------------------------
-- PARTE 1 - Onde ficam os webservices, metodos e tabelas liberadas
-- -------------------------------------------------------------------------------------

PRINT '1.1 Tabelas cujo nome sugere cadastro de webservice / integracao';
SELECT t.name AS tabela, p.rows AS linhas
FROM sys.tables t
JOIN sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0, 1)
WHERE t.name LIKE '%WebServ%'
   OR t.name LIKE '%WS%'
   OR t.name LIKE '%Gateway%'
   OR t.name LIKE '%Metodo%'
   OR t.name LIKE '%Consulta%'
   OR t.name LIKE '%Query%'
   OR t.name LIKE '%IntegracaoTabela%'
ORDER BY t.name;

PRINT '1.2 Colunas cujo nome sugere webservice / metodo / consulta';
SELECT c.TABLE_NAME AS tabela, c.COLUMN_NAME AS coluna, c.DATA_TYPE AS tipo
FROM INFORMATION_SCHEMA.COLUMNS c
WHERE c.COLUMN_NAME LIKE '%WebServ%'
   OR c.COLUMN_NAME LIKE '%WSMetodo%'
   OR c.COLUMN_NAME LIKE '%Metodo%Nome%'
   OR c.COLUMN_NAME LIKE '%Gateway%'
   OR c.COLUMN_NAME LIKE '%QueryReturn%'
ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION;

-- 1.3 Procura o texto @TextoProcurado em todas as colunas de texto das tabelas pequenas
-- (ate 50 mil linhas). E assim que se acha a tabela de cadastro dos webservices sem
-- conhecer o nome dela. Rode de novo trocando @TextoProcurado por:
--   'FamiliaVeiculo'  -> acha a lista de tabelas aceitas pelo CONSULTA_TABELA
--   'TMO'             -> ajuda a achar o nome interno do "tmo por marca"
PRINT '1.3 Onde aparece o texto procurado';
IF OBJECT_ID('tempdb..#achados') IS NOT NULL DROP TABLE #achados;
CREATE TABLE #achados (tabela SYSNAME, coluna SYSNAME, ocorrencias INT);

DECLARE @tabela SYSNAME, @coluna SYSNAME, @sql NVARCHAR(MAX);
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
    SELECT t.name, c.name
    FROM sys.tables t
    JOIN sys.columns c    ON c.object_id = t.object_id
    JOIN sys.types ty     ON ty.user_type_id = c.user_type_id
    JOIN sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0, 1)
    WHERE ty.name IN ('varchar', 'nvarchar', 'char', 'nchar')
      AND c.max_length <> -1          -- ignora (max): textos longos, XML, imagens em base64
      AND c.max_length >= 8
      AND p.rows BETWEEN 1 AND 50000;
OPEN cur;
FETCH NEXT FROM cur INTO @tabela, @coluna;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @sql = N'INSERT INTO #achados SELECT ' + QUOTENAME(@tabela, '''') + N', ' + QUOTENAME(@coluna, '''')
             + N', COUNT(*) FROM ' + QUOTENAME(@tabela) + N' WITH (NOLOCK) WHERE ' + QUOTENAME(@coluna)
             + N' LIKE ''%'' + @txt + ''%'' HAVING COUNT(*) > 0';
    BEGIN TRY
        EXEC sp_executesql @sql, N'@txt VARCHAR(60)', @txt = @TextoProcurado;
    END TRY
    BEGIN CATCH
        -- coluna calculada, tipo incompativel etc.: segue para a proxima
    END CATCH;
    FETCH NEXT FROM cur INTO @tabela, @coluna;
END
CLOSE cur;
DEALLOCATE cur;

SELECT * FROM #achados ORDER BY tabela, coluna;

-- 1.4 Para cada tabela achada acima, mostra as linhas que contem o texto. E aqui que
-- aparecem o nome interno do metodo, a URL/programa e a consulta SQL associada.
PRINT '1.4 Linhas que contem o texto procurado';
DECLARE cur2 CURSOR LOCAL FAST_FORWARD FOR SELECT tabela, coluna FROM #achados;
OPEN cur2;
FETCH NEXT FROM cur2 INTO @tabela, @coluna;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @sql = N'SELECT TOP 20 ' + QUOTENAME(@tabela, '''') + N' AS tabela, * FROM ' + QUOTENAME(@tabela)
             + N' WITH (NOLOCK) WHERE ' + QUOTENAME(@coluna) + N' LIKE ''%'' + @txt + ''%''';
    EXEC sp_executesql @sql, N'@txt VARCHAR(60)', @txt = @TextoProcurado;
    FETCH NEXT FROM cur2 INTO @tabela, @coluna;
END
CLOSE cur2;
DEALLOCATE cur2;

PRINT '1.5 Cadastro do usuario dos webservices';
IF OBJECT_ID('dbo.Usuario') IS NOT NULL
    EXEC sp_executesql
        N'SELECT * FROM dbo.Usuario WITH (NOLOCK) WHERE Usuario_Identificador = @u',
        N'@u VARCHAR(60)', @u = @UsuarioWS;
ELSE
    PRINT '   Tabela Usuario nao encontrada com esse nome.';

-- -------------------------------------------------------------------------------------
-- PARTE 2 - Tipos de O.S.
-- -------------------------------------------------------------------------------------

PRINT '2.1 Tabelas que tem a coluna TipoOS_Codigo (para confirmar os nomes)';
SELECT c.TABLE_NAME AS tabela, COUNT(*) AS colunas
FROM INFORMATION_SCHEMA.COLUMNS c
WHERE c.TABLE_NAME IN (SELECT TABLE_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE COLUMN_NAME = 'TipoOS_Codigo')
  AND c.TABLE_NAME LIKE 'TipoOS%'
GROUP BY c.TABLE_NAME
ORDER BY c.TABLE_NAME;

PRINT '2.2 Tipos de O.S. cadastrados';
IF OBJECT_ID('dbo.TipoOS') IS NOT NULL
    SELECT * FROM dbo.TipoOS WITH (NOLOCK) ORDER BY 1;
ELSE
    PRINT '   Tabela TipoOS nao encontrada com esse nome: veja o resultado 2.1.';

PRINT '2.3 Tipos de O.S. liberados para a empresa';
IF OBJECT_ID('dbo.TipoOSEmp') IS NOT NULL
BEGIN
    DECLARE @colEmp SYSNAME =
        (SELECT TOP 1 COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
          WHERE TABLE_NAME = 'TipoOSEmp' AND COLUMN_NAME LIKE '%Emp%Cod%' ORDER BY ORDINAL_POSITION);
    IF @colEmp IS NOT NULL
    BEGIN
        SET @sql = N'SELECT * FROM dbo.TipoOSEmp WITH (NOLOCK) WHERE ' + QUOTENAME(@colEmp) + N' = @e ORDER BY 1';
        EXEC sp_executesql @sql, N'@e INT', @e = @Empresa;
    END
    ELSE
        SELECT TOP 200 * FROM dbo.TipoOSEmp WITH (NOLOCK);
END
ELSE
    PRINT '   Tabela TipoOSEmp nao encontrada com esse nome: veja o resultado 2.1.';

-- -------------------------------------------------------------------------------------
-- PARTE 3 - Kits
-- -------------------------------------------------------------------------------------

PRINT '3.1 Tabelas de kit (todas as que comecam com Kit) e quantidade de linhas';
SELECT t.name AS tabela, p.rows AS linhas
FROM sys.tables t
JOIN sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0, 1)
WHERE t.name LIKE 'Kit%' OR t.name LIKE 'GrupoKit%'
ORDER BY t.name;

PRINT '3.2 Kits (cabecalho): codigo, descricao, marca, km, validade';
IF OBJECT_ID('dbo.Kit') IS NOT NULL
    SELECT TOP 500 * FROM dbo.Kit WITH (NOLOCK) ORDER BY 1 DESC;
ELSE
    PRINT '   Tabela Kit nao encontrada com esse nome: veja o resultado 3.1.';

PRINT '3.3 Kit x familia de veiculo (e o vinculo do kit com o modelo)';
IF OBJECT_ID('dbo.KitFamilia') IS NOT NULL
    SELECT TOP 500 * FROM dbo.KitFamilia WITH (NOLOCK) ORDER BY 1 DESC;
ELSE
    PRINT '   Tabela KitFamilia nao encontrada com esse nome: veja o resultado 3.1.';

PRINT '3.4 Kit x modelo de veiculo, se existir';
IF OBJECT_ID('dbo.KitModelo') IS NOT NULL
    SELECT TOP 500 * FROM dbo.KitModelo WITH (NOLOCK) ORDER BY 1 DESC;
ELSE
    PRINT '   Tabela KitModelo nao encontrada com esse nome: veja o resultado 3.1.';

PRINT '3.5 Servicos (TMO) do kit';
IF OBJECT_ID('dbo.KitTMO') IS NOT NULL
    SELECT TOP 500 * FROM dbo.KitTMO WITH (NOLOCK) ORDER BY 1 DESC;
ELSE
    PRINT '   Tabela KitTMO nao encontrada com esse nome: veja o resultado 3.1.';

PRINT '3.6 Pecas do kit';
IF OBJECT_ID('dbo.KitTMOProduto') IS NOT NULL
    SELECT TOP 500 * FROM dbo.KitTMOProduto WITH (NOLOCK) ORDER BY 1 DESC;
ELSE
    PRINT '   Tabela KitTMOProduto nao encontrada com esse nome: veja o resultado 3.1.';

PRINT '3.7 Marcas e familias de veiculo (para traduzir os codigos dos kits)';
IF OBJECT_ID('dbo.Marca') IS NOT NULL
    SELECT * FROM dbo.Marca WITH (NOLOCK) ORDER BY 1;
IF OBJECT_ID('dbo.FamiliaVeiculo') IS NOT NULL
    SELECT TOP 2000 * FROM dbo.FamiliaVeiculo WITH (NOLOCK) ORDER BY 1;

-- -------------------------------------------------------------------------------------
-- PARTE 4 - Estrutura das tabelas (colunas e tipos)
-- Com isto montamos as consultas definitivas sem precisar adivinhar nomes de coluna.
-- -------------------------------------------------------------------------------------

PRINT '4.1 Colunas das tabelas de Tipo de O.S., kit, TMO e tabela de preco';
SELECT c.TABLE_NAME AS tabela, c.ORDINAL_POSITION AS ordem, c.COLUMN_NAME AS coluna,
       c.DATA_TYPE AS tipo, c.CHARACTER_MAXIMUM_LENGTH AS tamanho, c.IS_NULLABLE AS aceita_nulo
FROM INFORMATION_SCHEMA.COLUMNS c
WHERE c.TABLE_NAME LIKE 'TipoOS%'
   OR c.TABLE_NAME LIKE 'Kit%'
   OR c.TABLE_NAME LIKE 'GrupoKit%'
   OR c.TABLE_NAME IN ('TMO', 'TMOTempo', 'TMOEmpresa', 'TabelaPreco', 'TabelaPrecoEmpresa',
                       'ProdutoPreco', 'Marca', 'FamiliaVeiculo', 'ModeloVeiculo')
ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION;

IF OBJECT_ID('tempdb..#achados') IS NOT NULL DROP TABLE #achados;
PRINT 'Fim.';
