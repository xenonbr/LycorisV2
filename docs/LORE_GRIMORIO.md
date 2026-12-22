# Bíblia de Lore — O Grimório da Lycoris & O Jardim Carmesim

> **Propósito deste documento:** Referência canônica do universo **Lycoris Garden VR** para manter consistência narrativa, estética e mecânica em todos os sistemas do Grimório (Relíquias, Maldições, Ofensiva, Crônicas e Eventos Aleatórios) — servindo de guia permanente para desenvolvedores e agentes de IA em futuras expansões.

---

## 1. O Universo: O Jardim Carmesim

O **Jardim Carmesim** é um domínio crepuscular onde flores de *Lycoris radiata* (lírios-aranha vermelhos) florescem sob um céu perpetuamente banhado por névoa dourada e luz de eclipse. Cada apoiador que acende sua **Ofensiva** cultiva uma chama no jardim; cada moeda acumulada (Lírios / Lycoris ou a moeda configurada pela loja) representa essência vital colhida desse solo místico.

Mas o Jardim nunca dorme em paz: rivalidades nascem entre os guardiões das chamas, maldições pairam sobre os descuidados e entidades antigas observam cada passo — oferecendo pactos, provações e bênçãos a quem ousa responder aos **Chamados do Grimório**.

---

## 2. Entidades Canônicas (Retratos em `public/icons/grimoire/events/`)

| Chave (`entityKey`) | Nome Canônico | Retrato | Papel no Universo |
|---|---|---|---|
| `queen_pratus` | **Rainha Carmesim Pratus** | `/icons/grimoire/events/queen_pratus.webp` | Soberana absoluta do Jardim Carmesim. Observa do Trono das Pétalas com olhar carmesim e sorriso enigmático. Recompensa devoção (ofensivas altas), testa a coragem dos súditos e concede audiências raras que podem mudar o destino de uma carteira ou conceder relíquias poderosas. **Entidade canônica oficial em todas as lojas.** |
| `petal_merchant` | **O Mercador das Pétalas** | `/icons/grimoire/events/petal_merchant.webp` | Viajante mascarado e encapuzado que pesa pétalas de Lycoris em sua balança de prata. Negocia Selos de Desconto, relíquias raras, trocas misteriosas e apostas de risco calculado. |
| `mirror_voice` | **Vozes do Espelho** | `/icons/grimoire/events/mirror_voice.webp` | Ecos presos nos espelhos antigos do jardim. Sussurram segredos sobre rivais, oferecem reflexões de proteção (Espelho de Lycoris) ou testam a vaidade de quem se olha tempo demais. |
| `eclipse_shadow` | **Sombra do Eclipse** | `/icons/grimoire/events/eclipse_shadow.webp` | Manifestação da Lua Carmesim quando o eclipse toca o jardim. Ligada a poderes proibidos, furtividade (Véu das Sombras), névoa e grandes viradas de sorte — sempre exigindo sangue frio. |
| `blood_altar` | **Altar Carmesim** | `/icons/grimoire/events/blood_altar.webp` | Altar gótico cercado de velas e raízes espinhosas. Aceita oferendas de pontos para multiplicar ganhos ou purificar maldições, mas pune a ganância desmedida. |
| `crimson_raven` | **Corvo Mensageiro** | `/icons/grimoire/events/crimson_raven.webp` | Arauto alado da Rainha Pratus que carrega uma flor de Lycoris no bico. Traz recados sobre ataques sofridos, rumores de rivais, presentes esquecidos e pactos de vingança. |

---

## 3. As 13 Relíquias do Grimório (Ícones em `public/icons/grimoire/`)

### Ofensivas (Maldições)
1. **Ceifador de Ofensiva (`reaper_streak`)** — Ceifa 2 dias da ofensiva do alvo e zera o buff semanal acumulado.
2. **Sanguessuga Carmesim (`crimson_leech`)** — Drena pontos da carteira do rival para o atacante.
3. **Névoa do Esquecimento (`fog_curse`)** — Reduz em 50% os pontos do próximo check-in diário do alvo.
4. **Selo de Sangue (`blood_seal`)** — Tranca o check-in diário do alvo até pagar pedágio ou purificar.
5. **Mãos Leves (`sleight_of_hand`)** — Uso instantâneo; furta 1 item aleatório da mochila do alvo (se vazia, consome o uso).

### Defensivas & Buffs
6. **Espelho de Lycoris (`lycoris_mirror`)** — Arma reflexo por 24h (uso único) ou revida imediatamente uma maldição pairando.
7. **Barreira de Pétalas (`petal_barrier`)** — Protege o usuário ou um aliado sob ataque, purificando maldições e concedendo imunidade temporária.
8. **Pétala Congelada (`frozen_petal`)** — Protege automaticamente a ofensiva caso o usuário perca 1 dia de check-in.
9. **Elixir Carmesim (`crimson_elixir`)** — Dobra os pontos do próximo check-in (acumula com Discord Nitro 2x = 4x!).
10. **Flor do Eclipse (`eclipse_flower`)** — Recupera dias perdidos de ofensiva (recarga de 7 dias).
11. **Bênção Carmesim (`pix_blessing`)** — Multiplicador temporário de pontos nos PIX enviados pelo usuário.
12. **Selo do Mercador (`merchant_seal`)** — Cupom de desconto (% OFF) para a próxima ação no Grimório (drop de check-in ou presente do streamer).
13. **Véu das Sombras (`shadow_veil`)** — Oculta a identidade do atacante no próximo ataque (*Sombra Anônima*), revelando-se se refletido.

---

## 4. Regras de Design dos Eventos Aleatórios ("Chamados do Jardim Carmesim")

1. **Disparo:** Pode ocorrer ao interagir com a loja (abrir a loja, realizar check-in ou usar o Grimório), respeitando **chance %**, **limite diário por pessoa** e **cooldown em horas** configurados no painel admin.
2. **Segurança Financeira:** O saldo do apoiador **nunca fica negativo** (trava em `0`). Opções que envolvem oferta/aposta de pontos exigem saldo mínimo (`minBalance`).
3. **Consentimento Sempre Presente:** Todo evento possui 2–3 escolhas narrativas + **1 opção segura/neutra** (*"Recusar / Seguir em frente"*). Se o modal for fechado sem decisão, o chamado fica pendente no topo do Grimório e expira automaticamente em 6 horas.
4. **Reatividade ao Contexto:** Eventos com `contextTag` (`recent_attack`, `high_streak`, `has_bag_items`) recebem prioridade quando o jogador está naquela situação, conectando a narrativa diretamente às batalhas de ataque/defesa e à ofensiva.
5. **Crônicas & OBS:** Toda decisão resolvida gera registro em `grimoire_events` (`event_type = 'encounter'`), aparecendo nas **Crônicas Pessoais** e nas **Crônicas Globais** (como conquistas/acontecimentos do Jardim).

---

## 5. Guia para Expansão Futura (Para Próximos Agentes)

- **Catálogo de eventos:** `lib/grimoireEvents.ts` → adicione novos objetos ao array `GRIMOIRE_ENCOUNTER_CATALOG`.
- **Tabela de encontros:** `public.grimoire_encounters` (isolada por `owner_id`, com RLS ativado).
- **API pública:** `app/api/points/shop/public/grimoire/encounters/route.ts` (`GET` para checar/sortear chamado, `POST` para resolver escolha).
- **Novos retratos:** sempre salvar compactados em WebP (`240×240`, `< 20 KB`) em `public/icons/grimoire/events/` para manter **0 bytes** de uso no Storage da Supabase.
