# Serviço de visão computacional do Dealsys: gera o croqui do veículo a partir da foto.
# Tudo aberto e local: U²-Net (recorte do veículo, via rembg) + OpenCV. Nenhuma API paga.
FROM python:3.12-slim

WORKDIR /app

# Bibliotecas de sistema do WeasyPrint (PDF do documento assinado) e fonte com acentos.
RUN apt-get update && apt-get install -y --no-install-recommends \
      libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 U2NET_HOME=/modelos

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Baixa o modelo de recorte no build, para o container não depender de internet ao rodar.
RUN python -c "from rembg import new_session; new_session('u2net')"

COPY app.py produtos.py documentos.py ./
ENV DADOS_DIR=/dados
EXPOSE 8000
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
