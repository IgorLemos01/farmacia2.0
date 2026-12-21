from flask import request
from flask_restx import Namespace, Resource, fields
from app.auth_utils import modulo_required, usuario_atual

from app.routes.campos import InteiroOpcional, TextoOpcional
from app.services.receita_service import ReceitaService

ns = Namespace("receitas", description="Gestão de receitas médicas vinculadas aos clientes")

modelo_receita_entrada = ns.model(
    "ReceitaEntrada",
    {
        "cliente_id": fields.Integer(required=True, example=1, description="ID do paciente/cliente"),
        "data_venda": TextoOpcional(required=False, example="2026-10-23", description="Data do atendimento/venda (AAAA-MM-DD)"),
        "medico_prescritor": TextoOpcional(required=False, example="Dr. Carlos Eduardo (CRM-SE 12345)", description="Médico prescritor (opcional)"),
        "observacoes": TextoOpcional(required=False, example="Tomar após as refeições", description="Instruções adicionais"),
        "farmaceutico_id": InteiroOpcional(
            required=False,
            example=1,
            description=(
                "Farmacêutico responsável (usuário marcado como farmacêutico). OPCIONAL. Se omitido: o usuário logado, "
                "se for farmacêutico; senão o único farmacêutico disponível; senão a ficha sai em branco. "
                "Enviar null (nos dois campos) escolhe 'sem farmacêutico'."
            ),
        ),
        "farmaceutico_cadastro_id": InteiroOpcional(
            required=False, example=1, description="Farmacêutico cadastrado direto na receita (sem acesso ao sistema). Use este OU farmaceutico_id."
        ),
        "itens": fields.List(
            fields.Raw,
            required=True,
            description=(
                "Medicamentos da receita (de 1 a 12). Cada item: {catalogo_id, rms?, laboratorio?, dose?, posologia?, "
                "lote?, validade?, quantidade?}. A descrição vem do catálogo; RMS e laboratório também, a não ser "
                "que sejam enviados no item (correção só nesta receita)."
            ),
        ),
    },
)

modelo_receita_edicao = ns.model(
    "ReceitaEdicao",
    {
        "data_venda": TextoOpcional(required=False, example="2026-10-23"),
        "medico_prescritor": TextoOpcional(required=False, example="Dr. Carlos Eduardo (CRM-SE 12345)"),
        "observacoes": TextoOpcional(required=False, example="Tomar após as refeições"),
        "farmaceutico_id": InteiroOpcional(required=False, example=1, description="Troca o farmacêutico responsável (null = sem farmacêutico)"),
        "farmaceutico_cadastro_id": InteiroOpcional(required=False, example=1, description="Troca por um farmacêutico cadastrado direto na receita"),
        "itens": fields.List(
            fields.Raw,
            required=False,
            description=(
                "Se enviada, substitui os medicamentos. Item novo: {catalogo_id, ...}; item que já existe e "
                "não mudou de medicamento: {id, ...} (mantém a cópia original do catálogo)."
            ),
        ),
    },
)


@ns.route("")
class ReceitaListaCriacao(Resource):
    @modulo_required('receitas', 'dashboard')
    @ns.doc(
        description="Lista receitas médicas registradas, com filtro opcional por paciente/cliente e paginação.",
        security="Bearer",
        params={
            "cliente_id": "Filtrar por ID do cliente específico",
            "pagina": "Número da página (padrão 1)",
            "limite": "Itens por página (padrão 50)",
        },
    )
    def get(self):
        """Listar receitas médicas"""
        cliente_id = request.args.get("cliente_id", type=int)
        pagina = request.args.get("pagina", 1, type=int)
        limite = request.args.get("limite", 50, type=int)

        resultado = ReceitaService.listar(cliente_id=cliente_id, limite=limite, pagina=pagina)
        return resultado, 200

    @modulo_required('receitas')
    @ns.expect(modelo_receita_entrada, validate=True)
    @ns.doc(description="Cadastra uma nova receita médica associada ao paciente.", security="Bearer")
    def post(self):
        """Cadastrar nova receita"""
        dados = ns.payload
        try:
            receita = ReceitaService.cadastrar(dados, ator=usuario_atual())
            return {"mensagem": "Receita registrada com sucesso.", "receita": receita.to_dict()}, 201
        except ValueError as e:
            ns.abort(400, str(e))


@ns.route("/<int:id>")
@ns.param("id", "ID da receita")
class ReceitaDetalhe(Resource):
    @modulo_required('receitas', 'dashboard')
    @ns.doc(description="Obtém detalhes de uma receita médica.", security="Bearer")
    def get(self, id):
        """Obter receita por ID"""
        receita = ReceitaService.obter_por_id(id)
        if not receita:
            ns.abort(404, "Receita não encontrada.")
        return receita.to_dict(), 200

    @modulo_required('receitas')
    @ns.expect(modelo_receita_edicao, validate=False)
    @ns.doc(description="Atualiza dados de uma receita médica existente.", security="Bearer")
    def put(self, id):
        """Atualizar receita"""
        dados = ns.payload
        try:
            receita = ReceitaService.atualizar(id, dados or {})
            return {"mensagem": "Receita atualizada com sucesso.", "receita": receita.to_dict()}, 200
        except LookupError as e:
            ns.abort(404, str(e))
        except ValueError as e:
            ns.abort(400, str(e))

    @modulo_required('receitas')
    @ns.doc(description="Exclui uma receita médica.", security="Bearer")
    def delete(self, id):
        """Excluir receita"""
        try:
            ReceitaService.deletar(id)
            return {"mensagem": "Receita excluída com sucesso."}, 200
        except LookupError as e:
            ns.abort(404, str(e))
        except ValueError as e:
            ns.abort(400, str(e))
