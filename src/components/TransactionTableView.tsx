import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpDown,
  ArrowUpRight,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BankRecord,
  CustomKeteranganOptions,
  DeletedTransactionRecord,
  formatRemainingRetention,
  formatRupiah,
  formatShortDateTime,
  getKeteranganOptions,
  getTodayIsoDate,
  TransactionColumnMapping,
  TransactionInput,
  TransactionRecord,
  TransactionTypeFilter,
} from '../types/bank';
import {
  exportTransactionsToCsv,
  formatTransactionTypeForSheet,
  parseTransactionCsvText,
} from '../lib/csv';
import { columnIndexToLetter } from '../lib/sheets';

interface TransactionTableViewProps {
  bankRecords: BankRecord[];
  transactions: TransactionRecord[];
  deletedTransactions: DeletedTransactionRecord[];
  isLoading: boolean;
  isConnectedToSheet: boolean;
  spreadsheetUrl?: string;
  sheetTitle: string;
  activeTabName: string;
  activeTrashTabName?: string;
  txColumnMapping?: TransactionColumnMapping;
  onRequestFixInOutColumn?: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  typeFilter: TransactionTypeFilter;
  onTypeFilterChange: (f: TransactionTypeFilter) => void;
  bankFilter: string;
  onBankFilterChange: (b: string) => void;
  nameFilter: string;
  onNameFilterChange: (n: string) => void;
  categoryFilter: string;
  onCategoryFilterChange: (c: string) => void;
  customOptions: CustomKeteranganOptions;
  onRefresh: () => void;
  onEditTransaction: (tx: TransactionRecord) => void;
  onToggleTransactionType: (tx: TransactionRecord) => void;
  onDeleteTransaction: (tx: TransactionRecord) => void;
  onRestoreDeletedTransaction: (item: DeletedTransactionRecord) => void;
  onPermanentDeleteTransaction: (item: DeletedTransactionRecord) => void;
  onImportCsvRows: (rows: TransactionInput[], filename: string) => void;
  onNavigateInput: () => void;
}

type SortField = 'rowNumber' | 'tanggal' | 'nama' | 'namaBank' | 'nominal';
type SortDir = 'asc' | 'desc';

