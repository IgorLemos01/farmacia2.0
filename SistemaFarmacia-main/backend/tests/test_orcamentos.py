import pytest

from tests.conftest import CLIENTE, cadastrar, login


@pytest.fixture
def cliente_id(client, auth):
    return client.post("/api/clientes", json=CLIENTE, headers=auth).get_json()["cliente"]["id"]


ITENS = [
    {"nome": "Hemograma completo", "quantidade": 1, "valor": 13},
    {"nome": "Glicemia em jejum", "quantidade": 2, "valor": 7.5},
]


def criar(client, auth, cliente_id, **extra):
    return client.post("/api/orcamentos", json={"cliente_id": cliente_id, "itens": ITENS, **extra}, headers=auth)


def test_cadastra_e_calcula_total(client, auth, cliente_id):
    resp = criar(client, auth, cliente_id, desconto=3, observacoes="Prazo: 5 dias.", data="2026-12-21")
    assert resp.status_code == 201, resp.get_json()
    o = resp.get_json()["orcamento"]
    assert (o["subtotal"], o["desconto"], o["valor"]) == (28.0, 3.0, 25.0)
    assert o["status"] == "Pendente" and o["validade_dias"] == 7 and o["valido_ate"] == "2026-12-28"
    assert o["cliente_nome"] == "Maria Souza"
    assert [i["subtotal"] for i in o["itens"]] == [13.0, 15.0]
    assert client.get("/api/orcamentos", headers=auth).get_json()["total"] == 1


@pytest.mark.parametrize("extra,trecho", [
    ({"itens": []}, "pelo menos um item"),
    ({"itens": [{"nome": "", "valor": 5}]}, "Item 1"),
    ({"itens": [{"nome": "X", "valor": -1}]}, "negativo"),
    ({"itens": [{"nome": "X", "valor": 5, "quantidade": 0}]}, "Quantidade"),
    ({"itens": [{"nome": "X", "valor": 5, "quantidade": 1.5}]}, "Quantidade"),
    ({"desconto": 999}, "desconto"),
    ({"status": "Outro"}, "Situação"),
    ({"validade_dias": 0}, "Validade"),
    ({"data": "21/12/2026"}, "AAAA-MM-DD"),
])
def test_dados_invalidos(client, auth, cliente_id, extra, trecho):
    resp = client.post("/api/orcamentos", json={"cliente_id": cliente_id, "itens": ITENS, **extra}, headers=auth)
    assert resp.status_code == 400
    assert trecho.lower() in resp.get_json()["message"].lower()


def test_cliente_inexistente(client, auth):
    assert client.post("/api/orcamentos", json={"cliente_id": 999, "itens": ITENS}, headers=auth).status_code == 400


def test_editar_substitui_itens_e_muda_situacao(client, auth, cliente_id):
    oid = criar(client, auth, cliente_id).get_json()["orcamento"]["id"]
    r = client.put(f"/api/orcamentos/{oid}", json={"status": "Aprovado", "itens": [{"nome": "TSH", "valor": 13}]}, headers=auth)
    assert r.status_code == 200, r.get_json()
    o = r.get_json()["orcamento"]
    assert o["status"] == "Aprovado" and o["valor"] == 13.0 and len(o["itens"]) == 1


def test_editar_nao_deixa_desconto_maior_que_itens(client, auth, cliente_id):
    oid = criar(client, auth, cliente_id, desconto=10).get_json()["orcamento"]["id"]
    r = client.put(f"/api/orcamentos/{oid}", json={"itens": [{"nome": "TSH", "valor": 5}]}, headers=auth)
    assert r.status_code == 400
    assert client.get(f"/api/orcamentos/{oid}", headers=auth).get_json()["valor"] == 18.0  # nada mudou


def test_filtra_por_situacao_e_exclui(client, auth, cliente_id):
    criar(client, auth, cliente_id)
    oid = criar(client, auth, cliente_id, status="Recusado").get_json()["orcamento"]["id"]
    assert client.get("/api/orcamentos?status=Recusado", headers=auth).get_json()["total"] == 1
    assert client.get("/api/orcamentos?status=Xis", headers=auth).status_code == 400
    assert client.delete(f"/api/orcamentos/{oid}", headers=auth).status_code == 200
    assert client.delete(f"/api/orcamentos/{oid}", headers=auth).status_code == 404
    assert client.get(f"/api/orcamentos/{oid}", headers=auth).status_code == 404


def test_cliente_com_orcamento_nao_pode_ser_excluido(client, auth, cliente_id):
    criar(client, auth, cliente_id)
    assert client.delete(f"/api/clientes/{cliente_id}", headers=auth).status_code == 400


def test_exige_o_modulo_orcamentos(client, admin_token, auth, cliente_id):
    cadastrar(client, "sem@farmacia.com", token=admin_token, modulos=["exames"])
    cadastrar(client, "com@farmacia.com", token=admin_token, modulos=["orcamentos"])
    sem = {"Authorization": f"Bearer {login(client, 'sem@farmacia.com')}"}
    com = {"Authorization": f"Bearer {login(client, 'com@farmacia.com')}"}
    assert client.get("/api/orcamentos", headers=sem).status_code == 403
    assert client.post("/api/orcamentos", json={"cliente_id": cliente_id, "itens": ITENS}, headers=sem).status_code == 403
    assert client.get("/api/orcamentos", headers=com).status_code == 200
    # quem faz orçamento escolhe o cliente (lista de clientes liberada)
    assert client.get("/api/clientes", headers=com).status_code == 200
