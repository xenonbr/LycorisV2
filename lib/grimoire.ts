import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';

export type GrimoireRelicKey =
  | 'reaper_streak'
  | 'crimson_leech'
  | 'fog_curse'
  | 'blood_seal'
  | 'sleight_of_hand'
  | 'blood_nullifier'
  | 'crimson_lens'
  | 'crimson_metamorphosis'
  | 'lycoris_mirror'
  | 'petal_barrier'
  | 'frozen_petal'
  | 'shadow_veil'
  | 'crimson_cloak'
  | 'crimson_elixir'
  | 'eclipse_flower'
  | 'pix_blessing'
  | 'total_reset'
  | 'crimson_moonlight'
  | 'merchant_seal'
  | 'crimson_jester';

export type GrimoireRelicCategory = 'curse' | 'defense' | 'buff';

export interface GrimoireRelicCatalogItem {
  key: GrimoireRelicKey;
  name: string;
  shortName: string;
  category: GrimoireRelicCategory;
  emoji: string;
  tagline: string;
  description: string;
  defaultCost: number;
  defaultPower: number;
  powerUnit: string;
  powerMin: number;
  powerMax: number;
  /** Permite decimais na força (ex: multiplicador 1.5x da Bênção Carmesim) */
  allowDecimalPower?: boolean;
  accentHex: string;
  /** Se pode ser comprada na mochila e/ou ativada em si mesmo */
  selfActivatable?: boolean;
  /** Se atua passivamente na mochila (ex: Pétala Congelada) */
  passiveInventory?: boolean;
  /** Se pode ser comprada com pontos na loja (false = exclusivo drop/presente ADM) */
  purchaseable?: boolean;
  /** Se é uma habilidade ofensiva instantânea (não paira por X horas) */
  instantCurse?: boolean;
}

