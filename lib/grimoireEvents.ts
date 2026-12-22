import { GrimoireRelicKey } from './grimoire';

export type GrimoireEntityKey =
  | 'queen_pratus'
  | 'petal_merchant'
  | 'mirror_voice'
  | 'eclipse_shadow'
  | 'blood_altar'
  | 'crimson_raven';

export type EncounterRarity = 'common' | 'rare' | 'legendary';
export type EncounterContextTag = 'recent_attack' | 'high_streak' | 'has_bag_items';

export type EncounterBuffReward =
  | 'barrier_6h'
  | 'elixir_2x'
  | 'mirror_24h'
  | 'shadow_veil';

export interface EncounterOutcomeDef {
  key: string;
  weight: number;
  pointsDelta: number; // valor base (escalado pelo multiplicador do admin)
  grantRelicKey?: GrimoireRelicKey;
  grantDiscountPercent?: number;
  grantBuff?: EncounterBuffReward;
  summary: string; // suporta {player}, {currency}, {points}, {lastAttacker}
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
    title: 'Soberana do Jardim Carmesim',
    accent: '#E11D48',
  },
  petal_merchant: {
    name: 'O Mercador das Pétalas',
    title: 'Guardião da Balança de Prata',
    accent: '#DAAF37',
  },
  mirror_voice: {
    name: 'Vozes do Espelho',
    title: 'Ecos dos Reflexos Antigos',
    accent: '#38BDF8',
  },
  eclipse_shadow: {
    name: 'Sombra do Eclipse',
    title: 'Arauto da Lua Carmesim',
    accent: '#A855F7',
  },
  blood_altar: {
    name: 'Altar Carmesim',
    title: 'Santuário das Velas Eternas',
    accent: '#F43F5E',
  },
  crimson_raven: {
    name: 'Corvo Mensageiro',
    title: 'Batedor da Rainha Pratus',
    accent: '#FB7185',
  },
};

