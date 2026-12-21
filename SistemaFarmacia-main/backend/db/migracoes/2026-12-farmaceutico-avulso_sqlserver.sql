-- Farmacêutico cadastrado na tela de receitas (sem acesso ao sistema) — SQL Server.
-- Faça backup e rode UMA vez em um banco que já existia. Banco novo: nada a fazer.
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = N'farmaceuticos')
BEGIN
    CREATE TABLE farmaceuticos (
        id                    INT IDENTITY(1,1)  NOT NULL,
        nome                  NVARCHAR(120)      NOT NULL,
        cargo                 NVARCHAR(80)       NULL,
        registro_profissional NVARCHAR(40)       NOT NULL,
        ativo                 BIT                NOT NULL DEFAULT 1,
        criado_em             DATETIME           NOT NULL DEFAULT GETDATE(),
        CONSTRAINT pk_farmaceuticos PRIMARY KEY (id)
    );
END
GO

IF COL_LENGTH('receitas', 'farmaceutico_cadastro_id') IS NULL
BEGIN
    ALTER TABLE receitas ADD farmaceutico_cadastro_id INT NULL;
    ALTER TABLE receitas ADD CONSTRAINT fk_receitas_farmaceutico_cadastro
        FOREIGN KEY (farmaceutico_cadastro_id) REFERENCES farmaceuticos(id);
END
GO
