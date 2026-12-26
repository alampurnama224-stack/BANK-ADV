import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, X } from 'lucide-react';
import {
  BankRecord,
  composeKeteranganValue,
  CustomKeteranganOptions,
  formatNumberId,
  getKeteranganOptions,
  getTodayIsoDate,
  normalizeDateString,
  parseNominalInput,
  splitKeteranganValue,
  TransactionInput,
  TransactionRecord,
  TransactionType,
} from '../types/bank';

interface EditTransactionModalProps {
  transaction: TransactionRecord | null;
  bankRecords: BankRecord[];
  customOptions: CustomKeteranganOptions;
  onAddCustomOption: (jenis: TransactionType, label: string) => void;
  onClose: () => void;
  onSave: (record: TransactionRecord, updated: TransactionInput) => void;
}

export const EditTransactionModal: React.FC<EditTransactionModalProps> = ({
  transaction,
  bankRecords,
  customOptions,
  onAddCustomOption,
  onClose,
  onSave,
}) => {
  const [tanggal, setTanggal] = useState('');
  const [nama, setNama] = useState('');
  const [namaBank, setNamaBank] = useState('');
  const [kodeHp, setKodeHp] = useState('');
  const [jenis, setJenis] = useState<TransactionType>('MASUK');
  const [nominal, setNominal] = useState<number>(0);
  const [kategoriKeterangan, setKategoriKeterangan] = useState<string>('PENCAIRAN MP');
  const [catatanTambahan, setCatatanTambahan] = useState<string>('');
  const [isAddingOption, setIsAddingOption] = useState(false);
  const [newOptionLabel, setNewOptionLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (transaction) {
      setTanggal(normalizeDateString(transaction.tanggal) || getTodayIsoDate());
      setNama(transaction.nama.trim().replace(/\s+/g, ' ').toUpperCase());
      setNamaBank(transaction.namaBank.trim().replace(/\s+/g, ' ').toUpperCase());
      setKodeHp(transaction.kodeHp.trim().replace(/\s+/g, ' ').toUpperCase());
      setJenis(transaction.jenis);
      setNominal(transaction.nominal);
      const parsed = splitKeteranganValue(
        transaction.keterangan,
        transaction.jenis,
        customOptions
      );
      setKategoriKeterangan(parsed.kategori);
      setCatatanTambahan(parsed.catatan);
      setIsAddingOption(false);
      setNewOptionLabel('');
      setError(null);
    }
    // Only reset form state when a different transaction row is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transaction]);

  const keteranganOptions = useMemo(
    () => getKeteranganOptions(jenis, customOptions),
    [jenis, customOptions]
  );

  const uniqueNames = useMemo(() => {
    const list = bankRecords
      .map((r) => r.nama.trim().toUpperCase())
      .filter(Boolean);
    if (transaction?.nama && !list.includes(transaction.nama.toUpperCase())) {
      list.push(transaction.nama.toUpperCase());
    }
    return Array.from(new Set(list)).sort((a, b) => a.localeCompare(b, 'id'));
  }, [bankRecords, transaction]);

  const uniqueBanks = useMemo(() => {
    const list = bankRecords
      .map((r) => r.namaBank.trim().toUpperCase())
      .filter(Boolean);
    if (
      transaction?.namaBank &&
      !list.includes(transaction.namaBank.toUpperCase())
    ) {
      list.push(transaction.namaBank.toUpperCase());
    }
    return Array.from(new Set(list)).sort((a, b) => a.localeCompare(b, 'id'));
  }, [bankRecords, transaction]);

  const uniqueHpCodes = useMemo(() => {
    const list = bankRecords
      .map((r) => r.kodeHp.trim().toUpperCase())
      .filter(Boolean);
    if (transaction?.kodeHp && !list.includes(transaction.kodeHp.toUpperCase())) {
      list.push(transaction.kodeHp.toUpperCase());
    }
    return Array.from(new Set(list)).sort();
  }, [bankRecords, transaction]);

  if (!transaction) return null;

  const handleNameChange = (selectedName: string) => {
    const normalizedName = selectedName.trim().replace(/\s+/g, ' ').toUpperCase();
    setNama(normalizedName);
    if (!normalizedName) {
      setNamaBank('');
      setKodeHp('');
      return;
    }

    const matches = bankRecords.filter(
      (r) => r.nama.trim().replace(/\s+/g, ' ').toUpperCase() === normalizedName
    );
    if (matches.length > 0) {
      const preferred =
        matches.find((m) => m.namaBank.trim()) || matches[0];
      setNamaBank(preferred.namaBank.trim().replace(/\s+/g, ' ').toUpperCase());
      setKodeHp(preferred.kodeHp.trim().replace(/\s+/g, ' ').toUpperCase());
    } else {
      setNamaBank('');
      setKodeHp('');
    }
  };

  const handleJenisChange = (nextJenis: TransactionType) => {
    const currentFullKeterangan = composeKeteranganValue(
      kategoriKeterangan,
      catatanTambahan
    );
    setJenis(nextJenis);
    const nextOptions = getKeteranganOptions(nextJenis, customOptions);
    const reparsed = splitKeteranganValue(
      currentFullKeterangan,
      nextJenis,
      customOptions
    );
    if (reparsed.kategori !== 'LAINNYA') {
      setKategoriKeterangan(reparsed.kategori);
      setCatatanTambahan(reparsed.catatan);
    } else {
      setKategoriKeterangan(nextOptions[0] ?? 'LAINNYA');
    }
    setIsAddingOption(false);
    setNewOptionLabel('');
    setError(null);
  };

  const handleSaveNewOption = () => {
    const cleaned = newOptionLabel.trim().toUpperCase();
    if (!cleaned) return;
    onAddCustomOption(jenis, cleaned);
    setKategoriKeterangan(cleaned);
    setNewOptionLabel('');
    setIsAddingOption(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nama.trim()) {
      setError('Nama wajib dipilih.');
      return;
    }
    if (nominal <= 0) {
      setError('Nominal harus lebih besar dari Rp 0.');
      return;
    }
    const composed = composeKeteranganValue(kategoriKeterangan, catatanTambahan);
    if (!composed) {
      setError('Keterangan wajib dipilih atau diisi.');
      return;
    }
    onSave(transaction, {
      tanggal: normalizeDateString(tanggal) || getTodayIsoDate(),
      nama: nama.trim().toUpperCase(),
      namaBank: namaBank.trim().toUpperCase(),
      kodeHp: kodeHp.trim().toUpperCase(),
      jenis,
      nominal,
      keterangan: composed,
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-tx-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2
              id="edit-tx-title"
              className="text-base font-semibold text-slate-900"
            >
              Edit Transaksi Bank
            </h2>
            <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
              Baris #{transaction.rowNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup form edit"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="edit-tx-tanggal"
                className="block text-xs font-medium text-slate-700"
              >
                Tanggal
              </label>
              <input
                id="edit-tx-tanggal"
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700">
                Posisi Dana (IN / OUT)
              </span>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleJenisChange('MASUK')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md border px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    jenis === 'MASUK'
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />
                  <span>IN · MASUK</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleJenisChange('KELUAR')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md border px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    jenis === 'KELUAR'
                      ? 'border-red-600 bg-red-50 text-red-700'
                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                  <span>OUT · KELUAR</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="edit-tx-nama"
                className="block text-xs font-medium text-slate-700"
              >
                Nama (Bank Data)
              </label>
              <select
                id="edit-tx-nama"
                value={nama}
                onChange={(e) => handleNameChange(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="">— Pilih Nama —</option>
                {uniqueNames.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-tx-bank"
                className="block text-xs font-medium text-slate-700"
              >
                Nama Bank (Bank Data)
              </label>
              <select
                id="edit-tx-bank"
                value={namaBank}
                onChange={(e) => setNamaBank(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="">— Pilih Nama Bank —</option>
                {uniqueBanks.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="edit-tx-nominal"
                className="block text-xs font-medium text-slate-700"
              >
                Nominal (Rp)
              </label>
              <div className="relative mt-1">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-500">
                  Rp
                </span>
                <input
                  id="edit-tx-nominal"
                  type="text"
                  inputMode="numeric"
                  value={nominal > 0 ? formatNumberId(nominal) : ''}
                  onChange={(e) => setNominal(parseNominalInput(e.target.value))}
                  className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-tx-hp"
                className="block text-xs font-medium text-slate-700"
              >
                Kode HP
              </label>
              <select
                id="edit-tx-hp"
                value={kodeHp}
                onChange={(e) => setKodeHp(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="">— Pilih Kode HP —</option>
                {uniqueHpCodes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="edit-tx-kategori"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Keterangan ({jenis === 'MASUK' ? 'Masuk' : 'Keluar'})
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingOption((prev) => !prev);
                      setNewOptionLabel('');
                    }}
                    className="text-[11px] font-medium text-teal-700 hover:underline whitespace-nowrap"
                  >
                    {isAddingOption ? 'Tutup' : '+ Tambah'}
                  </button>
                </div>
                <select
                  id="edit-tx-kategori"
                  value={kategoriKeterangan}
                  onChange={(e) => setKategoriKeterangan(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  {keteranganOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  <option value="LAINNYA">LAINNYA (Manual)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-tx-ket"
                  className="block text-xs font-medium text-slate-700"
                >
                  {kategoriKeterangan === 'LAINNYA'
                    ? 'Keterangan Manual'
                    : 'Catatan Tambahan (Opsional)'}
                </label>
                <input
                  id="edit-tx-ket"
                  type="text"
                  value={catatanTambahan}
                  onChange={(e) => setCatatanTambahan(e.target.value)}
                  placeholder={
                    kategoriKeterangan === 'LAINNYA'
                      ? 'Ketik keterangan...'
                      : 'Catatan opsional...'
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>

            {isAddingOption && (
              <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 p-2.5">
                <input
                  type="text"
                  value={newOptionLabel}
                  onChange={(e) => setNewOptionLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveNewOption();
                    }
                  }}
                  placeholder={`Pilihan ${jenis === 'MASUK' ? 'Uang Masuk' : 'Uang Keluar'} baru...`}
                  className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveNewOption}
                  disabled={!newOptionLabel.trim()}
                  className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-40 whitespace-nowrap"
                >
                  Simpan
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 whitespace-nowrap"
            >
              Lanjut Konfirmasi
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
