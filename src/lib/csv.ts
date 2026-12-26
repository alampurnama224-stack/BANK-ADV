import {
  BankInput,
  BankRecord,
  getTodayIsoDate,
  normalizeDateString,
  parseNominalInput,
  TransactionInput,
  TransactionRecord,
  TransactionType,
} from '../types/bank';

const FALLBACK_ATTACHED_RECORDS: BankInput[] = [
  { nama: 'EKI', namaBank: 'SEABANK', kodeHp: 'HP-A-0058' },
  { nama: 'DELI', namaBank: 'BLUE BCA', kodeHp: 'HP-A-0057' },
  { nama: 'DOKO', namaBank: 'BLUE BCA', kodeHp: 'HP-A-0069' },
  { nama: 'YADI', namaBank: 'BSI', kodeHp: 'HP-A-0069' },
  { nama: 'HENDRI', namaBank: 'SEABANK', kodeHp: 'HP-A-0057' },
  { nama: 'YOGI', namaBank: 'SEABANK', kodeHp: 'HP-A-0069' },
  { nama: 'ENDAR', namaBank: '', kodeHp: 'HP-A-0058' },
];

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === ',' || ch === ';') && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvText(csvText: string): BankInput[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const firstCells = parseCsvLine(lines[0]).map((c) => c.toUpperCase());
  const hasHeader =
    firstCells.includes('NAMA') ||
    firstCells.includes('NAMA BANK') ||
    firstCells.includes('KODE HP');

  let namaIdx = 0;
  let bankIdx = 1;
  let hpIdx = 2;

  if (hasHeader) {
    const n = firstCells.findIndex(
      (c) => c === 'NAMA' || (c.includes('NAMA') && !c.includes('BANK'))
    );
    const b = firstCells.findIndex((c) => c.includes('BANK'));
    const h = firstCells.findIndex((c) => c.includes('KODE') || c.includes('HP'));
    if (n !== -1) namaIdx = n;
    if (b !== -1) bankIdx = b;
    if (h !== -1) hpIdx = h;
  }

  const start = hasHeader ? 1 : 0;
  const parsed: BankInput[] = [];

  for (let i = start; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const nama = (cols[namaIdx] ?? '').trim();
    const namaBank = (cols[bankIdx] ?? '').trim();
    const kodeHp = (cols[hpIdx] ?? '').trim();
    if (!nama && !namaBank && !kodeHp) continue;
    parsed.push({ nama, namaBank, kodeHp });
  }

  return parsed;
}

export function normalizeTransactionType(raw: string): TransactionType {
  const up = (raw ?? '').trim().toUpperCase();
  if (
    up === 'KELUAR' ||
    up === 'OUT' ||
    up === 'DEBIT' ||
    up === 'PENGELUARAN' ||
    up.includes('KELUAR') ||
    /\bOUT\b/.test(up)
  ) {
    return 'KELUAR';
  }
  return 'MASUK';
}

export function formatTransactionTypeForSheet(jenis: TransactionType): 'IN' | 'OUT' {
  return jenis === 'KELUAR' ? 'OUT' : 'IN';
}

