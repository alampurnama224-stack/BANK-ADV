import {
  BankInput,
  BankRecord,
  ColumnMapping,
  DeletedTransactionRecord,
  getTodayIsoDate,
  isDeletedRecordExpired,
  normalizeDateString,
  SpreadsheetMeta,
  TransactionColumnMapping,
  TransactionInput,
  TransactionRecord,
} from '../types/bank';

export interface WebAppConfig {
  url: string;
  secret?: string;
}

export const DEFAULT_WEB_APP_URL =
  'https://script.google.com/macros/s/AKfycbzwk2XIvxS9yWrN4Cnm-VifJO6h4TtpaIEXy_GBY53BM_rWuK02BEdEHtuTOR_vQ5AT8A/exec';

const WEB_APP_CONFIG_KEY = 'banksheet_webapp_config_v1';
const WEB_APP_DISCONNECTED_KEY = 'banksheet_webapp_disconnected_v1';

export function loadWebAppConfig(): WebAppConfig | null {
  try {
    if (localStorage.getItem(WEB_APP_DISCONNECTED_KEY) === '1') {
      return null;
    }
    const raw = localStorage.getItem(WEB_APP_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof parsed.url === 'string' &&
        isValidAppsScriptUrl(parsed.url)
      ) {
        return {
          url: parsed.url.trim(),
          secret: typeof parsed.secret === 'string' ? parsed.secret : '',
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    url: DEFAULT_WEB_APP_URL,
    secret: '',
  };
}

export function saveWebAppConfig(config: WebAppConfig): void {
  try {
    localStorage.removeItem(WEB_APP_DISCONNECTED_KEY);
    localStorage.setItem(
      WEB_APP_CONFIG_KEY,
      JSON.stringify({
        url: config.url.trim(),
        secret: (config.secret || '').trim(),
      })
    );
  } catch {
    // Ignore storage write errors
  }
}

export function clearWebAppConfig(): void {
  try {
    localStorage.removeItem(WEB_APP_CONFIG_KEY);
    localStorage.setItem(WEB_APP_DISCONNECTED_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

export function isValidAppsScriptUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      parsed.pathname.includes('/macros/') &&
      parsed.pathname.endsWith('/exec')
    );
  } catch {
    return false;
  }
}

export interface WebAppSyncResponse {
  meta: SpreadsheetMeta;
  txTab: string;
  bankTab: string;
  trashTab: string;
  transactions: TransactionRecord[];
  txColumnMapping: TransactionColumnMapping;
  txHasHeader: boolean;
  bankRecords: BankRecord[];
  bankColumnMapping: ColumnMapping;
  bankHasHeader: boolean;
  deletedTransactions: DeletedTransactionRecord[];
  purgedCount: number;
}

interface RawApiResponse<T = Record<string, unknown>> {
  ok: boolean;
  error?: string;
  data?: T;
}

async function postWebAppAction<T = Record<string, unknown>>(
  config: WebAppConfig,
  action: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  if (!isValidAppsScriptUrl(config.url)) {
    throw new Error(
      'URL Google Apps Script tidak valid. Pastikan berakhiran /exec dari https://script.google.com/macros/s/...'
    );
  }

  let response: Response;
  try {
    // Using text/plain avoids CORS preflight (OPTIONS), which Google Apps Script does not handle.
    response = await fetch(config.url.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action,
        secret: (config.secret || '').trim(),
        ...payload,
      }),
      redirect: 'follow',
    });
  } catch {
    throw new Error(
      'Gagal menghubungi Google Apps Script Web App. Periksa koneksi internet atau pastikan pengaturan Deploy Web App adalah "Who has access: Anyone".'
    );
  }

  const text = await response.text();
  let parsed: RawApiResponse<T>;
  try {
    parsed = JSON.parse(text) as RawApiResponse<T>;
  } catch {
    throw new Error(
      'Respons Google Apps Script bukan JSON valid. Pastikan Anda menempel URL Deployment Web App (.../exec) dengan akses "Anyone".'
    );
  }

  if (!response.ok || !parsed.ok) {
    throw new Error(
      parsed.error ||
        `Google Apps Script mengembalikan kesalahan (HTTP ${response.status}).`
    );
  }

  return (parsed.data ?? {}) as T;
}