export const GRIMOIRE_RELIC_CATALOG: GrimoireRelicCatalogItem[] = [
  {
    key: 'reaper_streak',
    name: 'Ceifador de Ofensiva',
    shortName: 'Ceifador',
    category: 'curse',
    emoji: '',
    tagline: 'Corta dias da ofensiva do alvo',
    description:
      'Paira sobre o rival e, se não for purificada ou refletida a tempo, ceifa dias da ofensiva ativa dele!',
    defaultCost: 180,
    defaultPower: 2,
    powerUnit: 'dia(s) cortado(s)',
    powerMin: 1,
    powerMax: 365,
    accentHex: '#E11D48',
  },
  {
    key: 'crimson_leech',
    name: 'Sanguessuga Carmesim',
    shortName: 'Sanguessuga',
    category: 'curse',
    emoji: '',
    tagline: 'Drena pontos da carteira rival',
    description:
      'Paira sobre o rival e, ao cair, drena pontos direto da carteira dele para a sua!',
    defaultCost: 120,
    defaultPower: 40,
    powerUnit: 'pontos drenados',
    powerMin: 1,
    powerMax: 10000000,
    accentHex: '#BE123C',
  },
  {
    key: 'fog_curse',
    name: 'Névoa do Esquecimento',
    shortName: 'Névoa',
    category: 'curse',
    emoji: '',
    tagline: 'Corta pela metade o próximo check-in',
    description:
      'Paira sobre o rival e, ao cair, faz o próximo check-in diário dele render metade dos pontos (-50%).',
    defaultCost: 90,
    defaultPower: 50,
    powerUnit: '% redução',
    powerMin: 50,
    powerMax: 50,
    accentHex: '#9333EA',
  },
  {
    key: 'blood_seal',
    name: 'Selo de Sangue',
    shortName: 'Selo de Sangue',
    category: 'curse',
    emoji: '',
    tagline: 'Tranca o check-in até pagar pedágio',
    description:
      'Paira sobre o rival e, ao cair, tranca o botão de check-in dele até pagar o pedágio para você ou usar Purificação.',
    defaultCost: 140,
    defaultPower: 30,
    powerUnit: 'pontos de pedágio',
    powerMin: 1,
    powerMax: 10000000,
    accentHex: '#DC2626',
  },
  {
    key: 'sleight_of_hand',
    name: 'Mãos Leves',
    shortName: 'Mãos Leves',
    category: 'curse',
    emoji: '',
    tagline: 'Rouba 1 item aleatório da mochila rival',
    description:
      'Uso instantâneo! Furtar 1 item aleatório da mochila do alvo (respeitando Barreira e Espelho ativos). Se a mochila dele estiver vazia, você perde o uso!',
    defaultCost: 200,
    defaultPower: 1,
    powerUnit: 'item roubado',
    powerMin: 1,
    powerMax: 1,
    accentHex: '#A855F7',
    instantCurse: true,
  },
  {
    key: 'blood_nullifier',
    name: 'Anulador Sanguinário',
    shortName: 'Anulador',
    category: 'curse',
    emoji: '',
    tagline: 'Desfaz Barreira e Espelho ativos do rival',
    description:
      'Uso instantâneo! Estilhaça todas as defesas ativas do oponente (Barreira de Pétalas e Espelho de Lycoris), ignorando inclusive o reflexo do Espelho, sem ativar cooldown de alvo.',
    defaultCost: 1500,
    defaultPower: 1,
    powerUnit: 'dissipação total',
    powerMin: 1,
    powerMax: 1,
    accentHex: '#9F1239',
    instantCurse: true,
  },
  {
    key: 'crimson_lens',
    name: 'Lupa Carmesim',
    shortName: 'Lupa',
    category: 'curse',
    emoji: '',
    tagline: 'Revela defesas, mochila e cooldown do rival em segredo',
    description:
      'Uso instantâneo e 100% secreto! Atravessa Barreira e Espelho sem acioná-los nem avisar o alvo, revelando defesas ativas com cronômetro, itens exatos na mochila, cooldown de ataque e buffs.',
    defaultCost: 60,
    defaultPower: 1,
    powerUnit: 'inspeção secreta',
    powerMin: 1,
    powerMax: 1,
    accentHex: '#E11D48',
    instantCurse: true,
  },
  {
    key: 'crimson_metamorphosis',
    name: 'Metamorfose Carmesim',
    shortName: 'Metamorfose',
    category: 'curse',
    emoji: '',
    tagline: 'Disfarça seu próximo ataque em nome de outro jogador',
    description:
      'Escolha um bode expiatório da loja para incriminar no seu próximo ataque ofensivo (Maldições, Mãos Leves ou Anulador). Não consome ação ao armar! Atenção: se a vítima revidar com Espelho de Lycoris, a farsa é desmascarada e o reflexo atinge você.',
    defaultCost: 850,
    defaultPower: 1,
    powerUnit: 'ataque disfarçado',
    powerMin: 1,
    powerMax: 1,
    accentHex: '#DC2626',
    selfActivatable: true,
  },
  {
    key: 'lycoris_mirror',
    name: 'Espelho de Lycoris',
    shortName: 'Espelho',
    category: 'defense',
    emoji: '',
    tagline: 'Reflete e REVIDA 1 ataque (24h)',
    description:
      'Equipe preventivamente para rebater o próximo ataque em até 24h (uso único — também rasga o Véu das Sombras!), OU use durante uma maldição pairando para devolver o golpe na hora!',
    defaultCost: 160,
    defaultPower: 24,
    powerUnit: 'hora(s) ativo',
    powerMin: 1,
    powerMax: 720,
    accentHex: '#38BDF8',
    selfActivatable: true,
  },
  {
    key: 'petal_barrier',
    name: 'Barreira de Pétalas',
    shortName: 'Barreira',
    category: 'defense',
    emoji: '',
    tagline: 'Purifica + imunidade (para si ou aliado)',
    description:
      'Anula maldições pairando ou Selos de Sangue e cria imunidade temporária em você — ou use no mural "Sob Ataque Agora" para salvar um aliado!',
    defaultCost: 100,
    defaultPower: 24,
    powerUnit: 'hora(s) imune',
    powerMin: 1,
    powerMax: 720,
    accentHex: '#10B981',
    selfActivatable: true,
  },
  {
    key: 'frozen_petal',
    name: 'Pétala Congelada',
    shortName: 'Pétala Congelada',
    category: 'defense',
    emoji: '',
    tagline: 'Salva sua ofensiva se esquecer 1 dia',
    description:
      'Fica guardada passivamente na sua mochila. Se você esquecer de fazer check-in por 1 dia, ela é usada automaticamente para não zerar sua sequência!',
    defaultCost: 120,
    defaultPower: 1,
    powerUnit: 'dia salvo',
    powerMin: 1,
    powerMax: 1,
    accentHex: '#60A5FA',
    passiveInventory: true,
  },
  {
    key: 'shadow_veil',
    name: 'Véu das Sombras',
    shortName: 'Véu',
    category: 'defense',
    emoji: '',
    tagline: 'Seu próximo ataque sai como Sombra Anônima',
    description:
      'Oculta sua identidade na próxima maldição ou Mãos Leves (aparece como Sombra Anônima). Atenção: se a vítima revidar com Espelho de Lycoris, o Véu é rasgado!',
    defaultCost: 130,
    defaultPower: 1,
    powerUnit: 'ataque oculto',
    powerMin: 1,
    powerMax: 1,
    accentHex: '#6366F1',
    selfActivatable: true,
  },
  {
    key: 'crimson_cloak',
    name: 'Manto da Invisibilidade Carmesim',
    shortName: 'Manto Invisível',
    category: 'defense',
    emoji: '',
    tagline: 'Oculta seu saldo e te deixa invisível a ataques (24h)',
    description:
      'Envolve você em névoa carmesim: oculta seu saldo nos rankings (??? Oculto) e impede que rivais te ataquem. Atenção: atacar alguém dissipa o Manto imediatamente!',
    defaultCost: 600,
    defaultPower: 24,
    powerUnit: 'hora(s) invisível',
    powerMin: 1,
    powerMax: 720,
    accentHex: '#8B5CF6',
    selfActivatable: true,
  },
  {
    key: 'crimson_elixir',
    name: 'Elixir Carmesim (2x)',
    shortName: 'Elixir 2x',
    category: 'buff',
    emoji: '',
    tagline: 'Dobra os pontos do próximo check-in',
    description:
      'Ative antes de fazer seu próximo check-in diário para receber o DOBRO dos pontos base (acumula com Nitro 2x para 4x)!',
    defaultCost: 80,
    defaultPower: 2,
    powerUnit: 'x pontos',
    powerMin: 2,
    powerMax: 2,
    accentHex: '#DAAF37',
    selfActivatable: true,
  },
  {
    key: 'eclipse_flower',
    name: 'Flor do Eclipse (+1 Dia)',
    shortName: 'Flor do Eclipse',
    category: 'buff',
    emoji: '',
    tagline: 'Avança sua ofensiva ativa em +1 dia',
    description:
      'Impulsiona imediatamente sua ofensiva ativa em +1 dia (limite de 1 uso a cada 7 dias).',
    defaultCost: 220,
    defaultPower: 1,
    powerUnit: 'dia(s) extra',
    powerMin: 1,
    powerMax: 365,
    accentHex: '#F59E0B',
    selfActivatable: true,
  },
  {
    key: 'pix_blessing',
    name: 'Bênção Carmesim (PIX 2x)',
    shortName: 'Bênção PIX',
    category: 'buff',
    emoji: '',
    tagline: 'Multiplica pontos dos seus PIX por 30 min',
    description:
      'Ativa um bônus individual temporário: todos os PIX enviados por você durante o tempo ativo rendem pontos multiplicados (prevalece o maior multiplicador ativo).',
    defaultCost: 350,
    defaultPower: 2,
    powerUnit: 'x no PIX',
    powerMin: 1.1,
    powerMax: 50,
    allowDecimalPower: true,
    accentHex: '#F43F5E',
    selfActivatable: true,
  },
  {
    key: 'total_reset',
    name: 'Reset Total',
    shortName: 'Reset Total',
    category: 'buff',
    emoji: '',
    tagline: 'Zera todos os cooldowns de habilidades em recarga',
    description:
      'Zera imediatamente todos os timers de recarga ativos das suas habilidades (Manto, Anulador, Bobo da Corte, Flor do Eclipse e Bênção PIX), mantendo seus buffs ativos e sem alterar suas ações diárias.',
    defaultCost: 1200,
    defaultPower: 1,
    powerUnit: 'reset completo',
    powerMin: 1,
    powerMax: 1,
    accentHex: '#DAAF37',
    selfActivatable: true,
  },
  {
    key: 'crimson_moonlight',
    name: 'Luar Carmesim',
    shortName: 'Luar Carmesim',
    category: 'buff',
    emoji: '',
    tagline: 'Restaura todas as ações diárias do Grimório',
    description:
      'O Luar Carmesim brilha sobre você novamente! Restaura imediatamente todas as ações diárias gastas hoje (sem consumir movimento) · exclusivo drop/presente.',
    defaultCost: 0,
    defaultPower: 1,
    powerUnit: 'reset diário',
    powerMin: 1,
    powerMax: 1,
    accentHex: '#DC2626',
    selfActivatable: true,
    purchaseable: false,
  },
  {
    key: 'merchant_seal',
    name: 'Selo do Mercador',
    shortName: 'Selo Mercador',
    category: 'buff',
    emoji: '',
    tagline: 'Cupom de desconto no Grimório (Drop / ADM)',
    description:
      'Exclusivo de recompensas aleatórias do Check-in Diário ou presente do streamer! Ative na mochila para ganhar desconto na próxima compra ou lançamento pago no Grimório.',
    defaultCost: 0,
    defaultPower: 25,
    powerUnit: '% desconto padrão',
    powerMin: 1,
    powerMax: 95,
    accentHex: '#EAB308',
    purchaseable: false,
  },
  {
    key: 'crimson_jester',
    name: 'Bobo da Corte Carmesim',
    shortName: 'Bobo da Corte',
    category: 'buff',
    emoji: '',
    tagline: 'Item Coringa: assume o lugar de qualquer habilidade!',
    description:
      'Drop raro exclusivo do Check-in Diário (ou presente do streamer)! Uso único: escolha qualquer habilidade ativa do Grimório para transformar o Bobo nela na sua mochila.',
    defaultCost: 0,
    defaultPower: 1,
    powerUnit: 'transformação',
    powerMin: 1,
    powerMax: 1,
    accentHex: '#F59E0B',
    purchaseable: false,
    selfActivatable: true,
  },
];

