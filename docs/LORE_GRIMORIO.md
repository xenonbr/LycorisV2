# Bíblia de Lore — O Grimório da Lycoris & O Jardim Carmesim

> **Propósito deste documento:** Referência canônica do universo **Lycoris Garden VR** para manter consistência narrativa, estética e mecânica em todos os sistemas do Grimório (Relíquias, Maldições, Ofensiva, Crônicas e Eventos Aleatórios) — servindo de guia permanente para desenvolvedores e agentes de IA em futuras expansões.

---

## 1. O Universo: O Jardim Carmesim & O Ciclo da Raiz e da Chama

O **Jardim Carmesim** é um domínio crepuscular onde flores de *Lycoris radiata* (lírios-aranha vermelhos) florescem sob um céu perpetuamente banhado por névoa dourada e luz de eclipse. Não é apenas um cenário: o Jardim é um **organismo vivo** regido pelo **Ciclo da Raiz e da Chama**.

* **A Chama (Ofensiva):** Cada apoiador que mantém sua ofensiva acesa sustenta uma chama viva contra o crepúsculo.
* **A Essência / Seiva (`{currency}`):** Cada moeda acumulada (Lírios / Lycoris ou a moeda configurada pela loja) representa seiva vital colhida desse solo místico. Todo tributo perdido num pacto é essência devolvida às raízes.
* **O Eclipse:** Quando a lua se tinge de vermelho, as raízes soltam relíquias esquecidas, ecos de guardiões antigos e cobranças da Coroa — despertando os **Chamados do Grimório**.

---

## 2. Entidades Canônicas (Retratos e Cenas Animadas em `public/icons/grimoire/events/`)

Cada entidade possui um retrato estático (`<entity_key>.webp`, `240×240`) e três cenas animadas (`scenes/<entity_key>_idle.webp`, `_win.webp` e `_loss.webp`).

| Chave (`entityKey`) | Nome Canônico | Subtítulo Canônico | Papel no Universo |
|---|---|---|---|
| `queen_pratus` | **Rainha Carmesim Pratus** | *Soberana do Trono das Pétalas* | Observa do Trono das Pétalas com olhar carmesim e sorriso enigmático. Testa quem merece manter a chama acesa, premia constância (`high_streak`), pune ambição vazia e emite decretos de vingança (`recent_attack`). **Entidade canônica oficial em todas as lojas.** |
| `petal_merchant` | **O Mercador das Pétalas** | *Agiota da Balança de Prata* | Viajante encapuzado que pesa pétalas e dívidas entre eclipses. Odeia relíquias paradas (`has_bag_items`); negocia Selos de Desconto, lacres misteriosos e apostas com juros do eclipse. |
| `mirror_voice` | **Vozes do Espelho** | *Memórias dos Guardiões Caídos* | Reflexos presos de antigos guardiões cujas chamas se apagaram. Falam sempre em 1ª pessoa do plural (*"nós vimos..."*), oferecendo barreiras de vidro ou testando a vaidade de quem encara o passado. |
| `eclipse_shadow` | **Sombra do Eclipse** | *Fenda da Lua Carmesim* | Nasce quando a lua sangra e quando um guardião oculta o próprio nome (`shadow_veil` / `crimson_cloak`). Curta, cortante e ligada a atalhos na névoa, cofres entre espinhos e furtos silenciosos. |
| `blood_altar` | **Altar Carmesim** | *Primeiro Santuário das Raízes* | Onde foram forjadas as relíquias originais. Ritualístico e quase silencioso: responde apenas a oferenda verdadeira, silêncio respeitoso ou coragem diante da flor ardente. |
| `crimson_raven` | **Corvo Mensageiro** | *Batedor das Cinzas Reais* | Arauto alado da Rainha Pratus que carrega uma *Lycoris* no bico. Transporta despachos lacrados, vigia rastros de ataques recentes (`recent_attack`) e testa a lealdade diante da Coroa. |

---

## 3. As 16 Relíquias do Grimório (Ícones em `public/icons/grimoire/`)

### Ofensivas (Maldições)
1. **Ceifador de Ofensiva (`reaper_streak`)** — Ceifa dias da ofensiva do alvo e zera o buff semanal acumulado.
2. **Sanguessuga Carmesim (`crimson_leech`)** — Drena pontos da carteira do rival para o atacante.
3. **Névoa do Esquecimento (`fog_curse`)** — Reduz pela metade os pontos do próximo check-in diário do alvo.
4. **Selo de Sangue (`blood_seal`)** — Tranca o check-in diário do alvo até pagar pedágio ou purificar.
5. **Mãos Leves (`sleight_of_hand`)** — Uso instantâneo; furta 1 item aleatório da mochila do alvo (se vazia, consome o uso).
6. **Anulador Sanguinário (`blood_nullifier`)** — Fragmento proibido forjado quando o Eclipse fende o Altar. Uso instantâneo capaz de estilhaçar Barreira de Pétalas e Espelho de Lycoris ativos, ignorando inclusive o reflexo do Espelho.

