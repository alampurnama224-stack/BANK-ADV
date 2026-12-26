import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { formatTransactionTypeForSheet } from '../lib/csv';
import {
  BankRecord,
  composeKeteranganValue,
  CustomKeteranganOptions,
  formatNumberId,
  formatRupiah,
  getKeteranganOptions,
  getTodayIsoDate,
  parseNominalInput,
  TransactionInput,
  TransactionRecord,
  TransactionType,
  TransactionTypeFilter,
} from '../types/bank';

interface TransactionInputFormProps {
  bankRecords: BankRecord[];
  recentTransactions: TransactionRecord[];
  customOptions: CustomKeteranganOptions;
  onAddCustomOption: (jenis: TransactionType, label: string) => void;
  isConnectedToSheet: boolean;
  isOfflineQueueMode: boolean;
  offlineQueueCount: number;
  sheetTitle: string;
  activeTransactionTab: string;
  onSubmitSingle: (input: TransactionInput) => void;
  onSubmitBatch: (inputs: TransactionInput[]) => void;
  onEditTransaction: (tx: TransactionRecord) => void;
  onToggleTransactionType: (tx: TransactionRecord) => void;
  onOpenSheetSettings: () => void;
  onNavigateBankData: () => void;
}

const QUICK_NOMINALS = [
  { label: '+100rb', value: 100_000 },
  { label: '+500rb', value: 500_000 },
  { label: '+1jt', value: 1_000_000 },
  { label: '+5jt', value: 5_000_000 },
];

