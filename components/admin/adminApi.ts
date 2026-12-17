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
  | 'points'
  | 'overlays'
  | 'chat_commands'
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
  { key: 'points', title: 'Sistema de Pontos', desc: 'Converter PIX recebidos em pontos/moeda própria, ranking e carteiras para Loja de Pontos.', category: 'Funcionalidades' },
  { key: 'overlays', title: 'Galeria de Overlays', desc: 'Metas PIX, Timer Pixathon, Alertas + TTS, Widgets de Apoiadores e temas OBS.', category: 'Funcionalidades' },
  { key: 'chat_commands', title: 'Comandos de Chat', desc: 'Configurar comandos do chat da live (!pontos, !rank), cooldown, tempo na tela e testar no OBS.', category: 'Funcionalidades' },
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

// Neutraliza fórmulas em planilhas (Excel/LibreOffice/Google Sheets) contra CSV Formula Injection
export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[\t\r\n ]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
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

// Comprime arquivos de áudio pesados (especialmente .wav) no navegador via OfflineAudioContext:
// converte para Mono 22.05kHz 16-bit (reduz 4x–8x em <200ms) e retorna o menor entre original e comprimido.
export async function compressAudioFile(file: File, maxDurationSec = 20): Promise<File> {
  if (typeof window === 'undefined') return file;
  const isWav = file.type === 'audio/wav' || file.type === 'audio/x-wav' || /\.wav$/i.test(file.name);
  // MP3/OGG pequenos já estão bem comprimidos
  if (!isWav && file.size <= 350 * 1024) return file;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return file;

    const arrayBuf = await file.arrayBuffer();
    const decodeCtx = new AudioCtx();
    const decoded = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
    await decodeCtx.close().catch(() => {});

    const targetRate = 22050;
    const duration = Math.min(decoded.duration, maxDurationSec);
    const frameCount = Math.max(1, Math.floor(duration * targetRate));
    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();

    // Codifica PCM 16-bit Mono WAV
    const channelData = rendered.getChannelData(0);
    const dataBytes = channelData.length * 2;
    const wavBuf = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(wavBuf);

    const writeStr = (offset: number, s: string) => {
      for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataBytes, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, targetRate, true);
    view.setUint32(28, targetRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataBytes, true);

    let pos = 44;
    for (let i = 0; i < channelData.length; i++) {
      const sample = Math.max(-1, Math.min(1, channelData[i]));
      view.setInt16(pos, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      pos += 2;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'alert-sound';
    const compressed = new File([wavBuf], `${baseName}.wav`, { type: 'audio/wav' });
    // Só substitui se realmente ficou menor que o original
    return compressed.size < file.size ? compressed : file;
  } catch {
    return file;
  }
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