export const GRIMOIRE_RELIC_MAP: Record<GrimoireRelicKey, GrimoireRelicCatalogItem> =
  GRIMOIRE_RELIC_CATALOG.reduce((acc, item) => {
    acc[item.key] = item;
    return acc;
  }, {} as Record<GrimoireRelicKey, GrimoireRelicCatalogItem>);

export function applyMerchantDiscount(cost: number, discountPercent?: number | null): number {
  const c = Math.max(0, Math.round(Number(cost || 0)));
  const pct = Math.min(95, Math.max(0, Math.round(Number(discountPercent || 0))));
  if (c <= 0 || pct <= 0) return c;
  return Math.max(0, Math.round((c * (100 - pct)) / 100));
}

export function applyShopMerchantDiscount(unitPrice: number, discountPercent?: number | null): number {
  const c = Math.max(0, Math.trunc(Number(unitPrice || 0)));
  const pct = Math.min(95, Math.max(0, Math.trunc(Number(discountPercent || 0))));
  if (c <= 0 || pct <= 0) return c;
  return Math.max(1, Math.floor((c * (100 - pct)) / 100));
}

/**
 * Gera nome, subtítulo e descrição dinâmicos refletindo a força (power), duração e moeda configuradas no painel.
 */
export function formatGrimoireRelicCopy(
  key: GrimoireRelicKey,
  power?: number | null,
  currencyName?: string | null,
  extra?: {
    pixDurationMinutes?: number;
    pixCooldownHours?: number;
    bloodNullifierCooldownHours?: number;
    crimsonCloakCooldownHours?: number;
    crimsonJesterCooldownHours?: number;
    crimsonJesterDropChancePercent?: number;
    totalResetCooldownHours?: number;
    crimsonMoonlightCooldownHours?: number;
    crimsonMetamorphosisCooldownHours?: number;
  }
): { name: string; tagline: string; description: string } {
  const item = GRIMOIRE_RELIC_MAP[key];
  const rawP = Number(power ?? item.defaultPower);
  const p = item.allowDecimalPower
    ? Math.max(item.powerMin, Math.round((Number.isFinite(rawP) ? rawP : item.defaultPower) * 100) / 100)
    : Math.max(item.powerMin, Math.trunc(Number.isFinite(rawP) ? rawP : item.defaultPower) || item.defaultPower);
  const unit = (currencyName || 'pontos').trim() || 'pontos';
  const pFmt = p.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

  switch (key) {
    case 'eclipse_flower': {
      const diaLabel = p === 1 ? 'Dia' : 'Dias';
      const diaLower = p === 1 ? 'dia' : 'dias';
      return {
        name: `Flor do Eclipse (+${pFmt} ${diaLabel})`,
        tagline: `Avança sua ofensiva ativa em +${pFmt} ${diaLower}`,
        description: `Impulsiona imediatamente sua ofensiva ativa em +${pFmt} ${diaLower} (limite de 1 uso a cada 7 dias).`,
      };
    }
    case 'petal_barrier': {
      const horaLower = p === 1 ? 'hora' : 'horas';
      return {
        name: item.name,
        tagline: `Purifica + ${pFmt}h de imunidade (ou salva aliado)`,
        description: `Anula maldições pairando ou Selos de Sangue na hora e cria imunidade por ${pFmt} ${horaLower} — ou use no mural "Sob Ataque Agora" para salvar um aliado!`,
      };
    }
    case 'lycoris_mirror': {
      const horaLower = p === 1 ? 'hora' : 'horas';
      return {
        name: item.name,
        tagline: `Reflete e REVIDA 1 ataque (dura ${pFmt}h)`,
        description: `Equipe preventivamente para rebater o próximo ataque em até ${pFmt} ${horaLower} (uso único — rasga o Véu das Sombras!), OU use durante uma maldição pairando para revidar na hora!`,
      };
    }
    case 'reaper_streak': {
      const diaLower = p === 1 ? 'dia' : 'dias';
      return {
        name: item.name,
        tagline: `Corta -${pFmt} ${diaLower} e zera o buff semanal`,
        description: `Paira sobre o rival e, se não for purificada ou refletida a tempo, ceifa -${pFmt} ${diaLower} da ofensiva ativa E zera o bônus semanal acumulado dele!`,
      };
    }
    case 'crimson_leech':
      return {
        name: item.name,
        tagline: `Drena até ${pFmt} ${unit} da carteira rival`,
        description: `Paira sobre o rival e, ao cair, drena até ${pFmt} ${unit} direto da carteira dele para a sua!`,
      };
    case 'fog_curse':
      return {
        name: item.name,
        tagline: `Corta -${pFmt}% do próximo check-in`,
        description: `Paira sobre o rival e, ao cair, faz o próximo check-in diário dele render -${pFmt}% dos pontos base.`,
      };
    case 'blood_seal':
      return {
        name: item.name,
        tagline: `Tranca o check-in (pedágio de ${pFmt} ${unit})`,
        description: `Paira sobre o rival e, ao cair, tranca o botão de check-in dele até pagar o pedágio de ${pFmt} ${unit} para você ou usar Purificação.`,
      };
    case 'blood_nullifier': {
      const cd = Math.max(0, Math.round(Number(extra?.bloodNullifierCooldownHours ?? 48) || 0));
      return {
        name: item.name,
        tagline: 'Desfaz Barreira e Espelho ativos do rival',
        description: `Uso instantâneo! Estilhaça todas as defesas ativas do oponente (Barreira de Pétalas e Espelho de Lycoris), ignorando inclusive o reflexo do Espelho, sem ativar cooldown de alvo${cd > 0 ? ` · recarga ${cd}h` : ''}.`,
      };
    }
    case 'crimson_cloak': {
      const horaLower = p === 1 ? 'hora' : 'horas';
      const cd = Math.max(0, Math.round(Number(extra?.crimsonCloakCooldownHours ?? 48) || 0));
      return {
        name: item.name,
        tagline: `Oculta seu saldo e te deixa invisível (${pFmt}h)`,
        description: `Envolve você por ${pFmt} ${horaLower}: oculta seu saldo nos rankings (??? Oculto) e impede que rivais te ataquem. Atacar alguém dissipa o Manto na hora${cd > 0 ? ` · recarga ${cd}h` : ''}.`,
      };
    }
    case 'pix_blessing': {
      const mins = Math.max(1, Math.round(Number(extra?.pixDurationMinutes ?? 30) || 30));
      const cd = Math.max(0, Math.round(Number(extra?.pixCooldownHours ?? 24) || 0));
      return {
        name: `Bênção Carmesim (${pFmt}x PIX)`,
        tagline: `Multiplica seus PIX por ${pFmt}x durante ${mins} min`,
        description: `Bônus individual por ${mins} minutos: todos os PIX enviados por você rendem ${pFmt}x ${unit} (prevalece o maior multiplicador ativo${cd > 0 ? ` · recarga ${cd}h` : ''}).`,
      };
    }
    case 'total_reset': {
      const cd = Math.max(0, Math.round(Number(extra?.totalResetCooldownHours ?? 72) || 0));
      return {
        name: item.name,
        tagline: 'Zera todos os cooldowns de habilidades em recarga',
        description: `Zera imediatamente todos os timers de recarga ativos das suas habilidades (Manto, Anulador, Bobo da Corte, Flor do Eclipse, Bênção PIX e Luar Carmesim), mantendo seus buffs ativos e sem alterar suas ações diárias${cd > 0 ? ` · recarga ${cd}h` : ''}.`,
      };
    }
    case 'crimson_moonlight': {
      const cd = Math.max(0, Math.round(Number(extra?.crimsonMoonlightCooldownHours ?? 24) || 0));
      return {
        name: item.name,
        tagline: 'Restaura todas as ações diárias do Grimório',
        description: `O Luar Carmesim brilha sobre você novamente! Restaura imediatamente todas as ações diárias gastas hoje (sem consumir movimento) · exclusivo drop/presente${cd > 0 ? ` · recarga ${cd}h` : ''}.`,
      };
    }
    case 'crimson_metamorphosis': {
      const cd = Math.max(0, Math.round(Number(extra?.crimsonMetamorphosisCooldownHours ?? 48) || 0));
      return {
        name: item.name,
        tagline: `Incrimina outro jogador no próximo ataque${cd > 0 ? ` · recarga ${cd}h` : ''}`,
        description: `Escolha um bode expiatório da loja para se passar no seu próximo ataque ofensivo (Maldições, Mãos Leves ou Anulador). Não consome ação ao armar! Se a vítima revidar com Espelho de Lycoris, a farsa é desmascarada e o golpe atinge você${cd > 0 ? ` · recarga ${cd}h` : ''}.`,
      };
    }
    case 'merchant_seal':
      return {
        name: `Selo do Mercador (-${pFmt}% OFF)`,
        tagline: `Cupom de -${pFmt}% na Loja inteira e no Grimório`,
        description: `Item exclusivo de drop aleatório no Check-in Diário ou presente do streamer! Ative na mochila (ou aplique no checkout) para ganhar -${pFmt}% OFF em 1 unidade na Loja de Pontos (itens e giros) ou no Grimório.`,
      };
    case 'crimson_jester': {
      const cd = Math.max(0, Math.round(Number(extra?.crimsonJesterCooldownHours ?? 96) || 0));
      const chance = Math.max(0, Math.min(100, Math.round(Number(extra?.crimsonJesterDropChancePercent ?? 5) || 0)));
      return {
        name: item.name,
        tagline: `Coringa: vira qualquer habilidade (Drop raro ${chance}% no Check-in)`,
        description: `Drop raro exclusivo do Check-in Diário ou presente do streamer! Uso único: transforme o Bobo em +1 unidade de qualquer habilidade ativa do Grimório na sua mochila${cd > 0 ? ` · recarga ${cd}h` : ''}.`,
      };
    }
    default:
      return {
        name: item.name,
        tagline: item.tagline,
        description: item.description,
      };
  }
}