export async function webAppSync(
  config: WebAppConfig,
  options?: { txTab?: string; bankTab?: string }
): Promise<WebAppSyncResponse> {
  const raw = await postWebAppAction<WebAppSyncResponse>(config, 'sync', {
    txTab: options?.txTab || '',
    bankTab: options?.bankTab || '',
  });

  const normalizedTransactions: TransactionRecord[] = Array.isArray(
    raw.transactions
  )
    ? raw.transactions.map((tx) => ({
        ...tx,
        tanggal: normalizeDateString(String(tx.tanggal || '')),
        jenis: tx.jenis === 'KELUAR' ? 'KELUAR' : 'MASUK',
        nominal: Number(tx.nominal) || 0,
      }))
    : [];

  const normalizedDeleted: DeletedTransactionRecord[] = Array.isArray(
    raw.deletedTransactions
  )
    ? raw.deletedTransactions
        .map((item) => ({
          ...item,
          tanggal: normalizeDateString(String(item.tanggal || '')),
          jenis: (item.jenis === 'KELUAR' ? 'KELUAR' : 'MASUK') as
            | 'MASUK'
            | 'KELUAR',
          nominal: Number(item.nominal) || 0,
        }))
        .filter((item) => !isDeletedRecordExpired(item))
    : [];

  return {
    meta: raw.meta,
    txTab: raw.txTab || '',
    bankTab: raw.bankTab || '',
    trashTab: raw.trashTab || '',
    transactions: normalizedTransactions,
    txColumnMapping: raw.txColumnMapping || {
      tanggalIndex: 0,
      namaIndex: 1,
      jenisIndex: 2,
      namaBankIndex: 3,
      kodeHpIndex: 4,
      nominalIndex: 5,
      keteranganIndex: 6,
      headers: [],
    },
    txHasHeader: raw.txHasHeader ?? true,
    bankRecords: Array.isArray(raw.bankRecords) ? raw.bankRecords : [],
    bankColumnMapping: raw.bankColumnMapping || {
      namaIndex: 0,
      namaBankIndex: 1,
      kodeHpIndex: 2,
      headers: [],
    },
    bankHasHeader: raw.bankHasHeader ?? true,
    deletedTransactions: normalizedDeleted,
    purgedCount: Number(raw.purgedCount) || 0,
  };
}

export async function webAppAppendTransactions(
  config: WebAppConfig,
  tabName: string,
  inputs: TransactionInput[]
): Promise<void> {
  await postWebAppAction(config, 'appendTransactions', {
    tabName,
    inputs: inputs.map((item) => ({
      ...item,
      tanggal: normalizeDateString(item.tanggal) || getTodayIsoDate(),
    })),
  });
}

export async function webAppUpdateTransaction(
  config: WebAppConfig,
  tabName: string,
  rowNumber: number,
  input: TransactionInput
): Promise<void> {
  await postWebAppAction(config, 'updateTransaction', {
    tabName,
    rowNumber,
    input: {
      ...input,
      tanggal: normalizeDateString(input.tanggal) || getTodayIsoDate(),
    },
  });
}

export async function webAppDeleteTransaction(
  config: WebAppConfig,
  tabName: string,
  rowNumber: number
): Promise<void> {
  await postWebAppAction(config, 'deleteTransaction', {
    tabName,
    rowNumber,
  });
}

export async function webAppRestoreDeletedTransaction(
  config: WebAppConfig,
  trashTabName: string,
  trashRowNumber: number,
  targetTxTabName: string
): Promise<void> {
  await postWebAppAction(config, 'restoreDeletedTransaction', {
    trashTabName,
    trashRowNumber,
    targetTxTabName,
  });
}

export async function webAppPermanentDeleteTrash(
  config: WebAppConfig,
  trashTabName: string,
  trashRowNumber: number
): Promise<void> {
  await postWebAppAction(config, 'permanentDeleteTrash', {
    trashTabName,
    trashRowNumber,
  });
}

export async function webAppReformatTransactionTab(
  config: WebAppConfig,
  tabName: string
): Promise<void> {
  await postWebAppAction(config, 'reformatTransactionTab', {
    tabName,
  });
}

export async function webAppAppendBankRecords(
  config: WebAppConfig,
  tabName: string,
  inputs: BankInput[]
): Promise<void> {
  await postWebAppAction(config, 'appendBankRecords', {
    tabName,
    inputs,
  });
}

