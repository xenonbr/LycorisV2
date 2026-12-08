# Lycoris Garden VR — Documentação de Continuidade (Handoff)

> Guia completo para qualquer desenvolvedor ou agente de IA continuar o desenvolvimento do **Lycoris Garden VR** mantendo 100% dos padrões, arquitetura e regras estabelecidas.

---

## 1. Visão Geral e Stack

- **Projeto:** Lycoris Garden VR (`lycoris-garden-web`)
- **Framework:** Next.js 15 (App Router) + TypeScript + Tailwind CSS
- **Banco de Dados / Realtime / Storage:** Supabase (projeto `Lylyv2`, ref `ryeiymuisgdqglkvxgbs`)
- **Hospedagem / Deploy:** Vercel (`lycoris-v2`, produção em `https://lycorisgardenvr.vercel.app`)
- **Repositório GitHub:** `xenonbr/LycorisV2` (branch `main` — push dispara deploy automático na Vercel)
- **Micro-Worker TikTok (opcional):** pasta `tiktok-worker/` pronta para subir no Railway / Render / Koyeb

---

## 2. Regras Obrigatórias do Projeto (Não Quebrar!)

1. **Estética *Red Spider Lily* (Dark Gothic):**
   - Paleta base: fundos escuros (`#09090D`, `zinc-950`), carmesim (`#E11D48` / `lycoris-*`), dourado (`#DAAF37` / `gothic-gold`), glassmorphism (`backdrop-blur`), tipografia `font-serif` em títulos.
2. **Rotas `/overlay/*` 100% Transparentes (OBS Studio):**
   - NUNCA renderizar Navbar, Footer, Splash Screen ou pétalas de fundo nas rotas `/overlay/*`.
3. **Isolamento Multi-Tenant Rigoroso (`owner_id` / `created_by_id`):**
   - Cada conta do painel (`/admin`) é independente.
   - **TODAS** as queries, mutations, canais Supabase Realtime, webhooks e overlays devem filtrar estritamente por `owner_id` (ou `created_by_id` nas roletas/sorteios). Dados de um usuário **NUNCA** podem aparecer para outro.
4. **Compressão Obrigatória de Mídia:**
   - Todo upload de imagem no painel deve passar por `compressImageFile` (`components/admin/adminApi.ts`) convertendo para WebP (preservando transparência quando necessário).
   - Todo upload de áudio deve passar por `compressAudioFile` (limite de 3 MB).
5. **Módulos Novos no Admin:**
   - Todo novo módulo (`AdminModuleKey` em `lib/types.ts` + `lib/auth.ts` + `components/admin/adminApi.ts` + `components/admin/AccessTab.tsx`) **DEVE** aparecer automaticamente como card em `components/admin/DashboardTab.tsx` quando o usuário tiver permissão (e ficar oculto caso contrário).
6. **Zero Dependência de APIs Pagas/Externas Sem Aprovação:**
   - Tudo deve rodar nativamente em Next.js + Supabase + Vercel sempre que possível.
7. **Loja de Pontos Privada por Link:**
   - A página pública `/loja-pontos/[key]` **NÃO** deve ser linkada na Navbar nem na Home. Cada usuário acessa e compartilha exclusivamente o seu link único (`shop_key`).

---

## 3. Mapa de Funcionalidades Implementadas

### 3.1 Wheel of Fortune (Roleta de Prêmios)
- **Arquivos:** `components/admin/WheelTab.tsx`, `components/overlay/WheelOverlayClient.tsx`, `lib/wheelMath.ts`, `app/api/wheels/route.ts`, `app/api/wheels/spin/route.ts`
- **Recursos:**
  - Pré-visualização ao vivo em Canvas no topo da coluna direita (`LiveWheelPreview`) com teste de giro local.
  - Ajuste visual de foto por fatia (`cover`/`contain`, rotação `0–360°`, zoom `50–250%`, offset X/Y) com prévia de fatia (`SliceWedgePreview`) e helper compartilhado `drawSliceImageInWedge`.
  - Reordenação por Drag & Drop, setas `↑`/`↓` e botão **Embaralhar**.
  - **Tiers de Superganho:** **Ganho Bronze** (`bronze`), **Ganho Ouro** (`gold`), **Ganho Diamond** (`diamond`, com chuva de diamantes SVG facetados).
  - **Probabilidades avançadas:** aceita frações até `0.001%` e **`0%` absoluto** (matematicamente impossível de cair em `pickWeightedSliceIndex`).
  - **Física de Suspense:** quase-ganho (beira a fatia de superganho sem entrar) e ameaça de sair do superganho (com retorno garantido para o `targetIdx` sorteado no servidor).
  - **Vencedores de Superganhos:** card dedicado filtrável por Diamond/Ouro/Bronze com botão **Limpar** (`action: 'clear_super_wins'`).
  - **Teste interno de % (100 giros sem overlay):** roda 100 giros locais com `pickWeightedSliceIndex` sem gravar no banco e sem disparar OBS, mostrando relatório temporário por fatia + **resumo total e por tier de Superganhos**.
  - **Integração com Pontos:** cada fatia pode dar (`+`) ou remover (`-`) pontos (`points_delta`) na carteira do apoiador via LivePix.

