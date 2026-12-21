import datetime
from decimal import Decimal

from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models.cliente import Cliente
from app.models.orcamento import STATUS, Orcamento, OrcamentoItem
from app.utils import parse_data, parse_valor, texto_obrigatorio, texto_opcional

MAX_ITENS = 40
MAX_QUANTIDADE = 999
VALIDADE_PADRAO = 7
VALIDADE_MAXIMA = 365


def _inteiro(valor, rotulo: str, minimo: int, maximo: int) -> int:
    if isinstance(valor, bool) or not isinstance(valor, (int, str)):
        raise ValueError(f"{rotulo} inválido.")
    try:
        numero = int(valor)
    except ValueError:
        raise ValueError(f"{rotulo} inválido.")
    if not minimo <= numero <= maximo:
        raise ValueError(f"{rotulo} deve ficar entre {minimo} e {maximo}.")
    return numero


def _montar_itens(itens) -> list[OrcamentoItem]:
    if not isinstance(itens, list) or not itens:
        raise ValueError("Adicione pelo menos um item ao orçamento.")
    if len(itens) > MAX_ITENS:
        raise ValueError(f"Um orçamento pode ter no máximo {MAX_ITENS} itens.")
    novos = []
    for posicao, bruto in enumerate(itens, start=1):
        if not isinstance(bruto, dict):
            raise ValueError(f"Item {posicao}: formato inválido.")
        try:
            nome = texto_obrigatorio(bruto.get("nome"), "Descrição")
            if len(nome) > 300:
                raise ValueError("A descrição deve ter no máximo 300 caracteres.")
            quantidade = _inteiro(bruto.get("quantidade", 1), "Quantidade", 1, MAX_QUANTIDADE)
            valor = parse_valor(bruto.get("valor"), "Valor")
        except ValueError as e:
            raise ValueError(f"Item {posicao}: {e}")
        novos.append(OrcamentoItem(ordem=posicao, nome=nome, quantidade=quantidade, valor=valor))
    return novos


def _desconto(valor) -> Decimal:
    if valor in (None, ""):
        return Decimal("0.00")
    return parse_valor(valor, "Desconto")


def _status(valor) -> str:
    if valor not in STATUS:
        raise ValueError(f"Situação inválida. Use: {', '.join(STATUS)}.")
    return valor


def _conferir_desconto(orcamento: Orcamento) -> None:
    if Decimal(orcamento.desconto or 0) > orcamento.subtotal:
        raise ValueError("O desconto não pode ser maior que a soma dos itens.")


class OrcamentoService:
    """Regras de negócio dos orçamentos (cada um com vários itens, desconto, validade e situação)."""

    @staticmethod
    def listar(cliente_id: int = None, status: str = None, limite: int = 50, pagina: int = 1):
        query = Orcamento.query.options(joinedload(Orcamento.cliente))
        if cliente_id:
            query = query.filter_by(cliente_id=cliente_id)
        if status:
            query = query.filter_by(status=_status(status))
        query = query.order_by(Orcamento.data.desc(), Orcamento.id.desc())
        paginacao = query.paginate(page=pagina, per_page=max(1, min(limite or 50, 200)), error_out=False)
        return {
            "total": paginacao.total,
            "paginas": paginacao.pages,
            "pagina_atual": paginacao.page,
            "itens": [o.to_dict() for o in paginacao.items],
        }

    @staticmethod
    def obter_por_id(orcamento_id: int) -> Orcamento:
        return db.session.get(Orcamento, orcamento_id)

    @staticmethod
    def cadastrar(dados: dict) -> Orcamento:
        cliente_id = dados.get("cliente_id")
        if not cliente_id:
            raise ValueError("O ID do cliente (cliente_id) é obrigatório.")
        if not db.session.get(Cliente, cliente_id):
            raise ValueError(f"Cliente com ID {cliente_id} não encontrado.")

        validade = dados.get("validade_dias")
        orcamento = Orcamento(
            cliente_id=cliente_id,
            data=parse_data(dados.get("data"), "Data do orçamento") or datetime.date.today(),
            validade_dias=VALIDADE_PADRAO if validade in (None, "") else _inteiro(validade, "Validade", 1, VALIDADE_MAXIMA),
            desconto=_desconto(dados.get("desconto")),
            status=_status(dados.get("status") or "Pendente"),
            observacoes=texto_opcional(dados.get("observacoes"), 5000, "Observações"),
            itens=_montar_itens(dados.get("itens")),
        )
        _conferir_desconto(orcamento)
        orcamento.recalcular_total()
        db.session.add(orcamento)
        db.session.commit()
        return orcamento

    @staticmethod
    def atualizar(orcamento_id: int, dados: dict) -> Orcamento:
        orcamento = db.session.get(Orcamento, orcamento_id)
        if not orcamento:
            raise LookupError("Orçamento não encontrado.")
        dados = dados or {}

        # Valida tudo antes de alterar qualquer campo.
        itens = _montar_itens(dados["itens"]) if "itens" in dados else None
        mudancas = {}
        if "data" in dados and dados["data"]:
            mudancas["data"] = parse_data(dados["data"], "Data do orçamento")
        if "validade_dias" in dados and dados["validade_dias"] not in (None, ""):
            mudancas["validade_dias"] = _inteiro(dados["validade_dias"], "Validade", 1, VALIDADE_MAXIMA)
        if "desconto" in dados:
            mudancas["desconto"] = _desconto(dados["desconto"])
        if "status" in dados:
            mudancas["status"] = _status(dados["status"])
        if "observacoes" in dados:
            mudancas["observacoes"] = texto_opcional(dados["observacoes"], 5000, "Observações")

        # Confere o desconto contra a lista de itens que vai ficar (nova ou atual)
        soma = sum((i.subtotal for i in (itens if itens is not None else orcamento.itens)), Decimal("0.00"))
        if mudancas.get("desconto", orcamento.desconto) > soma:
            raise ValueError("O desconto não pode ser maior que a soma dos itens.")

        for campo, valor in mudancas.items():
            setattr(orcamento, campo, valor)
        if itens is not None:
            orcamento.itens = itens  # os antigos são apagados (delete-orphan)
        orcamento.recalcular_total()
        db.session.commit()
        return orcamento

    @staticmethod
    def deletar(orcamento_id: int):
        orcamento = db.session.get(Orcamento, orcamento_id)
        if not orcamento:
            raise LookupError("Orçamento não encontrado.")
        db.session.delete(orcamento)
        db.session.commit()
