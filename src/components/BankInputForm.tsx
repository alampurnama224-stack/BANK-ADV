import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Upload, Check } from 'lucide-react';
import { BankInput, BankRecord, COMMON_BANKS } from '../types/bank';
import { parseCsvText } from '../lib/csv';

interface BankInputFormProps {
  existingRecords: BankRecord[];
  isConnectedToSheet: boolean;
  sheetTitle: string;
  activeTabName: string;
  onSubmitSingle: (input: BankInput) => void;
  onSubmitBatch: (inputs: BankInput[]) => void;
  onOpenSheetSettings: () => void;
}

export const BankInputForm: React.FC<BankInputFormProps> = ({
  existingRecords,
  isConnectedToSheet,
  sheetTitle,
  activeTabName,
  onSubmitSingle,
  onSubmitBatch,
  onOpenSheetSettings,
}) => {
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [nama, setNama] = useState('');
  const [namaBank, setNamaBank] = useState('');
  const [kodeHp, setKodeHp] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Batch staging queue
  const [batchQueue, setBatchQueue] = useState<BankInput[]>([]);
  const [pasteText, setPasteText] = useState('');

  const suggestedBanks = useMemo(() => {
    const fromData = existingRecords
      .map((r) => r.namaBank.trim().toUpperCase())
      .filter(Boolean);
    const merged = Array.from(new Set([...fromData, ...COMMON_BANKS]));
    return merged.slice(0, 12);
  }, [existingRecords]);

  const suggestedHpCodes = useMemo(() => {
    const fromData = existingRecords
      .map((r) => r.kodeHp.trim().toUpperCase())
      .filter(Boolean);
    return Array.from(new Set(fromData)).sort();
  }, [existingRecords]);

  const validateSingle = (): BankInput | null => {
    if (!nama.trim()) {
      setFormError('Nama pemilik rekening wajib diisi.');
      return null;
    }
    if (!kodeHp.trim()) {
      setFormError('Kode HP wajib diisi (contoh: HP-A-0058).');
      return null;
    }
    setFormError(null);
    return {
      nama: nama.trim().toUpperCase(),
      namaBank: namaBank.trim().toUpperCase(),
      kodeHp: kodeHp.trim().toUpperCase(),
    };
  };

  const handleSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = validateSingle();
    if (!valid) return;
    onSubmitSingle(valid);
    setNama('');
    setNamaBank('');
    setKodeHp('');
  };

  const handleAddToQueue = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = validateSingle();
    if (!valid) return;
    setBatchQueue((prev) => [...prev, valid]);
    setNama('');
    setNamaBank('');
  };

  const handleParsePaste = () => {
    if (!pasteText.trim()) return;
    const normalized = pasteText.replace(/\t/g, ',');
    const parsed = parseCsvText(normalized);
    if (parsed.length === 0) {
      setFormError('Format teks tidak dikenali. Gunakan format: NAMA, NAMA BANK, KODE HP');
      return;
    }
    setFormError(null);
    setBatchQueue((prev) => [...prev, ...parsed]);
    setPasteText('');
  };

  const handleRemoveFromQueue = (idx: number) => {
    setBatchQueue((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveBatch = () => {
    if (batchQueue.length === 0) return;
    onSubmitBatch(batchQueue);
    setBatchQueue([]);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Form Card */}
      <section className="lg:col-span-7 rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Formulir Input Data Bank
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Data otomatis diformat huruf kapital agar konsisten dengan struktur spreadsheet
            </p>
          </div>

          {/* Interactive Mode Switcher */}
          <div className="inline-flex items-center gap-1 rounded-md bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('single');
                setFormError(null);
              }}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'single'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Input Satuan
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('batch');
                setFormError(null);
              }}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'batch'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Input Massal ({batchQueue.length})
            </button>
          </div>
        </div>

        <form
          onSubmit={mode === 'single' ? handleSingleSubmit : handleAddToQueue}
          className="p-6 space-y-5"
        >
          {formError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div>
            <label
              htmlFor="input-nama"
              className="block text-sm font-medium text-slate-800"
            >
              Nama Pemilik <span className="text-red-600">*</span>
            </label>
            <input
              id="input-nama"
              type="text"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Contoh: EKI, DELI, ENDAR"
              autoComplete="off"
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="input-bank"
                className="block text-sm font-medium text-slate-800"
              >
                Nama Bank
              </label>
              <span className="text-xs text-slate-400">
                Opsional jika belum ditentukan
              </span>
            </div>
            <input
              id="input-bank"
              type="text"
              list="bank-suggestions"
              value={namaBank}
              onChange={(e) => setNamaBank(e.target.value)}
              placeholder="Contoh: SEABANK, BLUE BCA, BSI"
              autoComplete="off"
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            <datalist id="bank-suggestions">
              {suggestedBanks.map((bank) => (
                <option key={bank} value={bank} />
              ))}
            </datalist>

            {/* Quick Bank Selector Buttons */}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {suggestedBanks.slice(0, 7).map((bank) => {
                const isSelected = namaBank.trim().toUpperCase() === bank;
                return (
                  <button
                    key={bank}
                    type="button"
                    onClick={() => setNamaBank(bank)}
                    className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'border-teal-700 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {bank}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="input-kode-hp"
              className="block text-sm font-medium text-slate-800"
            >
              Kode HP <span className="text-red-600">*</span>
            </label>
            <input
              id="input-kode-hp"
              type="text"
              list="hp-suggestions"
              value={kodeHp}
              onChange={(e) => setKodeHp(e.target.value)}
              placeholder="Contoh: HP-A-0058"
              autoComplete="off"
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            <datalist id="hp-suggestions">
              {suggestedHpCodes.map((code) => (
                <option key={code} value={code} />
              ))}
            </datalist>

            {suggestedHpCodes.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {suggestedHpCodes.slice(0, 6).map((code) => {
                  const isSelected = kodeHp.trim().toUpperCase() === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setKodeHp(code)}
                      className={`rounded border px-2.5 py-1 font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'border-teal-700 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                      }`}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => {
                setNama('');
                setNamaBank('');
                setKodeHp('');
                setFormError(null);
              }}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Bersihkan
            </button>

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>
                {mode === 'single'
                  ? isConnectedToSheet
                    ? 'Simpan ke Google Sheets'
                    : 'Tambah ke Daftar Lokal'
                  : 'Tambahkan ke Antrean'}
              </span>
            </button>
          </div>
        </form>

        {/* Batch Paste & Queue Panel */}
        {mode === 'batch' && (
          <div className="border-t border-slate-200 px-6 py-5 space-y-4 bg-slate-50/50 rounded-b-lg">
            <div>
              <label
                htmlFor="batch-paste"
                className="block text-sm font-medium text-slate-800"
              >
                Atau tempel beberapa baris sekaligus (CSV / salin dari Excel)
              </label>
              <textarea
                id="batch-paste"
                rows={3}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'BUDI,SEABANK,HP-A-0070\nSARI,BSI,HP-A-0070'}
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleParsePaste}
                  disabled={!pasteText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Urai ke Antrean</span>
                </button>
              </div>
            </div>

            {batchQueue.length > 0 && (
              <div className="space-y-3 border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    Antrean Siap Disimpan ({batchQueue.length} baris)
                  </span>
                  <button
                    type="button"
                    onClick={() => setBatchQueue([])}
                    className="text-xs text-slate-500 hover:text-red-600"
                  >
                    Kosongkan
                  </button>
                </div>

                <div className="max-h-52 overflow-y-auto rounded-md border border-slate-200 bg-white divide-y divide-slate-100">
                  {batchQueue.map((item, idx) => (
                    <div
                      key={`${item.nama}-${idx}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-slate-400 tabular-nums">
                          {idx + 1}.
                        </span>
                        <span className="font-medium text-slate-900 truncate">
                          {item.nama}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-slate-600 truncate">
                          {item.namaBank || 'Bank Kosong'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono text-slate-700">
                          {item.kodeHp}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveFromQueue(idx)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        aria-label="Hapus dari antrean"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveBatch}
                    className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Check className="h-4 w-4" />
                    <span>
                      Simpan {batchQueue.length} Baris ke{' '}
                      {isConnectedToSheet ? 'Google Sheets' : 'Daftar Lokal'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Right Column: Target Database Context & Latest Entries */}
      <aside className="lg:col-span-5 space-y-6">
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Tujuan Penyimpanan Database
          </h3>

          {isConnectedToSheet ? (
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Status</dt>
                <dd className="font-medium text-emerald-700">
                  Terhubung ke Google Sheets
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2">
                <dt className="text-slate-500 shrink-0">Spreadsheet</dt>
                <dd className="font-medium text-slate-900 truncate">{sheetTitle}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2">
                <dt className="text-slate-500 shrink-0">Tab Aktif</dt>
                <dd className="font-mono text-xs font-medium text-slate-900">
                  {activeTabName}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Baris Berikutnya</dt>
                <dd className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                  Baris #{existingRecords.length + 2}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-slate-600 leading-relaxed">
                Saat ini Anda berada di <span className="font-medium text-slate-900">Mode Pratinjau Lokal</span>.
                Hubungkan akun Google Anda untuk menyimpan setiap input secara permanen
                langsung ke file Google Sheets Anda.
              </p>
              <button
                type="button"
                onClick={onOpenSheetSettings}
                className="w-full rounded-md border border-teal-700 bg-white px-4 py-2 text-sm font-medium text-teal-700 hover:bg-teal-50 transition-colors whitespace-nowrap"
              >
                Hubungkan Google Sheets
              </button>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-6 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">
              5 Entri Terakhir di Database
            </h3>
          </div>
          {existingRecords.length === 0 ? (
            <p className="px-6 py-8 text-center text-xs text-slate-500">
              Belum ada data tercatat.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {existingRecords
                .slice(-5)
                .reverse()
                .map((row) => (
                  <div
                    key={row.rowNumber}
                    className="flex items-center justify-between gap-3 px-6 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900">
                        {row.nama || '—'}
                      </span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-300">
                        ·
                      </span>
                      <span
                        className={
                          row.namaBank ? 'text-slate-600' : 'text-amber-700'
                        }
                      >
                        {row.namaBank || 'Bank Kosong'}
                      </span>
                    </div>
                    <span className="font-mono text-slate-500 tabular-nums shrink-0">
                      {row.kodeHp || '—'}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </section>
      </aside>
    </div>
  );
};
