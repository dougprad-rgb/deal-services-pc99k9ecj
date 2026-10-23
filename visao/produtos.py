"""
Catálogo de peças do Dealernet, para buscar por descrição ou referência.

O webservice de oficina só precifica peça pelo código interno, e as consultas de
produto do gateway (aws_gateway.aspx) só filtram por código. A única forma de
achar a peça pela descrição é ter o cadastro: CONSULTA_PRODUTO com Produto_Codigo
0 devolve o cadastro inteiro (centenas de milhares de produtos, ~120 MB de JSON).
Isso é baixado aqui, uma vez por dia (o PocketBase pede), guardado em disco e
pesquisado em memória.

Processar esse volume no PocketBase (JavaScript embutido) seria lento demais; por
isso fica neste serviço Python, que já roda ao lado na rede interna.
"""

from __future__ import annotations

import gzip
import json
import os
import re
import threading
import time
import unicodedata
import urllib.request
import xml.etree.ElementTree as ET
from html import escape
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/produtos")

ARQUIVO = os.path.join(os.environ.get("DADOS_DIR", "/dados"), "produtos.json.gz")

_trava = threading.Lock()
_estado = {
    "itens": [],  # [(codigo, referencia, descricao, marca, desc_norm, ref_norm, marca_norm)]
    "atualizado_em": None,
    "sincronizando": False,
    "erro": "",
}


def normalizar(texto: str) -> str:
    sem_acento = unicodedata.normalize("NFD", texto or "")
    sem_acento = "".join(c for c in sem_acento if unicodedata.category(c) != "Mn")
    return re.sub(r"[^A-Z0-9]+", " ", sem_acento.upper()).strip()


