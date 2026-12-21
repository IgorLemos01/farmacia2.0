from flask import request
from flask_restx import Namespace, Resource, fields

from app.auth_utils import modulo_required
from app.models.orcamento import STATUS
from app.routes.campos import NumeroOpcional, TextoOpcional
from app.services.orcamento_service import OrcamentoService

ns = Namespace("orcamentos", description="Orçamentos de clientes (com PDF gerado na tela)")

_DESCRICAO_ITENS = (
    "Linhas do orçamento (1 a 40): {nome, quantidade?, valor}. `valor` é o preço unitário; "
    "`quantidade` vale 1 se omitida. Na edição, a lista enviada substitui a anterior."
)

modelo_orcamento_entrada = ns.model(
    "OrcamentoEntrada",
    {
        "cliente_id": fields.Integer(required=True, example=1, description="ID do cliente"),
        "itens": fields.List(fields.Raw, required=True, description=_DESCRICAO_ITENS,
                             example=[{"nome": "Hemograma completo", "quantidade": 1, "valor": 13}]),
        "data": TextoOpcional(required=False, example="2026-12-21", description="Data do orçamento (AAAA-MM-DD)"),
        "validade_dias": fields.Integer(required=False, example=7, description="Validade em dias (1 a 365; padrão 7)"),
        "desconto": NumeroOpcional(required=False, example=0, description="Desconto em reais"),
        "status": TextoOpcional(required=False, example="Pendente", description=" | ".join(STATUS)),
        "observacoes": TextoOpcional(required=False, example="Prazo de entrega: 5 dias úteis."),
    },
)

modelo_orcamento_edicao = ns.model(
    "OrcamentoEdicao",
    {
        "itens": fields.List(fields.Raw, required=False, description=_DESCRICAO_ITENS),
        "data": TextoOpcional(required=False, example="2026-12-21"),
        "validade_dias": fields.Integer(required=False, example=7),
        "desconto": NumeroOpcional(required=False, example=0),
        "status": TextoOpcional(required=False, example="Aprovado", description=" | ".join(STATUS)),
        "observacoes": TextoOpcional(required=False),
    },
)


@ns.route("")
class OrcamentoListaCriacao(Resource):
    @modulo_required("orcamentos")
    @ns.doc(
        description="Lista orçamentos, com filtros opcionais por cliente e situação, e paginação.",
        security="Bearer",
        params={
            "cliente_id": "Filtrar por ID do cliente",
            "status": " | ".join(STATUS),
            "pagina": "Número da página (padrão 1)",
            "limite": "Itens por página (padrão 50)",
        },
    )
    def get(self):
        """Listar orçamentos"""
        try:
            return OrcamentoService.listar(
                cliente_id=request.args.get("cliente_id", type=int),
                status=request.args.get("status") or None,
                limite=request.args.get("limite", 50, type=int),
                pagina=request.args.get("pagina", 1, type=int),
            ), 200
        except ValueError as e:
            ns.abort(400, str(e))

    @modulo_required("orcamentos")
    @ns.expect(modelo_orcamento_entrada, validate=True)
    @ns.doc(description="Registra um orçamento; o total é calculado pelo servidor.", security="Bearer")
    def post(self):
        """Registrar orçamento"""
        try:
            orcamento = OrcamentoService.cadastrar(ns.payload)
            return {"mensagem": "Orçamento registrado com sucesso.", "orcamento": orcamento.to_dict()}, 201
        except ValueError as e:
            ns.abort(400, str(e))


@ns.route("/<int:id>")
@ns.param("id", "ID do orçamento")
class OrcamentoDetalhe(Resource):
    @modulo_required("orcamentos")
    @ns.doc(description="Obtém um orçamento.", security="Bearer")
    def get(self, id):
        """Obter orçamento por ID"""
        orcamento = OrcamentoService.obter_por_id(id)
        if not orcamento:
            ns.abort(404, "Orçamento não encontrado.")
        return orcamento.to_dict(), 200

    @modulo_required("orcamentos")
    @ns.expect(modelo_orcamento_edicao, validate=False)
    @ns.doc(description="Atualiza itens, data, validade, desconto, situação e/ou observações.", security="Bearer")
    def put(self, id):
        """Atualizar orçamento"""
        try:
            orcamento = OrcamentoService.atualizar(id, ns.payload)
            return {"mensagem": "Orçamento atualizado com sucesso.", "orcamento": orcamento.to_dict()}, 200
        except LookupError as e:
            ns.abort(404, str(e))
        except ValueError as e:
            ns.abort(400, str(e))

    @modulo_required("orcamentos")
    @ns.doc(description="Exclui um orçamento.", security="Bearer")
    def delete(self, id):
        """Excluir orçamento"""
        try:
            OrcamentoService.deletar(id)
            return {"mensagem": "Orçamento excluído com sucesso."}, 200
        except LookupError as e:
            ns.abort(404, str(e))
