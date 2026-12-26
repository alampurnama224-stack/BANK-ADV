import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus } from 'lucide-react';
import {
  formatRupiah,
  TransactionRecord,
  TransactionTypeFilter,
} from '../types/bank';

type ComparisonMode = 'each' | 'byName' | 'byDate';
type DataScope = 'pencairan' | 'allMasuk';

interface PencairanComparisonSectionProps {
  transactions: TransactionRecord[];
  onNavigateInput: () => void;
  onNavigateTransactions: (options?: {
    bank?: string;
    name?: string;
    type?: TransactionTypeFilter;
    category?: string;
  }) => void;
}

interface ComparisonPoint {
  key: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  nominal: number;
  count: number;
  sharePercent: number;
  deltaNominal: number | null;
  deltaPercent: number | null;
  vsAverageNominal: number;
  filterName?: string;
  filterCategory?: string;
}

function formatShortDate(isoDate: string): string {
  const trimmed = (isoDate || '').trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[3]}/${match[2]}`;
  }
  return trimmed || 'Tanpa Tgl';
}

function formatCompactYAxis(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}M`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}jt`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}rb`;
  return String(value);
}

function formatDeltaLabel(
  deltaNominal: number | null,
  deltaPercent: number | null
): { text: string; tone: 'up' | 'down' | 'flat' | 'none' } {
  if (deltaNominal === null) {
    return { text: 'Awal', tone: 'none' };
  }
  if (deltaNominal === 0) {
    return { text: 'Sama (0%)', tone: 'flat' };
  }
  const pctText =
    deltaPercent !== null && Number.isFinite(deltaPercent)
      ? ` (${deltaPercent > 0 ? '+' : ''}${deltaPercent.toFixed(1)}%)`
      : '';
  if (deltaNominal > 0) {
    return {
      text: `Naik +${formatRupiah(deltaNominal)}${pctText}`,
      tone: 'up',
    };
  }
  return {
    text: `Turun -${formatRupiah(Math.abs(deltaNominal))}${pctText}`,
    tone: 'down',
  };
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ComparisonPoint }>;
  average: number;
  mode: ComparisonMode;
}

const ComparisonTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  average,
  mode,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const delta = formatDeltaLabel(item.deltaNominal, item.deltaPercent);
  const vsAvgDiff = item.nominal - average;

  return (
    <div className="rounded-md border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm text-xs max-w-xs">
      <p className="font-semibold text-slate-900">{item.title}</p>
      <p className="mt-0.5 text-slate-500">{item.subtitle}</p>
      <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500">Nominal</span>
          <span className="font-semibold text-teal-800">
            {formatRupiah(item.nominal)}
          </span>
        </div>
        {mode !== 'each' && (
          <div className="flex items-center justify-between gap-4">
            <span className="font-sans text-slate-500">Frekuensi</span>
            <span className="text-slate-800">{item.count} kali</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500">Porsi Total</span>
          <span className="text-slate-800">{item.sharePercent.toFixed(1)}%</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500">Vs Rata-rata</span>
          <span
            className={
              vsAvgDiff >= 0 ? 'text-emerald-700' : 'text-amber-700'
            }
          >
            {vsAvgDiff >= 0 ? '+' : '-'}
            {formatRupiah(Math.abs(vsAvgDiff))}
          </span>
        </div>
        {mode !== 'byName' && item.deltaNominal !== null && (
          <div className="flex items-center justify-between gap-4">
            <span className="font-sans text-slate-500">Vs Sebelumnya</span>
            <span
              className={
                delta.tone === 'up'
                  ? 'text-emerald-700'
                  : delta.tone === 'down'
                  ? 'text-red-600'
                  : 'text-slate-600'
              }
            >
              {delta.text}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export const PencairanComparisonSection: React.FC<
  PencairanComparisonSectionProps
> = ({ transactions, onNavigateInput, onNavigateTransactions }) => {
  const [mode, setMode] = useState<ComparisonMode>('each');
  const [scope, setScope] = useState<DataScope>('pencairan');
  const [selectedName, setSelectedName] = useState<string>('');

  const allMasukTransactions = useMemo(
    () => transactions.filter((tx) => tx.jenis === 'MASUK'),
    [transactions]
  );

  const pencairanOnlyTransactions = useMemo(
    () =>
      allMasukTransactions.filter((tx) =>
        tx.keterangan.trim().toUpperCase().includes('PENCAIRAN')
      ),
    [allMasukTransactions]
  );

  const baseTransactions = useMemo(() => {
    const source =
      scope === 'pencairan' ? pencairanOnlyTransactions : allMasukTransactions;
    return [...source].sort((a, b) => {
      const dateCmp = (a.tanggal || '').localeCompare(b.tanggal || '');
      if (dateCmp !== 0) return dateCmp;
      return a.rowNumber - b.rowNumber;
    });
  }, [scope, pencairanOnlyTransactions, allMasukTransactions]);

  const availableNames = useMemo(
    () =>
      Array.from(
        new Set(
          baseTransactions
            .map((tx) => tx.nama.trim().toUpperCase())
            .filter(Boolean)
        )
      ).sort(),
    [baseTransactions]
  );

  const activeNameFilter =
    selectedName && availableNames.includes(selectedName) ? selectedName : '';

  const filteredTransactions = useMemo(() => {
    if (!activeNameFilter) return baseTransactions;
    return baseTransactions.filter(
      (tx) => tx.nama.trim().toUpperCase() === activeNameFilter
    );
  }, [baseTransactions, activeNameFilter]);

  const comparison = useMemo(() => {
    const totalNominal = filteredTransactions.reduce(
      (sum, tx) => sum + tx.nominal,
      0
    );

    let points: ComparisonPoint[] = [];

    if (mode === 'each') {
      const avg =
        filteredTransactions.length > 0
          ? totalNominal / filteredTransactions.length
          : 0;
      points = filteredTransactions.map((tx, idx) => {
        const prev = idx > 0 ? filteredTransactions[idx - 1] : null;
        const deltaNominal = prev ? tx.nominal - prev.nominal : null;
        const deltaPercent =
          prev && prev.nominal > 0
            ? ((tx.nominal - prev.nominal) / prev.nominal) * 100
            : null;
        const shortDate = formatShortDate(tx.tanggal);
        return {
          key: `${tx.rowNumber}-${idx}`,
          shortLabel: `#${idx + 1} ${shortDate}`,
          title: `Pencairan #${idx + 1} · ${tx.nama || 'Tanpa Nama'}`,
          subtitle: `${tx.tanggal || 'Tanpa tanggal'} · ${tx.namaBank || 'Tanpa Bank'} · ${tx.keterangan || 'PENCAIRAN'}`,
          nominal: tx.nominal,
          count: 1,
          sharePercent: totalNominal > 0 ? (tx.nominal / totalNominal) * 100 : 0,
          deltaNominal,
          deltaPercent,
          vsAverageNominal: tx.nominal - avg,
          filterName: tx.nama,
          filterCategory: scope === 'pencairan' ? 'PENCAIRAN MP' : undefined,
        };
      });
    } else if (mode === 'byName') {
      const map = new Map<
        string,
        { nama: string; bank: string; nominal: number; count: number }
      >();
      filteredTransactions.forEach((tx) => {
        const key = tx.nama.trim().toUpperCase() || 'TANPA NAMA';
        const existing = map.get(key) || {
          nama: tx.nama.trim() || 'TANPA NAMA',
          bank: tx.namaBank.trim(),
          nominal: 0,
          count: 0,
        };
        existing.nominal += tx.nominal;
        existing.count += 1;
        if (!existing.bank && tx.namaBank.trim()) {
          existing.bank = tx.namaBank.trim();
        }
        map.set(key, existing);
      });
      const sorted = Array.from(map.values()).sort(
        (a, b) => b.nominal - a.nominal || a.nama.localeCompare(b.nama)
      );
      const avg = sorted.length > 0 ? totalNominal / sorted.length : 0;
      points = sorted.map((entry) => ({
        key: entry.nama,
        shortLabel:
          entry.nama.length > 12 ? `${entry.nama.slice(0, 11)}…` : entry.nama,
        title: entry.nama,
        subtitle: `${entry.bank || 'Semua Bank'} · ${entry.count} pencairan · rata-rata ${formatRupiah(
          entry.count > 0 ? entry.nominal / entry.count : 0
        )}`,
        nominal: entry.nominal,
        count: entry.count,
        sharePercent: totalNominal > 0 ? (entry.nominal / totalNominal) * 100 : 0,
        deltaNominal: null,
        deltaPercent: null,
        vsAverageNominal: entry.nominal - avg,
        filterName: entry.nama,
        filterCategory: scope === 'pencairan' ? 'PENCAIRAN MP' : undefined,
      }));
    } else {
      // mode === 'byDate'
      const map = new Map<
        string,
        { tanggal: string; nominal: number; count: number; names: Set<string> }
      >();
      filteredTransactions.forEach((tx) => {
        const key = tx.tanggal || 'Tanpa Tanggal';
        const existing = map.get(key) || {
          tanggal: key,
          nominal: 0,
          count: 0,
          names: new Set<string>(),
        };
        existing.nominal += tx.nominal;
        existing.count += 1;
        if (tx.nama.trim()) existing.names.add(tx.nama.trim());
        map.set(key, existing);
      });
      const sorted = Array.from(map.values()).sort((a, b) =>
        a.tanggal.localeCompare(b.tanggal)
      );
      const avg = sorted.length > 0 ? totalNominal / sorted.length : 0;
      points = sorted.map((entry, idx) => {
        const prev = idx > 0 ? sorted[idx - 1] : null;
        const deltaNominal = prev ? entry.nominal - prev.nominal : null;
        const deltaPercent =
          prev && prev.nominal > 0
            ? ((entry.nominal - prev.nominal) / prev.nominal) * 100
            : null;
        const namesArr = Array.from(entry.names);
        return {
          key: entry.tanggal,
          shortLabel: formatShortDate(entry.tanggal),
          title: `Tanggal ${entry.tanggal}`,
          subtitle: `${entry.count} pencairan · ${
            namesArr.length > 0 ? namesArr.slice(0, 3).join(', ') : '—'
          }${namesArr.length > 3 ? ` +${namesArr.length - 3}` : ''}`,
          nominal: entry.nominal,
          count: entry.count,
          sharePercent:
            totalNominal > 0 ? (entry.nominal / totalNominal) * 100 : 0,
          deltaNominal,
          deltaPercent,
          vsAverageNominal: entry.nominal - avg,
          filterCategory: scope === 'pencairan' ? 'PENCAIRAN MP' : undefined,
        };
      });
    }

    const averagePerPoint =
      points.length > 0 ? totalNominal / points.length : 0;

    let highestPoint: ComparisonPoint | null = null;
    for (const p of points) {
      if (!highestPoint || p.nominal > highestPoint.nominal) {
        highestPoint = p;
      }
    }

    const latestPoint = points.length > 0 ? points[points.length - 1] : null;
    const latestDelta = latestPoint
      ? formatDeltaLabel(latestPoint.deltaNominal, latestPoint.deltaPercent)
      : { text: '—', tone: 'none' as const };

    return {
      totalNominal,
      txCount: filteredTransactions.length,
      points,
      averagePerPoint,
      highestPoint,
      latestPoint,
      latestDelta,
    };
  }, [filteredTransactions, mode, scope]);

  return (
    <section
      aria-label="Diagram Perbandingan Setiap Pencairan"
      className="rounded-lg border border-slate-200 bg-white"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Diagram Perbandingan Setiap Pencairan
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Bandingkan nominal antar pencairan terhadap rata-rata dan selisih dari
            pencairan sebelumnya
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Scope Selector */}
          <div
            className="inline-flex items-center gap-1 rounded-md bg-slate-100 p-1"
            role="group"
            aria-label="Sumber data pencairan"
          >
            <button
              type="button"
              onClick={() => setScope('pencairan')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                scope === 'pencairan'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pencairan ({pencairanOnlyTransactions.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('allMasuk')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                scope === 'allMasuk'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua Masuk ({allMasukTransactions.length})
            </button>
          </div>

          {/* Comparison Dimension Selector */}
          <div
            className="inline-flex items-center gap-1 rounded-md bg-slate-100 p-1"
            role="group"
            aria-label="Mode perbandingan"
          >
            {(
              [
                { id: 'each', label: 'Setiap Pencairan' },
                { id: 'byName', label: 'Per Nama' },
                { id: 'byDate', label: 'Per Tanggal' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === opt.id
                    ? 'bg-white text-teal-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Optional Name Filter */}
          {availableNames.length > 1 && (
            <select
              aria-label="Filter nama pencairan"
              value={activeNameFilter}
              onChange={(e) => setSelectedName(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="">Semua Nama</option>
              {availableNames.map((nama) => (
                <option key={nama} value={nama}>
                  {nama}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Empty State */}
      {comparison.points.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-800">
            {scope === 'pencairan' && allMasukTransactions.length > 0
              ? 'Belum ada transaksi masuk dengan keterangan "PENCAIRAN"'
              : 'Belum ada data pencairan untuk dibandingkan'}
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            {scope === 'pencairan' && allMasukTransactions.length > 0
              ? `Tersedia ${allMasukTransactions.length} transaksi masuk lain. Beralih ke "Semua Masuk" untuk melihat perbandingannya, atau catat transaksi Pencairan MP baru.`
              : 'Setiap transaksi masuk Pencairan MP yang Anda catat akan otomatis dibandingkan di sini lengkap dengan garis rata-rata dan selisih naik/turun.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            {scope === 'pencairan' && allMasukTransactions.length > 0 && (
              <button
                type="button"
                onClick={() => setScope('allMasuk')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                Lihat Semua Masuk ({allMasukTransactions.length})
              </button>
            )}
            <button
              type="button"
              onClick={onNavigateInput}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Input Pencairan</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Inline 4-Column Comparison Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/50">
            <div className="px-6 py-3.5">
              <p className="text-xs text-slate-500">Total Pencairan</p>
              <p className="mt-1 font-mono text-base font-semibold text-teal-800 tabular-nums truncate">
                {formatRupiah(comparison.totalNominal)}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {comparison.txCount} transaksi
                {activeNameFilter ? ` · ${activeNameFilter}` : ''}
              </p>
            </div>

            <div className="px-6 py-3.5">
              <p className="text-xs text-slate-500">
                {mode === 'byName'
                  ? 'Rata-rata per Nama'
                  : mode === 'byDate'
                  ? 'Rata-rata per Hari'
                  : 'Rata-rata per Pencairan'}
              </p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums truncate">
                {formatRupiah(comparison.averagePerPoint)}
              </p>
              <p className="mt-0.5 text-xs text-amber-700">
                Garis putus-putus pada diagram
              </p>
            </div>

            <div className="px-6 py-3.5">
              <p className="text-xs text-slate-500">Tertinggi</p>
              <p className="mt-1 font-mono text-base font-semibold text-emerald-700 tabular-nums truncate">
                {comparison.highestPoint
                  ? formatRupiah(comparison.highestPoint.nominal)
                  : '—'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 truncate">
                {comparison.highestPoint
                  ? `${comparison.highestPoint.title} (${comparison.highestPoint.sharePercent.toFixed(1)}%)`
                  : '—'}
              </p>
            </div>

            <div className="px-6 py-3.5">
              <p className="text-xs text-slate-500">
                {mode === 'byName'
                  ? 'Jumlah Penerima'
                  : 'Perbandingan Terakhir'}
              </p>
              {mode === 'byName' ? (
                <>
                  <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                    {comparison.points.length} nama
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 truncate">
                    Urut nominal tertinggi ke terendah
                  </p>
                </>
              ) : (
                <>
                  <p
                    className={`mt-1 font-mono text-sm font-semibold tabular-nums truncate ${
                      comparison.latestDelta.tone === 'up'
                        ? 'text-emerald-700'
                        : comparison.latestDelta.tone === 'down'
                        ? 'text-red-600'
                        : 'text-slate-800'
                    }`}
                  >
                    {comparison.points.length < 2
                      ? 'Menunggu data ke-2'
                      : comparison.latestDelta.text}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 truncate">
                    {comparison.latestPoint
                      ? `Terakhir: ${comparison.latestPoint.shortLabel}`
                      : '—'}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Chart + Breakdown Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            {/* Left: Comparison Bar Chart with Average Reference Line */}
            <div className="lg:col-span-8 p-6 flex flex-col justify-between">
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={comparison.points}
                    margin={{ top: 14, right: 16, left: 8, bottom: 8 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#E2E8F0"
                    />
                    <XAxis
                      dataKey="shortLabel"
                      axisLine={false}
                      tickLine={false}
                      interval="preserveStartEnd"
                      tick={{ fill: '#475569', fontSize: 11, fontWeight: 500 }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#64748B', fontSize: 11 }}
                      tickFormatter={formatCompactYAxis}
                    />
                    <Tooltip
                      cursor={{ fill: '#F1F5F9' }}
                      content={
                        <ComparisonTooltip
                          average={comparison.averagePerPoint}
                          mode={mode}
                        />
                      }
                    />
                    {comparison.averagePerPoint > 0 && (
                      <ReferenceLine
                        y={comparison.averagePerPoint}
                        stroke="#D97706"
                        strokeDasharray="5 4"
                        strokeWidth={1.5}
                      />
                    )}
                    <Bar
                      dataKey="nominal"
                      name="Nominal Pencairan"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={44}
                    >
                      {comparison.points.map((entry) => {
                        const isHighest =
                          comparison.highestPoint?.key === entry.key &&
                          comparison.points.length > 1;
                        const isAboveAvg =
                          entry.nominal >= comparison.averagePerPoint;
                        const fill = isHighest
                          ? '#059669'
                          : isAboveAvg
                          ? '#0F766E'
                          : '#64748B';
                        return <Cell key={entry.key} fill={fill} />;
                      })}
                    </Bar>
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              {/* Clean Legend (Zero Pills) */}
              <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-xs bg-emerald-600 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Tertinggi</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-xs bg-teal-700 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Di atas / sama rata-rata</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-xs bg-slate-500 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Di bawah rata-rata</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-0.5 w-4 border-t-2 border-dashed border-amber-600 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Rata-rata ({formatRupiah(comparison.averagePerPoint)})
                  </span>
                </span>
              </div>
            </div>

            {/* Right: Scrollable Comparison Breakdown List */}
            <div className="lg:col-span-4 flex flex-col">
              <div className="border-b border-slate-100 px-5 py-3 bg-slate-50/40">
                <p className="text-xs font-semibold text-slate-700">
                  {mode === 'each'
                    ? 'Urutan Setiap Pencairan'
                    : mode === 'byName'
                    ? 'Peringkat Pencairan per Nama'
                    : 'Ringkasan Pencairan Harian'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Klik item untuk membuka riwayat transaksinya
                </p>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {[...comparison.points]
                  .reverse()
                  .map((item) => {
                    const delta = formatDeltaLabel(
                      item.deltaNominal,
                      item.deltaPercent
                    );
                    const widthPct =
                      comparison.highestPoint &&
                      comparison.highestPoint.nominal > 0
                        ? Math.max(
                            4,
                            Math.round(
                              (item.nominal / comparison.highestPoint.nominal) *
                                100
                            )
                          )
                        : 0;

                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          onNavigateTransactions({
                            type: 'MASUK',
                            name: item.filterName,
                            category: item.filterCategory,
                          })
                        }
                        className="w-full px-5 py-3 text-left hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {item.title}
                          </span>
                          <span className="font-mono text-xs font-semibold text-teal-800 tabular-nums whitespace-nowrap shrink-0">
                            {formatRupiah(item.nominal)}
                          </span>
                        </div>

                        <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                          {item.subtitle}
                        </p>

                        {/* Relative comparison progress track */}
                        <div className="mt-2 h-1.5 w-full rounded-xs bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-xs ${
                              comparison.highestPoint?.key === item.key &&
                              comparison.points.length > 1
                                ? 'bg-emerald-600'
                                : item.nominal >= comparison.averagePerPoint
                                ? 'bg-teal-700'
                                : 'bg-slate-400'
                            }`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>

                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                          <span className="text-slate-500 font-mono">
                            Porsi {item.sharePercent.toFixed(1)}%
                          </span>
                          {mode !== 'byName' ? (
                            <span
                              className={`font-mono truncate ${
                                delta.tone === 'up'
                                  ? 'text-emerald-700'
                                  : delta.tone === 'down'
                                  ? 'text-red-600'
                                  : 'text-slate-500'
                              }`}
                            >
                              {delta.text}
                            </span>
                          ) : (
                            <span className="font-mono text-slate-500">
                              {item.count}x pencairan
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
