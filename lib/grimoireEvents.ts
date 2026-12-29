import { GrimoireRelicKey } from './grimoire';

export type GrimoireEntityKey =
  | 'queen_pratus'
  | 'petal_merchant'
  | 'mirror_voice'
  | 'eclipse_shadow'
  | 'blood_altar'
  | 'crimson_raven';

export type EncounterRarity = 'common' | 'rare' | 'legendary';
export type EncounterContextTag =
  | 'recent_attack'
  | 'high_streak'
  | 'has_bag_items'
  | 'jar_active'
  | 'jar_high';
export type EncounterScenePhase = 'idle' | 'win' | 'loss';

export type EncounterBuffReward =
  | 'barrier_6h'
  | 'elixir_2x'
  | 'mirror_24h'
  | 'shadow_veil';

export interface EncounterOutcomeDef {
  key: string;
  weight: number;
  pointsDelta: number; // valor base (escalado pelo multiplicador do admin)
  jarBonusPoints?: number; // pontos bônus injetados direto no Jarro (sem descontar do jogador)
  grantRelicKey?: GrimoireRelicKey;
  grantDiscountPercent?: number;
  grantBuff?: EncounterBuffReward;
  summary: string; // suporta {player}, {currency}, {points}, {lastAttacker}, {jarName}
  isPositive: boolean;
}

export interface EncounterOptionDef {
  key: string;
  label: string;
  hint: string;
  minBalance?: number;
  isSafeDecline?: boolean;
  outcomes: EncounterOutcomeDef[];
}

export interface GrimoireEncounterDef {
  key: string;
  entityKey: GrimoireEntityKey;
  entityName: string;
  title: string;
  rarity: EncounterRarity;
  contextTag?: EncounterContextTag;
  narrative: string; // suporta {player}, {currency}, {streak}, {lastAttacker}
  options: EncounterOptionDef[];
}

export interface GrimoireEncounterRecord {
  id: string;
  owner_id: string;
  supporter_id: string;
  supporter_nick: string;
  event_key: string;
  entity_key: GrimoireEntityKey;
  context_data: Record<string, unknown>;
  status: 'pending' | 'resolved' | 'expired';
  chosen_option_key?: string | null;
  outcome_key?: string | null;
  outcome_summary?: string | null;
  points_delta: number;
  reward_relic_key?: string | null;
  created_at: string;
  expires_at: string;
  resolved_at?: string | null;
}

export const GRIMOIRE_ENTITY_META: Record<
  GrimoireEntityKey,
  { name: string; title: string; accent: string }
> = {
  queen_pratus: {
    name: 'Rainha Carmesim Pratus',
    title: 'Soberana do Trono das Pétalas',
    accent: '#E11D48',
  },
  petal_merchant: {
    name: 'O Mercador das Pétalas',
    title: 'Agiota da Balança de Prata',
    accent: '#DAAF37',
  },
  mirror_voice: {
    name: 'Vozes do Espelho',
    title: 'Memórias dos Guardiões Caídos',
    accent: '#38BDF8',
  },
  eclipse_shadow: {
    name: 'Sombra do Eclipse',
    title: 'Fenda da Lua Carmesim',
    accent: '#A855F7',
  },
  blood_altar: {
    name: 'Altar Carmesim',
    title: 'Primeiro Santuário das Raízes',
    accent: '#F43F5E',
  },
  crimson_raven: {
    name: 'Corvo Mensageiro',
    title: 'Batedor das Cinzas Reais',
    accent: '#FB7185',
  },
};

const VALID_ENTITY_KEYS: ReadonlySet<string> = new Set<GrimoireEntityKey>([
  'queen_pratus',
  'petal_merchant',
  'mirror_voice',
  'eclipse_shadow',
  'blood_altar',
  'crimson_raven',
]);

/**
 * Cenas especiais animadas (WebP 16:9 otimizado) exibidas no estado inicial (idle)
 * de encontros lendários e reativos ao PvP. Eventos sem cena especial usam o idle da entidade.
 */
export const GRIMOIRE_SPECIAL_SCENE_MAP: Record<string, string> = {
  altar_crimson_ritual: '/icons/grimoire/events/scenes/scene_altar_ritual.webp',
  queen_pratus_audience: '/icons/grimoire/events/scenes/scene_queen_audience.webp',
  queen_pratus_vengeance_decree: '/icons/grimoire/events/scenes/scene_queen_vengeance.webp',
  raven_rival_intel: '/icons/grimoire/events/scenes/scene_raven_intel.webp',
};

export function hasSpecialGrimoireScene(eventKey?: string | null): boolean {
  if (!eventKey) return false;
  return Object.prototype.hasOwnProperty.call(GRIMOIRE_SPECIAL_SCENE_MAP, eventKey);
}

export function getGrimoireEncounterSceneSrc(
  entityKey: GrimoireEntityKey | string,
  eventKey?: string | null,
  phase: EncounterScenePhase = 'idle'
): string {
  const safeEntity = VALID_ENTITY_KEYS.has(entityKey) ? entityKey : 'queen_pratus';
  if (phase === 'idle' && eventKey && hasSpecialGrimoireScene(eventKey)) {
    return GRIMOIRE_SPECIAL_SCENE_MAP[eventKey];
  }
  const safePhase: EncounterScenePhase = phase === 'win' || phase === 'loss' ? phase : 'idle';
  return `/icons/grimoire/events/scenes/${safeEntity}_${safePhase}.webp`;
}

export interface NarrativeSegment {
  kind: 'narration' | 'speech';
  text: string;
}

/**
 * Separa descrição de cena (itálico) e falas entre aspas duplas (destaque de diálogo RPG),
 * evitando aspas duplas aninhadas no modal de encontro.
 */
export function splitEncounterNarrative(narrative: string): NarrativeSegment[] {
  const raw = String(narrative || '').trim();
  if (!raw) return [];

  const segments: NarrativeSegment[] = [];
  const regex = /"([^"]+)"/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    const before = raw.slice(lastIndex, match.index).trim();
    if (before) {
      segments.push({ kind: 'narration', text: before });
    }
    const speech = match[1].trim();
    if (speech) {
      segments.push({ kind: 'speech', text: speech });
    }
    lastIndex = match.index + match[0].length;
  }

  const tail = raw.slice(lastIndex).trim();
  if (tail) {
    segments.push({ kind: 'narration', text: tail });
  }

  return segments;
}

