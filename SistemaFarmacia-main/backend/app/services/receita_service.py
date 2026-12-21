import datetime

from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models.catalogo_medicamento import CatalogoMedicamento
from app.models.cliente import Cliente
from app.models.farmaceutico import Farmaceutico
from app.models.receita import Receita, ReceitaItem
from app.models.usuario import Usuario
from app.services.catalogo_medicamento_service import normalizar_laboratorio, normalizar_rms
from app.utils import parse_data, texto_opcional

MAX_ITENS = 12  # a ficha impressa (tamanho cheque) leva 3 por folha; acima disso gera mais folhas


def _quantidade(valor, posicao: int):
    if valor is None or valor == "":
        return None
    if isinstance(valor, bool):
        raise ValueError(f"Medicamento {posicao}: quantidade inválida.")
    try:
        numero = int(valor)
    except (TypeError, ValueError):
        raise ValueError(f"Medicamento {posicao}: a quantidade deve ser um número inteiro maior que zero.")
    if str(valor).strip() != str(numero) or not 1 <= numero <= 9999:
        raise ValueError(f"Medicamento {posicao}: a quantidade deve ser um número inteiro maior que zero.")
    return numero


def _texto(valor, maximo: int, rotulo: str, posicao: int):
    try:
        return texto_opcional(valor, maximo, rotulo)
    except ValueError as e:
        raise ValueError(f"Medicamento {posicao}: {e}")


def _montar_itens(itens, receita_atual: Receita | None = None) -> list[ReceitaItem]:
    """
    Converte a lista enviada pelo cliente em ReceitaItem.

    Cada medicamento vem do catálogo (`catalogo_id`), e RMS/descrição/laboratório são
    copiados dele. Ao editar uma receita, `id` de um item já existente mantém a cópia
    original, mesmo que o catálogo tenha mudado depois.

    `rms` e `laboratorio`, quando enviados no item, substituem os do catálogo só nesta
    receita (a caixa entregue pode ser de outro fabricante). O catálogo não muda.
    Dose e posologia são opcionais (o nome comercial costuma já trazer a dosagem).
    """
    if not isinstance(itens, list) or not itens:
        raise ValueError("Adicione pelo menos um medicamento à receita.")
    if len(itens) > MAX_ITENS:
        raise ValueError(f"Uma receita pode ter no máximo {MAX_ITENS} medicamentos.")

    existentes = {i.id: i for i in receita_atual.itens} if receita_atual else {}
    novos = []

    for posicao, bruto in enumerate(itens, start=1):
        if not isinstance(bruto, dict):
            raise ValueError(f"Medicamento {posicao}: formato inválido.")

        catalogo_id = bruto.get("catalogo_id")
        if catalogo_id is not None:
            valido = isinstance(catalogo_id, int) and not isinstance(catalogo_id, bool)
            medicamento = db.session.get(CatalogoMedicamento, catalogo_id) if valido else None
            if medicamento is None or not medicamento.ativo:
                raise ValueError(f"Medicamento {posicao}: escolha um medicamento da lista do catálogo.")
            copia = (medicamento.descricao, medicamento.rms, medicamento.laboratorio)
        elif bruto.get("id") in existentes:
            antigo = existentes[bruto["id"]]
            copia = (antigo.medicamento, antigo.rms, antigo.laboratorio)
        else:
            raise ValueError(f"Medicamento {posicao}: escolha um medicamento da lista do catálogo.")

        rms, laboratorio = copia[1], copia[2]
        try:
            if "rms" in bruto:
                rms = normalizar_rms(bruto.get("rms"))
            if "laboratorio" in bruto:
                laboratorio = normalizar_laboratorio(bruto.get("laboratorio"))
        except ValueError as e:
            raise ValueError(f"Medicamento {posicao}: {e}")

        novos.append(
            ReceitaItem(
                ordem=posicao,
                medicamento=copia[0],
                rms=rms,
                laboratorio=laboratorio,
                dose=_texto(bruto.get("dose"), 60, "Dose", posicao),
                posologia=_texto(bruto.get("posologia"), 200, "Posologia", posicao),
                lote=_texto(bruto.get("lote"), 60, "Lote", posicao),
                validade=_texto(bruto.get("validade"), 20, "Validade", posicao),
                quantidade=_quantidade(bruto.get("quantidade"), posicao),
            )
        )
    return novos


