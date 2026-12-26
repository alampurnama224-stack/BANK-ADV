export interface BankRecord {
  /** 1-based row index in Google Sheets (row 1 is header, data starts at row 2) */
  rowNumber: number;
  nama: string;
  namaBank: string;
  kodeHp: string;
  extraFields?: Record<string, string>;
}

export interface BankInput {
  nama: string;
  namaBank: string;
  kodeHp: string;
}

export type TransactionType = 'MASUK' | 'KELUAR';

export interface TransactionRecord {
  /** 1-based row index in Google Sheets Transaksi tab (negative for local pending queue items) */
  rowNumber: number;
  tanggal: string; // YYYY-MM-DD
  nama: string;
  namaBank: string;
  kodeHp: string;
  jenis: TransactionType;
  nominal: number;
  keterangan: string;
  /** True when queued in Mode Offline waiting to sync into Google Sheets */
  isPendingSync?: boolean;
  /** Unique offline queue ID when isPendingSync is true */
  queueId?: string;
}

export interface TransactionInput {
  tanggal: string;
  nama: string;
  namaBank: string;
  kodeHp: string;
  jenis: TransactionType;
  nominal: number;
  keterangan: string;
}

export type OfflineQueueReason =
  | 'offline_mode'
  | 'signed_out'
  | 'session_expired'
  | 'network_error';

export interface OfflineQueuedTransaction {
  id: string;
  createdAt: string;
  input: TransactionInput;
  sourceLabel?: string;
  reason: OfflineQueueReason;
}

export interface DeletedTransactionRecord {
  id: string;
  /** 1-based row index in Google Sheets "Riwayat Hapus" tab */
  rowNumber: number;
  tanggal: string;
  nama: string;
  namaBank: string;
  kodeHp: string;
  jenis: TransactionType;
  nominal: number;
  keterangan: string;
  /** ISO string when deleted */
  deletedAt: string;
  /** ISO string when it auto-expires (deletedAt + 7 days) */
  expiresAt: string;
}

export const TRASH_RETENTION_DAYS = 7;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export interface SheetTab {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: SheetTab[];
}

export interface ColumnMapping {
  namaIndex: number;
  namaBankIndex: number;
  kodeHpIndex: number;
  headers: string[];
}

export interface TransactionColumnMapping {
  tanggalIndex: number;
  namaIndex: number;
  namaBankIndex: number;
  kodeHpIndex: number;
  jenisIndex: number;
  nominalIndex: number;
  keteranganIndex: number;
  headers: string[];
}

export type NavigationTab =
  | 'dashboard'
  | 'input'
  | 'transactions'
  | 'bankdata'
  | 'settings';

export type CompletenessFilter = 'all' | 'complete' | 'incomplete';
export type TransactionTypeFilter = 'ALL' | TransactionType;

export interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  description: string;
  details: Array<{ label: string; value: string }>;
  confirmLabel: string;
  variant: 'primary' | 'danger';
  onConfirm: () => Promise<void>;
}

export const COMMON_BANKS = [
  'SEABANK',
  'BLUE BCA',
  'BSI',
  'BCA',
  'BRI',
  'BNI',
  'MANDIRI',
  'BANK JAGO',
  'NEO COMMERCE',
  'CIMB NIAGA',
  'PERMATA',
  'ALLO BANK',
] as const;

export const KETERANGAN_MASUK_OPTIONS = ['PENCAIRAN MP'] as const;

export const KETERANGAN_KELUAR_OPTIONS = [
  'BELI BARANG',
  'SHARE PROFIT',
  'GAJI NO OWNER',
] as const;

export const ALL_KETERANGAN_CATEGORIES = [
  ...KETERANGAN_MASUK_OPTIONS,
  ...KETERANGAN_KELUAR_OPTIONS,
] as const;

export interface CustomKeteranganOptions {
  MASUK: string[];
  KELUAR: string[];
}

