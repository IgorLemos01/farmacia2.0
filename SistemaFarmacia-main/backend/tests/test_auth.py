import pytest

from app import create_app
from tests.conftest import cadastrar, login


def test_cadastro_sem_login_e_recusado_mesmo_com_banco_vazio(client):
    """Antes, quem chegasse primeiro criava o administrador. Agora o primeiro admin vem do comando de terminal."""
    resp = cadastrar(client, "primeiro@farmacia.com", perfil="admin")
    assert resp.status_code == 401
    assert client.get("/api/usuarios").status_code == 401


def test_cadastro_sem_token_bloqueado_apos_primeiro_usuario(client, admin_token):
    resp = cadastrar(client, "intruso@farmacia.com", perfil="admin")
    assert resp.status_code == 401


def test_funcionario_nao_pode_cadastrar_usuarios(client, admin_token):
    assert cadastrar(client, "funcionario@farmacia.com", token=admin_token).status_code == 201
    token_funcionario = login(client, "funcionario@farmacia.com")

    resp = cadastrar(client, "outro@farmacia.com", perfil="admin", token=token_funcionario)
    assert resp.status_code == 403


def test_admin_cadastra_funcionario_e_admin(client, admin_token):
    r1 = cadastrar(client, "a1@farmacia.com", perfil="funcionario", token=admin_token)
    r2 = cadastrar(client, "a2@farmacia.com", perfil="admin", token=admin_token)
    assert r1.get_json()["usuario"]["perfil"] == "funcionario"
    assert r2.get_json()["usuario"]["perfil"] == "admin"


def test_login_senha_errada(client, admin_token):
    resp = client.post("/api/auth/login", json={"email": "admin@farmacia.com", "senha": "errada1"})
    assert resp.status_code == 401


def test_me_retorna_usuario_logado(client, auth):
    resp = client.get("/api/auth/me", headers=auth)
    assert resp.status_code == 200
    assert resp.get_json()["email"] == "admin@farmacia.com"


def test_rotas_de_dados_exigem_token(client):
    for rota in ("/api/clientes", "/api/manipulacoes", "/api/exames", "/api/receitas"):
        assert client.get(rota).status_code == 401


def test_producao_sem_jwt_secret_nao_sobe():
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        create_app({"DEBUG": False, "JWT_SECRET_KEY": "", "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:"})


def test_desenvolvimento_sem_jwt_secret_gera_segredo_temporario():
    app = create_app({"DEBUG": True, "JWT_SECRET_KEY": "", "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:"})
    assert len(app.config["JWT_SECRET_KEY"]) >= 32


