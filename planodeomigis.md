# Plano de Substituição Total de Emojis — Lycoris Garden VR (`planodeomigis.md`)

> **Status: Concluído no Roadmap v8.** Todos os 12 ícones góticos personalizados foram otimizados em WebP (`public/icons/`), todos os emojis de UI/APIs/Overlays/Admin foram substituídos por ícones góticos ou `lucide-react`, e a única ocorrência mantida propositalmente é o teste interno de canvas em `lib/deviceFingerprint.ts` para não invalidar bans de dispositivo existentes.
>
> **Objetivo:** Eliminar 100% dos emojis Unicode visíveis na interface, mensagens de API, overlays e painel administrativo do **Lycoris Garden VR**, padronizando tudo com os **ícones góticos personalizados** (padrão *Red Spider Lily*) e ícones vetoriais limpos (`lucide-react`) para utilitários de UI.

---

## 1. Diagnóstico Atual do Repositório

Varredura completa em `app/`, `components/` e `lib/` (base: commit `8f8e961`):

- **Arquivos com emojis:** `28`
- **Emojis únicos encontrados:** `50`
- **Ocorrências totais no código-fonte:** `~209`

### Classificação Estratégica de Substituição
1. **Grupo A — Reaproveitar Ícones Góticos que JÁ existem no projeto** (`components/GrimoireIcons.tsx` e `public/icons/`): resolve a maior parte das ocorrências **sem precisar gerar novas imagens**.
2. **Grupo B — Ícones Góticos Personalizados Novos (a solicitar ao usuário antes da execução):** pequena lista curada de artes exclusivas para manter a identidade visual de alto impacto.
3. **Grupo C — Ícones Vetoriais Estruturais (`lucide-react`) + Texto Limpo:** para controles utilitários (relógio, alerta, cadeado, busca, som, dados) e mensagens/headlines retornadas pelas APIs.

---

## 2. Inventário de Ícones Personalizados

### 2.1. Já Disponíveis no Projeto (Reaproveitamento Imediato)

| Emoji(s) atual(is) | Componente / Asset já existente | Onde substituir |
| :--- | :--- | :--- |
| `🩸` `🦇` `🕸️` `⛓️` `🧤` `💔` `🪞` `🛡️` `❄️` `👻` `🧥` `🧪` `✨` `🌺` `🎟️` `🃏` (relíquias) | `GrimoireRelicIcon` (`/icons/grimoire/<relicKey>.webp`) | `GrimoireShopSection.tsx`, `GrimoireSpellFxOverlay.tsx`, `DailyCheckinCard.tsx`, `GrimoireAdminPanel.tsx`, `lib/grimoire.ts` |
| `🌹` (salvar aliado / fallback relíquia) | `SalvadorCarmesimIcon` (`/icons/grimoire/salvador-carmesim.webp`) e `GrimoireBookIcon` | `GrimoireIcons.tsx`, `GrimoireShopSection.tsx` |
| `🔥` (ofensiva / streak) | `LycorisFlameIcon` (`/icons/lycoris-flame.webp`) | `DailyCheckinCard.tsx`, `GrimoireShopSection.tsx`, `PointsTab.tsx` |
| `💜` (apoiador Nitro) | `NitroBadgeIcon` (`/icons/nitro-badge.webp`) | `DailyCheckinCard.tsx`, `PointsAccountsSection.tsx`, `PointsTab.tsx`, `app/api/points/route.ts` |
| `👑` (ranking / coroa / legendary) | `LycorisCrownIcon` (`/icons/lycoris-crown.webp`) | `PointsShopPublicClient.tsx`, `WheelTab.tsx`, `PointsFeedbacksSection.tsx` |
| `🏆` (troféu / categoria ouro) | `LycorisTrophyIcon` (`/icons/lycoris-trophy.webp`) | `PointsShopPublicClient.tsx`, `DailyCheckinCard.tsx`, `WheelTab.tsx`, `PointsFeedbacksSection.tsx`, `RaffleModal.tsx` |
| `🎡` (roleta) | `LycorisWheelIcon` (`/icons/lycoris-wheel.webp`) | `app/api/points/shop/route.ts`, `app/api/points/wallet/redeem/route.ts` (remover emoji da string) |

