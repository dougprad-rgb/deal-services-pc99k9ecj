"""
Serviço de visão computacional do Dealsys Services.

Recebe a foto de uma vista do veículo (lateral, frente ou traseira) e devolve o
croqui DAQUELE veículo: a silhueta real recortada da foto, os vidros, as rodas e
as peças clicáveis (para-choques, para-lamas, portas, vidros...) posicionadas a
partir do que foi detectado.

Tudo roda aqui, sem serviço externo: o recorte do veículo usa a rede U²-Net
(aberta, via rembg) e o resto é geometria com OpenCV.

O formato de saída é o mesmo do croqui genérico da aplicação
(src/lib/croquis/carrocerias.ts): largura/altura do quadro, traços SVG e regiões
em percentual da imagem.
"""

from __future__ import annotations

import base64
import io
import math
from typing import Literal, Optional

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException
from PIL import Image, ImageOps
from pydantic import BaseModel
from rembg import new_session, remove

app = FastAPI(title="Dealsys Visão", version="1.0")

# Catálogo de peças do Dealernet (busca por descrição): ver produtos.py.
from produtos import router as rotas_produtos  # noqa: E402

app.include_router(rotas_produtos)

# Documento assinado: PDF e documentos digitalizados do Dealernet (ver documentos.py).
from documentos import router as rotas_documentos  # noqa: E402

app.include_router(rotas_documentos)
SESSAO = new_session("u2net")

LARGURA_LATERAL = 200.0
LARGURA_FRONTAL = 120.0
LADO_MAXIMO = 1024  # px: suficiente para a silhueta e rápido em CPU

Vista = Literal["LATERAL_ESQ", "LATERAL_DIR", "FRENTE", "TRASEIRA"]


class Pedido(BaseModel):
    imagem: str  # base64 (aceita data URL)
    vista: Vista
    carroceria: Optional[str] = None  # hatch | seda | suv | picape_cs | picape_cd | furgao
    # Lateral: a frente do carro está à direita da foto? Padrão: esquerda na LATERAL_ESQ,
    # direita na LATERAL_DIR (é como se vê o carro parado ao lado dele).
    frente_a_direita: Optional[bool] = None


# ---------------------------------------------------------------- utilidades


def ler_imagem(dados: str) -> np.ndarray:
    if "," in dados[:100]:
        dados = dados.split(",", 1)[1]
    try:
        img = Image.open(io.BytesIO(base64.b64decode(dados)))
        img = ImageOps.exif_transpose(img).convert("RGB")
    except Exception as erro:  # noqa: BLE001
        raise HTTPException(400, f"Imagem inválida: {erro}") from erro
    img.thumbnail((LADO_MAXIMO, LADO_MAXIMO))
    return np.array(img)


def eh_desenho(rgb: np.ndarray) -> bool:
    """
    Desenho técnico (folha de vistoria, blueprint) e não foto: fundo quase todo claro e
    sem cor. Nesse caso o traço já está pronto e o recorte é feito pelas linhas.
    """
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    claro = (hsv[..., 2] > 200).mean()
    saturacao = hsv[..., 1].mean()
    return claro > 0.6 and saturacao < 35


def recortar_desenho(rgb: np.ndarray) -> np.ndarray:
    """
    Máscara do veículo num desenho: o envoltório (casco convexo) de todas as linhas.
    As linhas de um desenho técnico não se tocam, então juntar por proximidade deixa
    buracos; o envoltório cobre o veículo inteiro e o fundo do desenho já é limpo.
    """
    cinza = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    linhas = (cinza < 200).astype(np.uint8)
    qtde, rotulos, stats, _ = cv2.connectedComponentsWithStats(linhas, 8)
    minimo = max(6, int(linhas.size * 0.00002))
    validos = np.zeros(qtde, bool)
    validos[1:] = stats[1:, cv2.CC_STAT_AREA] >= minimo
    pontos = cv2.findNonZero((validos[rotulos]).astype(np.uint8))
    mascara = np.zeros_like(linhas)
    if pontos is not None:
        cv2.fillConvexPoly(mascara, cv2.convexHull(pontos), 1)
    return mascara