def test_cors_so_libera_origens_configuradas(client):
    ok = client.options("/api/auth/login", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"})
    assert ok.headers.get("Access-Control-Allow-Origin") == "http://localhost:5173"

    bloqueado = client.options("/api/auth/login", headers={"Origin": "https://site-malicioso.com", "Access-Control-Request-Method": "POST"})
    assert "Access-Control-Allow-Origin" not in bloqueado.headers


def test_token_invalido_retorna_401(client, admin_token):
    for token in ("lixo", admin_token[:-4] + "abcd"):
        resp = client.get("/api/clientes", headers={"Authorization": f"Bearer {token}"})
        assert resp.status_code == 401


def test_em_producao_token_invalido_retorna_401_e_nao_500():
    """Sem PROPAGATE_EXCEPTIONS, o flask-restx transforma erros de JWT em 500."""
    app = create_app({
        "DEBUG": False,
        "TESTING": False,
        "JWT_SECRET_KEY": "segredo-de-teste-com-tamanho-suficiente-123",
        "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
    })
    client = app.test_client()
    assert client.get("/api/clientes", headers={"Authorization": "Bearer lixo"}).status_code == 401
    assert client.get("/api/clientes").status_code == 401


# ── Proteções: limite de tentativas, cabeçalhos, compressão ──

def _tentar(client, email="admin@farmacia.com", senha="errada12"):
    return client.post("/api/auth/login", json={"email": email, "senha": senha})


def test_bloqueia_depois_de_5_senhas_erradas_e_o_acerto_zera_a_contagem(client, admin_token):
    for _ in range(4):
        assert _tentar(client).status_code == 401
    assert _tentar(client, senha="senha123").status_code == 200  # acertou: zera
    for _ in range(5):
        assert _tentar(client).status_code == 401
    bloqueado = _tentar(client)
    assert bloqueado.status_code == 429
    assert "Muitas tentativas" in bloqueado.get_json()["message"] and int(bloqueado.headers["Retry-After"]) > 0
    # nem a senha certa entra durante o bloqueio
    assert _tentar(client, senha="senha123").status_code == 429
    # outro e-mail não é afetado
    assert _tentar(client, email="outra@farmacia.com").status_code == 401


def test_limite_libera_depois_do_prazo():
    from app.seguranca import LimiteTentativas

    t = [0.0]
    lim = LimiteTentativas(max_falhas=3, janela=60, bloqueio=120, relogio=lambda: t[0])
    for _ in range(3):
        lim.registrar_falha("1.1.1.1", "a@a.com")
    assert lim.segundos_bloqueado("1.1.1.1", "a@a.com") > 0
    t[0] = 121
    assert lim.segundos_bloqueado("1.1.1.1", "a@a.com") == 0
    # falhas antigas (fora da janela) não somam
    for _ in range(2):
        lim.registrar_falha("1.1.1.1", "b@a.com")
    t[0] = 200
    lim.registrar_falha("1.1.1.1", "b@a.com")
    assert lim.segundos_bloqueado("1.1.1.1", "b@a.com") == 0


def test_usuario_desativado_so_e_revelado_a_quem_acerta_a_senha(client, auth, admin_token):
    from tests.conftest import cadastrar

    uid = cadastrar(client, "x@farmacia.com", token=admin_token).get_json()["usuario"]["id"]
    client.put(f"/api/usuarios/{uid}", json={"ativo": False}, headers=auth)
    assert "desativado" in _tentar(client, "x@farmacia.com", "senha123").get_json()["message"]
    assert "incorretos" in _tentar(client, "x@farmacia.com", "outra-senha").get_json()["message"]


def test_senha_muito_longa_e_recusada_e_o_minimo_agora_e_8(client, auth):
    corpo = {"nome": "Ana Silva", "email": "ana@farmacia.com", "perfil": "funcionario", "modulos": ["clientes"]}
    assert client.post("/api/auth/cadastro", json={**corpo, "senha": "1234567"}, headers=auth).status_code == 400
    assert client.post("/api/auth/cadastro", json={**corpo, "senha": "a" * 73}, headers=auth).status_code == 400
    assert client.post("/api/auth/cadastro", json={**corpo, "senha": "12345678"}, headers=auth).status_code == 201
    # um texto gigante no login não é processado: é só 401
    assert _tentar(client, senha="x" * 100000).status_code == 401


def test_cabecalhos_de_seguranca_e_sem_cache_nos_dados(client, auth):
    r = client.get("/api/clientes", headers=auth)
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert r.headers["X-Frame-Options"] == "DENY"
    assert r.headers["Cache-Control"] == "no-store"


def test_resposta_grande_vai_comprimida_so_para_quem_aceita_gzip(client, auth):
    import gzip, json
    from tests.conftest import CLIENTE

    for i in range(12):
        client.post("/api/clientes", json={**CLIENTE, "cpf": None, "nome": f"Cliente número {i} com nome comprido para encher a resposta"}, headers=auth)
    puro = client.get("/api/clientes", headers=auth)
    assert "Content-Encoding" not in puro.headers
    comp = client.get("/api/clientes", headers={**auth, "Accept-Encoding": "gzip"})
    assert comp.headers["Content-Encoding"] == "gzip" and "Accept-Encoding" in comp.headers["Vary"]
    assert json.loads(gzip.decompress(comp.data)) == puro.get_json()
    assert len(comp.data) < len(puro.data)


def test_documentacao_so_em_desenvolvimento():
    from app import create_app

    base = {"TESTING": True, "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:", "JWT_SECRET_KEY": "segredo-de-teste-com-tamanho-suficiente-123"}
    assert create_app({**base, "API_DOCS": True}).test_client().get("/api/docs").status_code == 200
    producao = create_app({**base, "API_DOCS": False}).test_client()
    assert producao.get("/api/docs").status_code == 404 and producao.get("/api/swagger.json").status_code == 404