export const TransactionInputForm: React.FC<TransactionInputFormProps> = ({
  bankRecords,
  recentTransactions,
  customOptions,
  onAddCustomOption,
  isConnectedToSheet,
  isOfflineQueueMode,
  offlineQueueCount,
  sheetTitle,
  activeTransactionTab,
  onSubmitSingle,
  onSubmitBatch,
  onEditTransaction,
  onToggleTransactionType,
  onOpenSheetSettings,
  onNavigateBankData,
}) => {
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [tanggal, setTanggal] = useState(getTodayIsoDate());
  const [nama, setNama] = useState('');
  const [namaBank, setNamaBank] = useState('');
  const [kodeHp, setKodeHp] = useState('');
  const [jenis, setJenis] = useState<TransactionType>('MASUK');
  const [nominal, setNominal] = useState<number>(0);
  const [kategoriKeterangan, setKategoriKeterangan] = useState<string>('PENCAIRAN MP');
  const [catatanTambahan, setCatatanTambahan] = useState<string>('');
  const [isAddingOption, setIsAddingOption] = useState(false);
  const [newOptionLabel, setNewOptionLabel] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [batchQueue, setBatchQueue] = useState<TransactionInput[]>([]);

  // Filters for the Riwayat Input Transaksi side panel
  const [historyDate, setHistoryDate] = useState<string>('');
  const [historyType, setHistoryType] = useState<TransactionTypeFilter>('ALL');
  const [historyKeterangan, setHistoryKeterangan] = useState<string>('');

  const normalizeKey = (val: string) =>
    val.trim().replace(/\s+/g, ' ').toUpperCase();

  // Dropdown options strictly sourced from Master Bank Data
  const uniqueNames = useMemo(() => {
    const names = bankRecords
      .map((r) => normalizeKey(r.nama))
      .filter(Boolean);
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b, 'id'));
  }, [bankRecords]);

  const uniqueBanks = useMemo(() => {
    const banks = bankRecords
      .map((r) => normalizeKey(r.namaBank))
      .filter(Boolean);
    return Array.from(new Set(banks)).sort((a, b) => a.localeCompare(b, 'id'));
  }, [bankRecords]);

  const uniqueHpCodes = useMemo(() => {
    const codes = bankRecords
      .map((r) => normalizeKey(r.kodeHp))
      .filter(Boolean);
    return Array.from(new Set(codes)).sort();
  }, [bankRecords]);

  // Records matching currently selected NAMA
  const matchingRecordsForName = useMemo(() => {
    if (!nama) return [];
    const target = normalizeKey(nama);
    return bankRecords.filter((r) => normalizeKey(r.nama) === target);
  }, [bankRecords, nama]);

  // Registered banks for the selected NAMA in Master Bank Data
  const registeredBanksForName = useMemo(() => {
    return Array.from(
      new Set(
        matchingRecordsForName
          .map((r) => normalizeKey(r.namaBank))
          .filter(Boolean)
      )
    );
  }, [matchingRecordsForName]);

  const otherBanks = useMemo(() => {
    const regSet = new Set(registeredBanksForName);
    return uniqueBanks.filter((b) => !regSet.has(b));
  }, [uniqueBanks, registeredBanksForName]);

  // Keep Nama Bank & Kode HP automatically synced whenever Nama or Master Bank Data changes
  useEffect(() => {
    if (!nama) return;
    if (matchingRecordsForName.length === 0) return;

    const preferred =
      matchingRecordsForName.find((m) => normalizeKey(m.namaBank)) ||
      matchingRecordsForName[0];
    setNamaBank(normalizeKey(preferred.namaBank));
    setKodeHp(normalizeKey(preferred.kodeHp));
  }, [nama, matchingRecordsForName]);

  const keteranganOptions = useMemo(
    () => getKeteranganOptions(jenis, customOptions),
    [jenis, customOptions]
  );

  const handleJenisChange = (nextJenis: TransactionType) => {
    setJenis(nextJenis);
    const nextOptions = getKeteranganOptions(nextJenis, customOptions);
    setKategoriKeterangan(nextOptions[0] ?? 'LAINNYA');
    setIsAddingOption(false);
    setNewOptionLabel('');
    setFormError(null);
  };

  const handleSaveNewOption = () => {
    const cleaned = newOptionLabel.trim().toUpperCase();
    if (!cleaned) return;
    onAddCustomOption(jenis, cleaned);
    setKategoriKeterangan(cleaned);
    setNewOptionLabel('');
    setIsAddingOption(false);
    setFormError(null);
  };

  // When NAMA dropdown changes, ALWAYS auto-update NAMA BANK and KODE HP from Master Bank Data
  const handleNameChange = (selectedName: string) => {
    const normalizedName = normalizeKey(selectedName);
    setNama(normalizedName);
    setFormError(null);

    if (!normalizedName) {
      setNamaBank('');
      setKodeHp('');
      return;
    }

    const matches = bankRecords.filter(
      (r) => normalizeKey(r.nama) === normalizedName
    );
    if (matches.length > 0) {
      const preferred =
        matches.find((m) => normalizeKey(m.namaBank)) || matches[0];
      setNamaBank(normalizeKey(preferred.namaBank));
      setKodeHp(normalizeKey(preferred.kodeHp));
    } else {
      setNamaBank('');
      setKodeHp('');
    }
  };

  // When NAMA BANK dropdown changes, sync KODE HP if a matching (NAMA + BANK) record exists
  const handleBankChange = (selectedBank: string) => {
    const normalizedBank = normalizeKey(selectedBank);
    setNamaBank(normalizedBank);
    setFormError(null);
    if (nama && normalizedBank) {
      const exact = bankRecords.find(
        (r) =>
          normalizeKey(r.nama) === normalizeKey(nama) &&
          normalizeKey(r.namaBank) === normalizedBank
      );
      if (exact && normalizeKey(exact.kodeHp)) {
        setKodeHp(normalizeKey(exact.kodeHp));
      }
    }
  };

  const validateForm = (): TransactionInput | null => {
    if (!tanggal.trim()) {
      setFormError('Tanggal transaksi wajib diisi.');
      return null;
    }
    if (!nama.trim()) {
      setFormError('Pilih Nama dari dropdown Bank Data.');
      return null;
    }
    if (!namaBank.trim()) {
      setFormError('Pilih Nama Bank dari dropdown Bank Data.');
      return null;
    }
    if (nominal <= 0) {
      setFormError('Nominal harus lebih besar dari Rp 0.');
      return null;
    }
    const composedKeterangan = composeKeteranganValue(
      kategoriKeterangan,
      catatanTambahan
    );
    if (!composedKeterangan) {
      setFormError('Keterangan transaksi wajib dipilih atau diisi.');
      return null;
    }
    setFormError(null);
    return {
      tanggal: tanggal.trim(),
      nama: nama.trim().toUpperCase(),
      namaBank: namaBank.trim().toUpperCase(),
      kodeHp: kodeHp.trim().toUpperCase(),
      jenis,
      nominal,
      keterangan: composedKeterangan,
    };
  };

  const resetTransactionFields = () => {
    setNominal(0);
    setCatatanTambahan('');
    setFormError(null);
  };

  const handleSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = validateForm();
    if (!valid) return;
    onSubmitSingle(valid);
    resetTransactionFields();
  };

  const handleAddToQueue = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = validateForm();
    if (!valid) return;
    setBatchQueue((prev) => [...prev, valid]);
    resetTransactionFields();
  };

  const handleSaveBatch = () => {
    if (batchQueue.length === 0) return;
    onSubmitBatch(batchQueue);
    setBatchQueue([]);
  };

  const batchSummary = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    batchQueue.forEach((item) => {
      if (item.jenis === 'MASUK') masuk += item.nominal;
      else keluar += item.nominal;
    });
    return { masuk, keluar, net: masuk - keluar };
  }, [batchQueue]);

  const historyCategoryChoices = useMemo(() => {
    const base =
      historyType === 'MASUK'
        ? getKeteranganOptions('MASUK', customOptions)
        : historyType === 'KELUAR'
        ? getKeteranganOptions('KELUAR', customOptions)
        : [
            ...getKeteranganOptions('MASUK', customOptions),
            ...getKeteranganOptions('KELUAR', customOptions),
          ];
    const fromData = recentTransactions
      .filter((t) => historyType === 'ALL' || t.jenis === historyType)
      .map((t) => t.keterangan.trim().toUpperCase())
      .filter(Boolean);
    return Array.from(new Set([...base, ...fromData]));
  }, [historyType, customOptions, recentTransactions]);

  const filteredHistory = useMemo(() => {
    return [...recentTransactions]
      .reverse()
      .filter((tx) => {
        if (historyDate && tx.tanggal.trim() !== historyDate) return false;
        if (historyType !== 'ALL' && tx.jenis !== historyType) return false;
        if (historyKeterangan) {
          const ketUp = tx.keterangan.trim().toUpperCase();
          if (!ketUp.startsWith(historyKeterangan.toUpperCase())) return false;
        }
        return true;
      });
  }, [recentTransactions, historyDate, historyType, historyKeterangan]);

  const historySummary = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    filteredHistory.forEach((tx) => {
      if (tx.jenis === 'MASUK') masuk += tx.nominal;
      else keluar += tx.nominal;
    });
    return { masuk, keluar, net: masuk - keluar };
  }, [filteredHistory]);

  const hasHistoryFilter =
    Boolean(historyDate) || historyType !== 'ALL' || Boolean(historyKeterangan);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Transaction Input Form */}
      <section className="lg:col-span-7 rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Formulir Input Data Transaksi Bank
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Dropdown Nama dan Nama Bank tersinkronisasi langsung dengan Master Bank Data
            </p>
          </div>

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

          {/* Row 1: Tanggal + Jenis Masuk/Keluar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="tx-tanggal"
                className="block text-sm font-medium text-slate-800"
              >
                Tanggal <span className="text-red-600">*</span>
              </label>
              <input
                id="tx-tanggal"
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-800">
                Masuk / Keluar <span className="text-red-600">*</span>
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleJenisChange('MASUK')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    jenis === 'MASUK'
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <ArrowDownLeft className="h-4 w-4 shrink-0" />
                  <span>MASUK</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleJenisChange('KELUAR')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    jenis === 'KELUAR'
                      ? 'border-red-600 bg-red-50 text-red-700'
                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <ArrowUpRight className="h-4 w-4 shrink-0" />
                  <span>KELUAR</span>
                </button>
              </div>
            </div>
          </div>

          {/* Row 2: Dropdown NAMA + Dropdown NAMA BANK (from Bank Data) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="tx-nama"
                  className="block text-sm font-medium text-slate-800"
                >
                  Nama <span className="text-red-600">*</span>
                </label>
                <button
                  type="button"
                  onClick={onNavigateBankData}
                  className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
                >
                  Kelola Bank Data
                </button>
              </div>
              <select
                id="tx-nama"
                value={nama}
                onChange={(e) => handleNameChange(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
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
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="tx-bank"
                  className="block text-sm font-medium text-slate-800"
                >
                  Nama Bank <span className="text-red-600">*</span>
                </label>
                {nama && registeredBanksForName.length > 0 && (
                  <span className="text-xs text-teal-700 font-medium whitespace-nowrap">
                    Otomatis dari Master Data
                  </span>
                )}
              </div>
              <select
                id="tx-bank"
                value={namaBank}
                onChange={(e) => handleBankChange(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              >
                <option value="">— Pilih Nama Bank —</option>
                {registeredBanksForName.length > 0 ? (
                  <>
                    <optgroup label={`Bank Terdaftar (${nama})`}>
                      {registeredBanksForName.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </optgroup>
                    {otherBanks.length > 0 && (
                      <optgroup label="Bank Lain di Master Data">
                        {otherBanks.map((bank) => (
                          <option key={bank} value={bank}>
                            {bank}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </>
                ) : (
                  uniqueBanks.map((bank) => (
                    <option key={bank} value={bank}>
                      {bank}
                    </option>
                  ))
                )}
              </select>
              {nama && registeredBanksForName.length === 0 && (
                <p className="mt-1 text-xs text-amber-700">
                  {nama} belum memiliki bank di Master Bank Data — silakan pilih bank di atas.
                </p>
              )}
            </div>
          </div>

          {/* Row 3: Nominal + Kode HP (Auto-filled from Bank Data) */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-7">
              <label
                htmlFor="tx-nominal"
                className="block text-sm font-medium text-slate-800"
              >
                Nominal (Rp) <span className="text-red-600">*</span>
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-medium text-slate-500">
                  Rp
                </span>
                <input
                  id="tx-nominal"
                  type="text"
                  inputMode="numeric"
                  value={nominal > 0 ? formatNumberId(nominal) : ''}
                  onChange={(e) => setNominal(parseNominalInput(e.target.value))}
                  placeholder="0"
                  autoComplete="off"
                  className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_NOMINALS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setNominal((prev) => prev + preset.value)}
                    className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                  >
                    {preset.label}
                  </button>
                ))}
                {nominal > 0 && (
                  <button
                    type="button"
                    onClick={() => setNominal(0)}
                    className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-500 hover:text-red-600 transition-colors whitespace-nowrap shrink-0"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <div className="sm:col-span-5">
              <label
                htmlFor="tx-kode-hp"
                className="block text-sm font-medium text-slate-800"
              >
                Kode HP
              </label>
              <select
                id="tx-kode-hp"
                value={kodeHp}
                onChange={(e) => setKodeHp(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              >
                <option value="">— Otomatis / Pilih HP —</option>
                {uniqueHpCodes.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-slate-400">
                Terisi otomatis saat Nama dipilih
              </p>
            </div>
          </div>

          {/* Row 4: Keterangan (Adaptive Dropdown + Add New Option + Optional Note) */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="tx-kategori"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Keterangan ({jenis === 'MASUK' ? 'Uang Masuk' : 'Uang Keluar'}){' '}
                    <span className="text-red-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingOption((prev) => !prev);
                      setNewOptionLabel('');
                    }}
                    className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    {isAddingOption ? 'Tutup' : '+ Tambah Pilihan'}
                  </button>
                </div>
                <select
                  id="tx-kategori"
                  value={kategoriKeterangan}
                  onChange={(e) => {
                    setKategoriKeterangan(e.target.value);
                    setFormError(null);
                  }}
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                >
                  {keteranganOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  <option value="LAINNYA">LAINNYA (Ketik Manual)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="tx-catatan"
                  className="block text-sm font-medium text-slate-800"
                >
                  {kategoriKeterangan === 'LAINNYA'
                    ? 'Isi Keterangan Manual'
                    : 'Catatan Tambahan (Opsional)'}
                  {kategoriKeterangan === 'LAINNYA' && (
                    <span className="text-red-600"> *</span>
                  )}
                </label>
                <input
                  id="tx-catatan"
                  type="text"
                  value={catatanTambahan}
                  onChange={(e) => setCatatanTambahan(e.target.value)}
                  placeholder={
                    kategoriKeterangan === 'LAINNYA'
                      ? 'Ketik keterangan transaksi...'
                      : jenis === 'MASUK'
                      ? 'Contoh: Shopee, Tokopedia, TikTok'
                      : 'Contoh: Supplier A, Periode Des'
                  }
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>
            </div>

            {/* Inline Manual New Option Input */}
            {isAddingOption && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50 p-3">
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
                  placeholder={
                    jenis === 'MASUK'
                      ? 'Tambah pilihan Uang Masuk baru (contoh: MODAL, REFUND)...'
                      : 'Tambah pilihan Uang Keluar baru (contoh: BIAYA ADS, OPERASIONAL)...'
                  }
                  className="flex-1 min-w-[200px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveNewOption}
                  disabled={!newOptionLabel.trim()}
                  className="rounded-md bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  Simpan Pilihan
                </button>
              </div>
            )}

            {/* Quick-select buttons for active transaction type */}
            <div className="flex flex-wrap gap-1.5">
              {keteranganOptions.map((opt) => {
                const isSelected = kategoriKeterangan === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setKategoriKeterangan(opt);
                      setFormError(null);
                    }}
                    className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? jenis === 'MASUK'
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                          : 'border-red-600 bg-red-50 text-red-700'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setIsAddingOption(true);
                  setNewOptionLabel('');
                }}
                className="rounded border border-dashed border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-700 hover:border-teal-600 hover:bg-teal-50 transition-colors whitespace-nowrap shrink-0"
              >
                + Pilihan Baru
              </button>
            </div>
          </div>

          {/* Form Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => {
                setNama('');
                setNamaBank('');
                setKodeHp('');
                setNominal(0);
                setKategoriKeterangan(
                  getKeteranganOptions(jenis, customOptions)[0] ?? 'LAINNYA'
                );
                setCatatanTambahan('');
                setIsAddingOption(false);
                setNewOptionLabel('');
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
                  ? isConnectedToSheet && !isOfflineQueueMode
                    ? 'Simpan ke Google Sheets'
                    : 'Simpan ke Mode Offline (Tunggu)'
                  : 'Tambahkan ke Antrean'}
              </span>
            </button>
          </div>
        </form>

        {/* Batch Staging Queue */}
        {mode === 'batch' && (
          <div className="border-t border-slate-200 bg-slate-50/50 px-6 py-5 space-y-4 rounded-b-lg">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Antrean Transaksi Siap Disimpan ({batchQueue.length} baris)
              </span>
              {batchQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBatchQueue([])}
                  className="text-xs text-slate-500 hover:text-red-600"
                >
                  Kosongkan antrean
                </button>
              )}
            </div>

            {batchQueue.length === 0 ? (
              <p className="rounded-md border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-xs text-slate-500">
                Isi formulir di atas lalu klik &quot;Tambahkan ke Antrean&quot; untuk
                mengumpulkan beberapa transaksi sebelum disimpan sekaligus ke Google Sheets.
              </p>
            ) : (
              <>
                <div className="max-h-60 overflow-y-auto rounded-md border border-slate-200 bg-white divide-y divide-slate-100">
                  {batchQueue.map((item, idx) => (
                    <div
                      key={`${item.nama}-${idx}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="font-mono text-slate-400 tabular-nums">
                            {idx + 1}.
                          </span>
                          <span className="font-semibold text-slate-900">
                            {item.nama}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="text-slate-700">{item.namaBank}</span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span
                            className={`font-semibold ${
                              item.jenis === 'MASUK'
                                ? 'text-emerald-700'
                                : 'text-red-600'
                            }`}
                          >
                            {item.jenis}
                          </span>
                        </div>
                        <p className="mt-0.5 text-slate-500 truncate">
                          {item.tanggal} · {item.keterangan}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatRupiah(item.nominal)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setBatchQueue((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="p-1 text-slate-400 hover:text-red-600"
                          aria-label="Hapus dari antrean"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
                    <span className="text-emerald-700 font-medium">
                      Masuk: {formatRupiah(batchSummary.masuk)}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="text-red-600 font-medium">
                      Keluar: {formatRupiah(batchSummary.keluar)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveBatch}
                    className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Check className="h-4 w-4" />
                    <span>
                      Simpan {batchQueue.length} Transaksi
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* Right Column: Live Destination & Recent Transactions */}
      <aside className="lg:col-span-5 space-y-6">
        <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Tujuan Penyimpanan Google Sheets
          </h3>

          {isConnectedToSheet && !isOfflineQueueMode ? (
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Status</dt>
                <dd className="font-medium text-emerald-700">
                  Terhubung ke Google Sheets
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2">
                <dt className="text-slate-500 shrink-0">Spreadsheet</dt>
                <dd className="font-medium text-slate-900 truncate">
                  {sheetTitle}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2">
                <dt className="text-slate-500 shrink-0">Tab Transaksi</dt>
                <dd className="font-mono text-xs font-medium text-slate-900">
                  {activeTransactionTab}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Referensi Dropdown</dt>
                <dd className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                  {uniqueNames.length} Nama · {uniqueBanks.length} Bank
                </dd>
              </div>
            </dl>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                <span className="text-slate-500">Mode Penyimpanan</span>
                <span className="font-semibold text-amber-700">
                  Mode Offline / Tunggu
                  {offlineQueueCount > 0 ? ` (${offlineQueueCount} antrean)` : ''}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Setiap transaksi yang Anda input akan tersimpan aman di perangkat
                (tidak hilang meski halaman di-refresh atau sesi Google keluar). Saat
                Anda Sign In kembali ke{' '}
                <span className="font-medium text-slate-900">Google Sheets</span>,
                seluruh antrean offline akan otomatis siap masuk ke data spreadsheet.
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
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Riwayat Input Transaksi ({filteredHistory.length})
            </h3>
            {hasHistoryFilter && (
              <button
                type="button"
                onClick={() => {
                  setHistoryDate('');
                  setHistoryType('ALL');
                  setHistoryKeterangan('');
                }}
                className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
              >
                Reset
              </button>
            )}
          </div>

          {/* Compact Filters: Tanggal, Masuk/Keluar, Keterangan */}
          <div className="space-y-2.5 border-b border-slate-200 bg-slate-50/60 px-5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="Filter Tanggal Riwayat Input"
                value={historyDate}
                onChange={(e) => setHistoryDate(e.target.value)}
                className="flex-1 min-w-[130px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
              />
              <div className="inline-flex items-center gap-0.5 rounded-md bg-slate-200/70 p-0.5">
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
                    onClick={() => {
                      setHistoryType(tab.id);
                      setHistoryKeterangan('');
                    }}
                    className={`rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      historyType === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <select
              aria-label="Filter Keterangan Riwayat Input"
              value={historyKeterangan}
              onChange={(e) => setHistoryKeterangan(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="">Semua Keterangan</option>
              {historyCategoryChoices.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {recentTransactions.length === 0 ? (
            <p className="px-6 py-8 text-center text-xs text-slate-500">
              Belum ada transaksi masuk atau keluar tercatat.
            </p>
          ) : filteredHistory.length === 0 ? (
            <p className="px-6 py-8 text-center text-xs text-slate-500">
              Tidak ada transaksi yang cocok dengan filter tanggal, arus, atau keterangan.
            </p>
          ) : (
            <>
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {filteredHistory.slice(0, 20).map((tx) => (
                  <div
                    key={tx.queueId ?? tx.rowNumber}
                    className={`flex items-center justify-between gap-3 px-5 py-3 text-xs ${
                      tx.isPendingSync ? 'bg-amber-50/40' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-900 truncate">
                          {tx.nama}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-slate-600 truncate">
                          {tx.namaBank}
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-500 truncate">
                        {tx.tanggal} · {tx.keterangan}
                        {tx.isPendingSync && (
                          <span className="ml-1.5 font-medium text-amber-700">
                            · Antrean Offline
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div
                          className={`font-mono font-semibold tabular-nums ${
                            tx.jenis === 'MASUK'
                              ? 'text-emerald-700'
                              : 'text-red-600'
                          }`}
                        >
                          {tx.jenis === 'MASUK' ? '+' : '-'}
                          {formatRupiah(tx.nominal)}
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleTransactionType(tx)}
                          title={`Klik untuk ubah ke ${tx.jenis === 'MASUK' ? 'OUT (Keluar)' : 'IN (Masuk)'}`}
                          className={`mt-0.5 font-mono text-[11px] font-semibold hover:underline ${
                            tx.jenis === 'MASUK'
                              ? 'text-emerald-700'
                              : 'text-red-600'
                          }`}
                        >
                          {formatTransactionTypeForSheet(tx.jenis)} · {tx.jenis}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onEditTransaction(tx)}
                        className="rounded border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-teal-600 hover:bg-teal-50 hover:text-teal-700 transition-colors"
                        aria-label={`Edit transaksi ${tx.nama}`}
                        title="Edit transaksi"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/50 px-5 py-2.5 text-xs tabular-nums rounded-b-lg">
                <span className="text-emerald-700 font-mono font-medium">
                  +{formatRupiah(historySummary.masuk)}
                </span>
                <span className="text-red-600 font-mono font-medium">
                  -{formatRupiah(historySummary.keluar)}
                </span>
                <span className="text-slate-900 font-mono font-semibold">
                  Saldo: {formatRupiah(historySummary.net)}
                </span>
              </div>
            </>
          )}
        </section>
      </aside>
    </div>
  );
};