### 3.2 Sistema de Pontos + Loja de Pontos
- **Arquivos:**
  - Admin: `components/admin/PointsTab.tsx`, `components/admin/PointsShopManager.tsx`
  - Público: `app/loja-pontos/[key]/page.tsx`, `components/PointsShopPublicClient.tsx`
  - APIs & Lógica: `lib/points.ts`, `app/api/points/route.ts`, `app/api/points/shop/route.ts`, `app/api/points/shop/public/route.ts`
- **Recursos do Sistema de Pontos:**
  - Conversão automática de PIX LivePix em moeda própria (nome, emoji ou ícone PNG WebP customizado).
  - `Importar Histórico PIX` retroativo, ajuste manual (`+`/`-`), **Edição em Massa** (`add`, `remove`, `set`, `multiply`, exclusão em lote), extrato auditável (`points_ledger`) e exportação CSV.
  - Coluna de busca normalizada no Supabase: **`nick_normalized`** (atenção: não usar `normalized_nick`).
- **Recursos da Loja de Pontos:**
  - Sub-aba **`Loja de Pontos`** dentro de `PointsTab.tsx` com link exclusivo `/loja-pontos/[shop_key]`.
  - Personalização completa (título, subtítulo, banner WebP, cor de destaque, instruções de resgate, toggles de Rank e Superprêmios).
  - CRUD completo de itens + botão **Duplicar item** + paginação (6 itens/página no admin, 9 itens/página na loja pública) + busca e filtros de categoria.
  - **Resgate feito exclusivamente pelo Streamer/ADM** (`Registrar Resgate`) com comboboxes pesquisáveis (apoiador + item), validação ao vivo de saldo pós-resgate e checkbox *Marcar como já entregue*.
  - **Histórico de Resgates** (`points_shop_redemptions`) com status `pending` / `delivered` / `cancelled`, filtros, busca e botões rápidos de conclusão/entrega.
  - **Página Pública (`/loja-pontos/[key]`):** Consulta de Pontos por nick → **Rank de Pontos + Últimos Superprêmios** → **Catálogo de Prêmios** (com busca, categorias, ordenação e filtro inteligente *Posso resgatar*).

### 3.3 Galeria de Overlays OBS + Exibição Periódica
- **Arquivos:** `components/admin/OverlayGalleryTab.tsx`, `components/admin/OverlayThemeEditor.tsx`, `components/overlay/*`, `components/overlay/usePeriodicVisibility.ts`
- **Overlays disponíveis (`/overlay/*`):**
  - Alertas PIX + TTS (`/overlay/alertas/[ownerId]`)
  - Meta PIX (`/overlay/meta/[id]`) — com animação `+R$ X (Nick)` e modal **Simular PIX** via `manual_offset`
  - Timer Pixathon (`/overlay/timer/[id]`)
  - Top Apoiadores (`/overlay/apoiadores/[id]`)
  - Rank de Pontos (`/overlay/pontos/[id]`) — auto-sync + Realtime + acorda com comandos do TikTok
  - Wheel of Fortune (`/overlay/roleta/[id]`)
  - Sorteio (`/overlay/sorteio/[id]`)
  - Enquete (`/overlay/enquete/[id]`)
- **Recursos globais:**
  - Botão padronizado **Configurar** + toggle rápido **Ativo / Desativado** em todos os cards da galeria.
  - **Exibição Periódica** (`usePeriodicVisibility.ts`): permite configurar intervalo e tempo na tela em todos os overlays, acordando automaticamente quando ocorre evento relevante (PIX, meta, comando TikTok).

### 3.4 Sorteios (Giveaways)
- **Arquivos:** `components/admin/GiveawaysTab.tsx`, `app/sorteio/[id]/page.tsx`, `app/api/giveaways/*`, `lib/deviceFingerprint.ts`
- **Recursos:**
  - Campo público de inscrição com rótulo **"Seu nick do Discord"**.
  - Botão **Apagar todos** os participantes de uma vez (`DELETE /api/giveaways/entries?giveaway_id=...&all=1`).
  - **Travas Anti-Duplicidade (Nível 1):** fingerprint de dispositivo (`device_hash` via Canvas + WebGL + hardware SHA-256), `client_token` sincronizado entre `localStorage` + `IndexedDB`, índices únicos no Supabase, honeypot invisível e tempo mínimo de 1,2s (normalização de nick foi mantida desativada por escolha do usuário).

### 3.5 TikTok Live Chat & Comandos de Chat
- **Arquivos:**
  - Conexão (somente credenciais/status): `components/admin/SettingsTab.tsx` (Conexões Externas)
  - Comandos (aba dedicada em Funcionalidades): `components/admin/ChatCommandsTab.tsx` (módulo `chat_commands`)
  - APIs: `app/api/tiktok/route.ts`, `app/api/tiktok/webhook/route.ts`
  - Micro-Worker Cloud: `tiktok-worker/` (`index.js`, `package.json`, `Dockerfile`, `README.md`)
