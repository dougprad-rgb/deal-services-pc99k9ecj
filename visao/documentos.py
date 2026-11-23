"""
Documento assinado: PDF e gravação nos documentos digitalizados do Dealernet.

  POST /documentos/pdf        HTML do documento + dados da assinatura -> PDF (base64), com
                              uma página final de certificado (quem, quando, IP, hash...).
  POST /documentos/dealernet  grava o PDF em ImagemDocumento (documentos digitalizados do
                              Dealernet), ligado à O.S. ou ao orçamento.

O Dealernet não tem webservice para documentos digitalizados; a gravação é direta no banco,
com um usuário que tenha permissão de INSERT só nessa tabela. Tudo vem de variáveis de
ambiente; sem elas o endpoint responde que não está configurado:

  DEALERNET_DB_HOST, DEALERNET_DB_PORT (1433), DEALERNET_DB_NAME,
  DEALERNET_DB_USER, DEALERNET_DB_PASSWORD
  DEALERNET_DOC_TIPO_OS, DEALERNET_DOC_TIPO_ORC   código do tipo de documento (tabela
                                                  Documento) para O.S. e orçamento assinados
  DEALERNET_DB_USUARIO_COD                        usuário Dealernet gravado como criador
"""

from __future__ import annotations

import base64
import os
from html import escape
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/documentos")


class DadosAssinatura(BaseModel):
    tipo: str  # orcamento | os
    referencia: str
    loja: str = ""
    signatario_nome: str
    signatario_documento: str = ""
    assinado_em: str
    ip: str = ""
    navegador: str = ""
    modo: str = "remoto"
    documento_hash: str
    aceite_texto: str = ""
    assinatura_imagem: str  # data URL PNG
    decisoes: list[dict] = []
    itens: list[dict] = []


class PedidoPdf(BaseModel):
    documento_html: str
    assinatura: DadosAssinatura


def _documento_mascarado(doc: str) -> str:
    d = "".join(c for c in doc if c.isdigit())
    if len(d) == 11:
        return f"***.{d[3:6]}.{d[6:9]}-**"
    if len(d) == 14:
        return f"{d[:2]}.{d[2:5]}.{d[5:8]}/{d[8:12]}-{d[12:]}"
    return d


def _certificado(a: DadosAssinatura) -> str:
    nome_doc = "Ordem de serviço" if a.tipo == "os" else "Orçamento"
    linhas_decisao = ""
    if a.itens:
        por_chave = {(d.get("tipo"), str(d.get("chave"))): d.get("autorizado") for d in a.decisoes}
        for i in a.itens:
            ok = por_chave.get((i.get("tipo"), str(i.get("chave"))))
            linhas_decisao += (
                f"<tr><td>{escape(str(i.get('referencia', '')))}</td>"
                f"<td>{escape(str(i.get('descricao', '')))}</td>"
                f"<td>{'Autorizado' if ok else 'Não autorizado'}</td></tr>"
            )
        linhas_decisao = (
            "<h3>Resposta do cliente por item</h3><table class='cert'>"
            "<tr><th>Referência</th><th>Descrição</th><th>Situação</th></tr>"
            f"{linhas_decisao}</table>"
        )
    return f"""
    <div style="page-break-before:always"></div>
    <h1>Certificado de assinatura eletrônica</h1>
    <p>{escape(nome_doc)} <b>{escape(a.referencia)}</b> — {escape(a.loja)}</p>
    <table class="cert">
      <tr><th>Signatário</th><td>{escape(a.signatario_nome)}</td></tr>
      <tr><th>CPF/CNPJ</th><td>{escape(_documento_mascarado(a.signatario_documento))}</td></tr>
      <tr><th>Assinado em</th><td>{escape(a.assinado_em)} (UTC)</td></tr>
      <tr><th>Modo</th><td>{'Presencial, no aparelho da loja' if a.modo == 'presencial' else 'Remoto, por link enviado ao cliente'}</td></tr>
      <tr><th>IP</th><td>{escape(a.ip)}</td></tr>
      <tr><th>Navegador</th><td style="font-size:9px">{escape(a.navegador)}</td></tr>
      <tr><th>SHA-256 do documento</th><td style="font-family:monospace;font-size:9px">{escape(a.documento_hash)}</td></tr>
    </table>
    <h3>Assinatura</h3>
    <img src="{escape(a.assinatura_imagem)}" style="max-width:320px;border-bottom:1px solid #111" />
    <h3>Termo aceito</h3>
    <p style="font-size:11px">{escape(a.aceite_texto)}</p>
    {linhas_decisao}
    <p style="font-size:9px;color:#666;margin-top:16px">Assinatura eletrônica simples (Lei 14.063/2020,
    art. 4º, I). O SHA-256 identifica o conteúdo exato apresentado ao signatário.</p>
    """


