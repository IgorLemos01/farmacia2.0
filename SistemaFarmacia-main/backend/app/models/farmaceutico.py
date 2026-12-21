from app.extensions import db
from app.utils import agora_utc


class Farmaceutico(db.Model):
    """
    Farmacêutico cadastrado direto na tela de receitas, sem acesso ao sistema (sem e-mail nem senha).

    Serve para quem assina receitas mas não usa o sistema (ex.: o farmacêutico do outro turno).
    Quem tem login continua sendo cadastrado em Configurações → Usuários, marcado como farmacêutico.
    A receita guarda uma CÓPIA do nome, cargo e CRF, então mudar ou desativar o cadastro depois não altera receitas emitidas.
    """

    __tablename__ = "farmaceuticos"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    nome = db.Column(db.String(120), nullable=False)
    cargo = db.Column(db.String(80), nullable=True)
    registro_profissional = db.Column(db.String(40), nullable=False)  # CRF
    ativo = db.Column(db.Boolean, nullable=False, default=True)
    criado_em = db.Column(db.DateTime, nullable=False, default=agora_utc)

    def __repr__(self):
        return f"<Farmaceutico {self.nome}>"
