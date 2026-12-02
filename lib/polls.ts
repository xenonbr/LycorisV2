import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { CommunityPoll, PollVoteRecord } from '@/lib/types';

const PRIVATE_BUCKET = 'lycoris-private';
const POLLS_PATH = 'settings/polls.json';

export interface PollsStore {
  polls: CommunityPoll[];
  votes: PollVoteRecord[];
  ipNames: Record<string, string>;
}

let localPollsStore: PollsStore = {
  polls: [],
  votes: [],
  ipNames: {},
};

export async function getPollsStore(): Promise<PollsStore> {
  if (isSupabaseConfigured && supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin.storage
        .from(PRIVATE_BUCKET)
        .download(POLLS_PATH);
      if (!error && data) {
        const parsed = JSON.parse(await data.text());
        if (parsed && typeof parsed === 'object') {
          localPollsStore = {
            polls: Array.isArray(parsed.polls) ? parsed.polls : [],
            votes: Array.isArray(parsed.votes) ? parsed.votes : [],
            ipNames:
              parsed.ipNames && typeof parsed.ipNames === 'object' ? parsed.ipNames : {},
          };
          return localPollsStore;
        }
      }
    } catch {
      // ignora se o arquivo ainda não existir
    }
  }
  return localPollsStore;
}

export async function savePollsStore(store: PollsStore): Promise<void> {
  localPollsStore = store;
  if (isSupabaseConfigured && supabaseAdmin) {
    try {
      const buffer = Buffer.from(JSON.stringify(store, null, 2), 'utf-8');
      await supabaseAdmin.storage
        .from(PRIVATE_BUCKET)
        .upload(POLLS_PATH, buffer, {
          contentType: 'application/json',
          cacheControl: '0',
          upsert: true,
        });
    } catch {
      // ignora erro de bucket
    }
  }
}

export function isPollEffectivelyActive(poll: CommunityPoll, nowMs = Date.now()): boolean {
  if (poll.status === 'draft') return false;
  if (!poll.active) return false;
  if (poll.closes_at) {
    const closeMs = Date.parse(poll.closes_at);
    if (!Number.isNaN(closeMs) && nowMs >= closeMs) {
      return false;
    }
  }
  return true;
}

export async function broadcastPollUpdate(pollId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabaseAdmin || !pollId) return;
  try {
    const channel = supabaseAdmin.channel(`poll-overlay-${pollId}`);
    await channel.send({
      type: 'broadcast',
      event: 'poll-updated',
      payload: { pollId, ts: Date.now() },
    });
    await supabaseAdmin.removeChannel(channel);
  } catch {
    // Fallback de polling de 5s garante a atualização mesmo sem Realtime
  }
}