### 2.2. Novos Ícones Góticos Personalizados para Solicitar ao Usuário (Antes da Execução)

> Todos devem seguir o padrão gótico *Red Spider Lily* (fundo transparente ou recorte limpo) e serão convertidos/compactados em **WebP otimizado** em `public/icons/` para poupar banda e storage.

1. **`lycoris-petal.webp`** — Ícone padrão da moeda Lycoris / Pétala Carmesim (substitui `🌸` e `🌺` como fallback quando o streamer não enviar ícone de moeda personalizado).
2. **`tier-diamond.webp`** — Gema/Diamante gótico ciano-cristal (substitui `💎` na categoria Diamante da Roleta, Loja e Feedbacks).
3. **`tier-bronze.webp`** (ou conjunto de medalhas **`medal-gold.webp`**, **`medal-silver.webp`**, **`medal-bronze.webp`**) — Substitui `🥇`, `🥈`, `🥉` no pódio de Ofensiva (`DailyCheckinCard.tsx`, `StreakRankOverlayClient.tsx`), Sorteio (`RaffleModal.tsx`) e categoria Bronze da Roleta (`WheelTab.tsx`, `PointsShopPublicClient.tsx`, `PointsFeedbacksSection.tsx`).
4. **`grimoire-action.webp`** *(opcional)* — Símbolo de Ação/Energia do Grimório (substitui `⚡` nos contadores de ações diárias — também pode usar `Zap`/`Flame` do `lucide-react` se preferir).
5. **`enigma-lock.webp` / `enigma-unlock.webp`** *(opcional)* — Cadeado gótico selado/destrancado para o Enigma do Jardim (substitui `🔐`/`🔓` — também pode usar `Lock`/`Unlock` do `lucide-react`).

### 2.3. Emojis Utilitários → `lucide-react` ou Remoção Limpa em Strings

| Emojis | Substituição recomendada |
| :--- | :--- |
| `⚔️` `🎯` `💥` | `Swords`, `Crosshair`/`Target`, `Zap` (`lucide-react`) |
| `🛡️` (categoria genérica) | `Shield` (`lucide-react`) |
| `⏳` `⏱️` `📅` | `Hourglass`, `Timer`, `Calendar` (`lucide-react`) |
| `⚠️` `🚨` | `AlertTriangle`, `Siren` (`lucide-react`) |
| `✅` | `CheckCircle2` (`lucide-react`) |
| `🎁` `🎉` | `Gift`, `PartyPopper`/`Sparkles` (`lucide-react`) |
| `✨` | `Sparkles` (`lucide-react`) |
| `🎲` | `Dices` (`lucide-react`) |
| `⚖️` | `Scale` (`lucide-react`) |
| `🔊` | `Volume2` (`lucide-react`) |
| `💰` | `Coins` (`lucide-react`) |
| `💬` | `MessageSquare` (`lucide-react`) |
| `🌿` | `Leaf`/`Sparkles` (`lucide-react`) ou `GrimoireRelicIcon("petal_barrier")` |
| `😊` | Remover texto decorativo ou usar `Heart`/`Sparkles` (`lucide-react`) |
| `🌫️` `💨` `⛓️` (partículas de animação em `GrimoireSpellFxOverlay.tsx`) | Substituir por `GrimoireRelicIcon`, formas SVG/CSS puras (névoa, correntes SVG, partículas de luz e pétalas CSS) — visual muito mais fiel ao tema gótico! |

---

## 3. Mapa Completo por Arquivo e Ordem de Execução (Fases)

### Fase 1 — Assets & Componentes Base de Ícones
- Receber do usuário os ícones personalizados da **Seção 2.2**, converter para `.webp` leve em `public/icons/`.
- Adicionar novos componentes em `components/GrimoireIcons.tsx`:
  - `LycorisPetalIcon` (e remover `fallbackEmoji = '🌹'` de `GrimoireRelicIcon`, usando `GrimoireBookIcon` ou `<Sparkles />` como fallback).
  - `LycorisDiamondIcon`, `LycorisMedalIcon` (`rank: 1 | 2 | 3` ou tier `bronze`).