export interface GrimoireRelicRule {
  enabled: boolean;
  cost: number;
  power: number;
  droppable: boolean;
}

export interface GrimoireConfig {
  owner_id: string;
  is_enabled: boolean;
  defense_window_hours: number;
  daily_attack_limit: number;
  target_cooldown_hours: number;
  checkin_drop_enabled: boolean;
  checkin_drop_mode: 'streak_bonus' | 'every_n_days';
  checkin_drop_every_days: number;
  checkin_drop_points_enabled: boolean;
  checkin_drop_points_chance_percent: number;
  checkin_drop_points_min: number;
  checkin_drop_points_max: number;
  pix_blessing_duration_minutes: number;
  pix_blessing_cooldown_hours: number;
  blood_nullifier_cooldown_hours: number;
  crimson_cloak_cooldown_hours: number;
  crimson_jester_cooldown_hours: number;
  crimson_jester_drop_chance_percent: number;
  total_reset_cooldown_hours: number;
  crimson_moonlight_cooldown_hours: number;
  crimson_metamorphosis_cooldown_hours: number;
  random_events_enabled: boolean;
  random_events_chance_percent: number;
  random_events_daily_limit: number;
  random_events_cooldown_hours: number;
  random_events_points_multiplier: number;
  random_events_disabled_keys: string[];
  random_events_overrides: Record<string, Record<string, number>>;
  relics_settings: Record<GrimoireRelicKey, GrimoireRelicRule>;
  updated_at?: string;
}

