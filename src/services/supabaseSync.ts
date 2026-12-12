import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getDb, type TripXpenseSchema } from '../db/indexedDb';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined;

let client: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!client) {
    client = createClient(supabaseUrl!, supabaseAnonKey!);
  }
  return client;
}

type SyncableStore =
  | 'trips'
  | 'trip_members'
  | 'accounts'
  | 'contributions'
  | 'account_transactions'
  | 'expenses'
  | 'expense_splits'
  | 'settlements';

const SYNCABLE_STORES = new Set<SyncableStore>([
  'trips',
  'trip_members',
  'accounts',
  'contributions',
  'account_transactions',
  'expenses',
  'expense_splits',
  'settlements',
]);

export interface SupabaseSyncResult {
  status: 'saved_locally' | 'sync_pending' | 'synced' | 'sync_failed';
  pushedCount: number;
  pulledCount: number;
  failedCount: number;
  pendingCount: number;
  message: string;
}

export async function syncWithSupabase(isOnline: boolean): Promise<SupabaseSyncResult> {
  const idb = await getDb();
  const queue = await idb.getAll('sync_queue');
  const pending = queue.filter((q) => q.status === 'pending' || q.status === 'failed');

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      status: 'saved_locally',
      pushedCount: 0,
      pulledCount: 0,
      failedCount: 0,
      pendingCount: pending.length,
      message: 'Saved locally in IndexedDB. Add Supabase keys to enable live sync.',
    };
  }

  if (!isOnline) {
    return {
      status: 'sync_pending',
      pushedCount: 0,
      pulledCount: 0,
      failedCount: 0,
      pendingCount: pending.length,
      message: `Offline. ${pending.length} changes queued in IndexedDB.`,
    };
  }

  let pushed = 0;
  let failed = 0;

  // 1. Push pending local mutations to Supabase
  for (const item of pending) {
    if (item.retryCount >= 5) {
      failed++;
      continue;
    }

    await idb.put('sync_queue', { ...item, status: 'syncing', updatedAt: Date.now() });
    try {
      const payload = item.payload as Record<string, unknown>;
      const updatedAt =
        typeof payload.updatedAt === 'number' ? payload.updatedAt : Date.now();
      const isDeleted = Boolean(payload.isDeleted);

      const { error } = await supabase.from('trip_records').upsert(
        {
          id: item.id,
          trip_id: item.tripId ?? null,
          entity_type: item.entityType,
          entity_id: item.entityId,
          payload,
          is_deleted: isDeleted,
          updated_at: updatedAt,
        },
        { onConflict: 'id' }
      );

      if (error) throw error;

      await idb.put('sync_queue', {
        ...item,
        status: 'synced',
        lastError: undefined,
        updatedAt: Date.now(),
      });
      pushed++;
    } catch (err) {
      failed++;
      await idb.put('sync_queue', {
        ...item,
        status: 'failed',
        retryCount: item.retryCount + 1,
        lastError: err instanceof Error ? err.message : String(err),
        updatedAt: Date.now(),
      });
    }
  }

  // 2. Pull latest shared records from Supabase into IndexedDB (Last-Write-Wins)
  let pulled = 0;
  try {
    const { data, error } = await supabase
      .from('trip_records')
      .select('entity_type, entity_id, payload, updated_at');
    if (error) throw error;

    if (data) {
      for (const row of data) {
        const store = row.entity_type as SyncableStore;
        if (!SYNCABLE_STORES.has(store)) continue;

        const remotePayload = row.payload as TripXpenseSchema[SyncableStore]['value'];
        const existing = await idb.get(store, row.entity_id);
        const remoteUpdatedAt =
          typeof (remotePayload as { updatedAt?: number }).updatedAt === 'number'
            ? (remotePayload as { updatedAt: number }).updatedAt
            : Number(row.updated_at) || 0;
        const localUpdatedAt = existing
          ? (existing as { updatedAt?: number }).updatedAt ?? 0
          : -1;

        if (!existing || remoteUpdatedAt > localUpdatedAt) {
          await idb.put(store, {
            ...remotePayload,
            syncStatus: 'synced',
          });
          pulled++;
        }
      }
    }
  } catch (err) {
    const remaining = (await idb.getAll('sync_queue')).filter(
      (q) => q.status === 'pending' || q.status === 'failed'
    ).length;
    const msg =
      err instanceof Error
        ? err.message
        : (err as { message?: string })?.message || 'Supabase pull failed.';
    return {
      status: 'sync_failed',
      pushedCount: pushed,
      pulledCount: pulled,
      failedCount: failed + 1,
      pendingCount: remaining,
      message: msg,
    };
  }

  const remaining = (await idb.getAll('sync_queue')).filter(
    (q) => q.status === 'pending' || q.status === 'failed'
  ).length;

  return {
    status: failed > 0 ? 'sync_failed' : 'synced',
    pushedCount: pushed,
    pulledCount: pulled,
    failedCount: failed,
    pendingCount: remaining,
    message:
      failed > 0
        ? `Pushed ${pushed}, pulled ${pulled}, ${failed} failed.`
        : `Synced! Pushed ${pushed}, pulled ${pulled} updates.`,
  };
}