def farmaceuticos_ativos() -> list[Usuario]:
    return (
        Usuario.query.filter_by(ativo=True, farmaceutico=True)
        .order_by(Usuario.nome.asc())
        .all()
    )


def farmaceuticos_avulsos_ativos() -> list[Farmaceutico]:
    return Farmaceutico.query.filter_by(ativo=True).order_by(Farmaceutico.nome.asc()).all()


def _ficha(usuario=None, avulso=None) -> dict:
    return {
        "id": usuario.id if usuario else avulso.id,
        "chave": str(usuario.id) if usuario else f"c{avulso.id}",
        "nome": (usuario or avulso).nome,
        "cargo": (usuario or avulso).cargo,
        "registro_profissional": (usuario or avulso).registro_profissional,
    }


def listar_responsaveis() -> list[dict]:
    """Quem pode assinar uma receita: usuários marcados como farmacêuticos + cadastros avulsos, por nome."""
    todos = [_ficha(usuario=u) for u in farmaceuticos_ativos()] + [_ficha(avulso=f) for f in farmaceuticos_avulsos_ativos()]
    return sorted(todos, key=lambda f: f["nome"].casefold())


def cadastrar_farmaceutico(dados: dict) -> dict:
    """Cadastra um farmacêutico sem acesso ao sistema (nome e CRF obrigatórios)."""
    nome = " ".join(str(dados.get("nome") or "").split())
    if len(nome) < 2:
        raise ValueError("Informe o nome do farmacêutico.")
    if len(nome) > 120:
        raise ValueError("O nome deve ter no máximo 120 caracteres.")
    cargo = texto_opcional(dados.get("cargo"), 80, "Cargo")
    registro = " ".join(str(dados.get("registro_profissional") or "").split()).upper()
    if not registro:
        raise ValueError("Informe o registro profissional (CRF) do farmacêutico.")
    if len(registro) > 40:
        raise ValueError("Registro profissional (CRF) deve ter no máximo 40 caracteres.")
    repetido = Farmaceutico.query.filter_by(registro_profissional=registro, ativo=True).first()
    if repetido or Usuario.query.filter_by(registro_profissional=registro, farmaceutico=True, ativo=True).first():
        raise ValueError(f"Já existe um farmacêutico com o registro {registro}.")
    novo = Farmaceutico(nome=nome, cargo=cargo, registro_profissional=registro)
    db.session.add(novo)
    db.session.commit()
    return _ficha(avulso=novo)


def _aplicar_farmaceutico(receita: Receita, escolhido) -> None:
    """`escolhido`: Usuario, Farmaceutico (cadastro avulso) ou None (ficha em branco, assinatura à mão)."""
    eh_usuario = isinstance(escolhido, Usuario)
    receita.farmaceutico_id = escolhido.id if eh_usuario else None
    receita.farmaceutico_cadastro_id = escolhido.id if escolhido and not eh_usuario else None
    receita.farmaceutico_nome = escolhido.nome if escolhido else None
    receita.farmaceutico_cargo = escolhido.cargo if escolhido else None
    receita.farmaceutico_registro = escolhido.registro_profissional if escolhido else None


def _id_valido(valor) -> bool:
    return isinstance(valor, int) and not isinstance(valor, bool)


def _resolver_farmaceutico(dados: dict, ator: Usuario | None, ao_cadastrar: bool):
    """
    Decide quem é o farmacêutico responsável pela receita. É OPCIONAL: a ficha pode sair em branco.

    1. `farmaceutico_id` (usuário farmacêutico) ou `farmaceutico_cadastro_id` (cadastro avulso) com valor:
       precisa estar ativo.
    2. Um dos dois campos enviado vazio/null: "sem farmacêutico" (assinatura à mão).
    3. Nenhum dos dois enviado: na edição, mantém o que estava. No cadastro, usa o usuário logado se for
       farmacêutico ou o único farmacêutico disponível; senão fica em branco.

    Devolve (mudou, escolhido): `escolhido` é Usuario, Farmaceutico ou None.
    """
    campos = [c for c in ("farmaceutico_id", "farmaceutico_cadastro_id") if c in dados]
    com_valor = [c for c in campos if dados[c] not in (None, "")]
    if com_valor:
        if len(com_valor) > 1:
            raise ValueError("Escolha só um farmacêutico responsável.")
        campo, valor = com_valor[0], dados[com_valor[0]]
        modelo = Usuario if campo == "farmaceutico_id" else Farmaceutico
        escolhido = db.session.get(modelo, valor) if _id_valido(valor) else None
        ok = escolhido is not None and escolhido.ativo and (modelo is Farmaceutico or escolhido.farmaceutico)
        if not ok:
            raise ValueError("Farmacêutico responsável inválido. Escolha um da lista.")
        return True, escolhido
    if campos:
        return True, None  # escolheu "sem farmacêutico"
    if not ao_cadastrar:
        return False, None
    if ator and ator.ativo and ator.farmaceutico:
        return True, ator
    disponiveis = farmaceuticos_ativos() + farmaceuticos_avulsos_ativos()
    return True, (disponiveis[0] if len(disponiveis) == 1 else None)


