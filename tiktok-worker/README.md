# Lycoris TikTok Live Micro-Worker

Micro-serviço Node.js que conecta no chat de lives do TikTok via `tiktok-live-connector` e envia os comandos (`!pontos`, `!rank`, etc.) para o webhook do **Lycoris Garden VR**.

## Deploy rápido (Railway / Render / Koyeb)
1. Conecte o repositório `LycorisV2` e defina o **Root Directory** como `tiktok-worker`.
2. Configure a variável de ambiente:
   - `WORKER_SECRET`: copie o valor exibido em **Admin → Configurações Externas → TikTok Live Chat & Comandos**.
   - `EULER_API_KEY` *(opcional)*: chave gratuita da EulerStream caso faça muitas reconexões por dia.
3. Copie a URL pública gerada (ex: `https://lycoris-tiktok-worker.up.railway.app`) e cole em **URL do Micro-Worker Online** no seu painel.
