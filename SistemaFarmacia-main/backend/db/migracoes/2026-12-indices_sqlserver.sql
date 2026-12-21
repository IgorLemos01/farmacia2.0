-- Índices para os relatórios por período e a busca de clientes por telefone — SQL Server.
-- Rode UMA vez em um banco que já existia (banco novo já nasce com eles).
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = N'idx_clientes_telefone')
    CREATE NONCLUSTERED INDEX idx_clientes_telefone ON clientes(telefone);
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = N'idx_manipulacoes_data')
    CREATE NONCLUSTERED INDEX idx_manipulacoes_data ON manipulacoes(data);
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = N'idx_receitas_data')
    CREATE NONCLUSTERED INDEX idx_receitas_data ON receitas(data_venda);
GO
