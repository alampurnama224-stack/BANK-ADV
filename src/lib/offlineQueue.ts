import {
  OfflineQueuedTransaction,
  OfflineQueueReason,
  TransactionInput,
  TransactionRecord,
} from '../types/bank';

const OFFLINE_QUEUE_KEY = 'banksheet_offline_queue_v1';
const MANUAL_OFFLINE_MODE_KEY = 'banksheet_manual_offline_mode';
const CACHED_SHEET_TRANSACTIONS_KEY = 'banksheet_cached_transactions_v1';

export function loadOfflineQueue(): OfflineQueuedTransaction[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineQueuedTransaction =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        Boolean(item.input) &&
        typeof item.input.nominal === 'number'
    );
  } catch {
    return [];
  }
}

export function saveOfflineQueue(items: OfflineQueuedTransaction[]): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadManualOfflineMode(): boolean {
  try {
    return localStorage.getItem(MANUAL_OFFLINE_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveManualOfflineMode(enabled: boolean): void {
  try {
    localStorage.setItem(MANUAL_OFFLINE_MODE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function loadCachedSheetTransactions(): TransactionRecord[] {
  try {
    const raw = localStorage.getItem(CACHED_SHEET_TRANSACTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TransactionRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.rowNumber === 'number' &&
        typeof item.nominal === 'number' &&
        !item.isPendingSync
    );
  } catch {
    return [];
  }
}

export function saveCachedSheetTransactions(records: TransactionRecord[]): void {
  try {
    const clean = records.filter((r) => !r.isPendingSync);
    localStorage.setItem(CACHED_SHEET_TRANSACTIONS_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

export function createOfflineQueueItems(
  inputs: TransactionInput[],
  reason: OfflineQueueReason,
  sourceLabel?: string
): OfflineQueuedTransaction[] {
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  return inputs.map((input, idx) => ({
    id: `offline-${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt,
    input: { ...input },
    sourceLabel,
    reason,
  }));
}

export function offlineQueueToRecords(
  queue: OfflineQueuedTransaction[]
): TransactionRecord[] {
  return queue.map((item, idx) => ({
    rowNumber: -(idx + 1),
    tanggal: item.input.tanggal,
    nama: item.input.nama,
    namaBank: item.input.namaBank,
    kodeHp: item.input.kodeHp,
    jenis: item.input.jenis,
    nominal: item.input.nominal,
    keterangan: item.input.keterangan,
    isPendingSync: true,
    queueId: item.id,
  }));
}

export function formatOfflineReasonLabel(reason: OfflineQueueReason): string {
  switch (reason) {
    case 'session_expired':
      return 'Sesi Google berakhir';
    case 'network_error':
      return 'Koneksi terputus';
    case 'offline_mode':
      return 'Mode Offline aktif';
    case 'signed_out':
    default:
      return 'Menunggu Sign In';
  }
}
