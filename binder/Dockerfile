FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build -- --base=./

FROM python:3.11-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential swig libgl1 libglfw3 libglib2.0-0 git \
    && apt-get clean && rm -rf /var/lib/apt/lists/*
WORKDIR /home/jovyan
COPY pyproject.toml ./
RUN pip install --no-cache-dir uv==0.11.8 \
    && uv pip install --system --no-cache --torch-backend cpu -r pyproject.toml \
    && uv pip install --system --no-cache 'notebook>=7,<8' 'jupyterhub>=4,<6' 'jupyter-server-proxy>=4,<5'
RUN useradd --uid 1000 --create-home --no-log-init jovyan && chown jovyan:jovyan /home/jovyan
COPY --chown=jovyan:jovyan lunar/ lunar/
COPY --from=frontend --chown=jovyan:jovyan /build/dist/ frontend/dist/
COPY binder/jupyter_server_config.py /etc/jupyter/jupyter_server_config.py
ENV SDL_VIDEODRIVER=dummy OMP_NUM_THREADS=1 HOME=/home/jovyan
USER jovyan
CMD ["jupyter", "notebook", "--ip=0.0.0.0"]
