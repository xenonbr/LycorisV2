import { AdminModuleKey, Supporter, SupporterCrystalStyle } from '@/lib/types';

export const TOKEN_KEY = 'lycoris_admin_token';
export const MASTER_TOKEN_KEY = 'lycoris_master_admin_token';

export type AdminTabKey =
  | 'dashboard'
  | 'events'
  | 'registrations'
  | 'polls'
  | 'giveaways'
  | 'wheels'
  | 'pix_messages'
  | 'overlays'
  | 'supporters'
  | 'gallery'
  | 'comments'
  | 'stats'
  | 'homepage'
  | 'sawvr'
  | 'submissions'
  | 'users'
  | 'access'
  | 'settings';

export type AdminCategoryName = 'Funcionalidades' | 'Galeria' | 'Lojas' | 'ADM';

export const ACCESS_MODULE_DEFS: {
  key: AdminModuleKey;
  title: string;
  desc: string;
  category: AdminCategoryName;
}[] = [
  // Divisão 1: Funcionalidades
  { key: 'events', title: 'Eventos', desc: 'Criar, editar e remover eventos do calendário.', category: 'Funcionalidades' },
  { key: 'registrations', title: 'Inscrições', desc: 'Ver inscritos por evento e baixar CSV.', category: 'Funcionalidades' },
  { key: 'polls', title: 'Enquete / Votação', desc: 'Criar, ativar/ocultar enquetes na página inicial e ver votos por IP.', category: 'Funcionalidades' },
  { key: 'giveaways', title: 'Sorteios', desc: 'Criar sorteios, gerenciar participantes e girar a roleta ao vivo no OBS.', category: 'Funcionalidades' },
  { key: 'wheels', title: 'Wheel of Fortune', desc: 'Roleta personalizada com probabilidades, fundos por fatia e integração LivePix.', category: 'Funcionalidades' },
  { key: 'pix_messages', title: 'Mensagens PIX', desc: 'Visualizar nickname, valor e mensagens recentes enviadas via LivePix.', category: 'Funcionalidades' },
  { key: 'overlays', title: 'Galeria de Overlays', desc: 'Metas PIX, Timer Pixathon, Alertas + TTS, Widgets de Apoiadores e temas OBS.', category: 'Funcionalidades' },
  // Divisão 2: Galeria
  { key: 'gallery', title: 'Galeria de Fotos', desc: 'Publicar fotos, reordenar e ocultar imagens.', category: 'Galeria' },
  { key: 'submissions', title: 'Aprovar Fotos', desc: 'Aprovar ou recusar fotos enviadas pela comunidade.', category: 'Galeria' },
  { key: 'comments', title: 'Moderação', desc: 'Excluir comentários e gerenciar palavras bloqueadas.', category: 'Galeria' },
  // Divisão 4: ADM (As Lojas são geradas dinamicamente, uma caixinha individual por loja!)
  { key: 'homepage', title: 'Página Inicial', desc: 'Editar os blocos do Manifesto da Comunidade e do banner principal.', category: 'ADM' },
  { key: 'stats', title: 'Destaques do Topo', desc: 'Editar as 4 caixas de estatísticas do banner inicial.', category: 'ADM' },
  { key: 'supporters', title: 'Apoiadores', desc: 'Gerenciar apoiadores, fundos e destaques Cristal Glass.', category: 'ADM' },
  { key: 'users', title: 'Usuários & IPs', desc: 'Ver nicks por IP, editar nomes e desvincular/banir IPs.', category: 'ADM' },
];

export function isStoreEnabledInModules(
  mods: Record<string, boolean> | undefined,
  storeId: string
): boolean {
  if (!mods) return false;
  const storeKey = `store:${storeId}`;
  if (mods[storeKey] !== undefined) return Boolean(mods[storeKey]);
  return storeId === 'sawvr' && Boolean(mods.sawvr);
}

