# Exporta todos os modelos para que o SQLAlchemy consiga criar as tabelas
# quando chamamos db.create_all().
from app.models.usuario import Usuario
from app.models.cliente import Cliente
from app.models.manipulacao import Manipulacao
from app.models.exame import Exame, ExameItem
from app.models.orcamento import Orcamento, OrcamentoItem
from app.models.farmaceutico import Farmaceutico
from app.models.receita import Receita, ReceitaItem
from app.models.catalogo_exame import CatalogoExame
from app.models.catalogo_medicamento import CatalogoMedicamento

__all__ = ["Usuario", "Cliente", "Manipulacao", "Exame", "ExameItem", "Orcamento", "OrcamentoItem", "Farmaceutico", "Receita", "ReceitaItem", "CatalogoExame", "CatalogoMedicamento"]