/**
 * Catálogo inicial canônico com 20 eventos aleatórios do Grimório ("Chamados do Jardim Carmesim").
 * Arquitetura extensível: basta adicionar novos objetos a este array.
 * Lore central: O Ciclo da Raiz e da Chama (ofensivas = chamas vivas; moeda = essência/seiva do Jardim).
 */
export const GRIMOIRE_ENCOUNTER_CATALOG: GrimoireEncounterDef[] = [
  // ======================== RAINHA CARMESIM PRATUS (4 eventos) ========================
  {
    key: 'queen_pratus_audience',
    entityKey: 'queen_pratus',
    entityName: 'Rainha Carmesim Pratus',
    title: 'Audiência no Trono das Pétalas',
    rarity: 'legendary',
    narrative:
      'As raízes se abrem como portões de obsidiana e a Rainha Carmesim Pratus repousa o queixo sobre a luva escura, olhos em brasa. "Sua chama ainda respira sob o meu céu, {player}. Prove se ela merece crescer — ou virar seiva para as flores do trono."',
    options: [
      {
        key: 'kneel_tribute',
        label: 'Ajoelhar-se e jurar lealdade à Coroa',
        hint: 'Pode render uma grande bênção de {currency} ou um teste de humildade',
        outcomes: [
          {
            key: 'royal_blessing',
            weight: 65,
            pointsDelta: 120,
            summary: 'A Rainha Pratus ergueu a mão em graça real e concedeu +{points} {currency} a {player}!',
            isPositive: true,
          },
          {
            key: 'royal_relic',
            weight: 20,
            pointsDelta: 50,
            grantRelicKey: 'petal_barrier',
            summary:
              'A Rainha Pratus selou {player} com +{points} {currency} e 1x Barreira de Pétalas!',
            isPositive: true,
          },
          {
            key: 'royal_tax',
            weight: 15,
            pointsDelta: -45,
            summary:
              'A Rainha Pratus julgou a reverência apressada e recolheu {points} {currency} em tributo ao solo real.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'ask_power',
        label: 'Pedir um instrumento para dobrar rivais',
        hint: 'Alto risco: pode conceder relíquia ofensiva ou despertar a fúria do trono',
        minBalance: 50,
        outcomes: [
          {
            key: 'royal_arsenal',
            weight: 45,
            pointsDelta: 40,
            grantRelicKey: 'crimson_leech',
            summary:
              'Um sorriso frio atravessou o trono: {player} recebeu 1x Sanguessuga Carmesim + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'royal_wrath',
            weight: 55,
            pointsDelta: -70,
            summary:
              'Ambição sem lastro irrita a Coroa. As raízes drenaram {points} {currency} de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Curvar-se em silêncio e deixar a sala',
        hint: 'Opção segura — nenhuma essência ganha ou perdida',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} reverenciou o Trono das Pétalas em silêncio e seguiu adiante.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'queen_pratus_flame_favor',
    entityKey: 'queen_pratus',
    entityName: 'Rainha Carmesim Pratus',
    title: 'O Olhar Sobre Sua Chama',
    rarity: 'rare',
    contextTag: 'high_streak',
    narrative:
      'Entre pétalas suspensas, a Rainha Carmesim Pratus fixa o olhar na chama de {streak} dias que arde em seu peito. "Muitos acendem o fogo por vaidade, {player}; raros o alimentam quando a noite pesa. Aceita que eu sopre sobre a sua?"',
    options: [
      {
        key: 'accept_trial',
        label: 'Aceitar o sopro da Chama Real',
        hint: 'Alta chance de render {currency} ou ativar Elixir 2x',
        outcomes: [
          {
            key: 'flame_reward',
            weight: 55,
            pointsDelta: 95,
            summary:
              'A chama de {player} resistiu firme e dourada: +{points} {currency} concedidos pelo trono!',
            isPositive: true,
          },
          {
            key: 'flame_elixir',
            weight: 30,
            pointsDelta: 30,
            grantBuff: 'elixir_2x',
            summary:
              'A Rainha Pratus consagrou a ofensiva de {player} com Elixir 2x no próximo check-in + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'flame_scorch',
            weight: 15,
            pointsDelta: -35,
            summary: 'Uma fagulha indisciplinada consumiu {points} {currency} da essência de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'accept_humble_gift',
        label: 'Aceitar apenas a pétala de constância',
        hint: 'Recompensa garantida, porém discreta',
        outcomes: [
          {
            key: 'humble_petal',
            weight: 100,
            pointsDelta: 35,
            summary: 'A Rainha Pratus deixou cair +{points} {currency} em reconhecimento à constância de {player}.',
            isPositive: true,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Agradecer e proteger sua chama intacta',
        hint: 'Opção segura — sem risco',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} agradeceu à Rainha Pratus e manteve sua chama intocada.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'queen_pratus_vengeance_decree',
    entityKey: 'queen_pratus',
    entityName: 'Rainha Carmesim Pratus',
    title: 'Decreto Real de Vingança',
    rarity: 'rare',
    contextTag: 'recent_attack',
    narrative:
      'Um estilhaço de espelho e uma adaga de pétala giram lentamente diante do trono. "O rastro de {lastAttacker} ainda mancha o meu solo, {player}. Diga-me: deseja um escudo para sobreviver à caça ou o direito de devolver o golpe?"',
    options: [
      {
        key: 'claim_mirror',
        label: 'Suplicar proteção contra o próximo golpe',
        hint: 'Pode armar Espelho de Lycoris (24h) ou render reparação em {currency}',
        outcomes: [
          {
            key: 'royal_mirror',
            weight: 60,
            pointsDelta: 25,
            grantBuff: 'mirror_24h',
            summary:
              'A Rainha Pratus armou um Espelho de Lycoris (24h) diante de {player} + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'royal_compensation',
            weight: 40,
            pointsDelta: 75,
            summary: 'A Rainha Pratus indenizou {player} com +{points} {currency} pela ofensa no jardim.',
            isPositive: true,
          },
        ],
      },
      {
        key: 'blood_wager',
        label: 'Aceitar o decreto de contra-ataque',
        hint: 'Alto risco: grande prêmio para revidar ou tributo de {currency}',
        minBalance: 40,
        outcomes: [
          {
            key: 'vengeance_win',
            weight: 50,
            pointsDelta: 110,
            summary:
              'O decreto real favoreceu {player}, derramando +{points} {currency} para a represália!',
            isPositive: true,
          },
          {
            key: 'vengeance_cost',
            weight: 50,
            pointsDelta: -55,
            summary: 'O preço do decreto pesou: {player} cedeu {points} {currency} ao Trono das Pétalas.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Deixar a ofensa esfriar nas cinzas',
        hint: 'Opção segura — sem alterações',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} recusou o decreto de vingança e manteve o passo sereno.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'queen_pratus_crimson_banquet',
    entityKey: 'queen_pratus',
    entityName: 'Rainha Carmesim Pratus',
    title: 'O Banquete das Pétalas Douradas',
    rarity: 'common',
    narrative:
      'Duas taças repousam sobre o veludo do salão: uma cintila em ouro sereno, a outra pulsa como seiva viva. "Todo guardião bebe do jardim cedo ou tarde, {player}. Escolha qual gosto ficará em sua língua."',
    options: [
      {
        key: 'gold_chalice',
        label: 'Beber da Taça Dourada',
        hint: 'Equilibrada: boa chance de {currency} ou um Selo de desconto',
        outcomes: [
          {
            key: 'gold_points',
            weight: 60,
            pointsDelta: 65,
            summary: 'A Taça Dourada aqueceu a chama de {player} com +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'gold_seal',
            weight: 25,
            pointsDelta: 15,
            grantDiscountPercent: 25,
            summary:
              'No fundo da taça brilhava um Selo do Mercador (-25% OFF) + {points} {currency} para {player}!',
            isPositive: true,
          },
          {
            key: 'gold_bitter',
            weight: 15,
            pointsDelta: -25,
            summary: 'O néctar estava amargo: o jardim recolheu {points} {currency} de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'crimson_chalice',
        label: 'Beber da Taça Carmesim',
        hint: 'Volátil: grande ganho de essência ou drenagem severa',
        outcomes: [
          {
            key: 'crimson_feast',
            weight: 50,
            pointsDelta: 105,
            summary: 'A seiva carmesim transbordou em poder: +{points} {currency} para {player}!',
            isPositive: true,
          },
          {
            key: 'crimson_drain',
            weight: 50,
            pointsDelta: -50,
            summary: 'A taça cobrou seu preço em raízes: {player} perdeu {points} {currency}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Recusar ambas as taças com mesura',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} afastou as taças da Rainha Pratus com prudência.',
            isPositive: true,
          },
        ],
      },
    ],
  },

  // ======================== O MERCADOR DAS PÉTALAS (4 eventos) ========================
  {
    key: 'merchant_silver_scale',
    entityKey: 'petal_merchant',
    entityName: 'O Mercador das Pétalas',
    title: 'A Balança de Prata',
    rarity: 'common',
    narrative:
      'Sob o capuz escuro, o Mercador deixa uma pétala incandescente tocar o prato de prata. "Essência parada perde brilho, {player}. Ponha um pouco sobre a balança — se ela inclinar a seu favor, pago o dobro com juros do eclipse."',
    options: [
      {
        key: 'wager_small',
        label: 'Pesar uma aposta moderada na balança',
        hint: 'Pode dobrar sua oferta ou ficar no prato do Mercador',
        minBalance: 40,
        outcomes: [
          {
            key: 'scale_win',
            weight: 58,
            pointsDelta: 80,
            summary: 'A prata pendeu para o ouro! O Mercador quitou +{points} {currency} para {player}.',
            isPositive: true,
          },
          {
            key: 'scale_loss',
            weight: 42,
            pointsDelta: -40,
            summary: 'A balança favoreceu a casa: {player} deixou {points} {currency} no balcão.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'haggle_seal',
        label: 'Negociar um Selo do Mercador',
        hint: 'Boa chance de arrancar um cupom (-20% OFF) com risco baixo',
        outcomes: [
          {
            key: 'seal_won',
            weight: 55,
            pointsDelta: 0,
            grantDiscountPercent: 20,
            summary: '{player} venceu a pechincha e guardou 1x Selo do Mercador (-20% OFF)!',
            isPositive: true,
          },
          {
            key: 'seal_tip',
            weight: 30,
            pointsDelta: 25,
            summary: 'Sem selos no bolso, o Mercador saldou a conversa com +{points} {currency} para {player}.',
            isPositive: true,
          },
          {
            key: 'seal_fail',
            weight: 15,
            pointsDelta: -15,
            summary: 'Pechincha longa demais paga aluguel: {player} deixou {points} {currency} de taxa.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Fechar a carteira e seguir caminho',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} guardou sua essência e despediu-se da balança de prata.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'merchant_mystery_satchel',
    entityKey: 'petal_merchant',
    entityName: 'O Mercador das Pétalas',
    title: 'A Bolsa Lacrada em Cera',
    rarity: 'rare',
    narrative:
      'O Mercador empurra um embrulho atado com lacre vermelho ainda morno. "Recolhi isto entre o último eclipse e o amanhecer, {player}. Nem eu sei o que dorme lá dentro — pode ser relíquia de guardião, ouro puro ou só cinza."',
    options: [
      {
        key: 'buy_satchel',
        label: 'Romper o lacre e abrir a bolsa',
        hint: 'Pode conter relíquia rara, grande prêmio ou pétalas secas',
        minBalance: 50,
        outcomes: [
          {
            key: 'satchel_relic',
            weight: 35,
            pointsDelta: 20,
            grantRelicKey: 'frozen_petal',
            summary:
              'Entre a cera fria, {player} encontrou 1x Pétala Congelada + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'satchel_jackpot',
            weight: 30,
            pointsDelta: 115,
            summary: 'A bolsa transbordava seiva dourada! {player} faturou +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'satchel_ash',
            weight: 35,
            pointsDelta: -50,
            summary: 'Apenas cinzas secas... O negócio custou {points} {currency} a {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Não comprar no escuro',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} desconfiou do lacre antigo e recusou a bolsa.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'merchant_bag_appraisal',
    entityKey: 'petal_merchant',
    entityName: 'O Mercador das Pétalas',
    title: 'Avaliação da Sua Mochila',
    rarity: 'common',
    contextTag: 'has_bag_items',
    narrative:
      'O Mercador inclina o capuz ao ouvir o tilintar abafado dentro da sua mochila. "Relíquias que nunca veem a lua enferrujam, {player}. Deixe a Balança pesá-las — um colecionador do Trono paga ouro só para admirar seu brilho."',
    options: [
      {
        key: 'show_collection',
        label: 'Exibir a mochila sobre o balcão',
        hint: 'Pode render gorjeta de colecionador ou um Selo de desconto',
        outcomes: [
          {
            key: 'appraisal_gold',
            weight: 65,
            pointsDelta: 60,
            summary: 'Encantado com o acervo de {player}, o Mercador pagou +{points} {currency} pela exibição!',
            isPositive: true,
          },
          {
            key: 'appraisal_coupon',
            weight: 25,
            pointsDelta: 10,
            grantDiscountPercent: 30,
            summary:
              'O Mercador selou um acordo: 1x Selo do Mercador (-30% OFF) + {points} {currency} para {player}!',
            isPositive: true,
          },
          {
            key: 'appraisal_tax',
            weight: 10,
            pointsDelta: -20,
            summary: 'O Mercador cobrou {points} {currency} pelo polimento das relíquias.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Manter a mochila lacrada',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} manteve suas relíquias longe dos olhos atentos do Mercador.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'merchant_midnight_discount',
    entityKey: 'petal_merchant',
    entityName: 'O Mercador das Pétalas',
    title: 'Feira Clandestina da Meia-Noite',
    rarity: 'common',
    narrative:
      'Uma lanterna de vidro fumê range num beco coberto de espinhos. "Sem registro no Grimório, sem juros da Rainha, {player}. Uma moeda no ar antes que a névoa feche minha barraca?"',
    options: [
      {
        key: 'spin_coin',
        label: 'Apostar no cara ou coroa do Mercador',
        hint: 'Aposta rápida: ganho ou pequena perda de {currency}',
        outcomes: [
          {
            key: 'coin_win',
            weight: 55,
            pointsDelta: 55,
            summary: 'A moeda girou a favor de {player}: +{points} {currency} na feira clandestina!',
            isPositive: true,
          },
          {
            key: 'coin_loss',
            weight: 45,
            pointsDelta: -30,
            summary: 'O lado errado brilhou na lanterna: {player} deixou {points} {currency} na mesa.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Apenas observar a barraca e partir',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} percorreu a feira clandestina em silêncio sem arriscar moedas.',
            isPositive: true,
          },
        ],
      },
    ],
  },

  // ======================== VOZES DO ESPELHO (3 eventos) ========================
  {
    key: 'mirror_whispering_glass',
    entityKey: 'mirror_voice',
    entityName: 'Vozes do Espelho',
    title: 'Sussurros Atrás do Vidro',
    rarity: 'rare',
    narrative:
      'Molduras partidas respiram névoa prateada entre as flores. Do outro lado, rostos antigos chamam em coro. "Nós também já carregamos chamas, {player}. Encare o vidro sem piscar... e emprestaremos um reflexo contra a lâmina alheia."',
    options: [
      {
        key: 'gaze_mirror',
        label: 'Encarar os ecos sem piscar',
        hint: 'Pode armar Espelho de Lycoris (24h) ou drenar essência',
        outcomes: [
          {
            key: 'mirror_blessing',
            weight: 45,
            pointsDelta: 20,
            grantBuff: 'mirror_24h',
            summary:
              'Os ecos ergueram um Espelho de Lycoris (24h) diante de {player} + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'mirror_coins',
            weight: 30,
            pointsDelta: 70,
            summary: 'O vidro verteu prata líquida: +{points} {currency} para {player}!',
            isPositive: true,
          },
          {
            key: 'mirror_shatter',
            weight: 25,
            pointsDelta: -45,
            summary: 'Uma fenda se abriu com um grito frio, sugando {points} {currency} de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'touch_frame',
        label: 'Tocar de leve a moldura dourada',
        hint: 'Risco baixo com retorno modesto',
        outcomes: [
          {
            key: 'frame_spark',
            weight: 75,
            pointsDelta: 35,
            summary: 'A moldura lembrou de {player} e liberou +{points} {currency}.',
            isPositive: true,
          },
          {
            key: 'frame_chill',
            weight: 25,
            pointsDelta: -15,
            summary: 'Um sopro gélido escapou da moldura e roubou {points} {currency} de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Desviar o olhar e seguir em frente',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} desviou o olhar dos ecos e atravessou ileso.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'mirror_rival_echo',
    entityKey: 'mirror_voice',
    entityName: 'Vozes do Espelho',
    title: 'O Reflexo de um Rival',
    rarity: 'common',
    narrative:
      'No espelho embaçado, vultos murmuram nomes e afiam maldições. As vozes ressoam juntas em sua nuca. "Nós vimos quem prepara o bote antes da meia-noite. Aceite a película do vidro e passe ileso."',
    options: [
      {
        key: 'absorb_shield',
        label: 'Absorver o reflexo protetor',
        hint: 'Pode ativar Barreira de Pétalas (6h) ou render {currency}',
        outcomes: [
          {
            key: 'barrier_6h_win',
            weight: 50,
            pointsDelta: 15,
            grantBuff: 'barrier_6h',
            summary:
              'Os ecos envolveram {player} em Barreira de Pétalas (6h) + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'echo_points',
            weight: 30,
            pointsDelta: 45,
            summary: 'O aviso do reflexo valeu +{points} {currency} para {player}.',
            isPositive: true,
          },
          {
            key: 'echo_backfire',
            weight: 20,
            pointsDelta: -30,
            summary: 'O vidro mentiu e drenou {points} {currency} das mãos de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Cobrir o espelho e partir',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} cobriu a superfície partida e afastou os sussurros.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'mirror_twin_reflection',
    entityKey: 'mirror_voice',
    entityName: 'Vozes do Espelho',
    title: 'O Dobro ou Nada do Reflexo',
    rarity: 'rare',
    narrative:
      'Seu próprio reflexo sorri antes de você e estende uma mão pálida carregando um punhado idêntico de essência. "Nós guardamos o que você quase perdeu, {player}. Segure nossa mão... e puxe para o seu lado."',
    options: [
      {
        key: 'grasp_hand',
        label: 'Segurar a mão através do vidro',
        hint: 'Disputa acirrada: grande ganho ou perda salgada de {currency}',
        minBalance: 60,
        outcomes: [
          {
            key: 'twin_jackpot',
            weight: 52,
            pointsDelta: 125,
            summary: 'O reflexo cedeu! {player} puxou +{points} {currency} para o lado vivo do espelho!',
            isPositive: true,
          },
          {
            key: 'twin_steal',
            weight: 48,
            pointsDelta: -60,
            summary: 'Os ecos riram frio e arrancaram {points} {currency} da mão de {player}!',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Recuar antes de tocar o vidro',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} recuou antes que o reflexo alcançasse sua carteira.',
            isPositive: true,
          },
        ],
      },
    ],
  },

  // ======================== SOMBRA DO ECLIPSE (3 eventos) ========================
  {
    key: 'eclipse_veil_pact',
    entityKey: 'eclipse_shadow',
    entityName: 'Sombra do Eclipse',
    title: 'Manto da Lua Carmesim',
    rarity: 'rare',
    narrative:
      'A lua sangra sobre o horizonte e o som do jardim desaparece. Da fenda nasce uma voz seca como lâmina. "Ande no escuro comigo, {player}. Escondo seu nome do próximo golpe — se pagar o silêncio."',
    options: [
      {
        key: 'embrace_shadow',
        label: 'Aceitar o manto da fenda lunar',
        hint: 'Pode armar Véu das Sombras ou derramar {currency}',
        outcomes: [
          {
            key: 'shadow_armed',
            weight: 55,
            pointsDelta: 25,
            grantBuff: 'shadow_veil',
            summary:
              'A Sombra do Eclipse envolveu {player} com Véu das Sombras + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'shadow_harvest',
            weight: 25,
            pointsDelta: 85,
            summary: 'O eclipse despejou +{points} {currency} silenciosamente para {player}!',
            isPositive: true,
          },
          {
            key: 'shadow_bite',
            weight: 20,
            pointsDelta: -40,
            summary: 'A escuridão mordeu fundo: {player} perdeu {points} {currency}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Aguardar a luz retornar',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} permaneceu sob a luz até o fim da fenda lunar.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'eclipse_sleight_opportunity',
    entityKey: 'eclipse_shadow',
    entityName: 'Sombra do Eclipse',
    title: 'Tesouro Perdido na Penumbra',
    rarity: 'common',
    narrative:
      'Sob o aro vermelho do eclipse, um cofre entreaberto cintila preso em espinhos de Lycoris. A sombra não adverte nem implora — apenas aponta a abertura estreita.',
    options: [
      {
        key: 'reach_inside',
        label: 'Enfiar a mão entre os espinhos',
        hint: 'Boa chance de {currency} ou relíquia; risco de ferimento',
        outcomes: [
          {
            key: 'chest_gold',
            weight: 60,
            pointsDelta: 70,
            summary: 'Sem um arranhão, {player} resgatou +{points} {currency} da penumbra!',
            isPositive: true,
          },
          {
            key: 'chest_sleight',
            weight: 15,
            pointsDelta: 10,
            grantRelicKey: 'sleight_of_hand',
            summary: 'Os dedos acharam o prêmio: 1x Mãos Leves + {points} {currency} para {player}!',
            isPositive: true,
          },
          {
            key: 'chest_thorns',
            weight: 25,
            pointsDelta: -35,
            summary: 'Os espinhos fecharam num estalo! {player} deixou {points} {currency} para escapar.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Deixar o cofre na penumbra',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} ignorou a isca entre os espinhos e seguiu em silêncio.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'eclipse_crimson_mist',
    entityKey: 'eclipse_shadow',
    entityName: 'Sombra do Eclipse',
    title: 'A Travessia da Névoa',
    rarity: 'common',
    narrative:
      'Uma cortina baixa de névoa corta o atalho entre os túmulos floridos. Ali dentro, pétalas carregadas de essência se acumulam — para quem não perde o rumo.',
    options: [
      {
        key: 'cross_mist',
        label: 'Atravessar a névoa colhendo pétalas',
        hint: 'Boa chance de colher {currency} no atalho',
        outcomes: [
          {
            key: 'mist_harvest',
            weight: 68,
            pointsDelta: 50,
            summary: '{player} cruzou o atalho do eclipse e colheu +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'mist_lost',
            weight: 32,
            pointsDelta: -25,
            summary: 'A névoa fechou a trilha e {player} deixou cair {points} {currency}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Contornar pela estrada iluminada',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} escolheu o caminho iluminado sem nenhum contratempo.',
            isPositive: true,
          },
        ],
      },
    ],
  },

  // ======================== ALTAR CARMESIM (3 eventos) ========================
  {
    key: 'altar_candle_offering',
    entityKey: 'blood_altar',
    entityName: 'Altar Carmesim',
    title: 'As Velas do Altar Carmesim',
    rarity: 'common',
    narrative:
      'A pedra esculpida respira cera quente e incenso antigo. Doze velas inclinam a chama na sua direção enquanto o cálice dourado permanece vazio, esperando sacrifício real ou silêncio respeitoso.',
    options: [
      {
        key: 'offer_points',
        label: 'Depositar uma oferenda no cálice',
        hint: 'Pode multiplicar sua oferenda ou ser consumida pela chama',
        minBalance: 30,
        outcomes: [
          {
            key: 'altar_blessing',
            weight: 58,
            pointsDelta: 90,
            summary: 'As velas ergueram-se em ouro! O Altar devolveu +{points} {currency} a {player}!',
            isPositive: true,
          },
          {
            key: 'altar_elixir',
            weight: 22,
            pointsDelta: 15,
            grantBuff: 'elixir_2x',
            summary:
              'O cálice transbordou essência viva! {player} recebeu Elixir 2x + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'altar_consume',
            weight: 20,
            pointsDelta: -30,
            summary: 'A chama baixou em fumaça densa e absorveu {points} {currency} de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'silent_prayer',
        label: 'Inclinar a cabeça em prece silenciosa',
        hint: 'Sem oferta — pequena chance de graça espontânea',
        outcomes: [
          {
            key: 'prayer_heard',
            weight: 70,
            pointsDelta: 25,
            summary: 'O incenso respondeu à prece de {player} com +{points} {currency}.',
            isPositive: true,
          },
          {
            key: 'prayer_silence',
            weight: 30,
            pointsDelta: 0,
            summary: 'Apenas o estalo da cera respondeu ao silêncio de {player}.',
            isPositive: true,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Afastar-se do santuário',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} respeitou o silêncio do Altar Carmesim e seguiu viagem.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'altar_crimson_ritual',
    entityKey: 'blood_altar',
    entityName: 'Altar Carmesim',
    title: 'Ritual da Pétala Ardente',
    rarity: 'legendary',
    narrative:
      'Acima da pedra ancestral, uma única flor de Lycoris gira suspensa em fogo dourado-carmesim. O calor não queima o ar — ele julga quem se aproxima. Onde nasceram as primeiras relíquias, só os decididos tocam a brasa.',
    options: [
      {
        key: 'claim_flame_flower',
        label: 'Estender a mão e colher a flor ardente',
        hint: 'Recompensa lendária ou queimadura severa na essência',
        minBalance: 70,
        outcomes: [
          {
            key: 'ritual_jackpot',
            weight: 45,
            pointsDelta: 160,
            summary:
              'Ritual consumado! A flor ardente rendeu +{points} {currency} puros a {player}!',
            isPositive: true,
          },
          {
            key: 'ritual_shield_and_gold',
            weight: 20,
            pointsDelta: 65,
            grantRelicKey: 'lycoris_mirror',
            summary:
              'As cinzas se cristalizaram em 1x Espelho de Lycoris + {points} {currency} para {player}!',
            isPositive: true,
          },
          {
            key: 'ritual_burn',
            weight: 35,
            pointsDelta: -70,
            summary: 'O fogo rejeitou o toque e incinerou {points} {currency} de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Não perturbar o ritual ancestral',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} deixou a flor em chamas intacta sobre o Altar Carmesim.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'altar_purification_basin',
    entityKey: 'blood_altar',
    entityName: 'Altar Carmesim',
    title: 'Fonte de Purificação',
    rarity: 'common',
    narrative:
      'Água fria e cristalina brota de uma fenda nas raízes do altar, carregando pétalas que ainda emitem luz própria. Não há preço anunciado — apenas o convite para lavar a cinza das mãos.',
    options: [
      {
        key: 'wash_hands',
        label: 'Lavar as mãos na bacia sagrada',
        hint: 'Chance de receber Barreira de Pétalas (6h) ou {currency}',
        outcomes: [
          {
            key: 'basin_barrier',
            weight: 45,
            pointsDelta: 20,
            grantBuff: 'barrier_6h',
            summary: 'As águas purificaram {player}, erguendo Barreira de Pétalas (6h) + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'basin_points',
            weight: 55,
            pointsDelta: 45,
            summary: 'Pétalas douradas pousaram nas mãos de {player}: +{points} {currency}.',
            isPositive: true,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Seguir caminho sem tocar a água',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} manteve o passo e deixou a fonte repousando em paz.',
            isPositive: true,
          },
        ],
      },
    ],
  },

  // ======================== CORVO MENSAGEIRO (3 eventos) ========================
  {
    key: 'raven_lost_pouch',
    entityKey: 'crimson_raven',
    entityName: 'Corvo Mensageiro',
    title: 'O Bilhete do Corvo Mensageiro',
    rarity: 'common',
    narrative:
      'Penas negras brilham em ouro sob a bruma quando o batedor da Rainha pousa no galho seco. Ele inclina a cabeça, pisca o olho carmesim e solta a seus pés um pergaminho com lacre real — sem soltar a flor do bico.',
    options: [
      {
        key: 'open_scroll',
        label: 'Romper o lacre e ler o despacho',
        hint: 'Pode trazer {currency}, um Selo de desconto ou travessura de rival',
        outcomes: [
          {
            key: 'scroll_reward',
            weight: 65,
            pointsDelta: 55,
            summary: 'O despacho trazia +{points} {currency} destinados a {player}!',
            isPositive: true,
          },
          {
            key: 'scroll_discount',
            weight: 25,
            pointsDelta: 10,
            grantDiscountPercent: 20,
            summary:
              'Junto ao bilhete havia 1x Selo do Mercador (-20% OFF) + {points} {currency} para {player}!',
            isPositive: true,
          },
          {
            key: 'scroll_prank',
            weight: 10,
            pointsDelta: -20,
            summary: 'Era isca de rival! Antes de voar, o corvo levou {points} {currency} de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'feed_raven',
        label: 'Oferecer uma migalha de essência ao corvo',
        hint: 'Batedores lembram bem de quem os alimenta',
        minBalance: 15,
        outcomes: [
          {
            key: 'raven_grateful',
            weight: 80,
            pointsDelta: 65,
            summary: 'Satisfeito, o Corvo Mensageiro trouxe +{points} {currency} em retribuição a {player}!',
            isPositive: true,
          },
          {
            key: 'raven_flies',
            weight: 20,
            pointsDelta: -15,
            summary: 'O corvo engoliu {points} {currency} e sumiu acima das copas escuras.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Deixar o corvo seguir viagem',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} acenou em silêncio e o Corvo Mensageiro alçou voo.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'raven_rival_intel',
    entityKey: 'crimson_raven',
    entityName: 'Corvo Mensageiro',
    title: 'Rumores de Guerra no Jardim',
    rarity: 'rare',
    contextTag: 'recent_attack',
    narrative:
      'O Corvo sobrevoa um beco úmido de pétalas e aponta com o bico moedas reluzentes meio soterradas na névoa. Ele seguiu o rastro de {lastAttacker} até um esconderijo apressado.',
    options: [
      {
        key: 'follow_raven',
        label: 'Seguir o voo do corvo pelo beco',
        hint: 'Pode recuperar {currency} ou achar uma relíquia esquecida',
        outcomes: [
          {
            key: 'intel_stash',
            weight: 60,
            pointsDelta: 85,
            summary:
              'Seguindo as penas do Corvo, {player} recolheu +{points} {currency} perdidos no rastro!',
            isPositive: true,
          },
          {
            key: 'intel_relic',
            weight: 20,
            pointsDelta: 15,
            grantRelicKey: 'fog_curse',
            summary:
              'No esconderijo do rival, {player} tomou 1x Névoa do Esquecimento + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'intel_ambush',
            weight: 20,
            pointsDelta: -35,
            summary: 'Era pista falsa! A busca custou {points} {currency} a {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Ignorar o rastro e recuar',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} ignorou os rumores das cinzas e seguiu caminho.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'raven_crown_delivery',
    entityKey: 'crimson_raven',
    entityName: 'Corvo Mensageiro',
    title: 'Encomenda Real Extraviada',
    rarity: 'common',
    narrative:
      'Uma caixa dourada escorrega das garras do batedor e cai intacta diante das suas botas. O corvo não pia — apenas observa firme se sua mão escolherá honrar a Coroa ou violar o lacre.',
    options: [
      {
        key: 'return_to_queen',
        label: 'Devolver a caixa lacrada à Rainha Pratus',
        hint: 'Lealdade: recompensa quase certa da Coroa',
        outcomes: [
          {
            key: 'honest_reward',
            weight: 85,
            pointsDelta: 60,
            summary:
              'A Rainha Pratus saudou a lealdade de {player} com +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'honest_elixir',
            weight: 15,
            pointsDelta: 20,
            grantBuff: 'elixir_2x',
            summary:
              'Pela honra intacta, o Corvo trouxe Elixir 2x + {points} {currency} a {player}!',
            isPositive: true,
          },
        ],
      },
      {
        key: 'peek_inside',
        label: 'Forçar a fresta da caixa antes de devolver',
        hint: 'Arriscado: saque maior ou delação direta ao Trono',
        outcomes: [
          {
            key: 'peek_loot',
            weight: 45,
            pointsDelta: 100,
            summary: 'Antes que o corvo notasse, {player} recolheu +{points} {currency} da caixa!',
            isPositive: true,
          },
          {
            key: 'peek_caught',
            weight: 55,
            pointsDelta: -45,
            summary: 'O batedor viu tudo e delatou {player}: multa real de {points} {currency}!',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Não encostar na encomenda',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} manteve as mãos longe da caixa real até o Corvo recolhê-la.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  // ======================== JARRO DAS LAMENTAÇÕES (4 eventos dinâmicos) ========================
  {
    key: 'jar_crimson_offering',
    entityKey: 'blood_altar',
    entityName: 'Altar Carmesim',
    title: 'Oferenda ao Jarro',
    rarity: 'rare',
    contextTag: 'jar_active',
    narrative:
      'Diante do Altar Carmesim, {jarName} pulsa como um coração de vidro. As raízes sussurram o nome de {player}. "Deposite um pouco da sua chama no frasco comum. O que repousa ali voltará multiplicado à comunidade — e o altar responde a quem oferece primeiro."',
    options: [
      {
        key: 'offer_points',
        label: 'Ofertar 60 {currency} diretamente ao {jarName}',
        hint: 'Alimenta o {jarName} com 100% da oferenda em troca de relíquia, Selo ou buff garantido',
        minBalance: 60,
        outcomes: [
          {
            key: 'offering_mirror',
            weight: 30,
            pointsDelta: -60,
            grantRelicKey: 'lycoris_mirror',
            summary:
              'As raízes selaram os {points} {currency} dentro do {jarName} e entregaram 1x Espelho de Lycoris a {player}!',
            isPositive: true,
          },
          {
            key: 'offering_barrier',
            weight: 30,
            pointsDelta: -60,
            grantRelicKey: 'petal_barrier',
            summary:
              'A oferenda de {points} {currency} desceu para {jarName} e o altar concedeu 1x Barreira de Pétalas a {player}!',
            isPositive: true,
          },
          {
            key: 'offering_discount',
            weight: 25,
            pointsDelta: -60,
            grantDiscountPercent: 20,
            summary:
              '{player} alimentou o {jarName} com {points} {currency} e recebeu 1x Selo do Mercador (20% OFF)!',
            isPositive: true,
          },
          {
            key: 'offering_blessed_barrier',
            weight: 15,
            pointsDelta: -60,
            grantBuff: 'barrier_6h',
            summary:
              'A essência de {points} {currency} repousou no {jarName}, envolvendo {player} com Barreira de Pétalas por 6h!',
            isPositive: true,
          },
        ],
      },
      {
        key: 'touch_rim',
        label: 'Apenas tocar a borda do vidro',
        hint: 'Risco leve: pode colher uma centelha ou ceder algumas pétalas ao {jarName}',
        outcomes: [
          {
            key: 'rim_blessing',
            weight: 55,
            pointsDelta: 45,
            summary:
              'O vidro aqueceu sob os dedos de {player}, liberando +{points} {currency} em brilho sereno!',
            isPositive: true,
          },
          {
            key: 'rim_pull',
            weight: 45,
            pointsDelta: -35,
            summary:
              'Uma corrente fria puxou {points} {currency} de {player} para dentro do {jarName}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Reverenciar e recuar sem ofertar',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} afastou-se em silêncio enquanto {jarName} continuava a vibrar.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'jar_pressure_crack',
    entityKey: 'queen_pratus',
    entityName: 'Rainha Carmesim Pratus',
    title: 'Fissura da Pressão',
    rarity: 'legendary',
    contextTag: 'jar_high',
    narrative:
      'Trincas douradas cruzam o vidro do {jarName}, prestes a estourar. A Rainha Carmesim Pratus surge entre névoas rubras e sorri de canto. "O frasco mal suporta tantos ecos, {player}. Desfere um golpe na fissura para apressar a colheita... ou recua enquanto ainda é seguro."',
    options: [
      {
        key: 'strike_crack',
        label: 'Golpear a fissura dourada do {jarName}',
        hint: 'Alto risco: pode injetar bônus no jarro e premiar {player}, ou derramar pontos nele',
        minBalance: 50,
        outcomes: [
          {
            key: 'crack_surge',
            weight: 55,
            pointsDelta: 95,
            jarBonusPoints: 140,
            summary:
              'O impacto ressoou pelo jardim! {player} recebeu +{points} {currency} e a fissura injetou bônus direto no {jarName}!',
            isPositive: true,
          },
          {
            key: 'crack_relic',
            weight: 15,
            pointsDelta: 60,
            jarBonusPoints: 200,
            grantRelicKey: 'petal_barrier',
            summary:
              'A fenda explodiu em luz real! {player} ganhou +{points} {currency}, 1x Barreira de Pétalas e energizou ainda mais o {jarName}!',
            isPositive: true,
          },
          {
            key: 'crack_recoil',
            weight: 30,
            pointsDelta: -85,
            summary:
              'O vidro rebateu o golpe e sugou {points} {currency} de {player} para dentro do {jarName}!',
            isPositive: false,
          },
        ],
      },
      {
        key: 'observe_crack',
        label: 'Estudar as trincas com cautela',
        hint: 'Risco moderado: pequena recompensa e pressão extra no {jarName}',
        outcomes: [
          {
            key: 'observe_gain',
            weight: 70,
            pointsDelta: 35,
            jarBonusPoints: 50,
            summary:
              '{player} selou uma runa suave: +{points} {currency} recebidos e energia extra enviada ao {jarName}.',
            isPositive: true,
          },
          {
            key: 'observe_drain',
            weight: 30,
            pointsDelta: -20,
            summary:
              'Um estalo inesperado levou {points} {currency} de {player} para o interior do {jarName}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Não provocar a fissura agora',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} deixou o {jarName} repousar até que sua hora chegue.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'jar_echo_lamentations',
    entityKey: 'eclipse_shadow',
    entityName: 'Sombra do Eclipse',
    title: 'Eco das Lamentações',
    rarity: 'common',
    contextTag: 'jar_active',
    narrative:
      'Sob a fenda lunar, a Sombra do Eclipse ergue um sino mudo conectado ao {jarName}. "Ouves os sussurros das carteiras esquecidas, {player}? Console os ecos com calma... ou firme um pacto arriscado que engorda o frasco se a tua sorte quebrar."',
    options: [
      {
        key: 'console_echoes',
        label: 'Acalmar os ecos com uma prece breve',
        hint: 'Escolha serena: recompensa segura em {currency} ou Elixir Carmesim',
        outcomes: [
          {
            key: 'echo_calm_points',
            weight: 75,
            pointsDelta: 55,
            summary:
              'Os sussurros descansaram em paz e deixaram +{points} {currency} para {player}.',
            isPositive: true,
          },
          {
            key: 'echo_calm_elixir',
            weight: 25,
            pointsDelta: 20,
            grantBuff: 'elixir_2x',
            summary:
              'As vozes abençoaram {player} com +{points} {currency} e ativaram o Elixir Carmesim (2x no próximo check-in)!',
            isPositive: true,
          },
        ],
      },
      {
        key: 'risky_pact',
        label: 'Firmar o pacto das sombras',
        hint: 'Alto risco: grande ganho ou véu sombrio; na derrota, os pontos vão para o {jarName}',
        minBalance: 40,
        outcomes: [
          {
            key: 'pact_win',
            weight: 45,
            pointsDelta: 145,
            summary:
              'O eclipse se abriu em favor de {player}, entregando +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'pact_veil',
            weight: 15,
            pointsDelta: 50,
            grantBuff: 'shadow_veil',
            summary:
              'A sombra sorriu para {player}: +{points} {currency} e Véu das Sombras armado para o próximo ataque!',
            isPositive: true,
          },
          {
            key: 'pact_loss',
            weight: 40,
            pointsDelta: -75,
            summary:
              'O pacto se rompeu e arrastou {points} {currency} de {player} direto para dentro do {jarName}!',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Ignorar o sino do eclipse',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} manteve os ouvidos cerrados até os ecos se dissiparem.',
            isPositive: true,
          },
        ],
      },
    ],
  },
  {
    key: 'jar_ash_angler',
    entityKey: 'petal_merchant',
    entityName: 'O Mercador das Pétalas',
    title: 'Pescador de Cinzas',
    rarity: 'rare',
    contextTag: 'jar_active',
    narrative:
      'O Mercador das Pétalas gira uma haste fina de prata acima do gargalo de {jarName}, nunca tocando o fundo. "Não se rouba do frasco sagrado, {player}. Mas às vezes uma centelha transborda pela borda. Quer tentar pescar o brilho que escapa?"',
    options: [
      {
        key: 'fish_spark',
        label: 'Lançar o fio de prata na borda do {jarName}',
        hint: 'Nunca drena o jarro: sucesso colhe a centelha excedente; falha alimenta o {jarName}',
        minBalance: 50,
        outcomes: [
          {
            key: 'spark_catch',
            weight: 48,
            pointsDelta: 130,
            summary:
              'Mão firme! {player} pescou uma centelha que transbordava e ganhou +{points} {currency} sem reduzir o {jarName}!',
            isPositive: true,
          },
          {
            key: 'spark_ticket',
            weight: 14,
            pointsDelta: 65,
            grantDiscountPercent: 25,
            summary:
              'Além de +{points} {currency} da centelha solta, o Mercador premiou {player} com um Selo (25% OFF)!',
            isPositive: true,
          },
          {
            key: 'spark_slip',
            weight: 38,
            pointsDelta: -80,
            summary:
              'O fio escorregou e o redemoinho puxou {points} {currency} de {player} para o fundo do {jarName}!',
            isPositive: false,
          },
        ],
      },
      {
        key: 'small_spark',
        label: 'Colher apenas a névoa superficial',
        hint: 'Risco baixo: centelha modesta sem tocar o saldo do {jarName}',
        outcomes: [
          {
            key: 'mist_win',
            weight: 65,
            pointsDelta: 45,
            summary:
              '{player} recolheu a bruma brilhante acima da tampa: +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'mist_loss',
            weight: 35,
            pointsDelta: -30,
            summary:
              'A bruma se fechou rápido demais e levou {points} {currency} de {player} para o {jarName}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Devolver a haste ao Mercador',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} preferiu deixar o brilho excedente repousar no {jarName}.',
            isPositive: true,
          },
        ],
      },
    ],
  },
];

export const GRIMOIRE_ENCOUNTER_MAP: Record<string, GrimoireEncounterDef> =
  Object.fromEntries(GRIMOIRE_ENCOUNTER_CATALOG.map((e) => [e.key, e]));

export function interpolateEncounterText(
  template: string,
  vars: {
    player: string;
    currency: string;
    streak?: number;
    lastAttacker?: string;
    points?: number;
    jarName?: string;
  }
): string {
  return template
    .replace(/\{player\}/g, vars.player)
    .replace(/\{currency\}/g, vars.currency)
    .replace(/\{streak\}/g, String(vars.streak ?? 0))
    .replace(/\{lastAttacker\}/g, vars.lastAttacker || 'um rival das sombras')
    .replace(/\{jarName\}/g, vars.jarName || 'Jarro das Lamentações')
    .replace(/\{points\}/g, Math.abs(vars.points ?? 0).toLocaleString('pt-BR'));
}

export function scaleEncounterPoints(baseDelta: number, multiplier: number): number {
  if (!baseDelta) return 0;
  const safeMult = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
  const scaled = Math.round(baseDelta * safeMult);
  if (scaled === 0) return baseDelta > 0 ? 1 : -1;
  return scaled;
}