// fetch autenticado com o token de administrador (+ token do adm principal quando desbloqueado)
export function api(url: string, init: RequestInit = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY) || '';
  const masterToken = sessionStorage.getItem(MASTER_TOKEN_KEY) || '';
  const headers: Record<string, string> = {
    ...((init.headers as Record<string, string>) || {}),
    Authorization: `Bearer ${token}`,
  };
  if (masterToken) {
    headers['x-master-token'] = masterToken;
  }
  return fetch(url, {
    ...init,
    headers,
  });
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Comprime imagem no navegador para WebP (max 1920px, qualidade 82%) antes de subir
export async function compressImageFile(file: File, maxDim = 1920, quality = 0.82): Promise<File> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Canvas não suportado'));
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) return reject(new Error('Falha ao comprimir imagem'));
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
          resolve(new File([blob], `${baseName}.webp`, { type: 'image/webp' }));
        },
        'image/webp',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Arquivo de imagem inválido'));
    };
    img.src = objectUrl;
  });
}

export function getSupporterCrystalStyle(s: Supporter): SupporterCrystalStyle {
  if (s.crystal_style && s.crystal_style !== 'none') return s.crystal_style;
  if (s.is_owner) return 'crimson';
  if (s.is_gold_crystal) return 'gold';
  const order = s.sort_order ?? 0;
  if (order === -2 || order <= -6) return 'crimson';
  if (order === -1) return 'gold';
  if (order === -3) return 'purple';
  if (order === -4) return 'blue';
  if (order === -5) return 'pink';
  return 'none';
}

export const SUPPORTER_COLOR_OPTIONS: {
  key: SupporterCrystalStyle;
  label: string;
  dotClass: string;
  activeClass: string;
  badgeLabel: string;
  badgeClass: string;
}[] = [
  {
    key: 'none',
    label: 'Padrão',
    dotClass: 'bg-zinc-600 border-zinc-400/50',
    activeClass: 'bg-zinc-800 border-zinc-500 text-white',
    badgeLabel: '',
    badgeClass: '',
  },
  {
    key: 'crimson',
    label: 'Vermelho',
    dotClass: 'bg-lycoris-500 shadow-[0_0_8px_rgba(244,63,94,0.85)]',
    activeClass: 'bg-lycoris-950/90 border-lycoris-500 text-lycoris-200 shadow-lycoris-glow',
    badgeLabel: 'Cristal Vermelho',
    badgeClass: 'bg-lycoris-600/20 border-lycoris-500/45 text-lycoris-300',
  },
  {
    key: 'gold',
    label: 'Dourado',
    dotClass: 'bg-gothic-gold shadow-[0_0_8px_rgba(218,175,55,0.85)]',
    activeClass: 'bg-amber-950/90 border-gothic-gold text-gothic-gold shadow-gold-glow',
    badgeLabel: 'Cristal Dourado',
    badgeClass: 'bg-gothic-gold/15 border-gothic-gold/50 text-gothic-gold',
  },
  {
    key: 'purple',
    label: 'Roxo',
    dotClass: 'bg-purple-500 shadow-[0_0_8px_rgba(168,85,247,0.85)]',
    activeClass:
      'bg-purple-950/90 border-purple-400 text-purple-200 shadow-[0_0_16px_-3px_rgba(168,85,247,0.5)]',
    badgeLabel: 'Cristal Roxo',
    badgeClass: 'bg-purple-600/20 border-purple-400/45 text-purple-300',
  },
  {
    key: 'blue',
    label: 'Azul',
    dotClass: 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]',
    activeClass:
      'bg-sky-950/90 border-sky-400 text-sky-200 shadow-[0_0_16px_-3px_rgba(56,189,248,0.5)]',
    badgeLabel: 'Cristal Azul',
    badgeClass: 'bg-sky-600/20 border-sky-400/45 text-sky-300',
  },
  {
    key: 'pink',
    label: 'Rosa',
    dotClass: 'bg-pink-400 shadow-[0_0_8px_rgba(244,114,182,0.85)]',
    activeClass:
      'bg-pink-950/90 border-pink-400 text-pink-200 shadow-[0_0_16px_-3px_rgba(244,114,182,0.5)]',
    badgeLabel: 'Cristal Rosa',
    badgeClass: 'bg-pink-600/20 border-pink-400/45 text-pink-300',
  },
  {
    key: 'custom',
    label: 'Personalizado',
    dotClass: 'bg-gradient-to-tr from-rose-500 via-amber-400 to-cyan-400',
    activeClass: 'bg-zinc-900 border-white/70 text-white shadow-md',
    badgeLabel: 'Cristal Personalizado',
    badgeClass: 'bg-zinc-900/90 border-zinc-600 text-zinc-100',
  },
];