def gerar_pdf(html: str, assinatura: DadosAssinatura) -> bytes:
    from weasyprint import HTML  # importado aqui: só quem gera PDF paga o custo

    estilo_cert = (
        "<style>table.cert{border-collapse:collapse;width:100%;margin:6px 0}"
        "table.cert th,table.cert td{border:1px solid #ccc;padding:4px;text-align:left;font-size:11px}"
        "table.cert th{background:#f3f4f6;width:28%}</style>"
    )
    corpo = html.replace("</body>", estilo_cert + _certificado(assinatura) + "</body>")
    if "</body>" not in html:
        corpo = html + estilo_cert + _certificado(assinatura)
    return HTML(string=corpo).write_pdf()


@router.post("/pdf")
def rota_pdf(pedido: PedidoPdf):
    if not pedido.assinatura.assinatura_imagem.startswith("data:image/"):
        raise HTTPException(400, "Assinatura sem imagem.")
    pdf = gerar_pdf(pedido.documento_html, pedido.assinatura)
    return {"pdf": base64.b64encode(pdf).decode(), "tamanho": len(pdf)}


class PedidoHtmlPdf(BaseModel):
    html: str


def _so_embutidos(url: str, timeout: int = 10, ssl_context=None):
    """O HTML vem da tela: só recursos embutidos (data:), nada de buscar endereços na rede."""
    from weasyprint import default_url_fetcher

    if not url.startswith("data:"):
        raise ValueError("recurso externo bloqueado")
    return default_url_fetcher(url, timeout=timeout, ssl_context=ssl_context)


@router.post("/html-pdf")
def rota_html_pdf(pedido: PedidoHtmlPdf):
    """Documento da tela (O.S., orçamento, checklist) em PDF, para salvar no dispositivo."""
    from weasyprint import HTML

    if not pedido.html.strip() or len(pedido.html) > 5_000_000:
        raise HTTPException(400, "Documento vazio ou grande demais.")
    pdf = HTML(string=pedido.html, url_fetcher=_so_embutidos).write_pdf()
    return {"pdf": base64.b64encode(pdf).decode(), "tamanho": len(pdf)}


class PedidoDealernet(BaseModel):
    tipo: str  # orcamento | os
    chave: int  # número da O.S. ou do orçamento
    nome_arquivo: str
    pdf: str  # base64


def _config() -> Optional[dict]:
    cfg = {
        "host": os.environ.get("DEALERNET_DB_HOST", ""),
        "port": int(os.environ.get("DEALERNET_DB_PORT", "1433") or 1433),
        "database": os.environ.get("DEALERNET_DB_NAME", ""),
        "user": os.environ.get("DEALERNET_DB_USER", ""),
        "password": os.environ.get("DEALERNET_DB_PASSWORD", ""),
    }
    return cfg if all(cfg[k] for k in ("host", "database", "user", "password")) else None


@router.get("/dealernet/situacao")
def rota_situacao():
    return {
        "banco": bool(_config()),
        "tipo_os": os.environ.get("DEALERNET_DOC_TIPO_OS", ""),
        "tipo_orcamento": os.environ.get("DEALERNET_DOC_TIPO_ORC", ""),
    }