export function parseTransactionCsvText(csvText: string): TransactionInput[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const firstCells = parseCsvLine(lines[0]).map((c) => c.toUpperCase());
  const hasHeader =
    firstCells.some((c) => c.includes('NOMINAL')) ||
    firstCells.some((c) => c.includes('MASUK')) ||
    firstCells.some((c) => c.includes('IN / OUT') || c.includes('IN/OUT') || /\b(IN|OUT)\b/.test(c)) ||
    firstCells.some((c) => c.includes('KETERANGAN')) ||
    firstCells.includes('NAMA');

  let tglIdx = 0;
  let namaIdx = 1;
  let jenisIdx = 2;
  let bankIdx = 3;
  let hpIdx = 4;
  let nominalIdx = 5;
  let ketIdx = 6;

  if (hasHeader) {
    const used = new Set<number>();
    const find = (
      matchFn: (cell: string) => boolean,
      fallback: number
    ): number => {
      const idx = firstCells.findIndex((c, i) => !used.has(i) && matchFn(c));
      if (idx !== -1) {
        used.add(idx);
        return idx;
      }
      return fallback;
    };

    jenisIdx = find(
      (c) =>
        c.includes('IN/OUT') ||
        c.includes('IN / OUT') ||
        c.includes('IN-OUT') ||
        c.includes('IN OUT') ||
        c.includes('MASUK') ||
        c.includes('KELUAR') ||
        c.includes('JENIS') ||
        c.includes('TIPE') ||
        c.includes('ARUS') ||
        /\b(IN|OUT)\b/.test(c),
      2
    );
    tglIdx = find(
      (c) =>
        c === 'TANGGAL' ||
        c === 'TANGGAIL' ||
        c === 'TANGGL' ||
        c === 'TGL' ||
        c === 'DATE' ||
        c.includes('TANGGAL') ||
        c.includes('TANGGAIL') ||
        c.includes('TANGGL') ||
        c.includes('TGL'),
      0
    );
    bankIdx = find((c) => c.includes('BANK') || c.includes('REKENING'), 3);
    namaIdx = find((c) => (c === 'NAMA' || c.includes('NAMA') || c === 'NAME') && !c.includes('BANK'), 1);
    hpIdx = find((c) => c.includes('KODE HP') || c.includes('HP'), -1);
    nominalIdx = find((c) => c.includes('NOMINAL') || c.includes('JUMLAH') || c.includes('AMOUNT'), 5);
    ketIdx = find((c) => c.includes('KETERANGAN') || c.includes('CATATAN') || c.includes('NOTE'), 6);
  }

  const start = hasHeader ? 1 : 0;
  const parsed: TransactionInput[] = [];
  const today = getTodayIsoDate();

  for (let i = start; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 3) continue;

    const rawTanggal = (tglIdx >= 0 ? cols[tglIdx] ?? '' : '').trim();
    const tanggal = normalizeDateString(rawTanggal) || today;
    const nama = (namaIdx >= 0 ? cols[namaIdx] ?? '' : '').trim().toUpperCase();
    const namaBank = (bankIdx >= 0 ? cols[bankIdx] ?? '' : '').trim().toUpperCase();
    const kodeHp = (hpIdx >= 0 ? cols[hpIdx] ?? '' : '').trim().toUpperCase();
    const jenis = normalizeTransactionType(jenisIdx >= 0 ? cols[jenisIdx] ?? 'IN' : 'IN');
    const nominal = parseNominalInput(nominalIdx >= 0 ? cols[nominalIdx] ?? '0' : '0');
    const keterangan = (ketIdx >= 0 ? cols[ketIdx] ?? '' : '').trim();

    if (!nama && !namaBank && nominal === 0) continue;
    parsed.push({
      tanggal,
      nama,
      namaBank,
      kodeHp,
      jenis,
      nominal,
      keterangan,
    });
  }

  return parsed;
}

export async function loadInitialAttachedCsv(): Promise<BankRecord[]> {
  try {
    const res = await fetch('/assets/aistudio/BANK_DATA_ADV_21cdad5b');
    if (!res.ok) throw new Error('Gagal memuat berkas CSV awal');
    const text = await res.text();
    const rows = parseCsvText(text);
    const source = rows.length > 0 ? rows : FALLBACK_ATTACHED_RECORDS;
    return source.map((item, idx) => ({
      rowNumber: idx + 2,
      nama: item.nama,
      namaBank: item.namaBank,
      kodeHp: item.kodeHp,
    }));
  } catch {
    return FALLBACK_ATTACHED_RECORDS.map((item, idx) => ({
      rowNumber: idx + 2,
      nama: item.nama,
      namaBank: item.namaBank,
      kodeHp: item.kodeHp,
    }));
  }
}

function escapeCsvCell(value: string | number): string {
  const safe = String(value ?? '');
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportRecordsToCsv(
  records: BankRecord[],
  filename = 'BANK_DATA_ADV.csv'
): void {
  const header = ['NAMA', 'NAMA BANK', 'KODE HP'];
  const lines = [
    header.join(','),
    ...records.map((r) =>
      [r.nama, r.namaBank, r.kodeHp].map(escapeCsvCell).join(',')
    ),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function exportTransactionsToCsv(
  records: TransactionRecord[],
  filename = 'TRANSAKSI_BANK.csv'
): void {
  const header = [
    'TANGGAL',
    'NAMA',
    'IN / OUT',
    'NAMA BANK',
    'KODE HP',
    'NOMINAL',
    'KETERANGAN',
  ];
  const lines = [
    header.join(','),
    ...records.map((r) =>
      [
        r.tanggal,
        r.nama,
        formatTransactionTypeForSheet(r.jenis),
        r.namaBank,
        r.kodeHp,
        r.nominal,
        r.keterangan,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
