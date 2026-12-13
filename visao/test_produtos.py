"""Regras do catálogo de peças (python3 visao/test_produtos.py)."""

import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
os.environ.setdefault("DADOS_DIR", "/tmp/visao-teste-inexistente")

from produtos import _guardar, _indexar, _tipo_do_produto, eh_original, rota_qualificar, PedidoQualificar  # noqa: E402


def test_eh_original():
    assert eh_original("PEÇAS ORIGINAIS") is True
    assert eh_original("Peças Genuínas") is True
    assert eh_original("PECAS NÃO ORIGINAIS") is False
    assert eh_original("PEÇAS PARALELAS") is False
    assert eh_original("COMBUSTIVEIS E LUBRIFICANTES") is False
    assert eh_original("PNEUS E CÂMERAS") is False
    assert eh_original("") is None


def test_tipo_e_qualificar():
    pm = {"Unidade": [{"TipoProduto": [{"TipoProduto_Descricao": "PEÇAS ORIGINAIS"}]}]}
    assert _tipo_do_produto(pm) == "PEÇAS ORIGINAIS"
    assert _tipo_do_produto({}) == ""
    _guardar(
        _indexar(
            [
                {"codigo": 1, "referencia": "51.806.073", "descricao": "FILTRO", "marca": "FIAT", "tipo": "PEÇAS ORIGINAIS"},
                {"codigo": 2, "referencia": "KL582", "descricao": "FILTRO MAHLE", "marca": "FIAT", "tipo": "PECAS NÃO ORIGINAIS"},
                {"codigo": 3, "referencia": "X1", "descricao": "ANTIGO", "marca": "FIAT"},
            ]
        )
    )
    r = rota_qualificar(PedidoQualificar(referencias=["51806073", "kl-582", "X1", "NADA"]))["itens"]
    assert r["51806073"]["original"] is True and r["51806073"]["codigo"] == 1
    assert r["kl-582"]["original"] is False
    assert r["X1"]["original"] is None and r["X1"]["encontrada"] is True
    assert r["NADA"] == {"encontrada": False, "tipo": "", "original": None}


if __name__ == "__main__":
    test_eh_original()
    test_tipo_e_qualificar()
    print("ok")