@router.post("/dealernet")
def rota_dealernet(pedido: PedidoDealernet):
    cfg = _config()
    tipo_doc = os.environ.get(
        "DEALERNET_DOC_TIPO_OS" if pedido.tipo == "os" else "DEALERNET_DOC_TIPO_ORC", ""
    )
    if not cfg:
        raise HTTPException(
            412,
            "Gravação nos documentos digitalizados não configurada: informe o banco do "
            "Dealernet (DEALERNET_DB_*) com um usuário que possa gravar em ImagemDocumento.",
        )
    if not tipo_doc.isdigit():
        raise HTTPException(
            412,
            "Tipo de documento não configurado: cadastre no Dealernet o tipo (ex.: "
            "'O.S. assinada digitalmente') e informe o código em "
            + ("DEALERNET_DOC_TIPO_OS." if pedido.tipo == "os" else "DEALERNET_DOC_TIPO_ORC."),
        )
    try:
        pdf = base64.b64decode(pedido.pdf)
    except Exception:
        raise HTTPException(400, "PDF inválido.")
    if not pdf.startswith(b"%PDF"):
        raise HTTPException(400, "O arquivo não é um PDF.")

    import pymssql

    usuario = int(os.environ.get("DEALERNET_DB_USUARIO_COD", "0") or 0) or None
    origem = "OS" if pedido.tipo == "os" else "ORC"
    try:
        with pymssql.connect(
            server=cfg["host"],
            port=cfg["port"],
            user=cfg["user"],
            password=cfg["password"],
            database=cfg["database"],
            login_timeout=15,
            timeout=60,
        ) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO ImagemDocumento
                      (ImagemDocumento_Origem, ImagemDocumento_Chave, Documento_Codigo,
                       ImagemDocumento_Imagem, ImagemDocumento_ImagemTipo,
                       ImagemDocumento_ImagemNome, ImagemDocumento_UsuCodCriacao,
                       ImagemDocumento_DataCriacao, ImagemDocumento_Enviado,
                       ImagemDocumento_FileServeUrl)
                    OUTPUT INSERTED.ImagemDocumento_Codigo
                    VALUES (%s, %s, %s, %s, 'pdf', %s, %s, GETDATE(), 0, '')
                    """,
                    (
                        origem,
                        pedido.chave,
                        int(tipo_doc),
                        pdf,
                        pedido.nome_arquivo[:100],
                        usuario,
                    ),
                )
                codigo = cur.fetchone()[0]
            conn.commit()
    except pymssql.Error as err:
        raise HTTPException(502, f"Banco do Dealernet recusou a gravação: {err}") from err
    return {"codigo": int(codigo), "origem": origem, "chave": pedido.chave, "tipo_documento": int(tipo_doc)}


@router.get("/dealernet/modelos")
def rota_modelos(empresa: int):
    """
    Modelos de documento da loja nos parâmetros da oficina do Dealernet (ParametroEmpresaOfc):
    O.S., checklist, vistoria, orçamento, requisição... Só leitura. As colunas de modelo são
    descobertas pelo nome (o Dealernet não documenta todas); os nomes vêm do próprio banco e
    vão entre colchetes; o valor da loja vai como parâmetro.
    """
    cfg = _config()
    if not cfg:
        raise HTTPException(
            412,
            "Leitura do banco do Dealernet não configurada neste servidor (DEALERNET_DB_*).",
        )
    import pymssql

    try:
        with pymssql.connect(
            server=cfg["host"],
            port=cfg["port"],
            user=cfg["user"],
            password=cfg["password"],
            database=cfg["database"],
            login_timeout=15,
            timeout=30,
        ) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
                    "WHERE TABLE_NAME = 'ParametroEmpresaOfc'"
                )
                colunas = [r[0] for r in cur.fetchall()]
                if not colunas:
                    raise HTTPException(404, "Tabela de parâmetros da oficina não encontrada.")
                modelos = [c for c in colunas if "modelo" in c.lower()]
                chave = next(
                    (c for c in colunas if c.lower() in ("empresa_codigo", "parametroempresaofc_empresacod")),
                    next((c for c in colunas if "empresa" in c.lower() and "cod" in c.lower()), None),
                )
                if not modelos or not chave:
                    return {"modelos": {}}
                lista = ", ".join(f"[{c}]" for c in modelos)
                cur.execute(
                    f"SELECT TOP 1 {lista} FROM ParametroEmpresaOfc WHERE [{chave}] = %s",
                    (empresa,),
                )
                linha = cur.fetchone()
    except pymssql.Error as err:
        raise HTTPException(502, f"Não foi possível ler os parâmetros no Dealernet: {err}")
    if not linha:
        return {"modelos": {}}
    return {
        "modelos": {
            c: ("" if v is None else str(v).strip()) for c, v in zip(modelos, linha)
        }
    }