- **Fluxo:**
  - O usuário conecta `@usuario` + URL do Micro-Worker (Railway/Render/Koyeb) em **Conexões Externas**.
  - Em **Comandos de Chat**, configura `!pontos`, `!rank`, cooldown anti-spam, tempo na tela e testa direto no OBS.
  - Quando o chat recebe `!pontos` ou `!rank`, o webhook grava em `tiktok_overlay_events` (Supabase Realtime) e o **Overlay de Rank de Pontos** acorda na tela mostrando o banner de saldo do viewer + ranking.

---

## 4. Principais Tabelas no Supabase (`public`)

- **LivePix & Overlays:** `pix_integrations`, `pix_messages`, `pix_goals`, `pixathon_timers`, `pix_alert_rules`, `pix_alert_events`, `supporter_widgets`, `points_rank_widgets`
- **Wheel of Fortune:** `wheel_configs`, `wheel_spins` (com coluna `prize_tier`)
- **Sorteios:** `giveaways`, `giveaway_entries` (com `device_hash` e `client_token`)
- **Sistema & Loja de Pontos:** `points_config` (com `currency_icon_url`), `supporter_points` (com `nick_normalized`), `points_ledger`, `points_shop_config` (com `shop_key`), `points_shop_items`, `points_shop_redemptions`
- **TikTok Live:** `tiktok_integrations`, `tiktok_overlay_events` (Realtime ativo)

---

## 5. Como Conectar o Antigravity no Outro Computador (GitHub, Supabase e Vercel)

Para o agente no novo PC trabalhar com o mesmo fluxo (editar código → validar TypeScript → rodar SQL no Supabase → subir no GitHub → deploy automático na Vercel), faça este checklist rápido:

### 5.1 GitHub (`xenonbr/LycorisV2`, branch `main`)
- **Opção recomendada (Git normal):**
  1. Instale o **Git** no PC (`https://git-scm.com`).
  2. Clone o repositório:
     ```bash
     git clone https://github.com/xenonbr/LycorisV2.git
     cd LycorisV2
     npm install
     ```
  3. Faça login no GitHub pelo **GitHub CLI** (`gh auth login`) ou via **Git Credential Manager** / Personal Access Token (Fine-grained PAT com permissão *Contents: Read & Write* em `xenonbr/LycorisV2`).
- **Importante:** Nunca salve tokens/PATs dentro de arquivos do repositório. Se o PC não tiver `git`, o agente pode fazer push via API REST do GitHub usando uma variável de ambiente temporária (`GH_PAT`) fora do repo.

### 5.2 Supabase (MCP `supabase_mcp` — projeto `Lylyv2`)
1. No Antigravity do outro computador, abra o **Plugins Manager** (Gerenciador de Plugins).
2. Instale e ative o plugin oficial **Supabase**.
3. Clique em **Conectar / Sign in** e entre na sua conta do Supabase.
4. Dados de referência do projeto:
   - **Nome:** `Lylyv2`
   - **Project Ref / ID:** `ryeiymuisgdqglkvxgbs`
5. Com o MCP conectado, o agente consegue criar/alterar tabelas, índices, RLS e Realtime via `execute_sql` sempre de forma não-destrutiva (`IF NOT EXISTS`).

### 5.3 Vercel (MCP `vercel-plugin_vercel` — projeto `lycoris-v2`)
1. No **Plugins Manager** do Antigravity, instale e ative o plugin oficial **Vercel**.
2. Faça login na sua conta da Vercel.
3. Dados de referência do projeto:
   - **Projeto:** `lycoris-v2`
   - **Project ID:** `prj_FUBWZPC6xE0VPuKqKu5YnNOudF0D`
   - **Produção:** `https://lycorisgardenvr.vercel.app`
4. Qualquer push na branch `main` de `xenonbr/LycorisV2` dispara o deploy automático em produção na Vercel.

### 5.4 Variáveis de Ambiente Locais (`.env.local`)
- Caso queira rodar localmente (`npm run dev`), copie o `.env.local` do PC anterior ou baixe direto da Vercel após autenticar:
  ```bash
  npx vercel link
  npx vercel env pull .env.local
  ```

---

## 6. Fluxo Padrão de Desenvolvimento para o Próximo Agente

1. Ao abrir a pasta no Antigravity, o arquivo `.agents/rules/lycoris-garden.md` é carregado automaticamente.
2. Leia este `HANDOFF.md` para ter o mapa completo das funcionalidades e tabelas.
3. Antes de qualquer push para `main`, sempre valide com:
   ```bash
   npx tsc --noEmit
   ```
4. Para mudanças de banco, aplique SQL não-destrutivo (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`) via `supabase_mcp` (`project_id: "ryeiymuisgdqglkvxgbs"`).
5. Faça push apenas dos arquivos alterados para `xenonbr/LycorisV2@main` — a Vercel publica automaticamente em ~30 segundos.
