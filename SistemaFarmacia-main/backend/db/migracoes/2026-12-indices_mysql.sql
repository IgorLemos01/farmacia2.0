-- Índices para os relatórios por período e a busca de clientes por telefone — MySQL/MariaDB.
-- Rode UMA vez em um banco que já existia (banco novo já nasce com eles). Pode demorar um pouco em tabelas grandes.
CREATE INDEX idx_clientes_telefone ON clientes (telefone);
CREATE INDEX idx_manipulacoes_data ON manipulacoes (data);
CREATE INDEX idx_receitas_data ON receitas (data_venda);