class ReceitaService:
    """Regras de negócio para receitas (fichas de dispensação) com vários medicamentos."""

    @staticmethod
    def listar(cliente_id: int = None, limite: int = 50, pagina: int = 1):
        query = Receita.query.options(joinedload(Receita.cliente))
        if cliente_id:
            query = query.filter_by(cliente_id=cliente_id)

        query = query.order_by(Receita.data_venda.desc(), Receita.id.desc())
        paginacao = query.paginate(page=pagina, per_page=max(1, min(limite or 50, 200)), error_out=False)

        return {
            "total": paginacao.total,
            "paginas": paginacao.pages,
            "pagina_atual": paginacao.page,
            "itens": [r.to_dict() for r in paginacao.items],
        }

    @staticmethod
    def obter_por_id(receita_id: int) -> Receita:
        return db.session.get(Receita, receita_id)

    @staticmethod
    def cadastrar(dados: dict, ator: Usuario | None = None) -> Receita:
        cliente_id = dados.get("cliente_id")
        if not cliente_id:
            raise ValueError("O ID do cliente (cliente_id) é obrigatório.")

        cliente = db.session.get(Cliente, cliente_id)
        if not cliente:
            raise ValueError(f"Cliente com ID {cliente_id} não encontrado.")

        receita = Receita(
            cliente_id=cliente_id,
            data_venda=parse_data(dados.get("data_venda"), "Data da venda") or datetime.date.today(),
            medico_prescritor=texto_opcional(dados.get("medico_prescritor"), 200, "Médico prescritor"),
            observacoes=texto_opcional(dados.get("observacoes"), 2000, "Observações"),
            itens=_montar_itens(dados.get("itens")),
        )
        _, farmaceutico = _resolver_farmaceutico(dados, ator, ao_cadastrar=True)
        _aplicar_farmaceutico(receita, farmaceutico)
        db.session.add(receita)
        db.session.commit()
        return receita

    @staticmethod
    def atualizar(receita_id: int, dados: dict) -> Receita:
        receita = db.session.get(Receita, receita_id)
        if not receita:
            raise LookupError("Receita não encontrada.")
        dados = dados or {}

        # Valida tudo antes de alterar qualquer campo.
        itens = _montar_itens(dados["itens"], receita) if "itens" in dados else None
        # Na edição o responsável só muda se outro for escolhido (o da emissão é mantido).
        trocar, farmaceutico = _resolver_farmaceutico(dados, None, ao_cadastrar=False)
        mudancas = {}
        if "medico_prescritor" in dados:
            mudancas["medico_prescritor"] = texto_opcional(dados["medico_prescritor"], 200, "Médico prescritor")
        if "observacoes" in dados:
            mudancas["observacoes"] = texto_opcional(dados["observacoes"], 2000, "Observações")
        if "data_venda" in dados and dados["data_venda"]:
            mudancas["data_venda"] = parse_data(dados["data_venda"], "Data da venda")

        for campo, valor in mudancas.items():
            setattr(receita, campo, valor)
        if itens is not None:
            receita.itens = itens  # os antigos são apagados (delete-orphan)
        if trocar:
            _aplicar_farmaceutico(receita, farmaceutico)
        db.session.commit()
        return receita

    @staticmethod
    def deletar(receita_id: int):
        receita = db.session.get(Receita, receita_id)
        if not receita:
            raise LookupError("Receita não encontrada.")
        db.session.delete(receita)
        db.session.commit()
