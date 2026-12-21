"""
Ponto de entrada do servidor.

Como executar:
    python run.py
"""
from app import create_app

app = create_app()

if __name__ == "__main__":
    # Sem o depurador interativo do navegador (ele executa código): só o recarregamento automático.
    # Em produção use um servidor WSGI (gunicorn/waitress) apontando para run:app, não este comando.
    app.run(debug=app.config["DEBUG"], use_debugger=False, host="127.0.0.1", port=5000)
