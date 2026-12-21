import datetime
from decimal import Decimal

from app.extensions import db
from app.utils import agora_utc

STATUS = ("Pendente", "Aprovado", "Recusado")


class Orcamento(db.Model):
    """
    Orçamento de um cliente (exames, manipulação ou qualquer outro serviço), com PDF gerado na tela.

    Campos:
        cliente_id    — FK para clientes (NOT NULL).
        data          — Data de emissão.
        validade_dias — Por quantos dias o orçamento vale (a partir de `data`).
        desconto      — Desconto em reais, abatido da soma dos itens.
        valor         — Total final (soma dos itens − desconto), guardado para consultas.
        status        — Pendente, Aprovado ou Recusado.
        observacoes   — Texto livre que sai no PDF (prazo de entrega, condições...).
        itens         — Linhas do orçamento (tabela `orcamento_itens`).
    """

    __tablename__ = "orcamentos"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    cliente_id = db.Column(db.Integer, db.ForeignKey("clientes.id"), nullable=False, index=True)
    data = db.Column(db.Date, nullable=False, default=datetime.date.today, index=True)
    validade_dias = db.Column(db.Integer, nullable=False, default=7)
    desconto = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    valor = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    status = db.Column(db.Enum(*STATUS), nullable=False, default="Pendente")
    observacoes = db.Column(db.Text, nullable=True)
    criado_em = db.Column(db.DateTime, nullable=False, default=agora_utc)

    cliente = db.relationship("Cliente", back_populates="orcamentos")
    itens = db.relationship(
        "OrcamentoItem",
        back_populates="orcamento",
        cascade="all, delete-orphan",
        order_by="OrcamentoItem.ordem",
        lazy="selectin",
    )

    @property
    def subtotal(self) -> Decimal:
        return sum((i.subtotal for i in self.itens), Decimal("0.00"))

    def recalcular_total(self) -> None:
        self.valor = self.subtotal - Decimal(self.desconto or 0)

    def to_dict(self):
        validade = self.data + datetime.timedelta(days=self.validade_dias) if self.data else None
        return {
            "id": self.id,
            "cliente_id": self.cliente_id,
            "cliente_nome": self.cliente.nome if self.cliente else None,
            "cliente_telefone": self.cliente.telefone if self.cliente else None,
            "data": self.data.isoformat() if self.data else None,
            "validade_dias": self.validade_dias,
            "valido_ate": validade.isoformat() if validade else None,
            "itens": [i.to_dict() for i in self.itens],
            "quantidade_itens": len(self.itens),
            "subtotal": float(self.subtotal),
            "desconto": float(self.desconto or 0),
            "valor": float(self.valor or 0),
            "status": self.status,
            "observacoes": self.observacoes,
            "criado_em": self.criado_em.isoformat(),
        }

    def __repr__(self):
        return f"<Orcamento id={self.id} cliente_id={self.cliente_id}>"


class OrcamentoItem(db.Model):
    """Uma linha do orçamento: descrição livre (ex.: um exame do catálogo ou uma fórmula), quantidade e valor unitário."""

    __tablename__ = "orcamento_itens"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    orcamento_id = db.Column(db.Integer, db.ForeignKey("orcamentos.id", ondelete="CASCADE"), nullable=False, index=True)
    ordem = db.Column(db.Integer, nullable=False, default=0)
    nome = db.Column(db.String(300), nullable=False)
    quantidade = db.Column(db.Integer, nullable=False, default=1)
    valor = db.Column(db.Numeric(10, 2), nullable=False, default=0)  # valor unitário

    orcamento = db.relationship("Orcamento", back_populates="itens")

    @property
    def subtotal(self) -> Decimal:
        return Decimal(self.valor) * int(self.quantidade)

    def to_dict(self):
        return {
            "id": self.id,
            "nome": self.nome,
            "quantidade": self.quantidade,
            "valor": float(self.valor),
            "subtotal": float(self.subtotal),
        }