export interface GrimoireCurseRecord {
  id: string;
  owner_id: string;
  relic_key: GrimoireRelicKey;
  attacker_supporter_id: string;
  attacker_nick: string;
  target_supporter_id: string;
  target_nick: string;
  power_value: number;
  status: 'pending' | 'applied' | 'purified' | 'reflected' | 'blocked';
  is_reflected: boolean;
  is_anonymous?: boolean;
  disguised_as_supporter_id?: string | null;
  disguised_as_nick?: string | null;
  expires_at: string;
  resolved_at?: string | null;
  outcome_summary?: string | null;
  created_at: string;
}

export interface ActiveCurseBoardItem {
  id: string;
  relic_key: GrimoireRelicKey;
  attacker_nick: string;
  target_supporter_id: string;
  target_nick: string;
  power_value: number;
  is_anonymous: boolean;
  expires_at: string;
  created_at: string;
}

export interface SupporterDiscountTicket {
  id: string;
  discount_percent: number;
  source: 'checkin_drop' | 'admin_gift' | 'shop_refund' | string;
  created_at: string;
}

export interface GrimoireEventRecord {
  id: string;
  owner_id: string;
  event_type:
    | 'cast'
    | 'reflected'
    | 'purified'
    | 'blocked'
    | 'applied'
    | 'buff'
    | 'freeze_saved'
    | 'drop'
    | 'seal_broken'
    | 'encounter'
    | 'test'
    | 'lens_recon';
  relic_key: string;
  actor_nick: string;
  target_nick?: string | null;
  headline: string;
  detail: string;
  accent_color: string;
  created_at: string;
}

