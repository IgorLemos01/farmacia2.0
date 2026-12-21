-- Farmacêutico cadastrado na tela de receitas (sem acesso ao sistema) — MySQL/MariaDB.
-- Faça backup e rode UMA vez em um banco que já existia. Banco novo: nada a fazer.
CREATE TABLE IF NOT EXISTS farmaceuticos (
    id                    INT          NOT NULL AUTO_INCREMENT,
    nome                  VARCHAR(120) NOT NULL,
    cargo                 VARCHAR(80)  NULL,
    registro_profissional VARCHAR(40)  NOT NULL,
    ativo                 TINYINT(1)   NOT NULL DEFAULT 1,
    criado_em             DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE receitas ADD COLUMN farmaceutico_cadastro_id INT NULL AFTER farmaceutico_id;
ALTER TABLE receitas ADD CONSTRAINT fk_receitas_farmaceutico_cadastro
    FOREIGN KEY (farmaceutico_cadastro_id) REFERENCES farmaceuticos (id);
