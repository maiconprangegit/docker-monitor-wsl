# Docker Monitor (local)

Projeto mínimo para monitorar e controlar containers Docker localmente.
- Backend: Node.js + Express + dockerode + socket.io
- Frontend: página estática servida pelo Express (em `public/index.html`)

## Recursos
- Lista containers (running / all)
- Start / Stop / Restart / Remove
- Logs em tempo real (via Socket.IO)
- Eventos do Docker (via socket)
- Stats (stream) — visualizado no console do navegador

## Observações sobre WSL2 / Windows
- O servidor faz **detecção automática** do socket:
  - Usa `DOCKER_SOCKET` se definido (ex: `DOCKER_SOCKET=/var/run/docker.sock`)
  - Em Windows, tenta usar `//./pipe/docker_engine`
  - Em Linux/WSL, usa `/var/run/docker.sock` se existir
- Como você rodará dentro do WSL (Ubuntu), mantenha `node server.js` rodando no WSL e o socket `/var/run/docker.sock` será acessível.

## Como rodar (no WSL / Linux)
1. Extraia o zip
2. No terminal (WSL), entre na pasta do projeto:
   ```bash
   cd docker-monitor-wsl
   ```
3. Instale dependências:
   ```bash
   npm install
   ```
4. Inicie:
   ```bash
   npm start
   ```
5. Abra no navegador:
   ```
   http://127.0.0.1:3000
   ```

## Permissões Docker
- Assegure que seu usuário do WSL tenha acesso ao Docker sem `sudo`.
  - Se `docker ps` pedir sudo, adicione seu usuário ao grupo `docker`:
    ```bash
    sudo usermod -aG docker $USER
    ```
  - Depois, faça logout/login no WSL para aplicar o grupo.

## Customização
- Para forçar um socket diferente (ex: testing), exporte `DOCKER_SOCKET`:
  ```bash
  export DOCKER_SOCKET=/var/run/docker.sock
  npm start
  ```

## Aviso de Segurança
- Este servidor expõe controles que podem gerenciar containers. Rode **apenas em localhost** e não exponha para redes públicas sem autenticação.