- Revisar `lib/grimoire.ts` (`16` ocorrências — campo `emoji` no catálogo de relíquias): manter compatibilidade se algum dado precisar, mas parar de renderizar `relic.emoji` na UI (ou remover o campo `emoji` de vez após migrar todos os consumidores para `GrimoireRelicIcon`).
- Revisar `lib/points.ts` (`2` ocorrências — `🌸`, `🌺`) e `lib/deviceFingerprint.ts` (`1` ocorrência — `🌸` em texto de canvas/fallback, verificar se alterar canvas impacta hashes de banimento existentes: **atenção — NÃO alterar a string usada no cálculo de fingerprint para não invalidar bans de dispositivo já registrados!**).

### Fase 2 — Experiência Pública da Loja, Grimório e Check-in (Maior Impacto Visual)
1. `components/GrimoireShopSection.tsx` (**45** ocorrências)
   - Trocar badges de `classifyPersonalEvent` (`🪞`, `🎯`, `💥`, `⚔️`, `🛡️`, `🌹`, `🌿`, `✨`, `🎁`) por ícones `lucide-react` ou `GrimoireRelicIcon`/`SalvadorCarmesimIcon`.
   - Trocar alertas e contadores (`👻`, `🚨`, `⚡`, `⏳`, `🃏`, `✅`, `🎟️`, `🧤`, `🔥`, `🧥`, `💔`) por componentes de ícone.
2. `components/GrimoireSpellFxOverlay.tsx` (**31** ocorrências)
   - Substituir partículas baseadas em texto emoji (`⛓️`, `🦇`, `🩸`, `🕸️`, `🌫️`, `🧤`, `💨`, `✨`, `🌺`, `🌸`, `❄️`, `🃏`) por `GrimoireRelicIcon` + partículas SVG/CSS estilizadas (correntes SVG, gotas carmesim, névoa, flocos, pétalas).
3. `components/DailyCheckinCard.tsx` (**24** ocorrências)
   - Trocar `🔥` (`LycorisFlameIcon`), `💜` (`NitroBadgeIcon`), `🏆` (`LycorisTrophyIcon`), `🥇🥈🥉` (`LycorisMedalIcon`), `🔐`/`🔓` (`Lock`/`Unlock`), `❄️`/`🧪`/`🕸️`/`🃏`/`🎟️` (`GrimoireRelicIcon`), `🎁`/`🎉`/`⚠️` (`lucide-react`), `🌸` (`LycorisPetalIcon`).
4. `components/PointsShopPublicClient.tsx` (**8** ocorrências)
   - Trocar `👑`/`💎`/`🏆`/`🥉`/`🌸`/`🌺`/`✨`/`⚠️` pelos ícones personalizados e `lucide-react`.
5. `components/PointsShopWalletModal.tsx` (**2** ocorrências — `✨`)
6. `components/PointsShopWheelBlock.tsx` (**1** ocorrência — `🌸`)
7. `components/GallerySection.tsx` (**2** ocorrências — `😊`, `✨`)

### Fase 3 — Overlays OBS (`/overlay/*`)
1. `components/overlay/StreakRankOverlayClient.tsx` (**3** ocorrências — `🥇`, `🥈`, `🥉` → `LycorisMedalIcon`)
2. `components/overlay/PointsRankOverlayClient.tsx` (**2** ocorrências — fallback `currency_symbol: '🌸'` → renderizar `LycorisPetalIcon` quando não houver `currency_icon_url`)

### Fase 4 — Painel Administrativo
1. `components/admin/GrimoireAdminPanel.tsx` (**13** ocorrências — `🎟️`, `⏳`, `⚔️`, `🛡️`, `🎲`, `📅`, `⏱️`, `⚖️`, `✨`, `⚡`, `👻`)
   - Observação: `<option>` nativo de `<select>` não renderiza JSX/imagens; onde houver `<option>{r.emoji} {rCopy.name}</option>`, remover o emoji e deixar apenas `{rCopy.name}` limpo (ou usar dropdown customizado se fizer sentido).