/**
 * Catálogo inicial canônico com 20 eventos aleatórios do Grimório ("Chamados do Jardim Carmesim").
 * Arquitetura extensível: basta adicionar novos objetos a este array.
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
      'As raízes se abrem diante de você e a Rainha Carmesim Pratus sorri do trono. "Mostre-me sua devoção ao Jardim, {player}, e talvez eu derrame minha graça sobre sua carteira."',
    options: [
      {
        key: 'kneel_tribute',
        label: 'Ajoelhar-se e jurar lealdade',
        hint: 'Pode render uma grande bênção de {currency} ou um teste de humildade',
        outcomes: [
          {
            key: 'royal_blessing',
            weight: 65,
            pointsDelta: 120,
            summary: 'A Rainha Carmesim Pratus abençoou {player} no trono com +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'royal_relic',
            weight: 20,
            pointsDelta: 50,
            grantRelicKey: 'petal_barrier',
            summary:
              'A Rainha Pratus presenteou {player} com +{points} {currency} e 1x Barreira de Pétalas!',
            isPositive: true,
          },
          {
            key: 'royal_tax',
            weight: 15,
            pointsDelta: -45,
            summary:
              'A Rainha Pratus julgou o juramento apressado e cobrou {points} {currency} de tributo.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'ask_power',
        label: 'Pedir poder para esmagar rivais',
        hint: 'Alto risco: pode conceder relíquia ofensiva ou despertar a fúria real',
        minBalance: 50,
        outcomes: [
          {
            key: 'royal_arsenal',
            weight: 45,
            pointsDelta: 40,
            grantRelicKey: 'crimson_leech',
            summary:
              'A Rainha Pratus sorriu e entregou 1x Sanguessuga Carmesim + {points} {currency} a {player}!',
            isPositive: true,
          },
          {
            key: 'royal_wrath',
            weight: 55,
            pointsDelta: -70,
            summary:
              '"Ousadia demais." A Rainha Pratus drenou {points} {currency} de {player} como lição.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Curvar-se em silêncio e partir',
        hint: 'Opção segura — nenhum ponto ganho ou perdido',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} reverenciou a Rainha Pratus em silêncio e seguiu seu caminho.',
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
      'A Rainha Carmesim Pratus nota sua ofensiva de {streak} dias brilhando forte no Jardim. "Poucos mantêm a chama acesa por tanto tempo, {player}. Deseja arriscar sua sorte por uma coroa de pétalas?"',
    options: [
      {
        key: 'accept_trial',
        label: 'Aceitar o teste da Chama Real',
        hint: 'Chance alta de ganhar muitos {currency} ou Elixir 2x',
        outcomes: [
          {
            key: 'flame_reward',
            weight: 55,
            pointsDelta: 95,
            summary:
              'A chama de {player} encantou a Rainha Pratus: +{points} {currency} concedidos!',
            isPositive: true,
          },
          {
            key: 'flame_elixir',
            weight: 30,
            pointsDelta: 30,
            grantBuff: 'elixir_2x',
            summary:
              'A Rainha Pratus ativou Elixir 2x no próximo check-in de {player} + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'flame_scorch',
            weight: 15,
            pointsDelta: -35,
            summary: 'Uma faísca rebelde queimou {points} {currency} de {player} durante o teste.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'accept_humble_gift',
        label: 'Aceitar apenas uma pétala de gratidão',
        hint: 'Ganho garantido, porém modesto',
        outcomes: [
          {
            key: 'humble_petal',
            weight: 100,
            pointsDelta: 35,
            summary: 'A Rainha Pratus presenteou {player} com +{points} {currency} pela constância.',
            isPositive: true,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Agradecer e manter o foco na ofensiva',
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
      '"Soube que {lastAttacker} ousou manchar seu caminho no meu jardim", murmura a Rainha Carmesim Pratus. "Posso lhe dar meios para responder — ou compensar sua dor."',
    options: [
      {
        key: 'claim_mirror',
        label: 'Pedir proteção real contra futuros golpes',
        hint: 'Pode armar Espelho de Lycoris (24h) ou conceder {currency}',
        outcomes: [
          {
            key: 'royal_mirror',
            weight: 60,
            pointsDelta: 25,
            grantBuff: 'mirror_24h',
            summary:
              'A Rainha Pratus armou um Espelho de Lycoris (24h) em {player} + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'royal_compensation',
            weight: 40,
            pointsDelta: 75,
            summary: 'A Rainha Pratus compensou {player} com +{points} {currency} pelo golpe sofrido.',
            isPositive: true,
          },
        ],
      },
      {
        key: 'blood_wager',
        label: 'Apostar no contra-ataque implacável',
        hint: 'Alto risco: grande prêmio ou perda de {currency}',
        minBalance: 40,
        outcomes: [
          {
            key: 'vengeance_win',
            weight: 50,
            pointsDelta: 110,
            summary:
              'O decreto real favoreceu {player}, rendendo +{points} {currency} para a vingança!',
            isPositive: true,
          },
          {
            key: 'vengeance_cost',
            weight: 50,
            pointsDelta: -55,
            summary: 'O preço da vingança cobrou {points} {currency} da carteira de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Deixar o passado para trás',
        hint: 'Opção segura — sem alterações',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} recusou o decreto de vingança e manteve a calma.',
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
      'A Rainha Carmesim Pratus ergue duas taças: uma brilha em ouro líquido, a outra pulsa em carmesim profundo. "Escolha uma taça, {player}."',
    options: [
      {
        key: 'gold_chalice',
        label: 'Beber da Taça Dourada',
        hint: 'Equilibrada: boa chance de ganhar {currency} ou um Selo de desconto',
        outcomes: [
          {
            key: 'gold_points',
            weight: 60,
            pointsDelta: 65,
            summary: 'A Taça Dourada da Rainha Pratus concedeu +{points} {currency} a {player}!',
            isPositive: true,
          },
          {
            key: 'gold_seal',
            weight: 25,
            pointsDelta: 15,
            grantDiscountPercent: 25,
            summary:
              'A Taça Dourada revelou um Selo do Mercador (-25% OFF) + {points} {currency} para {player}!',
            isPositive: true,
          },
          {
            key: 'gold_bitter',
            weight: 15,
            pointsDelta: -25,
            summary: 'O néctar estava amargo: {player} perdeu {points} {currency}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'crimson_chalice',
        label: 'Beber da Taça Carmesim',
        hint: 'Volátil: grande ganho ou drenagem moderada',
        outcomes: [
          {
            key: 'crimson_feast',
            weight: 50,
            pointsDelta: 105,
            summary: 'A Taça Carmesim transbordou poder: +{points} {currency} para {player}!',
            isPositive: true,
          },
          {
            key: 'crimson_drain',
            weight: 50,
            pointsDelta: -50,
            summary: 'A Taça Carmesim exigiu tributo de {points} {currency} de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Recusar o banquete educadamente',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} recusou as taças da Rainha Pratus com cautela.',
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
      'O Mercador das Pétalas ajusta sua balança sob a névoa. "Coloque algumas moedas no prato, {player}. Se a balança pender a seu favor, dobro sua aposta."',
    options: [
      {
        key: 'wager_small',
        label: 'Colocar 40 na balança (aposta moderada)',
        hint: 'Exige 40+ de saldo • Pode dobrar ou perder a aposta',
        minBalance: 40,
        outcomes: [
          {
            key: 'scale_win',
            weight: 58,
            pointsDelta: 80,
            summary: 'A balança pendeu para {player}! O Mercador pagou +{points} {currency}.',
            isPositive: true,
          },
          {
            key: 'scale_loss',
            weight: 42,
            pointsDelta: -40,
            summary: 'A balança pesou contra {player}, custando {points} {currency}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'haggle_seal',
        label: 'Pechinchar por um Selo de Desconto',
        hint: 'Chance de ganhar um Selo do Mercador (-20% OFF) sem arriscar muito',
        outcomes: [
          {
            key: 'seal_won',
            weight: 55,
            pointsDelta: 0,
            grantDiscountPercent: 20,
            summary: '{player} convenceu o Mercador e ganhou 1x Selo do Mercador (-20% OFF)!',
            isPositive: true,
          },
          {
            key: 'seal_tip',
            weight: 30,
            pointsDelta: 25,
            summary: 'Sem selos sobrando, o Mercador deu +{points} {currency} de troco a {player}.',
            isPositive: true,
          },
          {
            key: 'seal_fail',
            weight: 15,
            pointsDelta: -15,
            summary: 'O Mercador se irritou com a pechincha e cobrou {points} {currency} de taxa.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Guardar a carteira e seguir andando',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} fechou a carteira e se despediu do Mercador das Pétalas.',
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
      'O Mercador segura um embrulho lacrado com cera carmesim. "Compre sem olhar, {player}. Pode haver uma relíquia rara, ouro puro... ou apenas cinzas."',
    options: [
      {
        key: 'buy_satchel',
        label: 'Abrir a bolsa misteriosa',
        hint: 'Exige 50+ de saldo • Pode conter relíquia, grande prêmio ou cinzas',
        minBalance: 50,
        outcomes: [
          {
            key: 'satchel_relic',
            weight: 35,
            pointsDelta: 20,
            grantRelicKey: 'frozen_petal',
            summary:
              '{player} abriu a bolsa do Mercador e encontrou 1x Pétala Congelada + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'satchel_jackpot',
            weight: 30,
            pointsDelta: 115,
            summary: 'A bolsa estava cheia de essência! {player} faturou +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'satchel_ash',
            weight: 35,
            pointsDelta: -50,
            summary: 'Só havia pétalas secas na bolsa... {player} perdeu {points} {currency}.',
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
            summary: '{player} desconfiou da bolsa lacrada e recusou a oferta.',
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
      'O Mercador ouve o tilintar de relíquias na sua mochila. "Belo acervo, {player}! Deixe-me polir seus artefatos — colecionadores pagam bem só para admirá-los."',
    options: [
      {
        key: 'show_collection',
        label: 'Exibir a mochila ao Mercador',
        hint: 'Pode render gorjeta de colecionador ou um cupom de desconto',
        outcomes: [
          {
            key: 'appraisal_gold',
            weight: 65,
            pointsDelta: 60,
            summary: 'Impressionado com a mochila de {player}, o Mercador pagou +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'appraisal_coupon',
            weight: 25,
            pointsDelta: 10,
            grantDiscountPercent: 30,
            summary:
              'O Mercador deu a {player} um Selo do Mercador (-30% OFF) + {points} {currency}!',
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
        label: 'Manter a mochila fechada',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} manteve suas relíquias longe dos olhos curiosos do Mercador.',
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
      'Uma lanterna bruxuleia num beco do Jardim. O Mercador oferece um brinde rápido a quem passar pela barraca antes que a névoa feche.',
    options: [
      {
        key: 'spin_coin',
        label: 'Jogar cara ou coroa com o Mercador',
        hint: '50/50 clássico: ganhe ou perca uma pequena quantia',
        outcomes: [
          {
            key: 'coin_win',
            weight: 55,
            pointsDelta: 55,
            summary: 'Deu cara! {player} ganhou +{points} {currency} do Mercador das Pétalas.',
            isPositive: true,
          },
          {
            key: 'coin_loss',
            weight: 45,
            pointsDelta: -30,
            summary: 'Deu coroa... {player} deixou {points} {currency} na barraca do Mercador.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Apenas observar e ir embora',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} passeou pela feira clandestina sem gastar nada.',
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
      'Um espelho partido chama pelo seu nome no meio do jardim. As Vozes do Espelho oferecem um reflexo protetor... se você aguentar encarar o próprio olhar.',
    options: [
      {
        key: 'gaze_mirror',
        label: 'Encarar o espelho sem piscar',
        hint: 'Pode armar Espelho de Lycoris (24h) ou drenar pontos',
        outcomes: [
          {
            key: 'mirror_blessing',
            weight: 45,
            pointsDelta: 20,
            grantBuff: 'mirror_24h',
            summary:
              'As Vozes do Espelho armaram Espelho de Lycoris (24h) em {player} + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'mirror_coins',
            weight: 30,
            pointsDelta: 70,
            summary: 'O reflexo brilhou em prata e concedeu +{points} {currency} a {player}!',
            isPositive: true,
          },
          {
            key: 'mirror_shatter',
            weight: 25,
            pointsDelta: -45,
            summary: 'O vidro rachou em um grito frio, drenando {points} {currency} de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'touch_frame',
        label: 'Apenas tocar a moldura dourada',
        hint: 'Risco baixo com recompensa modesta',
        outcomes: [
          {
            key: 'frame_spark',
            weight: 75,
            pointsDelta: 35,
            summary: 'A moldura antiga liberou +{points} {currency} para {player}.',
            isPositive: true,
          },
          {
            key: 'frame_chill',
            weight: 25,
            pointsDelta: -15,
            summary: 'Um arrepio gelado tirou {points} {currency} de {player}.',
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
            summary: '{player} desviou o olhar das Vozes do Espelho e seguiu ileso.',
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
      'No espelho embaçado, você vê vultos tramando maldições contra os guardiões do jardim. As vozes oferecem revelar um escudo temporário.',
    options: [
      {
        key: 'absorb_shield',
        label: 'Absorver o brilho defensivo do espelho',
        hint: 'Pode ativar Barreira (6h) ou gerar {currency}',
        outcomes: [
          {
            key: 'barrier_6h_win',
            weight: 50,
            pointsDelta: 15,
            grantBuff: 'barrier_6h',
            summary:
              'As Vozes do Espelho envolveram {player} em Barreira de Pétalas (6h) + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'echo_points',
            weight: 30,
            pointsDelta: 45,
            summary: 'O eco defensivo rendeu +{points} {currency} para {player}.',
            isPositive: true,
          },
          {
            key: 'echo_backfire',
            weight: 20,
            pointsDelta: -30,
            summary: 'O reflexo enganou {player} e sugou {points} {currency}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Cobrir o espelho e ir embora',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} cobriu o espelho e evitou qualquer truque.',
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
      'Seu reflexo sorri antes de você e estende uma pilha de moedas idêntica à sua. "Segure minha mão através do vidro, {player}."',
    options: [
      {
        key: 'grasp_hand',
        label: 'Segurar a mão do reflexo',
        hint: 'Exige 60+ de saldo • Grande ganho ou perda salgada',
        minBalance: 60,
        outcomes: [
          {
            key: 'twin_jackpot',
            weight: 52,
            pointsDelta: 125,
            summary: 'O reflexo puxou +{points} {currency} do outro lado para {player}!',
            isPositive: true,
          },
          {
            key: 'twin_steal',
            weight: 48,
            pointsDelta: -60,
            summary: 'O reflexo riu e arrancou {points} {currency} da mão de {player}!',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Recuar do espelho',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} recuou antes que o reflexo tocasse sua carteira.',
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
      'A lua se tinge de vermelho sangue sobre o jardim. A Sombra do Eclipse sussurra: "Caminhe comigo no escuro, {player}, e esconderei seus passos dos seus rivais."',
    options: [
      {
        key: 'embrace_shadow',
        label: 'Aceitar o manto da Sombra',
        hint: 'Pode armar Véu das Sombras no próximo ataque ou render {currency}',
        outcomes: [
          {
            key: 'shadow_armed',
            weight: 55,
            pointsDelta: 25,
            grantBuff: 'shadow_veil',
            summary:
              'A Sombra do Eclipse armou Véu das Sombras em {player} + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'shadow_harvest',
            weight: 25,
            pointsDelta: 85,
            summary: 'O eclipse derramou +{points} {currency} nas mãos de {player}!',
            isPositive: true,
          },
          {
            key: 'shadow_bite',
            weight: 20,
            pointsDelta: -40,
            summary: 'A escuridão cobrou seu preço: {player} perdeu {points} {currency}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Esperar a lua clarear',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} aguardou o fim do eclipse em segurança.',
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
      'Sob o brilho fraco do eclipse, um baú entreaberto brilha entre espinhos de Lycoris. Pode ser um tesouro abandonado — ou uma armadilha.',
    options: [
      {
        key: 'reach_inside',
        label: 'Enfiar a mão no baú entre os espinhos',
        hint: 'Boa chance de encontrar {currency} ou relíquia; pequeno risco de espinhos',
        outcomes: [
          {
            key: 'chest_gold',
            weight: 60,
            pointsDelta: 70,
            summary: '{player} resgatou +{points} {currency} do baú oculto na penumbra!',
            isPositive: true,
          },
          {
            key: 'chest_sleight',
            weight: 15,
            pointsDelta: 10,
            grantRelicKey: 'sleight_of_hand',
            summary: '{player} encontrou 1x Mãos Leves + {points} {currency} no baú do eclipse!',
            isPositive: true,
          },
          {
            key: 'chest_thorns',
            weight: 25,
            pointsDelta: -35,
            summary: 'Os espinhos fecharam o baú! {player} perdeu {points} {currency} ao escapar.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Deixar o baú para outro curioso',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} ignorou o baú entre os espinhos e seguiu adiante.',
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
      'Uma névoa densa corta o atalho principal do jardim. Atravessá-la economiza tempo e esconde pétalas caídas, mas desorienta os distraídos.',
    options: [
      {
        key: 'cross_mist',
        label: 'Atravessar a névoa colhendo pétalas',
        hint: 'Chance alta de colher {currency} no caminho',
        outcomes: [
          {
            key: 'mist_harvest',
            weight: 68,
            pointsDelta: 50,
            summary: '{player} atravessou a névoa do eclipse e colheu +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'mist_lost',
            weight: 32,
            pointsDelta: -25,
            summary: '{player} se perdeu na névoa e deixou cair {points} {currency}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Dar a volta pela estrada iluminada',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} pegou o caminho iluminado sem nenhum imprevisto.',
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
      'As velas do Altar Carmesim tremulam quando você se aproxima. O cálice no centro aguarda uma oferenda — ou uma prece silenciosa.',
    options: [
      {
        key: 'offer_points',
        label: 'Fazer oferenda no cálice (30+ de saldo)',
        hint: 'Exige 30+ de saldo • Pode multiplicar sua oferenda ou consumi-la',
        minBalance: 30,
        outcomes: [
          {
            key: 'altar_blessing',
            weight: 58,
            pointsDelta: 90,
            summary: 'As velas brilharam em ouro! O Altar recompensou {player} com +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'altar_elixir',
            weight: 22,
            pointsDelta: 15,
            grantBuff: 'elixir_2x',
            summary:
              'O cálice transbordou! {player} recebeu Elixir 2x para o próximo check-in + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'altar_consume',
            weight: 20,
            pointsDelta: -30,
            summary: 'O fogo das velas apagou e consumiu {points} {currency} de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'silent_prayer',
        label: 'Fazer apenas uma prece silenciosa',
        hint: 'Sem custo — pequena chance de bênção',
        outcomes: [
          {
            key: 'prayer_heard',
            weight: 70,
            pointsDelta: 25,
            summary: 'O Altar Carmesim ouviu a prece de {player} e concedeu +{points} {currency}.',
            isPositive: true,
          },
          {
            key: 'prayer_silence',
            weight: 30,
            pointsDelta: 0,
            summary: 'Apenas o vento respondeu à prece de {player} no Altar.',
            isPositive: true,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Afastar-se do altar',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} respeitou o silêncio do Altar Carmesim e partiu.',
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
      'Uma flor de Lycoris em chamas flutua sobre o Altar Carmesim. O ar vibra com poder puro — tocá-la pode multiplicar sua fortuna ou queimar seus dedos.',
    options: [
      {
        key: 'claim_flame_flower',
        label: 'Colher a flor em chamas',
        hint: 'Exige 70+ de saldo • Recompensa lendária ou queimadura severa',
        minBalance: 70,
        outcomes: [
          {
            key: 'ritual_jackpot',
            weight: 45,
            pointsDelta: 160,
            summary:
              'Ritual perfeito! {player} colheu a flor ardente e ganhou +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'ritual_shield_and_gold',
            weight: 20,
            pointsDelta: 65,
            grantRelicKey: 'lycoris_mirror',
            summary:
              'O Altar presenteou {player} com 1x Espelho de Lycoris + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'ritual_burn',
            weight: 35,
            pointsDelta: -70,
            summary: 'A chama rejeitou o toque! {player} perdeu {points} {currency} no altar.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Não perturbar o ritual',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} deixou a flor ardente intacta sobre o Altar Carmesim.',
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
      'Água cristalina escorre pela pedra do Altar Carmesim, carregando pétalas brilhantes. Lavar as mãos ali acalma o espírito e afasta maldições.',
    options: [
      {
        key: 'wash_hands',
        label: 'Lavar as mãos na fonte',
        hint: 'Chance de ganhar Barreira (6h) ou {currency}',
        outcomes: [
          {
            key: 'basin_barrier',
            weight: 45,
            pointsDelta: 20,
            grantBuff: 'barrier_6h',
            summary: 'A fonte purificou {player}, ativando Barreira (6h) + {points} {currency}!',
            isPositive: true,
          },
          {
            key: 'basin_points',
            weight: 55,
            pointsDelta: 45,
            summary: '{player} recolheu +{points} {currency} das águas da Fonte Carmesim.',
            isPositive: true,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Seguir caminho sem parar',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} seguiu viagem sem beber da fonte.',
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
      'Um corvo negro com uma flor de Lycoris no bico pousa à sua frente e deixa cair um pequeno pergaminho selado com o brasão da Rainha Pratus.',
    options: [
      {
        key: 'open_scroll',
        label: 'Abrir o pergaminho imediatamente',
        hint: 'Pode trazer um presente em {currency} ou um desconto secreto',
        outcomes: [
          {
            key: 'scroll_reward',
            weight: 65,
            pointsDelta: 55,
            summary: 'O Corvo Mensageiro entregou +{points} {currency} enviados para {player}!',
            isPositive: true,
          },
          {
            key: 'scroll_discount',
            weight: 25,
            pointsDelta: 10,
            grantDiscountPercent: 20,
            summary:
              'O Corvo trouxe um Selo do Mercador (-20% OFF) + {points} {currency} para {player}!',
            isPositive: true,
          },
          {
            key: 'scroll_prank',
            weight: 10,
            pointsDelta: -20,
            summary: 'Era uma pegadinha de um rival! O corvo bicou {points} {currency} de {player}.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'feed_raven',
        label: 'Oferecer uma migalha de essência ao corvo',
        hint: 'Exige 15+ de saldo • O corvo costuma retribuir em dobro',
        minBalance: 15,
        outcomes: [
          {
            key: 'raven_grateful',
            weight: 80,
            pointsDelta: 65,
            summary: 'Grato pela gentileza, o Corvo trouxe +{points} {currency} para {player}!',
            isPositive: true,
          },
          {
            key: 'raven_flies',
            weight: 20,
            pointsDelta: -15,
            summary: 'O corvo pegou seus {points} {currency} e voou para o topo das árvores.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Espantar o corvo com cuidado',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} deixou o Corvo Mensageiro seguir seu voo.',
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
      'O Corvo Mensageiro crocita agitado: ele seguiu {lastAttacker} até um esconderijo onde ficaram cair moedas e pergaminhos de feitiço.',
    options: [
      {
        key: 'follow_raven',
        label: 'Seguir o corvo até o esconderijo',
        hint: 'Chance de recuperar {currency} ou achar uma relíquia',
        outcomes: [
          {
            key: 'intel_stash',
            weight: 60,
            pointsDelta: 85,
            summary:
              'Guiado pelo Corvo Mensageiro, {player} recuperou +{points} {currency} perdidos!',
            isPositive: true,
          },
          {
            key: 'intel_relic',
            weight: 20,
            pointsDelta: 15,
            grantRelicKey: 'fog_curse',
            summary:
              '{player} achou 1x Névoa do Esquecimento + {points} {currency} no rastro do rival!',
            isPositive: true,
          },
          {
            key: 'intel_ambush',
            weight: 20,
            pointsDelta: -35,
            summary: 'Era uma pista falsa! {player} perdeu {points} {currency} na busca.',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Ignorar a provocação',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} ignorou os rumores trazidos pelo Corvo.',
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
      'O Corvo Mensageiro derruba uma caixa dourada perto dos seus pés e olha fixamente para você, esperando ver se você vai abri-la ou devolvê-la à Rainha Pratus.',
    options: [
      {
        key: 'return_to_queen',
        label: 'Devolver a caixa intacta à Rainha Pratus',
        hint: 'Honestidade: recompensa segura quase garantida',
        outcomes: [
          {
            key: 'honest_reward',
            weight: 85,
            pointsDelta: 60,
            summary:
              'A Rainha Pratus recompensou a honestidade de {player} com +{points} {currency}!',
            isPositive: true,
          },
          {
            key: 'honest_elixir',
            weight: 15,
            pointsDelta: 20,
            grantBuff: 'elixir_2x',
            summary:
              'Pela honestidade, o Corvo trouxe Elixir 2x + {points} {currency} para {player}!',
            isPositive: true,
          },
        ],
      },
      {
        key: 'peek_inside',
        label: 'Abrir a caixa antes de devolver',
        hint: 'Arriscado: pode pegar mais {currency} ou levar multa real',
        outcomes: [
          {
            key: 'peek_loot',
            weight: 45,
            pointsDelta: 100,
            summary: '{player} pegou +{points} {currency} da caixa sem o Corvo notar!',
            isPositive: true,
          },
          {
            key: 'peek_caught',
            weight: 55,
            pointsDelta: -45,
            summary: 'O Corvo delatou {player} à Rainha Pratus: multa de {points} {currency}!',
            isPositive: false,
          },
        ],
      },
      {
        key: 'decline',
        label: 'Nem encostar na caixa',
        hint: 'Opção segura',
        isSafeDecline: true,
        outcomes: [
          {
            key: 'safe_leave',
            weight: 100,
            pointsDelta: 0,
            summary: '{player} deixou a encomenda real intacta para o Corvo.',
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
  }
): string {
  return template
    .replace(/\{player\}/g, vars.player)
    .replace(/\{currency\}/g, vars.currency)
    .replace(/\{streak\}/g, String(vars.streak ?? 0))
    .replace(/\{lastAttacker\}/g, vars.lastAttacker || 'um rival das sombras')
    .replace(/\{points\}/g, Math.abs(vars.points ?? 0).toLocaleString('pt-BR'));
}

export function scaleEncounterPoints(baseDelta: number, multiplier: number): number {
  if (!baseDelta) return 0;
  const safeMult = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
  const scaled = Math.round(baseDelta * safeMult);
  if (scaled === 0) return baseDelta > 0 ? 1 : -1;
  return scaled;
}
