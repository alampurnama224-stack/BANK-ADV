import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CloudOff,
  CloudUpload,
  Loader2,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  formatRupiah,
  formatShortDateTime,
  OfflineQueuedTransaction,
} from '../types/bank';
import { formatTransactionTypeForSheet } from '../lib/csv';
import { formatOfflineReasonLabel } from '../lib/offlineQueue';
import { GoogleSignInButton } from './GoogleSignInButton';

interface OfflineQueueBannerProps {
  queue: OfflineQueuedTransaction[];
  manualOfflineMode: boolean;
  isBrowserOnline: boolean;
  hasToken: boolean;
  isConnectedToSheet: boolean;
  sheetLabel: string;
  isLoggingIn: boolean;
  isSyncingQueue: boolean;
  onLoginAndSync: () => void;
  onRequestSyncNow: () => void;
  onOpenSheetSettings: () => void;
  onDisableManualOffline: () => void;
  onRemoveQueueItem: (queueId: string) => void;
}

export const OfflineQueueBanner: React.FC<OfflineQueueBannerProps> = ({
  queue,
  manualOfflineMode,
  isBrowserOnline,
  hasToken,
  isConnectedToSheet,
  sheetLabel,
  isLoggingIn,
  isSyncingQueue,
  onLoginAndSync,
  onRequestSyncNow,
  onOpenSheetSettings,
  onDisableManualOffline,
  onRemoveQueueItem,
}) => {
  const [expanded, setExpanded] = useState(false);

  const summary = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    queue.forEach((item) => {
      if (item.input.jenis === 'MASUK') masuk += item.input.nominal;
      else keluar += item.input.nominal;
    });
    return { masuk, keluar, total: masuk + keluar };
  }, [queue]);

  const shouldRender =
    queue.length > 0 || manualOfflineMode || !isBrowserOnline;
  if (!shouldRender) return null;

  const hasQueue = queue.length > 0;

  return (
    <section
      aria-label="Status Mode Offline dan Antrean Sinkronisasi"
      className={`rounded-lg border ${
        hasQueue
          ? 'border-amber-200 bg-amber-50/95 text-slate-900'
          : !isBrowserOnline
          ? 'border-amber-200 bg-amber-50/90 text-slate-900'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-start gap-3 min-w-0">
          {!isBrowserOnline ? (
            <WifiOff className="mt-0.5 h-5 w-5 text-amber-700 shrink-0" />
          ) : (
            <CloudOff className="mt-0.5 h-5 w-5 text-amber-700 shrink-0" />
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">
              {hasQueue
                ? `Mode Tunggu (Offline) — ${queue.length} transaksi menunggu masuk ke Google Sheets`
                : !isBrowserOnline
                ? 'Koneksi internet terputus — Mode Offline aktif otomatis'
                : 'Mode Offline aktif — input transaksi disimpan di perangkat'}
            </p>
            <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
              {hasQueue ? (
                <>
                  Total antrean{' '}
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatRupiah(summary.total)}
                  </span>
                  {summary.masuk > 0 && (
                    <>
                      {' '}
                      · Masuk{' '}
                      <span className="font-mono text-emerald-700 tabular-nums">
                        {formatRupiah(summary.masuk)}
                      </span>
                    </>
                  )}
                  {summary.keluar > 0 && (
                    <>
                      {' '}
                      · Keluar{' '}
                      <span className="font-mono text-red-600 tabular-nums">
                        {formatRupiah(summary.keluar)}
                      </span>
                    </>
                  )}
                  {' · '}
                  {!isBrowserOnline
                    ? 'Tersimpan aman dan siap dikirim saat internet kembali aktif.'
                    : isConnectedToSheet
                    ? `Siap dikirim ke ${sheetLabel}.`
                    : 'Hubungkan Tanpa Login (Apps Script) atau Sign in dengan Google agar seluruh antrean otomatis masuk ke Google Sheets.'}
                </>
              ) : (
                'Anda tetap bisa menginput transaksi tanpa login atau tanpa internet. Data tidak akan hilang dan akan langsung masuk ke Google Sheets saat terhubung kembali.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasQueue && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-amber-50 transition-colors whitespace-nowrap shrink-0"
            >
              <span>{expanded ? 'Tutup Antrean' : `Lihat Antrean (${queue.length})`}</span>
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {!isBrowserOnline ? (
            <span className="text-xs font-medium text-amber-800 whitespace-nowrap">
              Menunggu koneksi internet...
            </span>
          ) : isConnectedToSheet && hasQueue ? (
            <button
              type="button"
              onClick={onRequestSyncNow}
              disabled={isSyncingQueue}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isSyncingQueue ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudUpload className="h-3.5 w-3.5" />
              )}
              <span>
                {isSyncingQueue
                  ? 'Mengirim ke Sheets...'
                  : `Kirim ${queue.length} Data ke Sheets`}
              </span>
            </button>
          ) : isConnectedToSheet && manualOfflineMode ? (
            <button
              type="button"
              onClick={onDisableManualOffline}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Kembali ke Mode Online
            </button>
          ) : !hasToken ? (
            <>
              <button
                type="button"
                onClick={onOpenSheetSettings}
                className="rounded-md border border-teal-700 bg-white px-3 py-2 text-xs font-medium text-teal-800 hover:bg-teal-50 transition-colors whitespace-nowrap shrink-0"
              >
                Atur Tanpa Login
              </button>
              <GoogleSignInButton
                onClick={onLoginAndSync}
                disabled={isLoggingIn || isSyncingQueue}
                label={
                  isLoggingIn
                    ? 'Menghubungkan...'
                    : hasQueue
                    ? `Sign in & Kirim (${queue.length})`
                    : 'Sign in with Google'
                }
              />
            </>
          ) : !isConnectedToSheet && hasQueue ? (
            <button
              type="button"
              onClick={onOpenSheetSettings}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              <span>Pilih Google Sheet untuk Sinkron</span>
            </button>
          ) : manualOfflineMode ? (
            <button
              type="button"
              onClick={onDisableManualOffline}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Kembali ke Mode Online
            </button>
          ) : null}
        </div>
      </div>

      {/* Expandable Pending Queue List */}
      {hasQueue && expanded && (
        <div className="border-t border-amber-200 bg-white rounded-b-lg">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                  <th className="py-2 pl-5 pr-3">Tanggal</th>
                  <th className="py-2 px-3">Nama · Bank</th>
                  <th className="py-2 px-3">IN / OUT</th>
                  <th className="py-2 px-3">Keterangan</th>
                  <th className="py-2 px-3 text-right">Nominal</th>
                  <th className="py-2 px-3">Status Antrean</th>
                  <th className="py-2 pl-3 pr-5 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {queue.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pl-5 pr-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                      {item.input.tanggal}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-medium text-slate-900">
                        {item.input.nama}
                      </span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-600">
                        {item.input.namaBank || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono font-semibold">
                      <span
                        className={
                          item.input.jenis === 'MASUK'
                            ? 'text-emerald-700'
                            : 'text-red-600'
                        }
                      >
                        {formatTransactionTypeForSheet(item.input.jenis)} (
                        {item.input.jenis === 'MASUK' ? 'Masuk' : 'Keluar'})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 max-w-xs truncate">
                      {item.input.keterangan}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        item.input.jenis === 'MASUK'
                          ? 'text-emerald-700'
                          : 'text-red-600'
                      }`}
                    >
                      {item.input.jenis === 'MASUK' ? '+' : '-'}
                      {formatRupiah(item.input.nominal)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-500">
                      <span className="text-amber-700 font-medium">
                        {formatOfflineReasonLabel(item.reason)}
                      </span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-300">
                        ·
                      </span>
                      <span className="font-mono text-[11px] tabular-nums">
                        {formatShortDateTime(item.createdAt)}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onRemoveQueueItem(item.id)}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                        title="Hapus dari antrean offline"
                        aria-label={`Hapus antrean ${item.input.nama}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