2. `components/admin/WheelTab.tsx` (**11** ocorrências — `👑`, `💎`, `🏆`, `🥉`)
3. `components/admin/PointsTab.tsx` (**6** ocorrências — `🌸`, `💜`, `🔥`, `🔐`)
4. `components/admin/OverlayGalleryTab.tsx` (**5** ocorrências — `🩸`, `🪞`, `✨`, `🔊`)
5. `components/admin/PointsFeedbacksSection.tsx` (**5** ocorrências — `👑`, `💎`, `🏆`, `🥉`, `🎁`)
6. `components/admin/RaffleModal.tsx` (**4** ocorrências — `🥇`, `🥈`, `🥉`, `🏆`)
7. `components/admin/PointsAccountsSection.tsx` (**3** ocorrências — `⚠️`, `💜`)
8. `components/admin/PointsShopManager.tsx` (**3** ocorrências — `🌸`, `💰`, `💬`)
9. `components/admin/DashboardTab.tsx` (**1** ocorrência — `🌸`)

### Fase 5 — APIs e Mensagens de Retorno (Backend)
Remover emojis prefixados nas strings de erro/sucesso/crônicas retornadas pelas rotas (o front-end já exibe o ícone adequado no toast, pop-up e crônica):
1. `app/api/points/wallet/grimoire/route.ts` (**9** ocorrências — `🧥`, `🃏`, `💔`, `🎟️`, `🧤`)
2. `app/api/points/route.ts` (**3** ocorrências — `🌸`, `💜`)
3. `app/api/points/wallet/checkin/unlock/route.ts` (**2** ocorrências — `🔓`)
4. `app/api/points/shop/public/route.ts` (**1** ocorrência — `🌸`)
5. `app/api/points/shop/route.ts` (**1** ocorrência — `🎡`)
6. `app/api/points/wallet/redeem/route.ts` (**1** ocorrência — `🎡`)

---

## 4. Pontos de Atenção / Cuidados Técnicos

1. **`lib/deviceFingerprint.ts`:** NÃO remover nem modificar o emoji usado no teste de renderização de canvas do fingerprint (se for parte da assinatura de hardware), para não quebrar a identificação de dispositivos já banidos no banco.
2. **Dados antigos no banco (Supabase):**
   - `points_config.currency_symbol`: pode conter `'🌸'` em contas já criadas. Em vez de quebrar contas antigas, sempre que `currency_icon_url` estiver vazio, renderizar `LycorisPetalIcon` na UI em vez de exibir o texto `currency_symbol` quando for emoji.
   - `grimoire_events` / `points_ledger` / `supporter_admin_notifications` antigos: registros históricos já gravados podem conter emojis no texto. Opcionalmente, criar um helper `stripLegacyEmojis(text)` apenas na camada visual de leitura ou deixar apenas novos registros 100% limpos (decidir com o usuário no dia da execução).
3. **`<option>` de `<select>` nativos:** Não suportam `<img>`/`<svg>`. Limpar os textos removendo o emoji prefixado.
4. **Compactação obrigatória:** Todo novo ícone enviado pelo usuário deve ser salvo em `.webp` otimizado (`<= 20–40 KB`) em `public/icons/`.

---

## 5. Checklist de Verificação Final (Quando Executarmos)

- [x] Rodar o script de varredura Unicode em `app/`, `components/` e `lib/` confirmando **0 emojis em UI/mensagens** (exceto eventual teste interno intencional de canvas em `lib/deviceFingerprint.ts`).
- [x] Rodar `npx tsc --noEmit` (0 erros).
- [x] Rodar `node scripts/qa-audit.mjs --skip-live` (0 alertas críticos).
- [ ] Conferir visualmente no mobile e desktop: Loja de Pontos, Grimório (todas as abas + animações de feitiço), Check-in, Overlays OBS e Painel Admin.
- [x] Commit + `git pull --rebase origin main` + `git push origin main`.
