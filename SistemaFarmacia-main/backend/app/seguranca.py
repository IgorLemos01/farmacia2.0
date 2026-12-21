"""Proteções da API: limite de tentativas de login, cabeçalhos de segurança e compressão das respostas."""
import gzip
import threading
import time
from collections import defaultdict, deque

from flask import request

# Login: depois de MAX_FALHAS erros em JANELA segundos, o par (IP, e-mail) fica bloqueado por BLOQUEIO segundos.
MAX_FALHAS = 5
JANELA = 15 * 60
BLOQUEIO = 15 * 60
# Teto por IP (várias contas tentadas do mesmo lugar): evita varrer e-mails sem nunca travar um só.
MAX_FALHAS_POR_IP = 30

TAMANHO_MINIMO_GZIP = 1024


class LimiteTentativas:
    """
    Conta erros de login na memória do processo (sem dependências).

    Com vários processos (gunicorn com vários workers) cada um conta separado: o limite
    efetivo vira "máximo × workers", ainda suficiente contra tentativa em massa.
    """

    def __init__(self, max_falhas=MAX_FALHAS, janela=JANELA, bloqueio=BLOQUEIO, max_por_ip=MAX_FALHAS_POR_IP, relogio=time.monotonic):
        self.max_falhas, self.janela, self.bloqueio, self.max_por_ip = max_falhas, janela, bloqueio, max_por_ip
        self._relogio = relogio
        self._falhas = defaultdict(deque)
        self._ate = {}  # chave -> instante em que o bloqueio termina
        self._trava = threading.Lock()

    def _limpar(self, chave, agora):
        fila = self._falhas[chave]
        while fila and agora - fila[0] > self.janela:
            fila.popleft()
        if not fila:
            self._falhas.pop(chave, None)

    def segundos_bloqueado(self, ip: str, email: str) -> int:
        """0 se pode tentar; senão, quantos segundos faltam."""
        agora = self._relogio()
        with self._trava:
            restante = max(self._ate.get(("par", ip, email), 0), self._ate.get(("ip", ip), 0)) - agora
        return max(0, int(restante) + 1) if restante > 0 else 0

    def registrar_falha(self, ip: str, email: str) -> None:
        agora = self._relogio()
        with self._trava:
            for chave, teto in ((("par", ip, email), self.max_falhas), (("ip", ip), self.max_por_ip)):
                self._falhas[chave].append(agora)
                self._limpar(chave, agora)
                if len(self._falhas[chave]) >= teto:
                    self._ate[chave] = agora + self.bloqueio
                    self._falhas.pop(chave, None)
            # esquece bloqueios vencidos (a memória não cresce para sempre)
            for chave in [c for c, fim in self._ate.items() if fim <= agora]:
                del self._ate[chave]

    def registrar_sucesso(self, ip: str, email: str) -> None:
        with self._trava:
            self._falhas.pop(("par", ip, email), None)
            self._ate.pop(("par", ip, email), None)


def registrar_protecoes(app) -> None:
    """Liga na app os cabeçalhos de segurança e a compressão gzip das respostas da API."""
    app.extensions["limite_login"] = LimiteTentativas()

    @app.after_request
    def _cabecalhos(resp):
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "no-referrer")
        if request.is_secure:
            resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000")
        # Respostas da API trazem dados pessoais de clientes: nada de guardar em cache do navegador ou de proxy
        if request.path.startswith("/api/") and resp.mimetype == "application/json":
            resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.after_request
    def _comprimir(resp):
        if (
            resp.status_code != 200
            or resp.direct_passthrough
            or "Content-Encoding" in resp.headers
            or resp.mimetype != "application/json"
            or "gzip" not in request.headers.get("Accept-Encoding", "").lower()
        ):
            return resp
        dados = resp.get_data()
        if len(dados) < TAMANHO_MINIMO_GZIP:
            return resp
        resp.set_data(gzip.compress(dados, compresslevel=5))
        resp.headers["Content-Encoding"] = "gzip"
        resp.headers["Content-Length"] = str(len(resp.get_data()))
        resp.vary.add("Accept-Encoding")
        return resp