def recortar_veiculo(rgb: np.ndarray, desenho: bool = False) -> np.ndarray:
    """Máscara 0/1 do veículo: U²-Net (foto) ou pelas linhas (desenho) + limpeza + maior componente."""
    if desenho:
        mascara = recortar_desenho(rgb)
    else:
        mascara = np.array(remove(Image.fromarray(rgb), session=SESSAO, only_mask=True))
        mascara = (mascara > 127).astype(np.uint8)
    nucleo = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    mascara = cv2.morphologyEx(mascara, cv2.MORPH_CLOSE, nucleo, iterations=2)
    mascara = cv2.morphologyEx(mascara, cv2.MORPH_OPEN, nucleo, iterations=1)

    qtde, rotulos, stats, _ = cv2.connectedComponentsWithStats(mascara, 8)
    if qtde <= 1:
        raise HTTPException(422, "Não encontrei o veículo na foto. Fotografe a vista inteira do carro.")
    maior = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    mascara = (rotulos == maior).astype(np.uint8)

    # Preenche buracos (vidros escuros às vezes saem vazados).
    contornos, _ = cv2.findContours(mascara, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cheia = np.zeros_like(mascara)
    cv2.drawContours(cheia, contornos, -1, 1, thickness=cv2.FILLED)

    area = cheia.sum() / cheia.size
    if area < 0.04:
        raise HTTPException(422, "O veículo ficou muito pequeno na foto. Aproxime-se e enquadre o carro inteiro.")
    return cheia


def enquadrar(mascara: np.ndarray, rgb: np.ndarray, margem: float = 0.03):
    ys, xs = np.nonzero(mascara)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    mx = int((x1 - x0) * margem)
    my = int((y1 - y0) * margem)
    x0, y0 = max(0, x0 - mx), max(0, y0 - my)
    x1, y1 = min(mascara.shape[1] - 1, x1 + mx), min(mascara.shape[0] - 1, y1 + my)
    return mascara[y0 : y1 + 1, x0 : x1 + 1], rgb[y0 : y1 + 1, x0 : x1 + 1]


def desenho_de_traco(rgb: np.ndarray, mascara: np.ndarray, desenho: bool) -> str:
    """
    Desenho de traço do próprio veículo, a partir da imagem enviada: contornos, vincos,
    faróis, rodas e portas ficam idênticos aos do modelo. Foto vira traço (diferença de
    gaussianas + bordas); desenho técnico é só limpo. Fundo branco, PNG em data URL.
    """
    cinza = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    dentro = cv2.dilate(mascara, np.ones((3, 3), np.uint8)) > 0
    if desenho:
        # Desenho técnico: o traço original é mantido como está (só o fundo é limpo e o
        # contraste reforçado). Redesenhar estragaria as linhas finas da folha.
        imagem = np.where(dentro, cinza, 255).astype(np.float32)
        # Fundo da folha (papel acinzentado, compressão) vira branco; o traço escurece.
        imagem = np.clip((imagem - 205) * (255 / 50), 0, 255)
        imagem = np.where(cinza > 205, 255, np.clip(imagem * 0.6, 0, 255)).astype(np.uint8)
    else:
        suave = cv2.bilateralFilter(cinza, 7, 40, 40).astype(np.float32)
        g1 = cv2.GaussianBlur(suave, (0, 0), 1.0)
        g2 = cv2.GaussianBlur(suave, (0, 0), 1.8)
        dog = g1 - 0.985 * g2
        linhas = dog < -3.0
        bordas = cv2.Canny(cv2.GaussianBlur(cinza, (0, 0), 1.2), 50, 130) > 0
        linhas = linhas | bordas
        # Tira pontinhos soltos (reflexos, textura do asfalto dentro da máscara).
        qtde, rotulos, stats, _ = cv2.connectedComponentsWithStats(linhas.astype(np.uint8), 8)
        pequenos = np.zeros(qtde, bool)
        pequenos[1:] = stats[1:, cv2.CC_STAT_AREA] < max(8, int(mascara.size * 0.00004))
        linhas = linhas & ~pequenos[rotulos]
        linhas = linhas & dentro
        imagem = np.full(mascara.shape, 255, np.uint8)
        imagem[linhas] = 60
        # Contorno externo firme, como nas folhas de vistoria.
        contornos, _ = cv2.findContours(mascara, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        espessura = max(1, int(mascara.shape[1] / 400))
        cv2.drawContours(imagem, contornos, -1, 30, espessura)

    # Tamanho de exibição: até 900 px de largura basta para tela de celular e de PC.
    if imagem.shape[1] > 900:
        f = 900 / imagem.shape[1]
        imagem = cv2.resize(imagem, (900, int(imagem.shape[0] * f)), interpolation=cv2.INTER_AREA)
    ok, png = cv2.imencode(".png", imagem, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    return "data:image/png;base64," + base64.b64encode(png.tobytes()).decode()


def contorno_principal(mascara: np.ndarray, precisao: float = 0.0025) -> np.ndarray:
    contornos, _ = cv2.findContours(mascara, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not contornos:
        return np.zeros((0, 2))
    c = max(contornos, key=cv2.contourArea)
    eps = precisao * cv2.arcLength(c, True)
    return cv2.approxPolyDP(c, eps, True).reshape(-1, 2).astype(float)


def caminho(pontos, escala: float, fechar: bool = True) -> str:
    partes = [
        f"{'M' if i == 0 else 'L'}{x * escala:.1f} {y * escala:.1f}" for i, (x, y) in enumerate(pontos)
    ]
    return " ".join(partes) + (" Z" if fechar else "")


def circulo(cx: float, cy: float, r: float) -> str:
    return f"M{cx - r:.1f} {cy:.1f} a{r:.1f} {r:.1f} 0 1 0 {2 * r:.1f} 0 a{r:.1f} {r:.1f} 0 1 0 {-2 * r:.1f} 0"


def retangulo(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def larguras_por_linha(mascara: np.ndarray):
    """Para cada linha: (primeiro x, último x) com veículo, ou None."""
    linhas = []
    for linha in mascara:
        xs = np.flatnonzero(linha)
        linhas.append((int(xs[0]), int(xs[-1])) if xs.size else None)
    return linhas


def linha_de_cintura(mascara: np.ndarray) -> int:
    """
    Primeira linha (de cima para baixo) em que o veículo atinge ~90% da largura máxima.
    Acima dela fica a "estufa" (vidros e colunas), mais estreita que a carroceria.
    """
    linhas = larguras_por_linha(mascara)
    vaos = [(l[1] - l[0]) if l else 0 for l in linhas]
    maximo = max(vaos) if vaos else 0
    for y, v in enumerate(vaos):
        if v >= 0.9 * maximo:
            return y
    return int(mascara.shape[0] * 0.45)


def estufa(mascara: np.ndarray, cintura: int) -> np.ndarray:
    """Polígono da área de vidros: a parte da silhueta acima da cintura, levemente recolhida."""
    parte = np.zeros_like(mascara)
    parte[: max(1, cintura - 1)] = mascara[: max(1, cintura - 1)]
    k = max(3, int(mascara.shape[1] * 0.012)) | 1
    parte = cv2.erode(parte, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    return contorno_principal(parte, 0.006)


# -------------------------------------------------------------------- rodas


def detectar_rodas(mascara: np.ndarray, rgb: np.ndarray, cintura: int):
    """
    Centro e raio das duas rodas na lateral. Primeiro pelos pontos em que o veículo
    toca o chão (a máscara desce até o solo só nos pneus); o raio vem do círculo
    detectado na foto ou, sem ele, de uma proporção típica.
    """
    altura, largura = mascara.shape
    fundo = np.array([np.flatnonzero(mascara[:, x]).max() if mascara[:, x].any() else -1 for x in range(largura)])
    solo = fundo.max()
    toca = fundo >= solo - max(2, int(altura * 0.02))

    grupos, inicio = [], None
    for x, t in enumerate(list(toca) + [False]):
        if t and inicio is None:
            inicio = x
        elif not t and inicio is not None:
            grupos.append((inicio, x - 1))
            inicio = None
    esquerda = [g for g in grupos if (g[0] + g[1]) / 2 < largura / 2]
    direita = [g for g in grupos if (g[0] + g[1]) / 2 >= largura / 2]
    avisos = []

    def centro(lista, padrao):
        if not lista:
            return padrao
        g = max(lista, key=lambda g: g[1] - g[0])
        return (g[0] + g[1]) / 2

    cx1 = centro(esquerda, largura * 0.18)
    cx2 = centro(direita, largura * 0.80)
    if not esquerda or not direita:
        avisos.append("Uma das rodas não foi localizada no chão; posição estimada.")

    # Raio: círculos na faixa de baixo da foto, perto de cada centro.
    cinza = cv2.medianBlur(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY), 5)
    rmin, rmax = int(largura * 0.06), int(largura * 0.15)
    circulos = cv2.HoughCircles(
        cinza, cv2.HOUGH_GRADIENT, dp=1.2, minDist=largura * 0.3,
        param1=120, param2=35, minRadius=rmin, maxRadius=rmax,
    )
    # Referência de tamanho: a roda tem perto de 28% da altura entre a cintura e o chão.
    # O círculo achado na foto só vale se estiver perto disso (senão pegou a caixa de roda).
    referencia = 0.28 * (solo - cintura)
    raios = []
    if circulos is not None:
        for x, y, r in circulos[0]:
            perto = min(abs(x - cx1), abs(x - cx2)) < largura * 0.06
            embaixo = y + r > solo - altura * 0.08 and y > altura * 0.45
            if perto and embaixo and 0.75 * referencia <= r <= 1.25 * referencia:
                raios.append(float(r))
    if raios:
        r = float(np.median(raios))
    else:
        r = referencia
        avisos.append("Raio das rodas estimado pela proporção do veículo.")
    return (cx1, solo - r), (cx2, solo - r), r, float(solo), avisos


# ------------------------------------------------------------------ lateral


def croqui_lateral(mascara: np.ndarray, rgb: np.ndarray, carroceria: Optional[str]):
    altura, largura = mascara.shape
    esc = LARGURA_LATERAL / largura
    W, H = LARGURA_LATERAL, altura * esc

    silhueta = contorno_principal(mascara)
    cintura = linha_de_cintura(mascara)
    vidros = estufa(mascara, cintura)
    (cx1, cy1), (cx2, cy2), r, solo, avisos = detectar_rodas(mascara, rgb, cintura)

    linhas = larguras_por_linha(mascara)
    frente, fundo = linhas[cintura] if linhas[cintura] else (0, largura - 1)
    topo = next(y for y, l in enumerate(linhas) if l)
    # Início e fim da estufa logo acima da cintura: base do para-brisa e fim do vidro traseiro.
    ref = linhas[max(topo, cintura - max(2, int(altura * 0.03)))] or (frente, fundo)
    xa, xc = ref
    soleira = min(solo - r * 0.35, cy1 + r * 0.55)

    picape = carroceria in ("picape_cs", "picape_cd")
    portas = 2 if carroceria in ("picape_cs", "furgao") else 4
    # As portas ficam entre as caixas de roda: a dianteira começa logo atrás da roda da
    # frente; o para-brisa costuma ficar sobre a roda, então a estufa não serve de marco.
    inicio_porta = max(cx1 + r * 1.2, xa)
    if carroceria == "furgao":
        fim_portas = inicio_porta + largura * 0.17
    elif picape:
        fim_portas = xc - (xc - xa) * 0.03
    else:
        fim_portas = max(inicio_porta + largura * 0.2, min(xc, cx2 - r * 1.05))
    # A porta da frente é um pouco maior que a de trás.
    meio_portas = inicio_porta + (fim_portas - inicio_porta) * 0.52 if portas == 4 else fim_portas

    tracos = [
        {"tipo": "carroceria", "d": caminho(silhueta, esc)},
    ]
    if len(vidros) >= 3:
        tracos.append({"tipo": "vidro", "d": caminho(vidros, esc)})
    for x in sorted({inicio_porta, meio_portas, fim_portas}):
        tracos.append({"tipo": "linha", "d": caminho([(x, cintura), (x, soleira)], esc, False)})
    tracos.append({"tipo": "linha", "d": caminho([(frente + largura * 0.02, cintura + altura * 0.06), (fundo - largura * 0.02, cintura + altura * 0.06)], esc, False)})
    for cx, cy in ((cx1, cy1), (cx2, cy2)):
        tracos.append({"tipo": "carroceria", "d": circulo(cx * esc, cy * esc, (r + largura * 0.008) * esc)})
        tracos.append({"tipo": "roda", "d": circulo(cx * esc, cy * esc, r * esc)})
        tracos.append({"tipo": "linha", "d": circulo(cx * esc, cy * esc, r * 0.55 * esc)})

    def reg(codigo, nome, pontos):
        return {
            "codigo": codigo,
            "nome": nome,
            "poligono": [[round(x * esc / W * 100, 1), round(y * esc / H * 100, 1)] for x, y in pontos],
        }

    regioes = [
        reg("RODA_D", "Roda e pneu dianteiro", retangulo(cx1 - r, cy1 - r, cx1 + r, solo)),
        reg("RODA_T", "Roda e pneu traseiro", retangulo(cx2 - r, cy2 - r, cx2 + r, solo)),
    ]
    if len(vidros) >= 3:
        regioes.append(reg("VIDROS_LAT", "Vidros laterais", vidros))
    regioes += [
        reg("TETO_LAT", "Teto", retangulo(xa, topo - altura * 0.02, xc, topo + (cintura - topo) * 0.22)),
        reg("PARACHOQUE_D", "Para-choque dianteiro", retangulo(frente - largura * 0.02, cintura + altura * 0.04, frente + largura * 0.07, solo)),
        reg("PARALAMA_D", "Para-lama dianteiro", retangulo(frente + largura * 0.07, cintura - altura * 0.04, inicio_porta, soleira)),
        reg("PORTA_D", "Porta dianteira", retangulo(inicio_porta, cintura - altura * 0.02, meio_portas, soleira)),
    ]
    if portas == 4:
        regioes.append(reg("PORTA_T", "Porta traseira", retangulo(meio_portas, cintura - altura * 0.02, fim_portas, soleira)))
    if picape:
        regioes.append(reg("CACAMBA", "Lateral da caçamba", retangulo(fim_portas, cintura - altura * 0.04, fundo - largura * 0.04, soleira)))
    elif carroceria == "furgao":
        regioes.append(reg("PARALAMA_T", "Para-lama traseiro", retangulo(cx2 - r * 1.4, cy2 - r * 1.4, cx2 + r * 1.4, soleira)))
        regioes.append(reg("LATERAL_CARGA", "Lateral do compartimento de carga", retangulo(fim_portas, topo, fundo - largura * 0.05, soleira)))
    else:
        regioes.append(reg("PARALAMA_T", "Para-lama / lateral traseira", retangulo(fim_portas, cintura - altura * 0.04, fundo - largura * 0.07, soleira)))
    regioes += [
        reg("PARACHOQUE_T", "Para-choque traseiro", retangulo(fundo - largura * 0.07, cintura + altura * 0.02, fundo + largura * 0.02, solo)),
        reg("SOLEIRA", "Soleira / caixa de ar", retangulo(cx1 + r, soleira, cx2 - r, solo)),
    ]
    return {"largura": W, "altura": round(H, 1), "tracos": tracos, "regioes": regioes}, avisos


# --------------------------------------------------------- frente / traseira


def croqui_frontal(mascara: np.ndarray, vista: str, carroceria: Optional[str]):
    altura, largura = mascara.shape
    esc = LARGURA_FRONTAL / largura
    W, H = LARGURA_FRONTAL, altura * esc

    silhueta = contorno_principal(mascara)
    cintura = linha_de_cintura(mascara)
    vidros = estufa(mascara, cintura)
    linhas = larguras_por_linha(mascara)
    topo = next(y for y, l in enumerate(linhas) if l)
    solo = max(y for y, l in enumerate(linhas) if l)
    esq, dir_ = linhas[cintura] or (0, largura - 1)
    corpo = solo - cintura
    meio = (esq + dir_) / 2
    larg = dir_ - esq

    def faixa(a, b):
        return cintura + corpo * a, cintura + corpo * b

    para_choque = faixa(0.55, 0.82)
    pneus = faixa(0.82, 1.0)
    tracos = [{"tipo": "carroceria", "d": caminho(silhueta, esc)}]
    if len(vidros) >= 3:
        tracos.append({"tipo": "vidro", "d": caminho(vidros, esc)})
    tracos.append({"tipo": "linha", "d": caminho([(esq, para_choque[0]), (dir_, para_choque[0])], esc, False)})

    def reg(codigo, nome, pontos):
        return {
            "codigo": codigo,
            "nome": nome,
            "poligono": [[round(x * esc / W * 100, 1), round(y * esc / H * 100, 1)] for x, y in pontos],
        }

    # Olhando de frente, o lado esquerdo do veículo fica à direita da foto; de trás, à esquerda.
    lado_esq, lado_dir = ((dir_ - larg * 0.26, dir_), (esq, esq + larg * 0.26))
    if vista == "TRASEIRA":
        lado_esq, lado_dir = lado_dir, lado_esq

    luzes = faixa(0.08, 0.38)
    regioes = [
        reg("PNEU_E", "Pneu esquerdo", retangulo(lado_esq[0], pneus[0], lado_esq[1], solo)),
        reg("PNEU_D", "Pneu direito", retangulo(lado_dir[0], pneus[0], lado_dir[1], solo)),
    ]
    if len(vidros) >= 3:
        regioes.append(reg("PARABRISA" if vista == "FRENTE" else "VIGIA", "Para-brisa" if vista == "FRENTE" else "Vidro traseiro", vidros))
    regioes.append(reg("TETO_FRENTE" if vista == "FRENTE" else "TETO_TRAS", "Teto", retangulo(meio - larg * 0.3, topo - altura * 0.02, meio + larg * 0.3, topo + (cintura - topo) * 0.18)))
    if vista == "FRENTE":
        regioes += [
            reg("FAROL_ESQ", "Farol esquerdo", retangulo(lado_esq[0], luzes[0], lado_esq[1], luzes[1])),
            reg("FAROL_DIR", "Farol direito", retangulo(lado_dir[0], luzes[0], lado_dir[1], luzes[1])),
            reg("GRADE", "Grade dianteira", retangulo(meio - larg * 0.22, faixa(0.15, 0.55)[0], meio + larg * 0.22, faixa(0.15, 0.55)[1])),
            reg("CAPO", "Capô", retangulo(esq + larg * 0.05, cintura - altura * 0.02, dir_ - larg * 0.05, faixa(0.0, 0.15)[1])),
            reg("PARACHOQUE_D", "Para-choque dianteiro", retangulo(esq, para_choque[0], dir_, para_choque[1])),
        ]
    else:
        tampa = "Tampa da caçamba" if carroceria in ("picape_cs", "picape_cd") else ("Portas traseiras" if carroceria == "furgao" else "Tampa traseira")
        regioes += [
            reg("LANTERNA_ESQ", "Lanterna esquerda", retangulo(lado_esq[0], luzes[0], lado_esq[1], luzes[1])),
            reg("LANTERNA_DIR", "Lanterna direita", retangulo(lado_dir[0], luzes[0], lado_dir[1], luzes[1])),
            reg("PLACA_T", "Placa e suporte", retangulo(meio - larg * 0.13, faixa(0.38, 0.55)[0], meio + larg * 0.13, faixa(0.38, 0.55)[1])),
            reg("TAMPA_CACAMBA" if carroceria in ("picape_cs", "picape_cd") else "TAMPA", tampa, retangulo(esq + larg * 0.22, cintura - altura * 0.02, dir_ - larg * 0.22, para_choque[0])),
            reg("PARACHOQUE_T", "Para-choque traseiro", retangulo(esq, para_choque[0], dir_, para_choque[1])),
        ]
    # Retrovisores: o que sobra para fora da carroceria perto da cintura.
    if vista == "FRENTE":
        regioes.append(reg("RETROVISOR_ESQ", "Retrovisor esquerdo", retangulo(dir_ - larg * 0.04, cintura - altura * 0.1, dir_ + larg * 0.08, cintura + altura * 0.03)))
        regioes.append(reg("RETROVISOR_DIR", "Retrovisor direito", retangulo(esq - larg * 0.08, cintura - altura * 0.1, esq + larg * 0.04, cintura + altura * 0.03)))
    return {"largura": W, "altura": round(H, 1), "tracos": tracos, "regioes": regioes}, []


# ---------------------------------------------------------------------- API


@app.get("/saude")
def saude():
    return {"ok": True}


@app.post("/croqui")
def gerar(pedido: Pedido):
    rgb = ler_imagem(pedido.imagem)
    desenho = eh_desenho(rgb)
    mascara = recortar_veiculo(rgb, desenho)
    mascara, rgb = enquadrar(mascara, rgb)
    proporcao = mascara.shape[1] / mascara.shape[0]

    if pedido.vista in ("LATERAL_ESQ", "LATERAL_DIR"):
        if proporcao < 1.6:
            raise HTTPException(
                422, "A foto não parece ser de lateral (o carro está estreito demais). Fotografe o lado inteiro do veículo."
            )
        frente_a_direita = pedido.frente_a_direita
        if frente_a_direita is None:
            frente_a_direita = pedido.vista == "LATERAL_DIR"
        # Analisa sempre com a frente à esquerda; a lateral direita é exibida espelhada,
        # igual ao croqui genérico.
        if frente_a_direita:
            mascara, rgb = mascara[:, ::-1].copy(), rgb[:, ::-1].copy()
        croqui, avisos = croqui_lateral(mascara, rgb, pedido.carroceria)
        croqui["imagem"] = desenho_de_traco(rgb, mascara, desenho)
        if pedido.vista == "LATERAL_DIR":
            croqui["espelhado"] = True
            for r in croqui["regioes"]:
                r["poligono"] = [[round(100 - x, 1), y] for x, y in r["poligono"]]
    else:
        if proporcao > 2.2:
            raise HTTPException(422, "A foto parece ser de lateral. Fotografe o veículo de frente (ou de trás).")
        # De frente/de trás o carro é simétrico; foto em diagonal não é.
        espelho = mascara[:, ::-1]
        uniao = np.logical_or(mascara, espelho).sum()
        simetria = np.logical_and(mascara, espelho).sum() / uniao if uniao else 0
        if simetria < (0.6 if desenho else 0.8):
            raise HTTPException(
                422, "A foto está em diagonal. Fotografe o veículo de frente (ou de trás), alinhado ao centro."
            )
        croqui, avisos = croqui_frontal(mascara, pedido.vista, pedido.carroceria)
        croqui["imagem"] = desenho_de_traco(rgb, mascara, desenho)

    return {"croqui": croqui, "avisos": avisos, "origem": "desenho" if desenho else "foto"}