export interface SupporterGrimoireStateRecord {
  barrier_until: string | null;
  mirror_armed: boolean;
  mirror_until?: string | null;
  cloak_until?: string | null;
  last_cloak_at?: string | null;
  last_nullifier_at?: string | null;
  last_jester_at?: string | null;
  last_total_reset_at?: string | null;
  last_moonlight_at?: string | null;
  last_metamorphosis_at?: string | null;
  disguised_as_supporter_id?: string | null;
  disguised_as_nick?: string | null;
  elixir_2x_active: boolean;
  fog_active: boolean;
  blood_seal_active: boolean;
  blood_seal_curse_id: string | null;
  blood_seal_toll: number;
  blood_seal_attacker_nick: string | null;
  last_eclipse_at: string | null;
  pix_boost_until?: string | null;
  pix_boost_multiplier?: number;
  last_pix_blessing_at?: string | null;
  shadow_veil_armed?: boolean;
  active_discount_percent?: number;
}

export function isValidRelicKey(raw: string): raw is GrimoireRelicKey {
  return Object.prototype.hasOwnProperty.call(GRIMOIRE_RELIC_MAP, raw);
}

export function buildDefaultRelicsSettings(): Record<GrimoireRelicKey, GrimoireRelicRule> {
  const out = {} as Record<GrimoireRelicKey, GrimoireRelicRule>;
  for (const item of GRIMOIRE_RELIC_CATALOG) {
    out[item.key] = {
      enabled: true,
      cost: item.defaultCost,
      power: item.defaultPower,
      droppable: true,
    };
  }
  return out;
}

export function sanitizeRelicsSettings(
  raw: unknown
): Record<GrimoireRelicKey, GrimoireRelicRule> {
  const defaults = buildDefaultRelicsSettings();
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  for (const item of GRIMOIRE_RELIC_CATALOG) {
    const entry = obj[item.key];
    if (entry && typeof entry === 'object') {
      const e = entry as Record<string, unknown>;
      const rawCost = Number(e.cost);
      const rawPower = Number(e.power);
      const sanitizedPower = Number.isFinite(rawPower)
        ? item.allowDecimalPower
          ? Math.min(item.powerMax, Math.max(item.powerMin, Math.round(rawPower * 100) / 100))
          : Math.min(item.powerMax, Math.max(item.powerMin, Math.round(rawPower)))
        : item.defaultPower;

      // Retrocompatibilidade: contas antigas tinham lycoris_mirror power=1 (fixo antes da atualização 24h)
      const finalPower =
        item.key === 'lycoris_mirror' && sanitizedPower === 1 && !('mirror_hours_migrated' in e)
          ? 24
          : sanitizedPower;

      defaults[item.key] = {
        enabled: e.enabled !== false,
        cost:
          item.purchaseable === false
            ? 0
            : Number.isFinite(rawCost) && rawCost >= 0
            ? Math.min(10000000, Math.round(rawCost))
            : item.defaultCost,
        power: finalPower,
        droppable: e.droppable !== false,
      };
    }
  }
  return defaults;
}