def _so_alfanumerico(texto: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", (texto or "").upper())


def _indexar(produtos: list[dict]) -> list[tuple]:
    itens = []
    for p in produtos:
        itens.append(
            (
                p["codigo"],
                p["referencia"],
                p["descricao"],
                p["marca"],
                " " + normalizar(p["descricao"]) + " ",
                _so_alfanumerico(p["referencia"]),
                normalizar(p["marca"]),
            )
        )
    return itens


def _carregar_do_disco() -> None:
    if not os.path.exists(ARQUIVO):
        return
    try:
        with gzip.open(ARQUIVO, "rt", encoding="utf-8") as f:
            dados = json.load(f)
        with _trava:
            _estado["itens"] = _indexar(dados["produtos"])
            _estado["atualizado_em"] = dados.get("atualizado_em")
    except Exception as err:  # arquivo corrompido: a próxima sincronização refaz
        _estado["erro"] = f"Falha ao ler o catálogo salvo: {err}"


def _baixar(url_gateway: str, usuario: str, senha: str, empresa: int) -> list[dict]:
    parametros = (
        f"<Parametros><Empresa_Codigo>{empresa}</Empresa_Codigo>"
        "<Produto_Codigo>0</Produto_Codigo>"
        f"<Data>{time.strftime('%Y-%m-%d')}</Data></Parametros>"
    )
    envelope = (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">'
        '<soap:Body><WS_Gateway.CONSULTA_PRODUTO xmlns="DealerNet">'
        f"<Usuario>{escape(usuario)}</Usuario><Senha>{escape(senha)}</Senha>"
        f"<Inparametrosxml>{escape(parametros)}</Inparametrosxml>"
        "</WS_Gateway.CONSULTA_PRODUTO></soap:Body></soap:Envelope>"
    )
    pedido = urllib.request.Request(
        url_gateway,
        data=envelope.encode("utf-8"),
        headers={
            "Content-Type": "text/xml; charset=utf-8",
            "SOAPAction": '"DealerNetaction/AWS_GATEWAY.CONSULTA_PRODUTO"',
        },
    )
    with urllib.request.urlopen(pedido, timeout=900) as resp:
        bruto = resp.read()

    raiz = ET.fromstring(bruto)
    mensagem = ""
    for el in raiz.iter():
        if el.tag.endswith("Outmensagem"):
            mensagem = el.text or ""
            break
    del raiz, bruto
    if not mensagem.lstrip().startswith("["):
        raise RuntimeError(mensagem.strip() or "O Dealernet não devolveu o cadastro de produtos.")

    produtos = []
    for p in json.loads(mensagem):
        if not p.get("Produto_Ativo", True):
            continue
        for m in p.get("Marca") or [{}]:
            for pm in m.get("ProdutoMarca") or [{}]:
                produtos.append(
                    {
                        "codigo": p.get("Produto_Codigo"),
                        "referencia": (pm.get("ProdutoMarca_Referencia") or "").strip(),
                        "descricao": (p.get("Produto_Descricao") or "").strip(),
                        "marca": (m.get("Marca_Descricao") or "").strip(),
                    }
                )
    return produtos


def _sincronizar(url_gateway: str, usuario: str, senha: str, empresa: int) -> None:
    try:
        produtos = _baixar(url_gateway, usuario, senha, empresa)
        agora = time.strftime("%Y-%m-%dT%H:%M:%S")
        os.makedirs(os.path.dirname(ARQUIVO), exist_ok=True)
        temporario = ARQUIVO + ".tmp"
        with gzip.open(temporario, "wt", encoding="utf-8") as f:
            json.dump({"atualizado_em": agora, "produtos": produtos}, f)
        os.replace(temporario, ARQUIVO)
        itens = _indexar(produtos)
        with _trava:
            _estado["itens"] = itens
            _estado["atualizado_em"] = agora
            _estado["erro"] = ""
    except Exception as err:
        _estado["erro"] = str(err)[:500]
    finally:
        _estado["sincronizando"] = False


class PedidoSincronizar(BaseModel):
    url_gateway: str
    usuario: str
    senha: str
    empresa: int


def situacao() -> dict:
    return {
        "total": len(_estado["itens"]),
        "atualizado_em": _estado["atualizado_em"],
        "sincronizando": _estado["sincronizando"],
        "erro": _estado["erro"],
    }


@router.get("/situacao")
def rota_situacao():
    return situacao()


@router.post("/sincronizar")
def rota_sincronizar(pedido: PedidoSincronizar):
    if not pedido.url_gateway.lower().split("?")[0].endswith("aws_gateway.aspx"):
        raise HTTPException(400, "URL do gateway inválida.")
    with _trava:
        if _estado["sincronizando"]:
            return situacao()
        _estado["sincronizando"] = True
    threading.Thread(
        target=_sincronizar,
        args=(pedido.url_gateway, pedido.usuario, pedido.senha, pedido.empresa),
        daemon=True,
    ).start()
    return situacao()


@router.get("/busca")
def rota_busca(termo: str, marca: Optional[str] = None, limite: int = 30):
    """
    Todas as palavras do termo na descrição, ou a referência começando pelo termo
    (sem pontuação: "51.806.073" acha "51806073"). Referência exata vem primeiro.
    """
    termo_norm = normalizar(termo)
    if len(termo_norm) < 2:
        return {"itens": [], **situacao()}
    palavras = termo_norm.split()
    ref = _so_alfanumerico(termo)
    marca_norm = normalizar(marca or "")
    limite = max(1, min(limite, 100))

    exatos, por_ref, por_desc = [], [], []
    for codigo, referencia, descricao, marca_item, desc_norm, ref_norm, marca_item_norm in _estado[
        "itens"
    ]:
        if marca_norm and marca_item_norm != marca_norm:
            continue
        item = None
        if ref and ref_norm.startswith(ref):
            item = (exatos if ref_norm == ref else por_ref)
        elif all(" " + p in desc_norm for p in palavras):
            item = por_desc
        if item is not None:
            item.append(
                {"codigo": codigo, "referencia": referencia, "descricao": descricao, "marca": marca_item}
            )
            if len(exatos) + len(por_ref) + len(por_desc) >= limite * 4:
                break

    itens = (exatos + sorted(por_ref, key=lambda x: x["referencia"]) + sorted(
        por_desc, key=lambda x: x["descricao"]
    ))[:limite]
    return {"itens": itens, **situacao()}


_carregar_do_disco()
