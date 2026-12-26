import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
} from 'recharts';
import { ArrowDownLeft, ArrowUpRight, Pencil, Plus } from 'lucide-react';
import {
  BankRecord,
  CompletenessFilter,
  CustomKeteranganOptions,
  formatRupiah,
  getKeteranganOptions,
  TransactionRecord,
  TransactionTypeFilter,
} from '../types/bank';
import { PencairanComparisonSection } from './PencairanComparisonSection';

interface DashboardViewProps {
  bankRecords: BankRecord[];
  transactions: TransactionRecord[];
  customOptions: CustomKeteranganOptions;
  isLoading: boolean;
  isConnectedToSheet: boolean;
  sheetLabel: string;
  onNavigateInput: () => void;
  onNavigateTransactions: (options?: {
    bank?: string;
    name?: string;
    type?: TransactionTypeFilter;
    category?: string;
  }) => void;
  onNavigateBankData: (options?: {
    bank?: string;
    kodeHp?: string;
    completeness?: CompletenessFilter;
  }) => void;
  onQuickEditBankRecord: (record: BankRecord) => void;
}

const CHART_PALETTE = ['#0F766E', '#0D9488', '#334155', '#475569'];

export const DashboardView: React.FC<DashboardViewProps> = ({
  bankRecords,
  transactions,
  customOptions,
  isLoading,
  isConnectedToSheet,
  sheetLabel,
  onNavigateInput,
  onNavigateTransactions,
  onNavigateBankData,
  onQuickEditBankRecord,
}) => {
  const analytics = useMemo(() => {
    let totalMasuk = 0;
    let totalKeluar = 0;
    let countMasuk = 0;
    let countKeluar = 0;

    const bankCashflowMap = new Map<
      string,
      { bank: string; masuk: number; keluar: number; net: number; txCount: number }
    >();

    // Seed with all registered banks from Master Bank Data
    bankRecords.forEach((r) => {
      const b = r.namaBank.trim().toUpperCase();
      if (b && !bankCashflowMap.has(b)) {
        bankCashflowMap.set(b, { bank: b, masuk: 0, keluar: 0, net: 0, txCount: 0 });
      }
    });

    transactions.forEach((tx) => {
      const b = tx.namaBank.trim().toUpperCase() || 'LAINNYA';
      const entry = bankCashflowMap.get(b) || {
        bank: b,
        masuk: 0,
        keluar: 0,
        net: 0,
        txCount: 0,
      };
      if (tx.jenis === 'MASUK') {
        totalMasuk += tx.nominal;
        countMasuk += 1;
        entry.masuk += tx.nominal;
      } else {
        totalKeluar += tx.nominal;
        countKeluar += 1;
        entry.keluar += tx.nominal;
      }
      entry.net = entry.masuk - entry.keluar;
      entry.txCount += 1;
      bankCashflowMap.set(b, entry);
    });

    const bankCashflow = Array.from(bankCashflowMap.values()).sort(
      (a, b) => b.masuk + b.keluar - (a.masuk + a.keluar) || a.bank.localeCompare(b.bank)
    );

    // Master Bank Data distribution
    const bankAccountMap = new Map<string, number>();
    const hpSet = new Set<string>();
    const incompleteBankRecords = bankRecords.filter(
      (r) => !r.namaBank.trim() || !r.nama.trim() || !r.kodeHp.trim()
    );

    bankRecords.forEach((r) => {
      const key = r.namaBank.trim().toUpperCase() || 'BELUM DIISI';
      bankAccountMap.set(key, (bankAccountMap.get(key) ?? 0) + 1);
      if (r.kodeHp.trim()) hpSet.add(r.kodeHp.trim().toUpperCase());
    });

    const bankAccountDistribution = Array.from(bankAccountMap.entries())
      .map(([name, count]) => ({
        name,
        count,
        isEmptyBank: name === 'BELUM DIISI',
      }))
      .sort((a, b) => {
        if (a.isEmptyBank) return 1;
        if (b.isEmptyBank) return -1;
        return b.count - a.count;
      });

    const masukCategories = getKeteranganOptions('MASUK', customOptions);
    const keluarCategories = getKeteranganOptions('KELUAR', customOptions);

    const categorySummary = [
      ...masukCategories.map((category) => ({ category, jenis: 'MASUK' as const })),
      ...keluarCategories.map((category) => ({ category, jenis: 'KELUAR' as const })),
    ].map(({ category, jenis }) => {
      const matched = transactions.filter(
        (tx) =>
          tx.jenis === jenis &&
          tx.keterangan.trim().toUpperCase().startsWith(category)
      );
      const totalNominal = matched.reduce((sum, tx) => sum + tx.nominal, 0);
      return {
        category,
        jenis,
        count: matched.length,
        totalNominal,
      };
    });

    return {
      totalMasuk,
      totalKeluar,
      netSaldo: totalMasuk - totalKeluar,
      countMasuk,
      countKeluar,
      totalTx: transactions.length,
      bankCashflow,
      bankAccountDistribution,
      categorySummary,
      uniqueBankCount: bankAccountDistribution.filter((b) => !b.isEmptyBank).length,
      uniqueHpCount: hpSet.size,
      incompleteBankRecords,
    };
  }, [bankRecords, transactions, customOptions]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-5 space-y-2.5">
              <div className="h-3.5 w-28 rounded bg-slate-100" />
              <div className="h-7 w-36 rounded bg-slate-100" />
              <div className="h-3 w-32 rounded bg-slate-100" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-80 rounded-lg border border-slate-200 bg-white p-6" />
          <div className="lg:col-span-5 h-80 rounded-lg border border-slate-200 bg-white p-6" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section
        aria-label="Ringkasan Arus Kas dan Data Bank"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white"
      >
        <button
          type="button"
          onClick={() => onNavigateTransactions({ type: 'MASUK' })}
          className="p-5 text-left hover:bg-slate-50/70 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Total Dana Masuk</p>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-emerald-700 tabular-nums truncate">
            {formatRupiah(analytics.totalMasuk)}
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {analytics.countMasuk} transaksi masuk
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTransactions({ type: 'KELUAR' })}
          className="p-5 text-left hover:bg-slate-50/70 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Total Dana Keluar</p>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-red-600 tabular-nums truncate">
            {formatRupiah(analytics.totalKeluar)}
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {analytics.countKeluar} transaksi keluar
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTransactions()}
          className="p-5 text-left hover:bg-slate-50/70 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Saldo Bersih (Net)</p>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums truncate ${
              analytics.netSaldo >= 0 ? 'text-slate-900' : 'text-red-600'
            }`}
          >
            {formatRupiah(analytics.netSaldo)}
          </div>
          <p className="mt-2 text-xs text-slate-500 truncate">
            {isConnectedToSheet ? `Sumber: ${sheetLabel}` : 'Mode Lokal · Belum ke Sheet'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateBankData()}
          className="p-5 text-left hover:bg-slate-50/70 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Master Bank Data</p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {bankRecords.length}
            </span>
            <span className="text-xs text-slate-500">rekening</span>
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {analytics.uniqueBankCount} bank · {analytics.uniqueHpCount} kode HP
            {analytics.incompleteBankRecords.length > 0 && (
              <span className="text-amber-700 font-medium">
                {' '}
                · {analytics.incompleteBankRecords.length} bank kosong
              </span>
            )}
          </p>
        </button>
      </section>

      {/* Category Breakdown Strip (Pencairan MP, Beli Barang, Share Profit, Gaji No Owner) */}
      <section
        aria-label="Ringkasan per Kategori Transaksi"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white"
      >
        {analytics.categorySummary.map((item) => (
          <button
            key={item.category}
            type="button"
            onClick={() =>
              onNavigateTransactions({
                category: item.category,
                type: item.jenis,
              })
            }
            className="px-5 py-3.5 text-left hover:bg-slate-50/70 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 truncate">
                {item.category}
              </span>
              <span
                className={`text-[11px] font-medium shrink-0 ${
                  item.jenis === 'MASUK' ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {item.jenis}
              </span>
            </div>
            <p className="mt-1.5 font-mono text-base font-semibold text-slate-900 tabular-nums truncate">
              {formatRupiah(item.totalNominal)}
            </p>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              {item.count} transaksi
            </p>
          </button>
        ))}
      </section>

      {/* Perbandingan Setiap Pencairan Chart & Breakdown */}
      <PencairanComparisonSection
        transactions={transactions}
        onNavigateInput={onNavigateInput}
        onNavigateTransactions={onNavigateTransactions}
      />

      {/* Main Analytics Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Cashflow Chart per Bank (or Account Distribution when 0 tx) */}
        <section className="lg:col-span-7 flex flex-col rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {analytics.totalTx > 0
                  ? 'Arus Masuk vs Keluar per Bank'
                  : 'Distribusi Rekening di Master Bank Data'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {analytics.totalTx > 0
                  ? 'Perbandingan total nominal Masuk dan Keluar per bank'
                  : 'Belum ada transaksi — grafik akan otomatis menampilkan arus Masuk vs Keluar setelah input pertama'}
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateInput}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Input Transaksi</span>
            </button>
          </div>

          <div className="flex-1 px-6 pt-5 pb-4">
            <div className="h-64 w-full">
              {analytics.totalTx > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.bankCashflow}
                    margin={{ top: 8, right: 16, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#E2E8F0"
                    />
                    <XAxis
                      dataKey="bank"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#475569', fontSize: 12, fontWeight: 500 }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      tickFormatter={(v: number) =>
                        v >= 1_000_000
                          ? `${(v / 1_000_000).toFixed(1)}jt`
                          : v >= 1_000
                          ? `${Math.round(v / 1_000)}rb`
                          : String(v)
                      }
                    />
                    <Tooltip
                      cursor={{ fill: '#F1F5F9' }}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E2E8F0',
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: '#0F172A',
                      }}
                      formatter={(value) => [
                        formatRupiah(Number(value ?? 0)),
                        '',
                      ]}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                    />
                    <Bar
                      dataKey="masuk"
                      name="Masuk"
                      fill="#0F766E"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                    <Bar
                      dataKey="keluar"
                      name="Keluar"
                      fill="#DC2626"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.bankAccountDistribution}
                    margin={{ top: 8, right: 16, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#E2E8F0"
                    />
                    <XAxis
                      dataKey="name"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#475569', fontSize: 12, fontWeight: 500 }}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#64748B', fontSize: 12 }}
                    />
                    <Tooltip
                      cursor={{ fill: '#F1F5F9' }}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E2E8F0',
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: '#0F172A',
                      }}
                      formatter={(value) => [`${value ?? 0} akun`, 'Jumlah']}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={48}>
                      {analytics.bankAccountDistribution.map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={
                            entry.isEmptyBank
                              ? '#D97706'
                              : CHART_PALETTE[idx % CHART_PALETTE.length]
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </section>

        {/* Right: Per-Bank Saldo Breakdown */}
        <section className="lg:col-span-5 flex flex-col rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Ringkasan Saldo per Bank
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Klik nama bank untuk membuka mutasi transaksi bank tersebut
            </p>
          </div>

          <div className="flex-1 divide-y divide-slate-100">
            {analytics.bankCashflow.map((item) => (
              <button
                key={item.bank}
                type="button"
                onClick={() => onNavigateTransactions({ bank: item.bank })}
                className="w-full px-6 py-3.5 text-left hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-slate-900">
                    {item.bank}
                  </span>
                  <span
                    className={`font-mono text-sm font-semibold tabular-nums ${
                      item.net >= 0 ? 'text-slate-900' : 'text-red-600'
                    }`}
                  >
                    {formatRupiah(item.net)}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="text-emerald-700 font-mono">
                    Masuk: {formatRupiah(item.masuk)}
                  </span>
                  <span className="text-red-600 font-mono">
                    Keluar: {formatRupiah(item.keluar)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Bottom Row: Recent Transactions + Incomplete Master Bank Data */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section
          className={`${
            analytics.incompleteBankRecords.length > 0
              ? 'lg:col-span-8'
              : 'lg:col-span-12'
          } rounded-lg border border-slate-200 bg-white`}
        >
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Transaksi Terbaru
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {transactions.length > 0
                  ? `Menampilkan ${Math.min(transactions.length, 6)} dari ${transactions.length} transaksi`
                  : 'Belum ada transaksi masuk atau keluar dicatat'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTransactions()}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
            >
              Lihat semua
            </button>
          </div>

          {transactions.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm text-slate-600">
                Catat transaksi Masuk atau Keluar pertama Anda menggunakan dropdown
                Nama &amp; Nama Bank dari Master Bank Data.
              </p>
              <button
                type="button"
                onClick={onNavigateInput}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Input Transaksi Pertama</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pl-6 pr-3">Tanggal</th>
                    <th className="py-2.5 px-3">Nama / Bank</th>
                    <th className="py-2.5 px-3">Jenis</th>
                    <th className="py-2.5 px-3">Keterangan</th>
                    <th className="py-2.5 pl-3 pr-6 text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions
                    .slice(-6)
                    .reverse()
                    .map((tx) => (
                      <tr
                        key={tx.queueId ?? tx.rowNumber}
                        className={`transition-colors ${
                          tx.isPendingSync
                            ? 'bg-amber-50/40 hover:bg-amber-50/70'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-2.5 pl-6 pr-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          <div>{tx.tanggal}</div>
                          {tx.isPendingSync && (
                            <div className="font-sans text-[11px] font-medium text-amber-700">
                              Antrean Offline
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-medium text-slate-900">
                            {tx.nama}
                          </span>
                          <span aria-hidden="true" className="mx-1.5 text-slate-300">
                            ·
                          </span>
                          <span className="text-xs text-slate-600">
                            {tx.namaBank}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              tx.jenis === 'MASUK'
                                ? 'text-emerald-700'
                                : 'text-red-600'
                            }`}
                          >
                            {tx.jenis === 'MASUK' ? (
                              <ArrowDownLeft className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            )}
                            <span>{tx.jenis}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-[200px] truncate">
                          {tx.keterangan}
                        </td>
                        <td
                          className={`py-2.5 pl-3 pr-6 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                            tx.jenis === 'MASUK'
                              ? 'text-emerald-700'
                              : 'text-red-600'
                          }`}
                        >
                          {tx.jenis === 'MASUK' ? '+' : '-'}
                          {formatRupiah(tx.nominal)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {analytics.incompleteBankRecords.length > 0 && (
          <section className="lg:col-span-4 rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Bank Data Perlu Dilengkapi
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Lengkapi agar otomatis terisi di dropdown transaksi
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {analytics.incompleteBankRecords.map((record) => (
                <div
                  key={record.rowNumber}
                  className="flex items-center justify-between gap-3 px-6 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {record.nama || 'Tanpa Nama'}{' '}
                      <span className="font-mono text-xs text-slate-500">
                        · {record.kodeHp || '—'}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-amber-700">
                      Nama bank belum diisi
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickEditBankRecord(record)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-teal-700 whitespace-nowrap shrink-0"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Lengkapi</span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