export function normalizeGrimoireConfig(
  ownerId: string,
  row?: Partial<GrimoireConfig> | null
): GrimoireConfig {
  return {
    owner_id: ownerId,
    is_enabled: Boolean(row?.is_enabled ?? false),
    defense_window_hours: Math.min(
      720,
      Math.max(1, Math.round(Number(row?.defense_window_hours ?? 12)))
    ),
    daily_attack_limit: Math.min(
      9999,
      Math.max(1, Math.round(Number(row?.daily_attack_limit ?? 3)))
    ),
    target_cooldown_hours: Math.min(
      720,
      Math.max(0, Math.round(Number(row?.target_cooldown_hours ?? 6)))
    ),
    checkin_drop_enabled: row?.checkin_drop_enabled !== false,
    checkin_drop_mode:
      row?.checkin_drop_mode === 'every_n_days' ? 'every_n_days' : 'streak_bonus',
    checkin_drop_every_days: Math.min(
      365,
      Math.max(1, Math.round(Number(row?.checkin_drop_every_days ?? 3)))
    ),
    checkin_drop_points_enabled: row?.checkin_drop_points_enabled !== false,
    checkin_drop_points_chance_percent: Math.min(
      100,
      Math.max(0, Math.round(Number(row?.checkin_drop_points_chance_percent ?? 25)))
    ),
    checkin_drop_points_min: Math.min(
      10000000,
      Math.max(1, Math.round(Number(row?.checkin_drop_points_min ?? 50)))
    ),
    checkin_drop_points_max: Math.min(
      10000000,
      Math.max(
        Math.min(10000000, Math.max(1, Math.round(Number(row?.checkin_drop_points_min ?? 50)))),
        Math.round(Number(row?.checkin_drop_points_max ?? 1000))
      )
    ),
    pix_blessing_duration_minutes: Math.min(
      1440,
      Math.max(1, Math.round(Number(row?.pix_blessing_duration_minutes ?? 30)))
    ),
    pix_blessing_cooldown_hours: Math.min(
      720,
      Math.max(0, Math.round(Number(row?.pix_blessing_cooldown_hours ?? 24)))
    ),
    blood_nullifier_cooldown_hours: Math.min(
      720,
      Math.max(0, Math.round(Number(row?.blood_nullifier_cooldown_hours ?? 48)))
    ),
    crimson_cloak_cooldown_hours: Math.min(
      720,
      Math.max(0, Math.round(Number(row?.crimson_cloak_cooldown_hours ?? 48)))
    ),
    crimson_jester_cooldown_hours: Math.min(
      720,
      Math.max(0, Math.round(Number(row?.crimson_jester_cooldown_hours ?? 96)))
    ),
    crimson_jester_drop_chance_percent: Math.min(
      100,
      Math.max(0, Math.round(Number(row?.crimson_jester_drop_chance_percent ?? 5)))
    ),
    total_reset_cooldown_hours: Math.min(
      720,
      Math.max(0, Math.round(Number(row?.total_reset_cooldown_hours ?? 72)))
    ),
    crimson_moonlight_cooldown_hours: Math.min(
      720,
      Math.max(0, Math.round(Number(row?.crimson_moonlight_cooldown_hours ?? 24)))
    ),
    crimson_metamorphosis_cooldown_hours: Math.min(
      720,
      Math.max(0, Math.round(Number(row?.crimson_metamorphosis_cooldown_hours ?? 48)))
    ),
    random_events_enabled: row?.random_events_enabled !== false,
    random_events_chance_percent: Math.min(
      100,
      Math.max(0, Math.round(Number(row?.random_events_chance_percent ?? 25)))
    ),
    random_events_daily_limit: Math.min(
      50,
      Math.max(1, Math.round(Number(row?.random_events_daily_limit ?? 2)))
    ),
    random_events_cooldown_hours: Math.min(
      168,
      Math.max(0, Math.round(Number(row?.random_events_cooldown_hours ?? 4)))
    ),
    random_events_points_multiplier: Math.min(
      100,
      Math.max(0.1, Number(Number(row?.random_events_points_multiplier ?? 1).toFixed(2)) || 1)
    ),
    random_events_disabled_keys: Array.isArray(row?.random_events_disabled_keys)
      ? row.random_events_disabled_keys
          .map((k) => String(k || '').trim())
          .filter(Boolean)
          .slice(0, 100)
      : [],
    random_events_overrides: (() => {
      const raw = row?.random_events_overrides;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
      const out: Record<string, Record<string, number>> = {};
      for (const [evKey, outcomes] of Object.entries(raw as Record<string, unknown>)) {
        if (!evKey || !outcomes || typeof outcomes !== 'object' || Array.isArray(outcomes)) continue;
        const cleanOutcomes: Record<string, number> = {};
        for (const [oKey, val] of Object.entries(outcomes as Record<string, unknown>)) {
          const n = Math.round(Number(val));
          if (oKey && Number.isFinite(n)) {
            cleanOutcomes[oKey] = Math.max(-1000000, Math.min(1000000, n));
          }
        }
        if (Object.keys(cleanOutcomes).length > 0) {
          out[evKey] = cleanOutcomes;
        }
      }
      return out;
    })(),
    relics_settings: sanitizeRelicsSettings(row?.relics_settings),
    updated_at: row?.updated_at,
  };
}

const GRIMOIRE_CONFIG_CACHE_TTL_MS = 15_000;
const grimoireConfigCache = new Map<string, { data: GrimoireConfig; expiresAt: number }>();

export function invalidateGrimoireConfigCache(ownerId?: string): void {
  if (ownerId) {
    grimoireConfigCache.delete(ownerId.trim());
  } else {
    grimoireConfigCache.clear();
  }
}

