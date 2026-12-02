import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';

const BUCKET_NAME = 'lycoris-media';
const EVENTS_EXTRAS_PATH = 'settings/events-extras.json';

export interface EventExtraMeta {
  is_external?: boolean;
  external_platform?: string;
  duration_minutes?: number;
  registrations_paused?: boolean;
  registration_closes_at?: string | null;
  status?: 'draft' | 'published';
  created_by_id?: string;
  created_by_label?: string;
}

let localExtras: Record<string, EventExtraMeta> = {};

export async function getEventsExtras(): Promise<Record<string, EventExtraMeta>> {
  if (isSupabaseConfigured && supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .download(EVENTS_EXTRAS_PATH);
      if (!error && data) {
        const parsed = JSON.parse(await data.text());
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          localExtras = parsed;
          return parsed;
        }
      }
    } catch {
      // Arquivo ainda não existe
    }
  }
  return localExtras;
}

export async function saveEventsExtras(map: Record<string, EventExtraMeta>): Promise<void> {
  localExtras = map;
  if (isSupabaseConfigured && supabaseAdmin) {
    const buffer = Buffer.from(JSON.stringify(map, null, 2), 'utf-8');
    await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(EVENTS_EXTRAS_PATH, buffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true,
      });
  }
}