export function getKeteranganOptions(
  jenis: TransactionType,
  custom?: CustomKeteranganOptions
): string[] {
  const base: readonly string[] =
    jenis === 'MASUK' ? KETERANGAN_MASUK_OPTIONS : KETERANGAN_KELUAR_OPTIONS;
  const extra = custom ? custom[jenis] : [];
  return Array.from(
    new Set([...base, ...extra.map((item) => item.trim().toUpperCase()).filter(Boolean)])
  );
}

export function splitKeteranganValue(
  raw: string,
  jenis: TransactionType,
  custom?: CustomKeteranganOptions
): { kategori: string; catatan: string } {
  const trimmed = raw.trim();
  const options = getKeteranganOptions(jenis, custom);
  if (!trimmed) {
    return { kategori: options[0] ?? 'LAINNYA', catatan: '' };
  }

  const upper = trimmed.toUpperCase();
  for (const opt of options) {
    if (upper === opt) {
      return { kategori: opt, catatan: '' };
    }
    if (upper.startsWith(`${opt} - `)) {
      return {
        kategori: opt,
        catatan: trimmed.slice(opt.length + 3).trim(),
      };
    }
  }

  return { kategori: 'LAINNYA', catatan: trimmed };
}

export function composeKeteranganValue(
  kategori: string,
  catatan: string
): string {
  const cleanNote = catatan.trim();
  if (kategori === 'LAINNYA') {
    return cleanNote;
  }
  return cleanNote ? `${kategori} - ${cleanNote}` : kategori;
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatNumberId(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(safe);
}

export function parseNominalInput(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return 0;
  return Number.parseInt(digits, 10) || 0;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Normalizes date strings returned from Google Sheets (YYYY-MM-DD, YYYY/MM/DD,
 * DD/MM/YYYY, DD-MM-YYYY, or MM/DD/YYYY) into ISO YYYY-MM-DD for consistent
 * display and date-range filtering.
 */
export function normalizeDateString(raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';

  const isoMatch = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (isoMatch) {
    const [, yyyy, mm, dd] = isoMatch;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }

  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    const a = Number(dmyMatch[1]);
    const b = Number(dmyMatch[2]);
    const yyyy = dmyMatch[3];
    // Default to DD/MM/YYYY (Indonesia); fallback to MM/DD/YYYY if second part > 12
    const dd = b > 12 ? b : a;
    const mm = b > 12 ? a : b;
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }

  return trimmed;
}

export function computeDeletedTimestamps(nowMs = Date.now()): {
  deletedAt: string;
  expiresAt: string;
} {
  return {
    deletedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + TRASH_RETENTION_MS).toISOString(),
  };
}

export function getExpirationMs(deletedAt: string, expiresAt?: string): number {
  if (expiresAt) {
    const expParsed = Date.parse(expiresAt);
    if (Number.isFinite(expParsed)) return expParsed;
  }
  const delParsed = Date.parse(deletedAt);
  if (Number.isFinite(delParsed)) return delParsed + TRASH_RETENTION_MS;
  return Date.now() + TRASH_RETENTION_MS;
}

export function isDeletedRecordExpired(
  record: Pick<DeletedTransactionRecord, 'deletedAt' | 'expiresAt'>,
  nowMs = Date.now()
): boolean {
  return nowMs >= getExpirationMs(record.deletedAt, record.expiresAt);
}

export function formatRemainingRetention(
  deletedAt: string,
  expiresAt?: string,
  nowMs = Date.now()
): string {
  const diffMs = getExpirationMs(deletedAt, expiresAt) - nowMs;
  if (diffMs <= 0) return 'Kadaluwarsa';
  const totalHours = Math.ceil(diffMs / (60 * 60 * 1000));
  if (totalHours < 24) {
    return `${totalHours} jam lagi`;
  }
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return `${days} hari lagi`;
}

export function formatShortDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso || '—';
  const dt = new Date(ms);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}