export async function getOrCreateGrimoireConfig(ownerId: string): Promise<GrimoireConfig> {
  const cleanOwner = (ownerId || 'master').trim();
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return normalizeGrimoireConfig(cleanOwner, null);
  }

  const now = Date.now();
  const cached = grimoireConfigCache.get(cleanOwner);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const { data } = await supabaseAdmin
    .from('grimoire_configs')
    .select('*')
    .eq('owner_id', cleanOwner)
    .maybeSingle();

  if (data) {
    const normalized = normalizeGrimoireConfig(cleanOwner, data as Partial<GrimoireConfig>);
    if (grimoireConfigCache.size > 200) grimoireConfigCache.clear();
    grimoireConfigCache.set(cleanOwner, {
      data: normalized,
      expiresAt: Date.now() + GRIMOIRE_CONFIG_CACHE_TTL_MS,
    });
    return normalized;
  }

  const defaults = normalizeGrimoireConfig(cleanOwner, null);
  await supabaseAdmin
    .from('grimoire_configs')
    .upsert(
      {
        owner_id: cleanOwner,
        is_enabled: defaults.is_enabled,
        defense_window_hours: defaults.defense_window_hours,
        daily_attack_limit: defaults.daily_attack_limit,
        target_cooldown_hours: defaults.target_cooldown_hours,
        checkin_drop_enabled: defaults.checkin_drop_enabled,
        checkin_drop_mode: defaults.checkin_drop_mode,
        checkin_drop_every_days: defaults.checkin_drop_every_days,
        checkin_drop_points_enabled: defaults.checkin_drop_points_enabled,
        checkin_drop_points_chance_percent: defaults.checkin_drop_points_chance_percent,
        checkin_drop_points_min: defaults.checkin_drop_points_min,
        checkin_drop_points_max: defaults.checkin_drop_points_max,
        pix_blessing_duration_minutes: defaults.pix_blessing_duration_minutes,
        pix_blessing_cooldown_hours: defaults.pix_blessing_cooldown_hours,
        blood_nullifier_cooldown_hours: defaults.blood_nullifier_cooldown_hours,
        crimson_cloak_cooldown_hours: defaults.crimson_cloak_cooldown_hours,
        crimson_jester_cooldown_hours: defaults.crimson_jester_cooldown_hours,
        crimson_jester_drop_chance_percent: defaults.crimson_jester_drop_chance_percent,
        total_reset_cooldown_hours: defaults.total_reset_cooldown_hours,
        crimson_moonlight_cooldown_hours: defaults.crimson_moonlight_cooldown_hours,
        random_events_enabled: defaults.random_events_enabled,
        random_events_chance_percent: defaults.random_events_chance_percent,
        random_events_daily_limit: defaults.random_events_daily_limit,
        random_events_cooldown_hours: defaults.random_events_cooldown_hours,
        random_events_points_multiplier: defaults.random_events_points_multiplier,
        random_events_disabled_keys: defaults.random_events_disabled_keys,
        random_events_overrides: defaults.random_events_overrides,
        relics_settings: defaults.relics_settings,
      },
      { onConflict: 'owner_id' }
    )
    .select('*')
    .maybeSingle();

  grimoireConfigCache.set(cleanOwner, {
    data: defaults,
    expiresAt: Date.now() + GRIMOIRE_CONFIG_CACHE_TTL_MS,
  });
  return defaults;
}

const lastCurseResolveByOwner = new Map<string, number>();
const inFlightCurseResolveByOwner = new Map<string, Promise<number>>();
const CURSE_RESOLVE_THROTTLE_MS = 3000;

export async function resolveExpiredCursesForOwner(ownerId: string): Promise<number> {
  if (!isSupabaseConfigured || !supabaseAdmin) return 0;
  const cleanOwner = (ownerId || 'master').trim();
  const now = Date.now();
  const last = lastCurseResolveByOwner.get(cleanOwner) || 0;
  if (now - last < CURSE_RESOLVE_THROTTLE_MS) {
    return inFlightCurseResolveByOwner.get(cleanOwner) ?? 0;
  }

  const existing = inFlightCurseResolveByOwner.get(cleanOwner);
  if (existing) return existing;

  lastCurseResolveByOwner.set(cleanOwner, now);
  const promise = (async () => {
    try {
      const { data } = await supabaseAdmin.rpc('resolve_expired_grimoire_curses', {
        p_owner_id: cleanOwner,
      });
      return Number(data || 0);
    } catch {
      return 0;
    } finally {
      inFlightCurseResolveByOwner.delete(cleanOwner);
    }
  })();

  inFlightCurseResolveByOwner.set(cleanOwner, promise);
  return promise;
}

/**
 * Formata um cronômetro regressivo unificado até expiresAtIso:
 * - >= 24h: "1d 23h 12m 05s"
 * - >= 1h:  "18h 49m 07s"
 * - < 1h:   "29m 14s"
 */
export function formatGrimoireCountdown(expiresAtIso: string, nowMs: number): string {
  const targetMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(targetMs)) return '00m 00s';
  const diff = Math.max(0, targetMs - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) {
    return `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }
  return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

const EMOJI_STRIP_REGEX = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu;

/** Remove emojis Unicode legados de strings exibidas na interface, normalizando espaços */
export function stripEmojis(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .replace(EMOJI_STRIP_REGEX, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^\s+/, '')
    .trim();
}
