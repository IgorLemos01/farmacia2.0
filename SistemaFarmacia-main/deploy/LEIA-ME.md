# Instalação no servidor local (RASCUNHO, NÃO TESTADO)

Estes arquivos ainda **não foram testados de ponta a ponta**. Não use em produção.

- São para uma máquina (ou máquina virtual) **Ubuntu 24.04** dedicada ao sistema.
- **Não formate nem instale em um controlador de domínio.**
- Falta decidir onde o sistema vai rodar e testar o instalador antes do uso.

Arquivos: `instalar.sh` (instalador), `farmacia.service` (API), `nginx.conf` (site),
`backup.sh` e `testar-backup.sh` (backup criptografado do banco).