### Defensivas
7. **Espelho de Lycoris (`lycoris_mirror`)** — Arma reflexo por 24h (uso único, rasga o Véu das Sombras) ou revida imediatamente uma maldição pairando.
8. **Barreira de Pétalas (`petal_barrier`)** — Purifica maldições/Selos de Sangue e cria imunidade temporária no usuário ou em um aliado sob ataque.
9. **Pétala Congelada (`frozen_petal`)** — Protege automaticamente a ofensiva caso o usuário perca 1 dia de check-in.
10. **Véu das Sombras (`shadow_veil`)** — Oculta a identidade do atacante no próximo ataque (*Sombra Anônima*), revelando-se se refletido pelo Espelho.
11. **Manto da Invisibilidade Carmesim (`crimson_cloak`)** — Tecido da própria névoa da Sombra do Eclipse. Oculta o saldo nos rankings e protege contra ataques por 24h — mas se rompe imediatamente ao derramar sangue (atacar alguém).

### Buffs & Relíquias Especiais
12. **Elixir Carmesim (`crimson_elixir`)** — Dobra os pontos base do próximo check-in (acumula com Discord Nitro 2x para 4x).
13. **Flor do Eclipse (`eclipse_flower`)** — Avança a ofensiva ativa em dias extras (recarga de 7 dias).
14. **Bênção Carmesim (`pix_blessing`)** — Multiplicador temporário de pontos nos PIX enviados pelo usuário.
15. **Selo do Mercador (`merchant_seal`)** — Cupom de desconto (% OFF) para a próxima ação paga no Grimório (drop de check-in, evento ou presente do streamer).
16. **Bobo da Corte Carmesim (`crimson_jester`)** — Relíquia apócrifa que ri das regras da Rainha. Drop raro do Check-in Diário (ou presente do streamer) que assume a forma de qualquer habilidade ativa do Grimório na mochila.

---

## 4. Regras de Design dos Eventos Aleatórios ("Chamados do Jardim Carmesim")

1. **Disparo:** Pode ocorrer ao interagir com a loja (abrir a loja, realizar check-in ou usar o Grimório), respeitando **chance %**, **limite diário por pessoa** e **cooldown em horas** configurados no painel admin.
2. **Segurança Financeira:** O saldo do apoiador **nunca fica negativo** (trava em `0`). Opções que envolvem oferta/aposta de pontos exigem saldo mínimo (`minBalance`).
3. **Consentimento Sempre Presente:** Todo evento possui 2–3 escolhas narrativas + **1 opção segura/neutra** (*"Recusar / Seguir em frente"*). Se o modal for fechado sem decisão, o chamado fica pendente no topo do Grimório e expira automaticamente em 6 horas.
4. **Reatividade ao Contexto:** Eventos com `contextTag` (`recent_attack`, `high_streak`, `has_bag_items`) recebem prioridade quando o jogador está naquela situação, conectando a narrativa diretamente às batalhas de ataque/defesa e à ofensiva.
5. **Apresentação RPG (Palco + Diálogo):** O modal `GrimoireEncounterModal` exibe um palco animado `16:9` no topo (`idle` durante a escolha; `win` / `loss` na reação; filtro crepuscular em `isSafeDecline`). Narrações (itálico) e falas entre aspas duplas (destaque) são separadas por `splitEncounterNarrative`.
6. **Crônicas & OBS:** Toda decisão resolvida gera registro em `grimoire_events` (`event_type = 'encounter'`), aparecendo nas **Crônicas Pessoais** e nas **Crônicas Globais**.

---

## 5. Cenas Animadas & Guia para Expansão Futura

- **Catálogo e helpers:** `lib/grimoireEvents.ts` → `GRIMOIRE_ENCOUNTER_CATALOG`, `GRIMOIRE_SPECIAL_SCENE_MAP`, `getGrimoireEncounterSceneSrc` e `splitEncounterNarrative`.
- **Tabela de encontros:** `public.grimoire_encounters` (isolada por `owner_id`, com RLS ativado).
- **API pública:** `app/api/points/wallet/grimoire/encounters/route.ts` (`GET` para checar/sortear chamado, `POST` para resolver escolha).
- **Retratos estáticos:** WebP (`240×240`, `< 20 KB`) em `public/icons/grimoire/events/` — **0 bytes** no Storage da Supabase.
- **Cenas animadas do Palco RPG (`public/icons/grimoire/events/scenes/`):**
  - Formato obrigatório: **WebP animado** (`libwebp_anim`, `16:9`, preferencialmente `512×288`, `10–12 fps`, loop infinito, sem áudio) — compatível com cache Stale-While-Revalidate do Service Worker e Economia de Energia do iOS.
  - Orçamento de peso: meta `<= 400 KB` por arquivo (teto `500 KB`).
  - Padrão de nomes: `<entity_key>_idle.webp`, `<entity_key>_win.webp`, `<entity_key>_loss.webp` (6 entidades × 3 = 18 cenas base).
  - Cenas especiais (`GRIMOIRE_SPECIAL_SCENE_MAP`): `scene_altar_ritual.webp`, `scene_queen_audience.webp`, `scene_queen_vengeance.webp`, `scene_raven_intel.webp`. Qualquer evento sem cena especial (como `queen_pratus_flame_favor`) usa automaticamente o `_idle.webp` da sua entidade.
  - Preload sob demanda: `_win` e `_loss` só são pré-carregados quando o jogador clica em uma escolha não-neutra (`!isSafeDecline`).
