import {
  BankInput,
  BankRecord,
  ColumnMapping,
  computeDeletedTimestamps,
  DeletedTransactionRecord,
  getTodayIsoDate,
  isDeletedRecordExpired,
  normalizeDateString,
  parseNominalInput,
  SheetTab,
  SpreadsheetMeta,
  TransactionColumnMapping,
  TransactionInput,
  TransactionRecord,
} from '../types/bank';
import {
  formatTransactionTypeForSheet,
  normalizeTransactionType,
} from './csv';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const TRANSACTION_HEADERS = [
  'TANGGAL',
  'NAMA',
  'IN / OUT',
  'NAMA BANK',
  'KODE HP',
  'NOMINAL',
  'KETERANGAN',
];

export const BANK_DATA_HEADERS = ['NAMA', 'NAMA BANK', 'KODE HP'];

export const DELETED_TRANSACTION_TAB_TITLE = 'Riwayat Hapus';

export const DELETED_TRANSACTION_HEADERS = [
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

export class SheetsAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SheetsAuthError';
  }
}

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

function escapeSheetTitle(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

export function columnIndexToLetter(index: number): string {
  if (index < 0) return '—';
  let letter = '';
  let n = index;
  while (n >= 0) {
    letter = String.fromCharCode((n % 26) + 65) + letter;
    n = Math.floor(n / 26) - 1;
  }
  return letter;
}

async function sheetsFetch<T>(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (response.status === 401 || response.status === 403) {
    const body = await response.json().catch(() => null);
    const detail =
      body?.error?.message || 'Sesi Google Sheets berakhir atau izin ditolak.';
    if (response.status === 401) {
      throw new SheetsAuthError(
        'Sesi masuk Google telah berakhir. Silakan masuk kembali.'
      );
    }
    throw new SheetsApiError(
      `Akses ditolak: ${detail}. Pastikan Anda memiliki izin edit pada spreadsheet ini.`,
      response.status
    );
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail =
      body?.error?.message ||
      `Permintaan Google Sheets gagal (${response.status}).`;
    throw new SheetsApiError(detail, response.status);
  }

  return response.json() as Promise<T>;
}

/**
 * Fetches spreadsheet title and actual tab metadata (never hardcodes "Sheet1").
 */
export async function getSpreadsheetMeta(
  spreadsheetId: string,
  token: string
): Promise<SpreadsheetMeta> {
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`;

  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties: { title: string };
    sheets: Array<{
      properties: {
        sheetId: number;
        title: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(url, token);

  const sheets: SheetTab[] = (data.sheets || []).map((s) => ({
    sheetId: s.properties.sheetId,
    title: s.properties.title,
    rowCount: s.properties.gridProperties?.rowCount ?? 1000,
    columnCount: s.properties.gridProperties?.columnCount ?? 26,
  }));

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Spreadsheet Tanpa Judul',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets,
  };
}

/**
 * Creates a brand-new 3-tab Google Spreadsheet:
 * 1. "Transaksi Bank" for IN/OUT input & cashflow database
 * 2. "Bank Data" for Master NAMA, NAMA BANK, KODE HP dropdown reference
 * 3. "Riwayat Hapus" for 7-day soft-deleted transaction archive
 */
export async function createBankSpreadsheet(
  title: string,
  seedBankData: BankInput[],
  seedTransactions: TransactionInput[],
  token: string
): Promise<SpreadsheetMeta> {
  const transaksiTabTitle = 'Transaksi Bank';
  const bankDataTabTitle = 'Bank Data';
  const riwayatHapusTabTitle = DELETED_TRANSACTION_TAB_TITLE;

  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties: { title: string };
    sheets: Array<{
      properties: {
        sheetId: number;
        title: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(SHEETS_API_BASE, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: title.trim() || 'BANK_DATA_ADV',
      },
      sheets: [
        {
          properties: {
            title: transaksiTabTitle,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: bankDataTabTitle,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: riwayatHapusTabTitle,
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  const transaksiSheetId = created.sheets[0].properties.sheetId;
  const bankDataSheetId = created.sheets[1].properties.sheetId;
  const trashSheetId = created.sheets[2].properties.sheetId;

  const transaksiRows: Array<Array<string | number>> = [
    TRANSACTION_HEADERS,
    ...seedTransactions.map((tx) => [
      normalizeDateString(tx.tanggal) || getTodayIsoDate(),
      tx.nama.trim().toUpperCase(),
      formatTransactionTypeForSheet(tx.jenis),
      tx.namaBank.trim().toUpperCase(),
      tx.kodeHp.trim().toUpperCase(),
      tx.nominal,
      tx.keterangan.trim(),
    ]),
  ];

  const bankDataRows: string[][] = [
    BANK_DATA_HEADERS,
    ...seedBankData.map((row) => [
      row.nama.trim().toUpperCase(),
      row.namaBank.trim().toUpperCase(),
      row.kodeHp.trim().toUpperCase(),
    ]),
  ];

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      created.spreadsheetId
    )}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `${escapeSheetTitle(transaksiTabTitle)}!A1:G${transaksiRows.length}`,
            values: transaksiRows,
          },
          {
            range: `${escapeSheetTitle(bankDataTabTitle)}!A1:C${bankDataRows.length}`,
            values: bankDataRows,
          },
          {
            range: `${escapeSheetTitle(riwayatHapusTabTitle)}!A1:I1`,
            values: [DELETED_TRANSACTION_HEADERS],
          },
        ],
      }),
    }
  );

  // Format header rows & currency column
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: {
                sheetId: transaksiSheetId,
                startRowIndex: 0,
                endRowIndex: 1,
                startColumnIndex: 0,
                endColumnIndex: 7,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.06, green: 0.46, blue: 0.43 },
                  textFormat: {
                    bold: true,
                    foregroundColor: { red: 1, green: 1, blue: 1 },
                  },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
          {
            repeatCell: {
              range: {
                sheetId: transaksiSheetId,
                startRowIndex: 1,
                endRowIndex: 1000,
                startColumnIndex: 5,
                endColumnIndex: 6,
              },
              cell: {
                userEnteredFormat: {
                  numberFormat: {
                    type: 'CURRENCY',
                    pattern: '"Rp" #,##0',
                  },
                },
              },
              fields: 'userEnteredFormat.numberFormat',
            },
          },
          {
            repeatCell: {
              range: {
                sheetId: bankDataSheetId,
                startRowIndex: 0,
                endRowIndex: 1,
                startColumnIndex: 0,
                endColumnIndex: 3,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.06, green: 0.46, blue: 0.43 },
                  textFormat: {
                    bold: true,
                    foregroundColor: { red: 1, green: 1, blue: 1 },
                  },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
          {
            repeatCell: {
              range: {
                sheetId: trashSheetId,
                startRowIndex: 0,
                endRowIndex: 1,
                startColumnIndex: 0,
                endColumnIndex: 9,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.35, green: 0.38, blue: 0.44 },
                  textFormat: {
                    bold: true,
                    foregroundColor: { red: 1, green: 1, blue: 1 },
                  },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
        ],
      }),
    }
  ).catch(() => {
    // Non-critical styling failure
  });

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties.title,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    sheets: created.sheets.map((s) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
      rowCount: s.properties.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties.gridProperties?.columnCount ?? 26,
    })),
  };
}

/**
 * Adds a new formatted "Transaksi Bank" tab to an already connected spreadsheet.
 */
export async function addTransactionsTab(
  spreadsheetId: string,
  tabTitle: string,
  initialTransactions: TransactionInput[],
  token: string
): Promise<SpreadsheetMeta> {
  const safeTitle = tabTitle.trim() || 'Transaksi Bank';

  const batchRes = await sheetsFetch<{
    replies?: Array<{
      addSheet?: { properties?: { sheetId?: number } };
    }>;
  }>(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          addSheet: {
            properties: {
              title: safeTitle,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    }),
  });

  const newSheetId = batchRes.replies?.[0]?.addSheet?.properties?.sheetId;

  const rows: Array<Array<string | number>> = [
    TRANSACTION_HEADERS,
    ...initialTransactions.map((tx) => [
      tx.tanggal,
      tx.nama.trim().toUpperCase(),
      formatTransactionTypeForSheet(tx.jenis),
      tx.namaBank.trim().toUpperCase(),
      tx.kodeHp.trim().toUpperCase(),
      tx.nominal,
      tx.keterangan.trim(),
    ]),
  ];

  const writeRange = `${escapeSheetTitle(safeTitle)}!A1:G${rows.length}`;
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({
        range: writeRange,
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );

  if (typeof newSheetId === 'number') {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              repeatCell: {
                range: {
                  sheetId: newSheetId,
                  startRowIndex: 0,
                  endRowIndex: 1,
                  startColumnIndex: 0,
                  endColumnIndex: 7,
                },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.06, green: 0.46, blue: 0.43 },
                    textFormat: {
                      bold: true,
                      foregroundColor: { red: 1, green: 1, blue: 1 },
                    },
                  },
                },
                fields: 'userEnteredFormat(backgroundColor,textFormat)',
              },
            },
            {
              repeatCell: {
                range: {
                  sheetId: newSheetId,
                  startRowIndex: 1,
                  endRowIndex: 1000,
                  startColumnIndex: 5,
                  endColumnIndex: 6,
                },
                cell: {
                  userEnteredFormat: {
                    numberFormat: {
                      type: 'CURRENCY',
                      pattern: '"Rp" #,##0',
                    },
                  },
                },
                fields: 'userEnteredFormat.numberFormat',
              },
            },
          ],
        }),
      }
    ).catch(() => {
      // ignore styling error
    });
  }

  return getSpreadsheetMeta(spreadsheetId, token);
}

// ============================================================
// MASTER BANK DATA TAB OPERATIONS (NAMA, NAMA BANK, KODE HP)
// ============================================================

function detectBankDataColumns(headerRow: string[]): ColumnMapping {
  const normalized = headerRow.map((h) => h.trim().toUpperCase());

  const findIndex = (candidates: string[], fallback: number): number => {
    for (const candidate of candidates) {
      const exact = normalized.indexOf(candidate);
      if (exact !== -1) return exact;
    }
    for (const candidate of candidates) {
      const partial = normalized.findIndex((h) => h.includes(candidate));
      if (partial !== -1) return partial;
    }
    return fallback;
  };

  return {
    namaIndex: findIndex(['NAMA', 'NAME', 'PEMILIK', 'NASABAH'], 0),
    namaBankIndex: findIndex(['NAMA BANK', 'BANK', 'REKENING'], 1),
    kodeHpIndex: findIndex(['KODE HP', 'HP', 'KODE', 'DEVICE'], 2),
    headers: headerRow.length > 0 ? headerRow : BANK_DATA_HEADERS,
  };
}

export async function fetchSheetRecords(
  spreadsheetId: string,
  sheetTitle: string,
  token: string
): Promise<{
  columnMapping: ColumnMapping;
  records: BankRecord[];
  hasHeader: boolean;
}> {
  const range = `${escapeSheetTitle(sheetTitle)}!A1:Z2000`;
  const data = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    token
  );

  const rows = data.values || [];
  if (rows.length === 0) {
    return {
      columnMapping: {
        namaIndex: 0,
        namaBankIndex: 1,
        kodeHpIndex: 2,
        headers: BANK_DATA_HEADERS,
      },
      records: [],
      hasHeader: false,
    };
  }

  const firstRow = rows[0].map((c) => (c ?? '').trim());
  const looksLikeHeader = firstRow.some((cell) => {
    const up = cell.toUpperCase();
    return (
      up === 'NAMA' || up.includes('BANK') || up.includes('KODE') || up === 'NAME'
    );
  });

  const columnMapping = looksLikeHeader
    ? detectBankDataColumns(firstRow)
    : {
        namaIndex: 0,
        namaBankIndex: 1,
        kodeHpIndex: 2,
        headers: BANK_DATA_HEADERS,
      };

  const startIdx = looksLikeHeader ? 1 : 0;
  const records: BankRecord[] = [];

  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i] || [];
    const nama = (row[columnMapping.namaIndex] ?? '').trim();
    const namaBank = (row[columnMapping.namaBankIndex] ?? '').trim();
    const kodeHp = (row[columnMapping.kodeHpIndex] ?? '').trim();
    if (!nama && !namaBank && !kodeHp) continue;

    records.push({
      rowNumber: i + 1,
      nama,
      namaBank,
      kodeHp,
    });
  }

  return { columnMapping, records, hasHeader: looksLikeHeader };
}

function buildBankRowValues(input: BankInput, colMap: ColumnMapping): string[] {
  const maxCol = Math.max(
    colMap.namaIndex,
    colMap.namaBankIndex,
    colMap.kodeHpIndex,
    2
  );
  const values = new Array<string>(maxCol + 1).fill('');
  values[colMap.namaIndex] = input.nama.trim().toUpperCase();
  values[colMap.namaBankIndex] = input.namaBank.trim().toUpperCase();
  values[colMap.kodeHpIndex] = input.kodeHp.trim().toUpperCase();
  return values;
}

export async function appendBankRecords(
  spreadsheetId: string,
  sheetTitle: string,
  inputs: BankInput[],
  token: string,
  colMap: ColumnMapping,
  needsHeader = false
): Promise<void> {
  const rows = inputs.map((item) => buildBankRowValues(item, colMap));
  const payloadRows = needsHeader ? [BANK_DATA_HEADERS, ...rows] : rows;

  const endColLetter = columnIndexToLetter(
    Math.max(colMap.namaIndex, colMap.namaBankIndex, colMap.kodeHpIndex, 2)
  );
  const range = `${escapeSheetTitle(sheetTitle)}!A:${endColLetter}`;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: payloadRows,
      }),
    }
  );
}

export async function updateBankRecord(
  spreadsheetId: string,
  sheetTitle: string,
  rowNumber: number,
  input: BankInput,
  token: string,
  colMap: ColumnMapping
): Promise<void> {
  const prefix = escapeSheetTitle(sheetTitle);
  const namaCol = columnIndexToLetter(colMap.namaIndex);
  const bankCol = columnIndexToLetter(colMap.namaBankIndex);
  const hpCol = columnIndexToLetter(colMap.kodeHpIndex);

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `${prefix}!${namaCol}${rowNumber}`,
            values: [[input.nama.trim().toUpperCase()]],
          },
          {
            range: `${prefix}!${bankCol}${rowNumber}`,
            values: [[input.namaBank.trim().toUpperCase()]],
          },
          {
            range: `${prefix}!${hpCol}${rowNumber}`,
            values: [[input.kodeHp.trim().toUpperCase()]],
          },
        ],
      }),
    }
  );
}

// ============================================================
// TRANSACTION TAB OPERATIONS (IN / OUT + NOMINAL)
// ============================================================

function isInOutHeader(cell: string): boolean {
  const up = cell.trim().toUpperCase();
  if (!up) return false;
  if (
    up === 'IN / OUT' ||
    up === 'IN/OUT' ||
    up === 'IN - OUT' ||
    up === 'IN-OUT' ||
    up === 'IN OUT' ||
    up === 'IN' ||
    up === 'OUT' ||
    up === 'MASUK / KELUAR' ||
    up === 'MASUK/KELUAR' ||
    up === 'MASUK - KELUAR' ||
    up === 'MASUK KELUAR' ||
    up === 'POSISI' ||
    up === 'POSISI DANA' ||
    up === 'ALIRAN' ||
    up === 'CASHFLOW' ||
    up === 'CASH FLOW' ||
    up === 'JENIS' ||
    up === 'JENIS TRANSAKSI' ||
    up === 'TIPE' ||
    up === 'TYPE' ||
    up === 'ARUS' ||
    up === 'ARUS KAS' ||
    up === 'MUTASI' ||
    up === 'STATUS' ||
    up === 'DEBIT / KREDIT' ||
    up === 'DEBIT/KREDIT'
  ) {
    return true;
  }
  return (
    up.includes('IN/OUT') ||
    up.includes('IN / OUT') ||
    up.includes('IN-OUT') ||
    up.includes('IN - OUT') ||
    up.includes('IN OUT') ||
    up.includes('MASUK') ||
    up.includes('KELUAR') ||
    up.includes('POSISI') ||
    up.includes('ALIRAN') ||
    up.includes('CASHFLOW') ||
    up.includes('JENIS') ||
    up.includes('TIPE') ||
    up.includes('ARUS') ||
    up.includes('DEBIT') ||
    up.includes('KREDIT') ||
    /\b(IN|OUT)\b/.test(up)
  );
}

function detectTransactionColumns(headerRow: string[]): TransactionColumnMapping {
  const normalized = headerRow.map((h) => h.trim().toUpperCase());
  const used = new Set<number>();

  const claimByPredicate = (predicate: (h: string) => boolean): number => {
    const idx = normalized.findIndex((h, i) => !used.has(i) && predicate(h));
    if (idx !== -1) {
      used.add(idx);
    }
    return idx;
  };

  const claimByCandidates = (
    candidates: string[],
    exclude?: string[]
  ): number => {
    for (const candidate of candidates) {
      const exact = normalized.findIndex(
        (h, i) => !used.has(i) && h === candidate
      );
      if (exact !== -1) {
        used.add(exact);
        return exact;
      }
    }
    for (const candidate of candidates) {
      const partial = normalized.findIndex(
        (h, i) =>
          !used.has(i) &&
          h.includes(candidate) &&
          !(exclude && exclude.some((ex) => h.includes(ex)))
      );
      if (partial !== -1) {
        used.add(partial);
        return partial;
      }
    }
    return -1;
  };

  // Detect IN / OUT first so headers like "KETERANGAN IN/OUT" map to jenisIndex, never keteranganIndex
  let jenisIndex = claimByPredicate(isInOutHeader);
  let tanggalIndex = claimByCandidates([
    'TANGGAL',
    'TANGGAIL',
    'TANGGL',
    'TGL',
    'DATE',
    'WAKTU',
    'TIMESTAMP',
    'HARI',
  ]);
  const namaBankIndex = claimByCandidates(['NAMA BANK', 'BANK', 'REKENING']);
  const namaIndex = claimByCandidates(
    ['NAMA', 'NAME', 'PEMILIK', 'USER', 'AKUN'],
    ['BANK']
  );
  const kodeHpIndex = claimByCandidates([
    'KODE HP',
    'NO HP',
    'HP',
    'PERANGKAT',
    'DEVICE',
  ]);
  const nominalIndex = claimByCandidates([
    'NOMINAL',
    'JUMLAH',
    'AMOUNT',
    'NILAI',
    'RP',
    'RUPIAH',
    'TOTAL',
  ]);
  const keteranganIndex = claimByCandidates([
    'KETERANGAN',
    'KET',
    'CATATAN',
    'DESKRIPSI',
    'NOTE',
    'DETAIL',
    'KATEGORI',
  ]);

  // If no explicit date header exists yet, and Column A (index 0) is unused & blank, assign Column A
  if (tanggalIndex === -1 && !used.has(0) && (normalized[0] ?? '') === '') {
    tanggalIndex = 0;
    used.add(0);
  }

  // If no explicit IN / OUT header exists yet, and Column C (index 2) is unused & blank, assign Column C
  if (jenisIndex === -1 && !used.has(2) && (normalized[2] ?? '') === '') {
    jenisIndex = 2;
    used.add(2);
  }

  return {
    tanggalIndex,
    namaIndex,
    namaBankIndex,
    kodeHpIndex,
    jenisIndex,
    nominalIndex,
    keteranganIndex,
    headers: headerRow.length > 0 ? headerRow : TRANSACTION_HEADERS,
  };
}

export async function fetchTransactionRecords(
  spreadsheetId: string,
  sheetTitle: string,
  token: string
): Promise<{
  columnMapping: TransactionColumnMapping;
  records: TransactionRecord[];
  hasHeader: boolean;
}> {
  const range = `${escapeSheetTitle(sheetTitle)}!A1:Z3000`;
  const data = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    token
  );

  const rows = data.values || [];
  const defaultMapping: TransactionColumnMapping = {
    tanggalIndex: 0,
    namaIndex: 1,
    jenisIndex: 2,
    namaBankIndex: 3,
    kodeHpIndex: 4,
    nominalIndex: 5,
    keteranganIndex: 6,
    headers: TRANSACTION_HEADERS,
  };

  if (rows.length === 0) {
    return {
      columnMapping: defaultMapping,
      records: [],
      hasHeader: false,
    };
  }

  const firstRow = rows[0].map((c) => (c ?? '').trim());
  const looksLikeHeader = firstRow.some((cell) => {
    const up = cell.toUpperCase();
    return (
      up.includes('NOMINAL') ||
      up.includes('KETERANGAN') ||
      up.includes('MASUK') ||
      isInOutHeader(up) ||
      up.includes('TANGGAL') ||
      up.includes('TANGGAIL') ||
      up.includes('TANGGL') ||
      up === 'TGL' ||
      up === 'DATE' ||
      up === 'NAMA'
    );
  });

  const columnMapping = looksLikeHeader
    ? detectTransactionColumns(firstRow)
    : defaultMapping;

  const startIdx = looksLikeHeader ? 1 : 0;
  const records: TransactionRecord[] = [];

  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i] || [];
    const readCell = (idx: number) => (idx >= 0 ? (row[idx] ?? '').trim() : '');

    const rawTanggal = readCell(columnMapping.tanggalIndex);
    const tanggal = normalizeDateString(rawTanggal);
    const nama = readCell(columnMapping.namaIndex);
    const namaBank = readCell(columnMapping.namaBankIndex);
    const kodeHp = readCell(columnMapping.kodeHpIndex);
    const jenisRaw = readCell(columnMapping.jenisIndex);
    const nominalRaw = readCell(columnMapping.nominalIndex);
    const keterangan = readCell(columnMapping.keteranganIndex);

    if (!nama && !namaBank && !nominalRaw && !keterangan && !jenisRaw) continue;

    records.push({
      rowNumber: i + 1,
      tanggal,
      nama,
      namaBank,
      kodeHp,
      jenis: normalizeTransactionType(jenisRaw),
      nominal: parseNominalInput(nominalRaw),
      keterangan,
    });
  }

  return { columnMapping, records, hasHeader: looksLikeHeader };
}

function buildTransactionRowValues(
  input: TransactionInput,
  colMap: TransactionColumnMapping
): Array<string | number> {
  const activeIndices = [
    colMap.tanggalIndex,
    colMap.namaIndex,
    colMap.namaBankIndex,
    colMap.kodeHpIndex,
    colMap.jenisIndex,
    colMap.nominalIndex,
    colMap.keteranganIndex,
  ].filter((idx) => idx >= 0);

  const maxCol = activeIndices.length > 0 ? Math.max(...activeIndices) : 6;
  const values = new Array<string | number>(maxCol + 1).fill('');

  if (colMap.tanggalIndex >= 0) {
    values[colMap.tanggalIndex] =
      normalizeDateString(input.tanggal) || getTodayIsoDate();
  }
  if (colMap.namaIndex >= 0) values[colMap.namaIndex] = input.nama.trim().toUpperCase();
  if (colMap.namaBankIndex >= 0) {
    values[colMap.namaBankIndex] = input.namaBank.trim().toUpperCase();
  }
  if (colMap.kodeHpIndex >= 0) {
    values[colMap.kodeHpIndex] = input.kodeHp.trim().toUpperCase();
  }
  if (colMap.jenisIndex >= 0) {
    values[colMap.jenisIndex] = formatTransactionTypeForSheet(input.jenis);
  }
  if (colMap.nominalIndex >= 0) values[colMap.nominalIndex] = input.nominal;
  if (colMap.keteranganIndex >= 0) {
    values[colMap.keteranganIndex] = input.keterangan.trim();
  }
  return values;
}

/**
 * Guarantees that the transaction tab has valid columns for both TANGGAL and IN / OUT
 * before writing so neither date nor IN/OUT updates ever get silently dropped.
 */
async function ensureRequiredTransactionColumns(
  spreadsheetId: string,
  sheetTitle: string,
  colMap: TransactionColumnMapping,
  token: string
): Promise<TransactionColumnMapping> {
  if (colMap.jenisIndex >= 0 && colMap.tanggalIndex >= 0) return colMap;

  const updated: TransactionColumnMapping = {
    ...colMap,
    headers: [...colMap.headers],
  };

  const occupied = new Set(
    [
      updated.tanggalIndex,
      updated.namaIndex,
      updated.namaBankIndex,
      updated.kodeHpIndex,
      updated.jenisIndex,
      updated.nominalIndex,
      updated.keteranganIndex,
    ].filter((idx) => idx >= 0)
  );

  const headerUpdates: Array<{ range: string; values: string[][] }> = [];
  const allocateColumn = (preferredIdx: number, headerLabel: string): number => {
    let targetIdx = preferredIdx;
    if (occupied.has(targetIdx)) {
      const maxUsed = occupied.size > 0 ? Math.max(...occupied) : -1;
      targetIdx = Math.max(updated.headers.length, maxUsed + 1);
    }
    occupied.add(targetIdx);
    while (updated.headers.length <= targetIdx) {
      updated.headers.push('');
    }
    updated.headers[targetIdx] = headerLabel;
    const colLetter = columnIndexToLetter(targetIdx);
    headerUpdates.push({
      range: `${escapeSheetTitle(sheetTitle)}!${colLetter}1`,
      values: [[headerLabel]],
    });
    return targetIdx;
  };

  if (updated.tanggalIndex < 0) {
    updated.tanggalIndex = allocateColumn(0, 'TANGGAL');
  }
  if (updated.jenisIndex < 0) {
    updated.jenisIndex = allocateColumn(2, 'IN / OUT');
  }

  if (headerUpdates.length > 0) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: headerUpdates,
        }),
      }
    );
  }

  return updated;
}

export async function appendTransactionRecords(
  spreadsheetId: string,
  sheetTitle: string,
  inputs: TransactionInput[],
  token: string,
  colMap: TransactionColumnMapping,
  needsHeader = false
): Promise<void> {
  const effectiveMap: TransactionColumnMapping = needsHeader
    ? {
        tanggalIndex: 0,
        namaIndex: 1,
        jenisIndex: 2,
        namaBankIndex: 3,
        kodeHpIndex: 4,
        nominalIndex: 5,
        keteranganIndex: 6,
        headers: TRANSACTION_HEADERS,
      }
    : await ensureRequiredTransactionColumns(spreadsheetId, sheetTitle, colMap, token);

  const rows = inputs.map((item) => buildTransactionRowValues(item, effectiveMap));
  const payloadRows: Array<Array<string | number>> = needsHeader
    ? [TRANSACTION_HEADERS, ...rows]
    : rows;

  const activeIndices = [
    effectiveMap.tanggalIndex,
    effectiveMap.namaIndex,
    effectiveMap.namaBankIndex,
    effectiveMap.kodeHpIndex,
    effectiveMap.jenisIndex,
    effectiveMap.nominalIndex,
    effectiveMap.keteranganIndex,
  ].filter((idx) => idx >= 0);

  const endColLetter = columnIndexToLetter(
    activeIndices.length > 0 ? Math.max(...activeIndices) : 6
  );
  const range = `${escapeSheetTitle(sheetTitle)}!A:${endColLetter}`;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: payloadRows,
      }),
    }
  );
}

export async function updateTransactionRecord(
  spreadsheetId: string,
  sheetTitle: string,
  rowNumber: number,
  input: TransactionInput,
  token: string,
  colMap: TransactionColumnMapping
): Promise<void> {
  const safeMap = await ensureRequiredTransactionColumns(
    spreadsheetId,
    sheetTitle,
    colMap,
    token
  );
  const prefix = escapeSheetTitle(sheetTitle);
  const cell = (idx: number) => `${prefix}!${columnIndexToLetter(idx)}${rowNumber}`;

  const data: Array<{ range: string; values: Array<Array<string | number>> }> = [];
  if (safeMap.tanggalIndex >= 0) {
    data.push({
      range: cell(safeMap.tanggalIndex),
      values: [[normalizeDateString(input.tanggal) || getTodayIsoDate()]],
    });
  }
  if (safeMap.namaIndex >= 0) {
    data.push({
      range: cell(safeMap.namaIndex),
      values: [[input.nama.trim().toUpperCase()]],
    });
  }
  if (safeMap.namaBankIndex >= 0) {
    data.push({
      range: cell(safeMap.namaBankIndex),
      values: [[input.namaBank.trim().toUpperCase()]],
    });
  }
  if (safeMap.kodeHpIndex >= 0) {
    data.push({
      range: cell(safeMap.kodeHpIndex),
      values: [[input.kodeHp.trim().toUpperCase()]],
    });
  }
  if (safeMap.jenisIndex >= 0) {
    data.push({
      range: cell(safeMap.jenisIndex),
      values: [[formatTransactionTypeForSheet(input.jenis)]],
    });
  }
  if (safeMap.nominalIndex >= 0) {
    data.push({ range: cell(safeMap.nominalIndex), values: [[input.nominal]] });
  }
  if (safeMap.keteranganIndex >= 0) {
    data.push({
      range: cell(safeMap.keteranganIndex),
      values: [[input.keterangan.trim()]],
    });
  }

  if (data.length === 0) return;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data,
      }),
    }
  );
}

/**
 * Standardizes an existing Transaction tab so Column A is "TANGGAL" and Column C is "IN / OUT"
 * with values "IN" (uang masuk) and "OUT" (uang keluar), preserving all records.
 */
export async function reformatTransactionTabWithInOut(
  spreadsheetId: string,
  sheetTitle: string,
  sheetId: number | undefined,
  records: TransactionRecord[],
  token: string
): Promise<void> {
  const today = getTodayIsoDate();
  const rows: Array<Array<string | number>> = [
    TRANSACTION_HEADERS,
    ...records.map((tx) => [
      normalizeDateString(tx.tanggal) || today,
      tx.nama.trim().toUpperCase(),
      formatTransactionTypeForSheet(tx.jenis),
      tx.namaBank.trim().toUpperCase(),
      tx.kodeHp.trim().toUpperCase(),
      tx.nominal,
      tx.keterangan.trim(),
    ]),
  ];

  const writeRange = `${escapeSheetTitle(sheetTitle)}!A1:G${rows.length}`;
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({
        range: writeRange,
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );

  if (typeof sheetId === 'number') {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              repeatCell: {
                range: {
                  sheetId,
                  startRowIndex: 0,
                  endRowIndex: 1,
                  startColumnIndex: 0,
                  endColumnIndex: 7,
                },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.06, green: 0.46, blue: 0.43 },
                    textFormat: {
                      bold: true,
                      foregroundColor: { red: 1, green: 1, blue: 1 },
                    },
                  },
                },
                fields: 'userEnteredFormat(backgroundColor,textFormat)',
              },
            },
            {
              repeatCell: {
                range: {
                  sheetId,
                  startRowIndex: 1,
                  endRowIndex: Math.max(rows.length + 200, 1000),
                  startColumnIndex: 5,
                  endColumnIndex: 6,
                },
                cell: {
                  userEnteredFormat: {
                    numberFormat: {
                      type: 'CURRENCY',
                      pattern: '"Rp" #,##0',
                    },
                  },
                },
                fields: 'userEnteredFormat.numberFormat',
              },
            },
          ],
        }),
      }
    ).catch(() => {
      // Non-critical styling failure
    });
  }
}

// ============================================================
// RIWAYAT HAPUS TAB OPERATIONS (7-DAY SOFT-DELETE ARCHIVE)
// ============================================================

export function findTrashTab(meta: SpreadsheetMeta): SheetTab | null {
  return (
    meta.sheets.find((s) =>
      /riwayat\s*hapus|trash|sampah|deleted/i.test(s.title)
    ) || null
  );
}

/**
 * Ensures the "Riwayat Hapus" tab exists in the connected spreadsheet.
 */
export async function ensureDeletedTransactionsTab(
  spreadsheetId: string,
  meta: SpreadsheetMeta,
  token: string
): Promise<{ meta: SpreadsheetMeta; tab: SheetTab }> {
  const existing = findTrashTab(meta);
  if (existing) {
    return { meta, tab: existing };
  }

  const tabTitle = DELETED_TRANSACTION_TAB_TITLE;
  const batchRes = await sheetsFetch<{
    replies?: Array<{
      addSheet?: { properties?: { sheetId?: number } };
    }>;
  }>(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          addSheet: {
            properties: {
              title: tabTitle,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    }),
  });

  const newSheetId = batchRes.replies?.[0]?.addSheet?.properties?.sheetId;
  const writeRange = `${escapeSheetTitle(tabTitle)}!A1:I1`;
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({
        range: writeRange,
        majorDimension: 'ROWS',
        values: [DELETED_TRANSACTION_HEADERS],
      }),
    }
  );

  if (typeof newSheetId === 'number') {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              repeatCell: {
                range: {
                  sheetId: newSheetId,
                  startRowIndex: 0,
                  endRowIndex: 1,
                  startColumnIndex: 0,
                  endColumnIndex: 9,
                },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.35, green: 0.38, blue: 0.44 },
                    textFormat: {
                      bold: true,
                      foregroundColor: { red: 1, green: 1, blue: 1 },
                    },
                  },
                },
                fields: 'userEnteredFormat(backgroundColor,textFormat)',
              },
            },
          ],
        }),
      }
    ).catch(() => {
      // Non-critical styling failure
    });
  }

  const updatedMeta = await getSpreadsheetMeta(spreadsheetId, token);
  const createdTab =
    updatedMeta.sheets.find((s) => s.title === tabTitle) ||
    updatedMeta.sheets[updatedMeta.sheets.length - 1];
  return { meta: updatedMeta, tab: createdTab };
}

/**
 * Deletes multiple rows in descending order so row indices remain accurate.
 */
export async function deleteSheetRowsDescending(
  spreadsheetId: string,
  sheetId: number,
  rowNumbers: number[],
  token: string
): Promise<void> {
  const uniqueSortedDesc = Array.from(
    new Set(rowNumbers.filter((n) => n >= 2))
  ).sort((a, b) => b - a);
  if (uniqueSortedDesc.length === 0) return;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: uniqueSortedDesc.map((rowNumber) => ({
          deleteDimension: {
            range: {
              sheetId,
              dimension: 'ROWS',
              startIndex: rowNumber - 1,
              endIndex: rowNumber,
            },
          },
        })),
      }),
    }
  );
}

/**
 * Reads "Riwayat Hapus" records and automatically purges rows older than 7 days.
 */
export async function fetchDeletedTransactionRecords(
  spreadsheetId: string,
  sheetTitle: string,
  sheetId: number | undefined,
  token: string
): Promise<{
  records: DeletedTransactionRecord[];
  purgedCount: number;
  hasHeader: boolean;
}> {
  const range = `${escapeSheetTitle(sheetTitle)}!A1:I3000`;
  const data = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    token
  );

  const rows = data.values || [];
  if (rows.length === 0) {
    return { records: [], purgedCount: 0, hasHeader: false };
  }

  const firstRow = rows[0].map((c) => (c ?? '').trim().toUpperCase());
  const looksLikeHeader = firstRow.some(
    (c) =>
      c.includes('DIHAPUS') ||
      c.includes('KADALUWARSA') ||
      c.includes('TANGGAL') ||
      c.includes('NOMINAL') ||
      c === 'NAMA'
  );

  const startIdx = looksLikeHeader ? 1 : 0;
  const nowMs = Date.now();
  const activeRecords: DeletedTransactionRecord[] = [];
  const expiredRows: number[] = [];

  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i] || [];
    const tanggal = normalizeDateString(row[0] ?? '');
    const nama = (row[1] ?? '').trim();
    const jenisRaw = (row[2] ?? '').trim();
    const namaBank = (row[3] ?? '').trim();
    const kodeHp = (row[4] ?? '').trim();
    const nominalRaw = (row[5] ?? '').trim();
    const keterangan = (row[6] ?? '').trim();
    const deletedAtRaw = (row[7] ?? '').trim();
    const expiresAtRaw = (row[8] ?? '').trim();

    if (!nama && !nominalRaw && !keterangan && !deletedAtRaw) continue;

    const fallbackTs = computeDeletedTimestamps(nowMs);
    const deletedAt = deletedAtRaw || fallbackTs.deletedAt;
    const expiresAt =
      expiresAtRaw ||
      computeDeletedTimestamps(
        Number.isFinite(Date.parse(deletedAt)) ? Date.parse(deletedAt) : nowMs
      ).expiresAt;

    const rowNumber = i + 1;
    if (isDeletedRecordExpired({ deletedAt, expiresAt }, nowMs)) {
      expiredRows.push(rowNumber);
      continue;
    }

    activeRecords.push({
      id: `sheet-${rowNumber}-${deletedAt}`,
      rowNumber,
      tanggal,
      nama,
      jenis: normalizeTransactionType(jenisRaw),
      namaBank,
      kodeHp,
      nominal: parseNominalInput(nominalRaw),
      keterangan,
      deletedAt,
      expiresAt,
    });
  }

  let purgedCount = 0;
  if (expiredRows.length > 0 && typeof sheetId === 'number') {
    try {
      await deleteSheetRowsDescending(spreadsheetId, sheetId, expiredRows, token);
      purgedCount = expiredRows.length;
      // Re-fetch once so row numbers stay accurately aligned after auto-purge
      const refreshed = await fetchDeletedTransactionRecords(
        spreadsheetId,
        sheetTitle,
        undefined,
        token
      );
      return {
        records: refreshed.records,
        purgedCount,
        hasHeader: refreshed.hasHeader,
      };
    } catch {
      // If auto-purge fails (e.g. read-only sheet), still hide expired records in UI
    }
  }

  return {
    records: activeRecords,
    purgedCount,
    hasHeader: looksLikeHeader,
  };
}

export async function appendDeletedTransactionRecord(
  spreadsheetId: string,
  sheetTitle: string,
  tx: TransactionRecord,
  token: string,
  needsHeader = false
): Promise<{ deletedAt: string; expiresAt: string }> {
  const { deletedAt, expiresAt } = computeDeletedTimestamps();
  const row: Array<string | number> = [
    normalizeDateString(tx.tanggal) || getTodayIsoDate(),
    tx.nama.trim().toUpperCase(),
    formatTransactionTypeForSheet(tx.jenis),
    tx.namaBank.trim().toUpperCase(),
    tx.kodeHp.trim().toUpperCase(),
    tx.nominal,
    tx.keterangan.trim(),
    deletedAt,
    expiresAt,
  ];

  const payloadRows: Array<Array<string | number>> = needsHeader
    ? [DELETED_TRANSACTION_HEADERS, row]
    : [row];

  const range = `${escapeSheetTitle(sheetTitle)}!A:I`;
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: payloadRows,
      }),
    }
  );

  return { deletedAt, expiresAt };
}

/**
 * Permanently deletes a row from any Google Sheet tab via deleteDimension.
 */
export async function deleteBankRecord(
  spreadsheetId: string,
  sheetId: number,
  rowNumber: number,
  token: string
): Promise<void> {
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: rowNumber - 1,
                endIndex: rowNumber,
              },
            },
          },
        ],
      }),
    }
  );
}