export async function webAppUpdateBankRecord(
  config: WebAppConfig,
  tabName: string,
  rowNumber: number,
  input: BankInput
): Promise<void> {
  await postWebAppAction(config, 'updateBankRecord', {
    tabName,
    rowNumber,
    input,
  });
}

export async function webAppDeleteBankRecord(
  config: WebAppConfig,
  tabName: string,
  rowNumber: number
): Promise<void> {
  await postWebAppAction(config, 'deleteBankRecord', {
    tabName,
    rowNumber,
  });
}

export const BANKSHEET_APPS_SCRIPT_CODE = `// ============================================================
// BankSheet Web App Bridge (Tanpa Login Email Google)
// Pasang di Google Sheet: Extensions -> Apps Script
// Lalu klik Deploy -> New deployment -> Web app
//   Execute as: Me
//   Who has access: Anyone
// ============================================================

// Opsional: isi kode rahasia (PIN) jika ingin membatasi akses.
// Jika diisi, masukkan kode yang sama di kolom "Kode Rahasia" di BankSheet.
const API_SECRET = '';

const TX_HEADERS = ['TANGGAL', 'NAMA', 'IN / OUT', 'NAMA BANK', 'KODE HP', 'NOMINAL', 'KETERANGAN'];
const BANK_HEADERS = ['NAMA', 'NAMA BANK', 'KODE HP'];
const TRASH_TAB_NAME = 'Riwayat Hapus';
const TRASH_HEADERS = [
  'TANGGAL',
  'NAMA',
  'IN / OUT',
  'NAMA BANK',
  'KODE HP',
  'NOMINAL',
  'KETERANGAN',
  'DIHAPUS PADA',
  'KADALUWARSA (7 HARI)',
];
const TRASH_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    if (API_SECRET && String(params.secret || '') !== API_SECRET) {
      return jsonResponse({ ok: false, error: 'Kode rahasia tidak cocok.' });
    }
    return jsonResponse({
      ok: true,
      data: handleSync(params.txTab || '', params.bankTab || ''),
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    if (API_SECRET && String(body.secret || '') !== API_SECRET) {
      return jsonResponse({ ok: false, error: 'Kode rahasia tidak cocok.' });
    }

    const action = String(body.action || 'sync');
    if (action === 'sync') {
      return jsonResponse({ ok: true, data: handleSync(body.txTab || '', body.bankTab || '') });
    }
    if (action === 'appendTransactions') {
      handleAppendTransactions(body.tabName, body.inputs || []);
      return jsonResponse({ ok: true, data: { appended: (body.inputs || []).length } });
    }
    if (action === 'updateTransaction') {
      handleUpdateTransaction(body.tabName, Number(body.rowNumber), body.input);
      return jsonResponse({ ok: true, data: { updated: true } });
    }
    if (action === 'deleteTransaction') {
      handleDeleteTransaction(body.tabName, Number(body.rowNumber));
      return jsonResponse({ ok: true, data: { deleted: true } });
    }
    if (action === 'restoreDeletedTransaction') {
      handleRestoreDeleted(body.trashTabName, Number(body.trashRowNumber), body.targetTxTabName);
      return jsonResponse({ ok: true, data: { restored: true } });
    }
    if (action === 'permanentDeleteTrash') {
      handlePermanentDeleteTrash(body.trashTabName, Number(body.trashRowNumber));
      return jsonResponse({ ok: true, data: { deleted: true } });
    }
    if (action === 'reformatTransactionTab') {
      handleReformatTransactionTab(body.tabName);
      return jsonResponse({ ok: true, data: { reformatted: true } });
    }
    if (action === 'appendBankRecords') {
      handleAppendBankRecords(body.tabName, body.inputs || []);
      return jsonResponse({ ok: true, data: { appended: (body.inputs || []).length } });
    }
    if (action === 'updateBankRecord') {
      handleUpdateBankRecord(body.tabName, Number(body.rowNumber), body.input);
      return jsonResponse({ ok: true, data: { updated: true } });
    }
    if (action === 'deleteBankRecord') {
      handleDeleteBankRecord(body.tabName, Number(body.rowNumber));
      return jsonResponse({ ok: true, data: { deleted: true } });
    }

    return jsonResponse({ ok: false, error: 'Aksi tidak dikenal: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function getTodayIso() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function formatCellDate(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  const s = String(val == null ? '' : val).trim();
  if (!s) return '';
  const iso = s.match(/^(\\d{4})[\\/-](\\d{1,2})[\\/-](\\d{1,2})/);
  if (iso) {
    return iso[1] + '-' + iso[2].padStart(2, '0') + '-' + iso[3].padStart(2, '0');
  }
  const dmy = s.match(/^(\\d{1,2})[\\/-](\\d{1,2})[\\/-](\\d{4})/);
  if (dmy) {
    const a = Number(dmy[1]);
    const b = Number(dmy[2]);
    const dd = b > 12 ? b : a;
    const mm = b > 12 ? a : b;
    return dmy[3] + '-' + String(mm).padStart(2, '0') + '-' + String(dd).padStart(2, '0');
  }
  return s;
}

function parseNominal(val) {
  if (typeof val === 'number' && isFinite(val)) return Math.round(Math.abs(val));
  const digits = String(val == null ? '' : val).replace(/[^0-9]/g, '');
  return digits ? Number(digits) : 0;
}

function parseJenis(val) {
  const u = String(val == null ? '' : val).trim().toUpperCase();
  if (u === 'OUT' || u === 'KELUAR' || u.indexOf('KELUAR') !== -1 || u.indexOf('OUT') !== -1 || u.indexOf('DEBIT') !== -1) {
    return 'KELUAR';
  }
  return 'MASUK';
}

function formatJenisOut(jenis) {
  return jenis === 'KELUAR' ? 'OUT' : 'IN';
}

function detectTxMapping(firstRow) {
  const normalized = firstRow.map(function (c) { return String(c == null ? '' : c).trim().toUpperCase(); });
  const headerKeywords = ['TANGGAL', 'TANGGAIL', 'TANGGL', 'TGL', 'DATE', 'NAMA', 'BANK', 'IN / OUT', 'IN/OUT', 'MASUK', 'KELUAR', 'JENIS', 'NOMINAL', 'JUMLAH', 'KETERANGAN'];
  const hasHeader = normalized.some(function (cell) {
    return headerKeywords.some(function (kw) { return cell === kw || cell.indexOf(kw) !== -1; });
  });

  if (!hasHeader) {
    return {
      hasHeader: false,
      mapping: {
        tanggalIndex: 0, namaIndex: 1, jenisIndex: 2, namaBankIndex: 3,
        kodeHpIndex: 4, nominalIndex: 5, keteranganIndex: 6, headers: normalized,
      },
    };
  }

  const used = {};
  function claim(candidates) {
    for (let c = 0; c < candidates.length; c++) {
      const idx = normalized.findIndex(function (h, i) { return !used[i] && h === candidates[c]; });
      if (idx !== -1) { used[idx] = true; return idx; }
    }
    for (let c = 0; c < candidates.length; c++) {
      const idx = normalized.findIndex(function (h, i) { return !used[i] && h.indexOf(candidates[c]) !== -1; });
      if (idx !== -1) { used[idx] = true; return idx; }
    }
    return -1;
  }

  let tanggalIndex = claim(['TANGGAL', 'TANGGAIL', 'TANGGL', 'TGL', 'DATE', 'WAKTU', 'TIMESTAMP', 'HARI']);
  const namaBankIndex = claim(['NAMA BANK', 'BANK']);
  const kodeHpIndex = claim(['KODE HP', 'HP', 'NO HP', 'TELEPON']);
  const jenisIndex = claim(['IN / OUT', 'IN/OUT', 'MASUK / KELUAR', 'MASUK/KELUAR', 'JENIS', 'ARUS', 'TIPE', 'TYPE', 'POSISI']);
  const nominalIndex = claim(['NOMINAL', 'JUMLAH', 'AMOUNT', 'RP', 'NILAI', 'TOTAL']);
  const keteranganIndex = claim(['KETERANGAN', 'KET', 'CATATAN', 'DESKRIPSI', 'NOTE']);
  const namaIndex = claim(['NAMA', 'NAME', 'PEMILIK', 'NASABAH', 'AKUN']);

  if (tanggalIndex === -1 && !used[0] && !normalized[0]) {
    tanggalIndex = 0;
  }

  return {
    hasHeader: true,
    mapping: {
      tanggalIndex: tanggalIndex,
      namaIndex: namaIndex,
      jenisIndex: jenisIndex,
      namaBankIndex: namaBankIndex,
      kodeHpIndex: kodeHpIndex,
      nominalIndex: nominalIndex,
      keteranganIndex: keteranganIndex,
      headers: normalized,
    },
  };
}

function detectBankMapping(firstRow) {
  const normalized = firstRow.map(function (c) { return String(c == null ? '' : c).trim().toUpperCase(); });
  const hasHeader = normalized.some(function (h) {
    return h === 'NAMA' || h === 'NAMA BANK' || h === 'KODE HP' || h.indexOf('BANK') !== -1;
  });
  if (!hasHeader) {
    return {
      hasHeader: false,
      mapping: { namaIndex: 0, namaBankIndex: 1, kodeHpIndex: 2, headers: normalized },
    };
  }
  const namaBankIndex = normalized.findIndex(function (h) { return h === 'NAMA BANK' || h.indexOf('BANK') !== -1; });
  const kodeHpIndex = normalized.findIndex(function (h) { return h === 'KODE HP' || h.indexOf('HP') !== -1; });
  const namaIndex = normalized.findIndex(function (h, i) { return i !== namaBankIndex && i !== kodeHpIndex && (h === 'NAMA' || h.indexOf('NAMA') !== -1); });
  return {
    hasHeader: true,
    mapping: {
      namaIndex: namaIndex !== -1 ? namaIndex : 0,
      namaBankIndex: namaBankIndex !== -1 ? namaBankIndex : 1,
      kodeHpIndex: kodeHpIndex !== -1 ? kodeHpIndex : 2,
      headers: normalized,
    },
  };
}

function findTrashSheet(ss) {
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    const t = sheets[i].getName();
    if (/riwayat\\s*hapus|trash|sampah|deleted/i.test(t)) return sheets[i];
  }
  return null;
}

function ensureTrashSheet(ss) {
  let sheet = findTrashSheet(ss);
  if (!sheet) {
    sheet = ss.insertSheet(TRASH_TAB_NAME);
    sheet.getRange(1, 1, 1, TRASH_HEADERS.length).setValues([TRASH_HEADERS]);
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, TRASH_HEADERS.length).setValues([TRASH_HEADERS]);
  }
  return sheet;
}

function ensureRequiredTxColumns(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, TX_HEADERS.length).setValues([TX_HEADERS]);
    return detectTxMapping(TX_HEADERS).mapping;
  }
  const lastCol = Math.max(sheet.getLastColumn(), 7);
  const firstRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  let info = detectTxMapping(firstRow);
  if (!info.hasHeader) return info.mapping;

  let m = info.mapping;
  let changed = false;
  const headerCopy = firstRow.slice();

  if (m.tanggalIndex === -1) {
    if (!String(headerCopy[0] || '').trim()) {
      headerCopy[0] = 'TANGGAL';
    } else {
      headerCopy.push('TANGGAL');
    }
    changed = true;
  }
  if (m.jenisIndex === -1) {
    if (!String(headerCopy[2] || '').trim()) {
      headerCopy[2] = 'IN / OUT';
    } else {
      headerCopy.push('IN / OUT');
    }
    changed = true;
  }
  if (changed) {
    sheet.getRange(1, 1, 1, headerCopy.length).setValues([headerCopy]);
    info = detectTxMapping(headerCopy);
    m = info.mapping;
  }
  return m;
}

function buildTxRow(input, mapping) {
  const maxIdx = Math.max(
    6,
    mapping.tanggalIndex,
    mapping.namaIndex,
    mapping.jenisIndex,
    mapping.namaBankIndex,
    mapping.kodeHpIndex,
    mapping.nominalIndex,
    mapping.keteranganIndex
  );
  const row = new Array(maxIdx + 1).fill('');
  if (mapping.tanggalIndex >= 0) row[mapping.tanggalIndex] = formatCellDate(input.tanggal) || getTodayIso();
  if (mapping.namaIndex >= 0) row[mapping.namaIndex] = String(input.nama || '').trim();
  if (mapping.jenisIndex >= 0) row[mapping.jenisIndex] = formatJenisOut(input.jenis);
  if (mapping.namaBankIndex >= 0) row[mapping.namaBankIndex] = String(input.namaBank || '').trim();
  if (mapping.kodeHpIndex >= 0) row[mapping.kodeHpIndex] = String(input.kodeHp || '').trim();
  if (mapping.nominalIndex >= 0) row[mapping.nominalIndex] = Number(input.nominal) || 0;
  if (mapping.keteranganIndex >= 0) row[mapping.keteranganIndex] = String(input.keterangan || '').trim();
  return row;
}

function readTxSheet(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow === 0) {
    return {
      records: [],
      hasHeader: false,
      mapping: { tanggalIndex: 0, namaIndex: 1, jenisIndex: 2, namaBankIndex: 3, kodeHpIndex: 4, nominalIndex: 5, keteranganIndex: 6, headers: [] },
    };
  }
  const values = sheet.getRange(1, 1, lastRow, Math.max(sheet.getLastColumn(), 7)).getValues();
  const info = detectTxMapping(values[0]);
  const m = info.mapping;
  const start = info.hasHeader ? 1 : 0;
  const records = [];

  for (let i = start; i < values.length; i++) {
    const r = values[i];
    const tanggal = m.tanggalIndex >= 0 ? formatCellDate(r[m.tanggalIndex]) : '';
    const nama = m.namaIndex >= 0 ? String(r[m.namaIndex] == null ? '' : r[m.namaIndex]).trim() : '';
    const namaBank = m.namaBankIndex >= 0 ? String(r[m.namaBankIndex] == null ? '' : r[m.namaBankIndex]).trim() : '';
    const kodeHp = m.kodeHpIndex >= 0 ? String(r[m.kodeHpIndex] == null ? '' : r[m.kodeHpIndex]).trim() : '';
    const jenis = m.jenisIndex >= 0 ? parseJenis(r[m.jenisIndex]) : 'MASUK';
    const nominal = m.nominalIndex >= 0 ? parseNominal(r[m.nominalIndex]) : 0;
    const keterangan = m.keteranganIndex >= 0 ? String(r[m.keteranganIndex] == null ? '' : r[m.keteranganIndex]).trim() : '';

    if (!nama && !namaBank && !nominal && !keterangan) continue;
    records.push({
      rowNumber: i + 1,
      tanggal: tanggal,
      nama: nama,
      namaBank: namaBank,
      kodeHp: kodeHp,
      jenis: jenis,
      nominal: nominal,
      keterangan: keterangan,
    });
  }
  return { records: records, hasHeader: info.hasHeader, mapping: m };
}

function readBankSheet(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow === 0) {
    return {
      records: [],
      hasHeader: false,
      mapping: { namaIndex: 0, namaBankIndex: 1, kodeHpIndex: 2, headers: [] },
    };
  }
  const values = sheet.getRange(1, 1, lastRow, Math.max(sheet.getLastColumn(), 3)).getValues();
  const info = detectBankMapping(values[0]);
  const m = info.mapping;
  const start = info.hasHeader ? 1 : 0;
  const records = [];
  for (let i = start; i < values.length; i++) {
    const r = values[i];
    const nama = String(r[m.namaIndex] == null ? '' : r[m.namaIndex]).trim();
    const namaBank = String(r[m.namaBankIndex] == null ? '' : r[m.namaBankIndex]).trim();
    const kodeHp = String(r[m.kodeHpIndex] == null ? '' : r[m.kodeHpIndex]).trim();
    if (!nama && !namaBank && !kodeHp) continue;
    records.push({ rowNumber: i + 1, nama: nama, namaBank: namaBank, kodeHp: kodeHp });
  }
  return { records: records, hasHeader: info.hasHeader, mapping: m };
}

function readAndPurgeTrashSheet(sheet) {
  if (!sheet || sheet.getLastRow() === 0) {
    return { records: [], purgedCount: 0 };
  }
  const values = sheet.getRange(1, 1, sheet.getLastRow(), Math.max(sheet.getLastColumn(), 9)).getValues();
  const firstUpper = values[0].map(function (c) { return String(c == null ? '' : c).trim().toUpperCase(); });
  const hasHeader = firstUpper.some(function (h) { return h.indexOf('TANGGAL') !== -1 || h.indexOf('DIHAPUS') !== -1 || h === 'NAMA'; });
  const start = hasHeader ? 1 : 0;
  const nowMs = Date.now();
  const expiredRows = [];

  for (let i = start; i < values.length; i++) {
    const r = values[i];
    const deletedAtStr = String(r[7] == null ? '' : r[7]).trim();
    const expiresAtStr = String(r[8] == null ? '' : r[8]).trim();
    const expMs = Date.parse(expiresAtStr) || (Date.parse(deletedAtStr) ? Date.parse(deletedAtStr) + TRASH_RETENTION_MS : nowMs + TRASH_RETENTION_MS);
    if (nowMs >= expMs) {
      expiredRows.push(i + 1);
    }
  }

  for (let j = expiredRows.length - 1; j >= 0; j--) {
    sheet.deleteRow(expiredRows[j]);
  }

  const freshLastRow = sheet.getLastRow();
  if (freshLastRow <= start) {
    return { records: [], purgedCount: expiredRows.length };
  }

  const fresh = sheet.getRange(1, 1, freshLastRow, Math.max(sheet.getLastColumn(), 9)).getValues();
  const records = [];
  for (let i = start; i < fresh.length; i++) {
    const r = fresh[i];
    const nama = String(r[1] == null ? '' : r[1]).trim();
    const nominal = parseNominal(r[5]);
    const keterangan = String(r[6] == null ? '' : r[6]).trim();
    if (!nama && !nominal && !keterangan) continue;
    const deletedAt = String(r[7] == null ? '' : r[7]).trim() || new Date().toISOString();
    const expiresAt = String(r[8] == null ? '' : r[8]).trim() || new Date(Date.now() + TRASH_RETENTION_MS).toISOString();
    records.push({
      id: 'sheet-trash-' + (i + 1) + '-' + deletedAt,
      rowNumber: i + 1,
      tanggal: formatCellDate(r[0]),
      nama: nama,
      jenis: parseJenis(r[2]),
      namaBank: String(r[3] == null ? '' : r[3]).trim(),
      kodeHp: String(r[4] == null ? '' : r[4]).trim(),
      nominal: nominal,
      keterangan: keterangan,
      deletedAt: deletedAt,
      expiresAt: expiresAt,
    });
  }
  return { records: records, purgedCount: expiredRows.length };
}

function handleSync(requestedTxTab, requestedBankTab) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheets = ss.getSheets();
  const trashSheet = findTrashSheet(ss);
  const trashTitle = trashSheet ? trashSheet.getName() : '';

  const txSheet =
    (requestedTxTab && ss.getSheetByName(requestedTxTab)) ||
    sheets.find(function (s) { return s.getName() !== trashTitle && /transaksi|input|mutasi|kas/i.test(s.getName()); }) ||
    sheets.find(function (s) { return s.getName() !== trashTitle; }) ||
    sheets[0];

  const txTitle = txSheet.getName();
  const bankSheet =
    (requestedBankTab && ss.getSheetByName(requestedBankTab)) ||
    sheets.find(function (s) { return s.getName() !== txTitle && s.getName() !== trashTitle && /bank\\s*data|master|data\\s*bank|rekening/i.test(s.getName()); }) ||
    null;

  const txData = readTxSheet(txSheet);
  const bankData = bankSheet ? readBankSheet(bankSheet) : { records: [], hasHeader: true, mapping: { namaIndex: 0, namaBankIndex: 1, kodeHpIndex: 2, headers: [] } };
  const trashData = readAndPurgeTrashSheet(trashSheet);

  return {
    meta: {
      spreadsheetId: ss.getId(),
      title: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
      sheets: sheets.map(function (s) {
        return {
          sheetId: s.getSheetId(),
          title: s.getName(),
          rowCount: s.getMaxRows(),
          columnCount: s.getMaxColumns(),
        };
      }),
    },
    txTab: txTitle,
    bankTab: bankSheet ? bankSheet.getName() : '',
    trashTab: trashTitle,
    transactions: txData.records,
    txColumnMapping: txData.mapping,
    txHasHeader: txData.hasHeader,
    bankRecords: bankData.records,
    bankColumnMapping: bankData.mapping,
    bankHasHeader: bankData.hasHeader,
    deletedTransactions: trashData.records,
    purgedCount: trashData.purgedCount,
  };
}

function handleAppendTransactions(tabName, inputs) {
  if (!inputs || !inputs.length) return;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = (tabName && ss.getSheetByName(tabName)) || ss.getSheets()[0];
  const mapping = ensureRequiredTxColumns(sheet);
  const rows = inputs.map(function (item) { return buildTxRow(item, mapping); });
  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, rows.length, rows[0].length).setValues(rows);
}

function handleUpdateTransaction(tabName, rowNumber, input) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = (tabName && ss.getSheetByName(tabName)) || ss.getSheets()[0];
  const mapping = ensureRequiredTxColumns(sheet);
  const row = buildTxRow(input, mapping);
  sheet.getRange(rowNumber, 1, 1, row.length).setValues([row]);
}

function handleDeleteTransaction(tabName, rowNumber) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = (tabName && ss.getSheetByName(tabName)) || ss.getSheets()[0];
  const txData = readTxSheet(sheet);
  const target = txData.records.find(function (r) { return r.rowNumber === rowNumber; });
  if (target) {
    const trashSheet = ensureTrashSheet(ss);
    const now = Date.now();
    const deletedAt = new Date(now).toISOString();
    const expiresAt = new Date(now + TRASH_RETENTION_MS).toISOString();
    trashSheet.appendRow([
      target.tanggal || getTodayIso(),
      target.nama,
      formatJenisOut(target.jenis),
      target.namaBank,
      target.kodeHp,
      target.nominal,
      target.keterangan,
      deletedAt,
      expiresAt,
    ]);
  }
  sheet.deleteRow(rowNumber);
}

function handleRestoreDeleted(trashTabName, trashRowNumber, targetTxTabName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const trashSheet = (trashTabName && ss.getSheetByName(trashTabName)) || findTrashSheet(ss);
  if (!trashSheet) throw new Error('Tab Riwayat Hapus tidak ditemukan.');
  const r = trashSheet.getRange(trashRowNumber, 1, 1, 9).getValues()[0];
  handleAppendTransactions(targetTxTabName, [{
    tanggal: formatCellDate(r[0]) || getTodayIso(),
    nama: String(r[1] || '').trim(),
    jenis: parseJenis(r[2]),
    namaBank: String(r[3] || '').trim(),
    kodeHp: String(r[4] || '').trim(),
    nominal: parseNominal(r[5]),
    keterangan: String(r[6] || '').trim(),
  }]);
  trashSheet.deleteRow(trashRowNumber);
}

function handlePermanentDeleteTrash(trashTabName, trashRowNumber) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const trashSheet = (trashTabName && ss.getSheetByName(trashTabName)) || findTrashSheet(ss);
  if (!trashSheet) throw new Error('Tab Riwayat Hapus tidak ditemukan.');
  trashSheet.deleteRow(trashRowNumber);
}

function handleReformatTransactionTab(tabName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = (tabName && ss.getSheetByName(tabName)) || ss.getSheets()[0];
  const txData = readTxSheet(sheet);
  const rows = [TX_HEADERS];
  txData.records.forEach(function (tx) {
    rows.push([
      tx.tanggal || getTodayIso(),
      tx.nama,
      formatJenisOut(tx.jenis),
      tx.namaBank,
      tx.kodeHp,
      tx.nominal,
      tx.keterangan,
    ]);
  });
  sheet.clearContents();
  sheet.getRange(1, 1, rows.length, TX_HEADERS.length).setValues(rows);
}

function handleAppendBankRecords(tabName, inputs) {
  if (!inputs || !inputs.length) return;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error('Tab Master Bank Data tidak ditemukan.');
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, BANK_HEADERS.length).setValues([BANK_HEADERS]);
  }
  const rows = inputs.map(function (item) {
    return [
      String(item.nama || '').trim().toUpperCase(),
      String(item.namaBank || '').trim().toUpperCase(),
      String(item.kodeHp || '').trim().toUpperCase(),
    ];
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 3).setValues(rows);
}

function handleUpdateBankRecord(tabName, rowNumber, input) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error('Tab Master Bank Data tidak ditemukan.');
  sheet.getRange(rowNumber, 1, 1, 3).setValues([[
    String(input.nama || '').trim().toUpperCase(),
    String(input.namaBank || '').trim().toUpperCase(),
    String(input.kodeHp || '').trim().toUpperCase(),
  ]]);
}

function handleDeleteBankRecord(tabName, rowNumber) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error('Tab Master Bank Data tidak ditemukan.');
  sheet.deleteRow(rowNumber);
}
`;