export const TransactionTableView: React.FC<TransactionTableViewProps> = ({
  bankRecords,
  transactions,
  deletedTransactions,
  isLoading,
  isConnectedToSheet,
  spreadsheetUrl,
  sheetTitle,
  activeTabName,
  activeTrashTabName,
  txColumnMapping,
  onRequestFixInOutColumn,
  searchQuery,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
  bankFilter,
  onBankFilterChange,
  nameFilter,
  onNameFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  customOptions,
  onRefresh,
  onEditTransaction,
  onToggleTransactionType,
  onDeleteTransaction,
  onRestoreDeletedTransaction,
  onPermanentDeleteTransaction,
  onImportCsvRows,
  onNavigateInput,
}) => {
  const [activeView, setActiveView] = useState<'active' | 'trash'>('active');
  const [sortField, setSortField] = useState<SortField>('rowNumber');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hasEmptyDates = useMemo(
    () => transactions.some((t) => !t.tanggal.trim()),
    [transactions]
  );

  const sortedDeletedTransactions = useMemo(
    () =>
      [...deletedTransactions].sort(
        (a, b) => Date.parse(b.deletedAt) - Date.parse(a.deletedAt)
      ),
    [deletedTransactions]
  );

  const uniqueBanks = useMemo(
    () =>
      Array.from(
        new Set([
          ...bankRecords.map((r) => r.namaBank.trim().toUpperCase()),
          ...transactions.map((t) => t.namaBank.trim().toUpperCase()),
        ].filter(Boolean))
      ).sort(),
    [bankRecords, transactions]
  );

  const uniqueNames = useMemo(
    () =>
      Array.from(
        new Set([
          ...bankRecords.map((r) => r.nama.trim().toUpperCase()),
          ...transactions.map((t) => t.nama.trim().toUpperCase()),
        ].filter(Boolean))
      ).sort((a, b) => a.localeCompare(b, 'id')),
    [bankRecords, transactions]
  );

  const allCategoryChoices = useMemo(() => {
    const base =
      typeFilter === 'MASUK'
        ? getKeteranganOptions('MASUK', customOptions)
        : typeFilter === 'KELUAR'
        ? getKeteranganOptions('KELUAR', customOptions)
        : [
            ...getKeteranganOptions('MASUK', customOptions),
            ...getKeteranganOptions('KELUAR', customOptions),
          ];
    const fromData = transactions
      .filter((t) => typeFilter === 'ALL' || t.jenis === typeFilter)
      .map((t) => t.keterangan.trim().toUpperCase())
      .filter(Boolean);
    return Array.from(new Set([...base, ...fromData]));
  }, [customOptions, typeFilter, transactions]);

  const matchesDateRange = (tanggal: string): boolean => {
    const clean = (tanggal || '').trim();
    if (dateFrom && (!clean || clean < dateFrom)) return false;
    if (dateTo && (!clean || clean > dateTo)) return false;
    return true;
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = transactions.filter((tx) => {
      if (!matchesDateRange(tx.tanggal)) return false;
      if (typeFilter !== 'ALL' && tx.jenis !== typeFilter) return false;
      if (bankFilter && tx.namaBank.trim().toUpperCase() !== bankFilter.toUpperCase())
        return false;
      if (nameFilter && tx.nama.trim().toUpperCase() !== nameFilter.toUpperCase())
        return false;
      if (categoryFilter) {
        const ketUp = tx.keterangan.trim().toUpperCase();
        if (!ketUp.startsWith(categoryFilter.toUpperCase())) return false;
      }
      if (q) {
        const inOut = formatTransactionTypeForSheet(tx.jenis);
        const hay =
          `${tx.tanggal} ${tx.nama} ${inOut} ${tx.namaBank} ${tx.kodeHp} ${tx.jenis} ${tx.keterangan} ${tx.nominal}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...matched].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'rowNumber') {
        cmp = a.rowNumber - b.rowNumber;
      } else if (sortField === 'nominal') {
        cmp = a.nominal - b.nominal;
      } else {
        cmp = a[sortField].localeCompare(b[sortField], 'id');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    transactions,
    dateFrom,
    dateTo,
    searchQuery,
    typeFilter,
    bankFilter,
    nameFilter,
    categoryFilter,
    sortField,
    sortDir,
  ]);

  const totals = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    filtered.forEach((tx) => {
      if (tx.jenis === 'MASUK') masuk += tx.nominal;
      else keluar += tx.nominal;
    });
    return { masuk, keluar, net: masuk - keluar };
  }, [filtered]);

  // Per-name recap & grand total across all names (respects type/bank/category filters, keeps all names clickable)
  const { perNameSummary, grandTotalAllNames } = useMemo(() => {
    const map = new Map<
      string,
      {
        nama: string;
        banks: Set<string>;
        kodeHp: string;
        txCount: number;
        totalMasuk: number;
        totalKeluar: number;
        totalSaldo: number;
      }
    >();

    // Seed every name from Master Bank Data so all names are visible even with 0 tx
    bankRecords.forEach((r) => {
      const namaKey = r.nama.trim().toUpperCase();
      if (!namaKey) return;
      const existing = map.get(namaKey) || {
        nama: namaKey,
        banks: new Set<string>(),
        kodeHp: r.kodeHp.trim().toUpperCase(),
        txCount: 0,
        totalMasuk: 0,
        totalKeluar: 0,
        totalSaldo: 0,
      };
      if (r.namaBank.trim()) existing.banks.add(r.namaBank.trim().toUpperCase());
      if (!existing.kodeHp && r.kodeHp.trim()) {
        existing.kodeHp = r.kodeHp.trim().toUpperCase();
      }
      map.set(namaKey, existing);
    });

    // Aggregate transactions (applying date, type, bank, category filters so totals reflect active view)
    transactions.forEach((tx) => {
      if (!matchesDateRange(tx.tanggal)) return;
      if (typeFilter !== 'ALL' && tx.jenis !== typeFilter) return;
      if (bankFilter && tx.namaBank.trim().toUpperCase() !== bankFilter.toUpperCase())
        return;
      if (categoryFilter) {
        const ketUp = tx.keterangan.trim().toUpperCase();
        if (!ketUp.startsWith(categoryFilter.toUpperCase())) return;
      }

      const namaKey = tx.nama.trim().toUpperCase() || 'TANPA NAMA';
      const existing = map.get(namaKey) || {
        nama: namaKey,
        banks: new Set<string>(),
        kodeHp: tx.kodeHp.trim().toUpperCase(),
        txCount: 0,
        totalMasuk: 0,
        totalKeluar: 0,
        totalSaldo: 0,
      };
      if (tx.namaBank.trim()) existing.banks.add(tx.namaBank.trim().toUpperCase());
      if (!existing.kodeHp && tx.kodeHp.trim()) {
        existing.kodeHp = tx.kodeHp.trim().toUpperCase();
      }
      existing.txCount += 1;
      if (tx.jenis === 'MASUK') existing.totalMasuk += tx.nominal;
      else existing.totalKeluar += tx.nominal;
      existing.totalSaldo = existing.totalMasuk - existing.totalKeluar;
      map.set(namaKey, existing);
    });

    const rows = Array.from(map.values())
      .map((entry) => ({
        ...entry,
        bankLabel: Array.from(entry.banks).join(', '),
      }))
      .sort(
        (a, b) =>
          b.txCount - a.txCount ||
          b.totalSaldo - a.totalSaldo ||
          a.nama.localeCompare(b.nama, 'id')
      );

    const grand = rows.reduce(
      (acc, r) => ({
        totalNames: acc.totalNames + 1,
        totalTxCount: acc.totalTxCount + r.txCount,
        totalMasuk: acc.totalMasuk + r.totalMasuk,
        totalKeluar: acc.totalKeluar + r.totalKeluar,
        totalSaldo: acc.totalSaldo + r.totalSaldo,
      }),
      {
        totalNames: 0,
        totalTxCount: 0,
        totalMasuk: 0,
        totalKeluar: 0,
        totalSaldo: 0,
      }
    );

    return { perNameSummary: rows, grandTotalAllNames: grand };
  }, [
    bankRecords,
    transactions,
    dateFrom,
    dateTo,
    typeFilter,
    bankFilter,
    categoryFilter,
  ]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    typeFilter !== 'ALL' ||
    Boolean(bankFilter) ||
    Boolean(nameFilter) ||
    Boolean(categoryFilter);

  const handleSetTodayFilter = () => {
    const today = getTodayIsoDate();
    setDateFrom(today);
    setDateTo(today);
  };

  const handleSetThisMonthFilter = () => {
    const today = getTodayIsoDate();
    const [year, month] = today.split('-');
    setDateFrom(`${year}-${month}-01`);
    setDateTo(today);
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'nominal' || field === 'rowNumber' ? 'desc' : 'asc');
    }
  };

  const handleCsvSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseTransactionCsvText(text);
      if (parsed.length === 0) {
        setImportError(
          'Berkas CSV transaksi kosong atau kolom tidak dikenali (TANGGAL, NAMA, IN / OUT, NAMA BANK, KODE HP, NOMINAL, KETERANGAN).'
        );
        return;
      }
      setImportError(null);
      onImportCsvRows(parsed, file.name);
    } catch {
      setImportError('Gagal membaca berkas CSV transaksi.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Filtered Cashflow Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white">
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500">
            Total Masuk {nameFilter ? `(${nameFilter})` : '(Semua Nama)'}
          </p>
          <p className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
            {formatRupiah(totals.masuk)}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500">
            Total Keluar {nameFilter ? `(${nameFilter})` : '(Semua Nama)'}
          </p>
          <p className="mt-1 font-mono text-lg font-semibold text-red-600 tabular-nums">
            {formatRupiah(totals.keluar)}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500">
            Total Saldo {nameFilter ? `(${nameFilter})` : '(Terfilter)'}
          </p>
          <p
            className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
              totals.net >= 0 ? 'text-slate-900' : 'text-red-600'
            }`}
          >
            {formatRupiah(totals.net)}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500">
            Total Saldo Semua Nama ({grandTotalAllNames.totalNames} nama)
          </p>
          <p
            className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
              grandTotalAllNames.totalSaldo >= 0 ? 'text-teal-800' : 'text-red-600'
            }`}
          >
            {formatRupiah(grandTotalAllNames.totalSaldo)}
          </p>
        </div>
      </div>

      {/* Per-Name Summary Table (Every Name + Count + Masuk + Keluar + Total Saldo + Grand Total) */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Rekap Saldo Setiap Nama
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Total jumlah transaksi, uang masuk, uang keluar, dan total saldo per nama · Klik nama untuk memfilter riwayat transaksi
            </p>
          </div>
          {nameFilter && (
            <button
              type="button"
              onClick={() => onNameFilterChange('')}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
            >
              Tampilkan semua nama
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 pl-6 pr-3">Nama</th>
                <th className="py-2.5 px-3">Bank · Kode HP</th>
                <th className="py-2.5 px-3 text-right">Jumlah Transaksi</th>
                <th className="py-2.5 px-3 text-right">Total Masuk</th>
                <th className="py-2.5 px-3 text-right">Total Keluar</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Total Saldo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {perNameSummary.map((row) => {
                const isSelected =
                  nameFilter.trim().toUpperCase() === row.nama.toUpperCase();
                return (
                  <tr
                    key={row.nama}
                    onClick={() =>
                      onNameFilterChange(isSelected ? '' : row.nama)
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-teal-50/70 hover:bg-teal-50'
                        : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-2.5 pl-6 pr-3 font-medium text-slate-900 whitespace-nowrap">
                      <span className={isSelected ? 'text-teal-800 font-semibold' : ''}>
                        {row.nama}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-500 whitespace-nowrap">
                      <span>{row.bankLabel || 'Bank belum diisi'}</span>
                      {row.kodeHp && (
                        <>
                          <span aria-hidden="true" className="mx-1.5 text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">{row.kodeHp}</span>
                        </>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {row.txCount} transaksi
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatRupiah(row.totalMasuk)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs text-red-600 tabular-nums whitespace-nowrap">
                      {formatRupiah(row.totalKeluar)}
                    </td>
                    <td
                      className={`py-2.5 pl-3 pr-6 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        row.totalSaldo >= 0 ? 'text-slate-900' : 'text-red-600'
                      }`}
                    >
                      {formatRupiah(row.totalSaldo)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-xs">
                <td className="py-3 pl-6 pr-3 text-slate-900 whitespace-nowrap">
                  TOTAL SEMUA NAMA ({grandTotalAllNames.totalNames})
                </td>
                <td className="py-3 px-3 text-slate-500">—</td>
                <td className="py-3 px-3 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                  {grandTotalAllNames.totalTxCount} transaksi
                </td>
                <td className="py-3 px-3 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                  {formatRupiah(grandTotalAllNames.totalMasuk)}
                </td>
                <td className="py-3 px-3 text-right font-mono text-red-600 tabular-nums whitespace-nowrap">
                  {formatRupiah(grandTotalAllNames.totalKeluar)}
                </td>
                <td
                  className={`py-3 pl-3 pr-6 text-right font-mono text-sm font-bold tabular-nums whitespace-nowrap ${
                    grandTotalAllNames.totalSaldo >= 0
                      ? 'text-teal-800'
                      : 'text-red-600'
                  }`}
                >
                  {formatRupiah(grandTotalAllNames.totalSaldo)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Main Transaction History & Deleted Archive Section */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1 rounded-md bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveView('active')}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeView === 'active'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Riwayat Transaksi ({transactions.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveView('trash')}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeView === 'trash'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Riwayat Hapus · 7 Hari ({deletedTransactions.length})
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {activeView === 'active'
                ? isConnectedToSheet
                  ? `${sheetTitle} · Tab ${activeTabName} · ${transactions.length} transaksi${nameFilter ? ` · Filter: ${nameFilter}` : ''}`
                  : `Mode Sesi Lokal · ${transactions.length} transaksi${nameFilter ? ` · Filter: ${nameFilter}` : ''}`
                : isConnectedToSheet
                ? `${sheetTitle} · Database Tab ${activeTrashTabName || 'Riwayat Hapus'} · Otomatis terhapus permanen setelah 7 hari`
                : 'Database Riwayat Hapus Lokal · Otomatis terhapus permanen setelah 7 hari (1 minggu)'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeView === 'active' && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Impor CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportTransactionsToCsv(
                      filtered,
                      `${(sheetTitle || 'TRANSAKSI_BANK').replace(/\s+/g, '_')}_TRANSAKSI.csv`
                    )
                  }
                  disabled={filtered.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Ekspor CSV</span>
                </button>
              </>
            )}

            {isConnectedToSheet && (
              <>
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isLoading}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                  />
                  <span>Sinkronkan</span>
                </button>
                {spreadsheetUrl && (
                  <a
                    href={spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 hover:border-teal-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Buka Sheet</span>
                  </a>
                )}
              </>
            )}
          </div>
        </div>

        {activeView === 'active' &&
          isConnectedToSheet &&
          txColumnMapping &&
          (txColumnMapping.jenisIndex !== 2 ||
            txColumnMapping.tanggalIndex !== 0 ||
            hasEmptyDates) &&
          onRequestFixInOutColumn && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50/70 px-6 py-3">
              <p className="text-xs text-amber-900">
                {txColumnMapping.tanggalIndex < 0 || hasEmptyDates ? (
                  <>
                    Sebagian data di tab{' '}
                    <span className="font-semibold">{activeTabName}</span> belum memiliki{' '}
                    <span className="font-semibold">Tanggal</span> di Kolom A atau{' '}
                    <span className="font-semibold">IN / OUT</span> di Kolom C. Rapikan agar semua baris memiliki Tanggal dan IN / OUT lengkap.
                  </>
                ) : (
                  <>
                    Kolom <span className="font-semibold">IN / OUT</span> di tab{' '}
                    <span className="font-semibold">{activeTabName}</span> saat ini berada di{' '}
                    <span className="font-mono font-semibold">
                      Kolom {columnIndexToLetter(txColumnMapping.jenisIndex)}
                    </span>
                    , bukan Kolom C. Rapikan agar Kolom A = TANGGAL dan Kolom C = IN / OUT.
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={onRequestFixInOutColumn}
                className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                Rapikan Tanggal &amp; IN / OUT
              </button>
            </div>
          )}

        {activeView === 'trash' ? (
          <>
            <div className="border-b border-slate-200 bg-slate-50/60 px-6 py-3 text-xs text-slate-600">
              Setiap transaksi yang dihapus otomatis masuk ke database{' '}
              <span className="font-semibold text-slate-900">Riwayat Hapus</span> selama{' '}
              <span className="font-semibold text-slate-900">7 hari (1 minggu)</span>. Setelah melewati 7 hari, data akan otomatis terhapus permanen. Anda masih dapat memulihkan transaksi selama belum kadaluwarsa.
            </div>

            {sortedDeletedTransactions.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <p className="text-sm font-semibold text-slate-900">
                  Riwayat Hapus kosong
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Transaksi yang Anda hapus dari Riwayat Transaksi akan tersimpan di sini selama 7 hari sebelum terhapus otomatis.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-2.5 pl-6 pr-3">Tanggal</th>
                      <th className="py-2.5 px-3">Nama</th>
                      <th className="py-2.5 px-3">IN / OUT</th>
                      <th className="py-2.5 px-3">Nama Bank</th>
                      <th className="py-2.5 px-3">Keterangan</th>
                      <th className="py-2.5 px-3 text-right">Nominal</th>
                      <th className="py-2.5 px-3">Batas Simpan (7 Hari)</th>
                      <th className="py-2.5 pl-3 pr-6 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sortedDeletedTransactions.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-2.5 pl-6 pr-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {item.tanggal || '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">
                            {item.nama || '—'}
                          </div>
                          {item.kodeHp && (
                            <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {item.kodeHp}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              item.jenis === 'MASUK'
                                ? 'text-emerald-700'
                                : 'text-red-600'
                            }`}
                          >
                            {item.jenis === 'MASUK' ? (
                              <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span className="font-mono">
                              {formatTransactionTypeForSheet(item.jenis)}
                            </span>
                            <span className="font-normal opacity-80">
                              ({item.jenis === 'MASUK' ? 'Masuk' : 'Keluar'})
                            </span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {item.namaBank || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 max-w-xs truncate">
                          {item.keterangan || '—'}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                            item.jenis === 'MASUK'
                              ? 'text-emerald-700'
                              : 'text-red-600'
                          }`}
                        >
                          {item.jenis === 'MASUK' ? '+' : '-'}
                          {formatRupiah(item.nominal)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
                            {formatRemainingRetention(item.deletedAt, item.expiresAt)}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                            Dihapus {formatShortDateTime(item.deletedAt)}
                          </div>
                        </td>
                        <td className="py-2.5 pl-3 pr-6 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onRestoreDeletedTransaction(item)}
                              className="inline-flex items-center gap-1 rounded border border-teal-700 bg-white px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50 transition-colors whitespace-nowrap"
                              title="Pulihkan transaksi kembali ke Riwayat Transaksi"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Pulihkan</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onPermanentDeleteTransaction(item)}
                              className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors"
                              aria-label={`Hapus permanen transaksi ${item.nama}`}
                              title="Hapus permanen sekarang"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/50 px-6 py-3 text-xs text-slate-500 rounded-b-lg">
              <span className="tabular-nums">
                Total {sortedDeletedTransactions.length} transaksi di Riwayat Hapus
              </span>
              <span>
                Otomatis terhapus permanen setelah 7 hari dari tanggal penghapusan
              </span>
            </div>
          </>
        ) : (
          <>
            {importError && (
              <div className="border-b border-red-200 bg-red-50 px-6 py-3 text-xs text-red-700">
                {importError}
              </div>
            )}

        {/* Filter Bar: Date Range + Masuk/Keluar + Keterangan + Nama + Bank + Search */}
        <div className="space-y-3 border-b border-slate-200 bg-slate-50/60 px-6 py-3.5">
          {/* Row 1: Date Filter + Masuk/Keluar + Keterangan */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="filter-date-from"
                className="text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                Tanggal
              </label>
              <input
                id="filter-date-from"
                type="date"
                aria-label="Dari Tanggal"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
              />
              <span className="text-xs text-slate-400">s/d</span>
              <input
                id="filter-date-to"
                type="date"
                aria-label="Sampai Tanggal"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSetTodayFilter}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={handleSetThisMonthFilter}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Bulan Ini
              </button>
            </div>

            <div className="inline-flex items-center gap-1 rounded-md bg-slate-200/70 p-0.5">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'MASUK', label: 'Masuk' },
                  { id: 'KELUAR', label: 'Keluar' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTypeFilterChange(tab.id)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    typeFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter Keterangan"
              value={categoryFilter}
              onChange={(e) => onCategoryFilterChange(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="">Semua Keterangan</option>
              {allCategoryChoices.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Row 2: Search + Nama + Bank + Reset */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Cari nama, bank, keterangan, atau nominal..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>

            <select
              aria-label="Filter Nama"
              value={nameFilter}
              onChange={(e) => onNameFilterChange(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="">Semua Nama</option>
              {uniqueNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Nama Bank"
              value={bankFilter}
              onChange={(e) => onBankFilterChange(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="">Semua Bank</option>
              {uniqueBanks.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                  onSearchChange('');
                  onTypeFilterChange('ALL');
                  onBankFilterChange('');
                  onNameFilterChange('');
                  onCategoryFilterChange('');
                }}
                className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
              >
                Reset filter
              </button>
            )}
          </div>
        </div>

        {/* Table Body */}
        {isLoading ? (
          <div className="divide-y divide-slate-100">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-4 px-6 py-3">
                <div className="h-4 w-20 rounded bg-slate-100" />
                <div className="h-4 w-24 rounded bg-slate-100" />
                <div className="h-4 w-24 rounded bg-slate-100" />
                <div className="h-4 w-40 rounded bg-slate-100" />
                <div className="ml-auto h-4 w-28 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : transactions.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Belum ada data transaksi tercatat
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Mulai catat mutasi Masuk / Keluar melalui formulir Input Transaksi
              dengan dropdown Nama &amp; Nama Bank dari Bank Data.
            </p>
            <button
              type="button"
              onClick={onNavigateInput}
              className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Input Transaksi Pertama</span>
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              Tidak ada transaksi yang cocok dengan filter
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Reset filter untuk menampilkan seluruh {transactions.length} transaksi.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-6 pr-3">
                    <button
                      type="button"
                      onClick={() => handleSort('tanggal')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>Tanggal</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleSort('nama')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>Nama</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">IN / OUT</th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleSort('namaBank')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>Nama Bank</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">Keterangan</th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('nominal')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>Nominal</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2.5 pl-3 pr-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((tx) => (
                  <tr
                    key={tx.queueId ?? tx.rowNumber}
                    className={`transition-colors ${
                      tx.isPendingSync
                        ? 'bg-amber-50/40 hover:bg-amber-50/70'
                        : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-2.5 pl-6 pr-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      <div>{tx.tanggal || '—'}</div>
                      {tx.isPendingSync && (
                        <div className="font-sans text-[11px] font-medium text-amber-700">
                          Antrean Offline
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">
                        {tx.nama || '—'}
                      </div>
                      {tx.kodeHp && (
                        <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {tx.kodeHp}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onToggleTransactionType(tx)}
                        title={`Klik untuk ubah ke ${tx.jenis === 'MASUK' ? 'OUT (Keluar)' : 'IN (Masuk)'}`}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          tx.jenis === 'MASUK'
                            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100'
                            : 'border-red-200 bg-red-50/70 text-red-600 hover:bg-red-100'
                        }`}
                      >
                        {tx.jenis === 'MASUK' ? (
                          <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="font-mono">
                          {formatTransactionTypeForSheet(tx.jenis)}
                        </span>
                        <span className="font-normal opacity-80">
                          ({tx.jenis === 'MASUK' ? 'Masuk' : 'Keluar'})
                        </span>
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {tx.namaBank || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 max-w-xs truncate">
                      {tx.keterangan || '—'}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        tx.jenis === 'MASUK'
                          ? 'text-emerald-700'
                          : 'text-red-600'
                      }`}
                    >
                      {tx.jenis === 'MASUK' ? '+' : '-'}
                      {formatRupiah(tx.nominal)}
                    </td>
                    <td className="py-2.5 pl-3 pr-6 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-teal-600 hover:bg-teal-50 hover:text-teal-700 transition-colors whitespace-nowrap"
                          aria-label={`Edit transaksi ${tx.nama}`}
                          title="Edit transaksi (ubah IN/OUT, nominal, keterangan)"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx)}
                          className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors"
                          aria-label={`Hapus transaksi ${tx.nama}`}
                          title="Hapus transaksi"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/50 px-6 py-3 text-xs text-slate-500 rounded-b-lg">
          <span className="tabular-nums">
            Menampilkan {filtered.length} dari {transactions.length} transaksi
          </span>
          <span>
            {isConnectedToSheet
              ? 'Semua perubahan transaksi tersimpan ke Google Sheets setelah konfirmasi'
              : 'Hubungkan Google Sheets untuk sinkronisasi permanen'}
          </span>
        </div>
          </>
        )}
      </section>
    </div>
  );
};
