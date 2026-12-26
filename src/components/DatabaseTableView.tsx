import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BankInput,
  BankRecord,
  CompletenessFilter,
} from '../types/bank';
import { exportRecordsToCsv, parseCsvText } from '../lib/csv';

interface DatabaseTableViewProps {
  records: BankRecord[];
  isLoading: boolean;
  isConnectedToSheet: boolean;
  spreadsheetUrl?: string;
  sheetTitle: string;
  activeTabName: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  bankFilter: string;
  onBankFilterChange: (b: string) => void;
  hpFilter: string;
  onHpFilterChange: (hp: string) => void;
  completenessFilter: CompletenessFilter;
  onCompletenessFilterChange: (f: CompletenessFilter) => void;
  onRefresh: () => void;
  onEditRecord: (record: BankRecord) => void;
  onDeleteRecord: (record: BankRecord) => void;
  onImportCsvRows: (rows: BankInput[], filename: string) => void;
  onNavigateInput: () => void;
}

type SortField = 'rowNumber' | 'nama' | 'namaBank' | 'kodeHp';
type SortDir = 'asc' | 'desc';

export const DatabaseTableView: React.FC<DatabaseTableViewProps> = ({
  records,
  isLoading,
  isConnectedToSheet,
  spreadsheetUrl,
  sheetTitle,
  activeTabName,
  searchQuery,
  onSearchChange,
  bankFilter,
  onBankFilterChange,
  hpFilter,
  onHpFilterChange,
  completenessFilter,
  onCompletenessFilterChange,
  onRefresh,
  onEditRecord,
  onDeleteRecord,
  onImportCsvRows,
  onNavigateInput,
}) => {
  const [sortField, setSortField] = useState<SortField>('rowNumber');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uniqueBanks = useMemo(
    () =>
      Array.from(
        new Set(records.map((r) => r.namaBank.trim()).filter(Boolean))
      ).sort(),
    [records]
  );

  const uniqueHpCodes = useMemo(
    () =>
      Array.from(
        new Set(records.map((r) => r.kodeHp.trim()).filter(Boolean))
      ).sort(),
    [records]
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matched = records.filter((row) => {
      const isComplete =
        Boolean(row.nama.trim()) &&
        Boolean(row.namaBank.trim()) &&
        Boolean(row.kodeHp.trim());

      if (completenessFilter === 'complete' && !isComplete) return false;
      if (completenessFilter === 'incomplete' && isComplete) return false;

      if (bankFilter && row.namaBank.trim() !== bankFilter) return false;
      if (hpFilter && row.kodeHp.trim() !== hpFilter) return false;

      if (q) {
        const hay = `${row.nama} ${row.namaBank} ${row.kodeHp} ${row.rowNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    return [...matched].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'rowNumber') {
        cmp = a.rowNumber - b.rowNumber;
      } else {
        cmp = a[sortField].localeCompare(b[sortField], 'id');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    records,
    searchQuery,
    bankFilter,
    hpFilter,
    completenessFilter,
    sortField,
    sortDir,
  ]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    Boolean(bankFilter) ||
    Boolean(hpFilter) ||
    completenessFilter !== 'all';

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const handleCsvFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseCsvText(text);
      if (parsed.length === 0) {
        setImportError(
          'Berkas CSV kosong atau tidak memiliki kolom NAMA, NAMA BANK, KODE HP yang valid.'
        );
        return;
      }
      setImportError(null);
      onImportCsvRows(parsed, file.name);
    } catch {
      setImportError('Gagal membaca berkas CSV yang dipilih.');
    }
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Database Data Bank
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isConnectedToSheet
              ? `${sheetTitle} · Tab ${activeTabName} · ${records.length} baris`
              : `Pratinjau CSV Lokal · ${records.length} baris`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleCsvFileSelected}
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
              exportRecordsToCsv(
                filteredRecords,
                `${(sheetTitle || 'BANK_DATA_ADV').replace(/\s+/g, '_')}.csv`
              )
            }
            disabled={filteredRecords.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Ekspor CSV</span>
          </button>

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

      {importError && (
        <div className="border-b border-red-200 bg-red-50 px-6 py-3 text-xs text-red-700">
          {importError}
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50/60 px-6 py-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari nama, nama bank, atau kode HP..."
            className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          />
        </div>

        {/* Segmented Completeness Filter */}
        <div className="inline-flex items-center gap-1 rounded-md bg-slate-200/70 p-0.5">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'complete', label: 'Lengkap' },
              { id: 'incomplete', label: 'Bank Kosong' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onCompletenessFilterChange(tab.id)}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                completenessFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter Nama Bank"
          value={bankFilter}
          onChange={(e) => onBankFilterChange(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-teal-700 focus:outline-none"
        >
          <option value="">Semua Bank</option>
          {uniqueBanks.map((bank) => (
            <option key={bank} value={bank}>
              {bank}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter Kode HP"
          value={hpFilter}
          onChange={(e) => onHpFilterChange(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs font-medium text-slate-700 focus:border-teal-700 focus:outline-none"
        >
          <option value="">Semua Kode HP</option>
          {uniqueHpCodes.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              onSearchChange('');
              onBankFilterChange('');
              onHpFilterChange('');
              onCompletenessFilterChange('all');
            }}
            className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline whitespace-nowrap shrink-0"
          >
            Reset filter
          </button>
        )}
      </div>

      {/* Table Content */}
      {isLoading ? (
        <div className="divide-y divide-slate-100">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-4 px-6 py-3">
              <div className="h-4 w-8 rounded bg-slate-100" />
              <div className="h-4 w-32 rounded bg-slate-100" />
              <div className="h-4 w-28 rounded bg-slate-100" />
              <div className="h-4 w-24 rounded bg-slate-100" />
              <div className="ml-auto h-4 w-16 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : records.length === 0 ? (
        <div className="px-6 py-16 text-center">
          <p className="text-sm font-semibold text-slate-900">
            Database masih kosong
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tambahkan data bank pertama atau impor berkas CSV Anda.
          </p>
          <button
            type="button"
            onClick={onNavigateInput}
            className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Data Bank</span>
          </button>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900">
            Tidak ada baris yang cocok dengan filter
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Ubah kata kunci pencarian atau reset filter untuk melihat semua {records.length}{' '}
            baris.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 pl-6 pr-3 w-20">
                  <button
                    type="button"
                    onClick={() => handleSort('rowNumber')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Baris</span>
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
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => handleSort('kodeHp')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Kode HP</span>
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3">Kelengkapan</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.map((row) => {
                const isComplete =
                  Boolean(row.nama.trim()) &&
                  Boolean(row.namaBank.trim()) &&
                  Boolean(row.kodeHp.trim());
                return (
                  <tr
                    key={row.rowNumber}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-2.5 pl-6 pr-3 font-mono text-xs text-slate-400 tabular-nums">
                      #{row.rowNumber}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {row.nama || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {row.namaBank ? (
                        row.namaBank
                      ) : (
                        <span className="text-amber-700 font-medium">
                          Belum diisi
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-700 tabular-nums">
                      {row.kodeHp || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-medium">
                      {isComplete ? (
                        <span className="text-emerald-700">Lengkap</span>
                      ) : (
                        <span className="text-amber-700">Perlu dilengkapi</span>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 pr-6 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onEditRecord(row)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-teal-700 transition-colors"
                          aria-label={`Edit ${row.nama}`}
                          title="Edit baris"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(row)}
                          className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors"
                          aria-label={`Hapus ${row.nama}`}
                          title="Hapus baris"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/50 px-6 py-3 text-xs text-slate-500 rounded-b-lg">
        <span className="tabular-nums">
          Menampilkan {filteredRecords.length} dari {records.length} entri
        </span>
        <span>
          {isConnectedToSheet
            ? 'Semua perubahan disinkronkan dengan Google Sheets setelah konfirmasi'
            : 'Hubungkan Google Sheets untuk sinkronisasi cloud otomatis'}
        </span>
      </div>
    </section>
  );
};
