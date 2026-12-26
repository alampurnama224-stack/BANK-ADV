import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Unlink,
  Zap,
} from 'lucide-react';
import { SpreadsheetMeta, TransactionColumnMapping } from '../types/bank';
import { columnIndexToLetter, extractSpreadsheetId } from '../lib/sheets';
import {
  BANKSHEET_APPS_SCRIPT_CODE,
  DEFAULT_WEB_APP_URL,
  isValidAppsScriptUrl,
  WebAppConfig,
} from '../lib/appsScript';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SheetConnectionViewProps {
  user: User | null;
  hasToken: boolean;
  isLoggingIn: boolean;
  authError?: string | null;
  onLogin: () => void;
  onLogout: () => void;
  webAppConfig: WebAppConfig | null;
  isConnectedWebApp: boolean;
  onConnectWebApp: (config: WebAppConfig) => Promise<void>;
  onDisconnectWebApp: () => void;
  spreadsheetMeta: SpreadsheetMeta | null;
  activeTransactionTab: string;
  activeBankDataTab: string;
  txColumnMapping: TransactionColumnMapping;
  onSelectTransactionTab: (tabName: string) => void;
  onSelectBankDataTab: (tabName: string) => void;
  onRequestAddTransactionTab: () => void;
  onRequestFixInOutColumn: () => void;
  isConnecting: boolean;
  bankRecordCount: number;
  transactionCount: number;
  onRequestCreateSheet: (
    title: string,
    includeCurrentData: boolean
  ) => void;
  onConnectExistingSheet: (spreadsheetId: string) => Promise<void>;
  onDisconnectSheet: () => void;
  onRefreshSheet: () => void;
}

export const SheetConnectionView: React.FC<SheetConnectionViewProps> = ({
  user,
  hasToken,
  isLoggingIn,
  authError,
  onLogin,
  onLogout,
  webAppConfig,
  isConnectedWebApp,
  onConnectWebApp,
  onDisconnectWebApp,
  spreadsheetMeta,
  activeTransactionTab,
  activeBankDataTab,
  txColumnMapping,
  onSelectTransactionTab,
  onSelectBankDataTab,
  onRequestAddTransactionTab,
  onRequestFixInOutColumn,
  isConnecting,
  bankRecordCount,
  transactionCount,
  onRequestCreateSheet,
  onConnectExistingSheet,
  onDisconnectSheet,
  onRefreshSheet,
}) => {
  const [newSheetTitle, setNewSheetTitle] = useState('BANK_DATA_ADV');
  const [includeCurrentData, setIncludeCurrentData] = useState(true);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [connectError, setConnectError] = useState<string | null>(null);

  const [webAppUrlInput, setWebAppUrlInput] = useState(
    webAppConfig?.url || DEFAULT_WEB_APP_URL
  );
  const [webAppSecretInput, setWebAppSecretInput] = useState(
    webAppConfig?.secret || ''
  );
  const [webAppError, setWebAppError] = useState<string | null>(null);
  const [showScriptGuide, setShowScriptGuide] = useState(!isConnectedWebApp);
  const [copiedScript, setCopiedScript] = useState(false);

  const isConnectedAny = Boolean(
    (isConnectedWebApp || hasToken) && spreadsheetMeta
  );

  const handleWebAppSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = webAppUrlInput.trim();
    if (!isValidAppsScriptUrl(trimmed)) {
      setWebAppError(
        'URL Web App tidak valid. Pastikan salinan URL berawalan https://script.google.com/macros/s/... dan berakhiran /exec.'
      );
      return;
    }
    setWebAppError(null);
    try {
      await onConnectWebApp({
        url: trimmed,
        secret: webAppSecretInput.trim(),
      });
      setShowScriptGuide(false);
    } catch (err) {
      setWebAppError(
        err instanceof Error
          ? err.message
          : 'Gagal terhubung ke Google Apps Script Web App.'
      );
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(BANKSHEET_APPS_SCRIPT_CODE);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      setWebAppError(
        'Browser memblokir salin otomatis. Blok teks kode di bawah lalu tekan Ctrl+C / Salin.'
      );
    }
  };

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(sheetUrlInput);
    if (!id) {
      setConnectError(
        'URL atau ID Google Spreadsheet tidak valid. Salin tautan lengkap dari bilah alamat Google Sheets.'
      );
      return;
    }
    setConnectError(null);
    try {
      await onConnectExistingSheet(id);
      setSheetUrlInput('');
    } catch (err) {
      setConnectError(
        err instanceof Error ? err.message : 'Gagal menghubungkan ke spreadsheet.'
      );
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onRequestCreateSheet(
      newSheetTitle.trim() || 'BANK_DATA_ADV',
      includeCurrentData
    );
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Option 1 (Recommended): Direct No-Login Google Apps Script Web App */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <Zap className="mt-0.5 h-5 w-5 text-teal-700 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                1. Koneksi Langsung Tanpa Login Email (Google Apps Script)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Tidak pernah logout otomatis · Langsung baca &amp; tulis Google Sheets tanpa perlu Sign In Google lagi
              </p>
            </div>
          </div>

          {isConnectedWebApp && (
            <button
              type="button"
              onClick={onDisconnectWebApp}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Unlink className="h-3.5 w-3.5" />
              <span>Putuskan Web App</span>
            </button>
          )}
        </div>

        <div className="p-6 space-y-5">
          {isConnectedWebApp && webAppConfig ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 space-y-1">
              <p className="font-semibold">
                Aktif: Terhubung Langsung Tanpa Login Email (Apps Script)
              </p>
              <p className="font-mono text-[11px] text-emerald-800 truncate">
                {webAppConfig.url}
              </p>
            </div>
          ) : null}

          <form onSubmit={handleWebAppSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-8">
                <label
                  htmlFor="webapp-url-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  URL Web App Google Apps Script <span className="text-red-600">*</span>
                </label>
                <input
                  id="webapp-url-input"
                  type="url"
                  value={webAppUrlInput}
                  onChange={(e) => {
                    setWebAppUrlInput(e.target.value);
                    setWebAppError(null);
                  }}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>

              <div className="md:col-span-4">
                <label
                  htmlFor="webapp-secret-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Kode Rahasia / PIN (Opsional)
                </label>
                <input
                  id="webapp-secret-input"
                  type="password"
                  value={webAppSecretInput}
                  onChange={(e) => setWebAppSecretInput(e.target.value)}
                  placeholder="Kosongkan jika tidak dipakai"
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>
            </div>

            {webAppError && (
              <p className="text-xs text-red-600 leading-relaxed">{webAppError}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setShowScriptGuide((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
              >
                <span>
                  {showScriptGuide
                    ? 'Sembunyikan Panduan & Kode Script'
                    : 'Lihat Panduan 1x Pasang & Kode Script'}
                </span>
                {showScriptGuide ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="submit"
                disabled={isConnecting || !webAppUrlInput.trim()}
                className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isConnecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                <span>
                  {isConnectedWebApp
                    ? 'Perbarui & Hubungkan Ulang'
                    : 'Hubungkan Tanpa Login'}
                </span>
              </button>
            </div>
          </form>

          {/* Expandable 1-time Setup Guide + Copyable Apps Script Code */}
          {showScriptGuide && (
            <div className="border-t border-slate-200 pt-5 space-y-4">
              <div className="space-y-2 text-xs text-slate-700 leading-relaxed">
                <p className="font-semibold text-slate-900">
                  Cara Pasang 1 Kali di Google Sheet Anda (1 Menit):
                </p>
                <ol className="list-decimal pl-5 space-y-1.5">
                  <li>
                    Buka file Google Sheet Anda, lalu klik menu{' '}
                    <span className="font-semibold text-slate-900">
                      Extensions → Apps Script
                    </span>{' '}
                    (Ekstensi → Apps Script).
                  </li>
                  <li>
                    Hapus kode bawaan di editor, klik tombol{' '}
                    <span className="font-semibold text-slate-900">Salin Kode Script</span>{' '}
                    di bawah, tempel ke editor Apps Script, lalu klik{' '}
                    <span className="font-semibold text-slate-900">Save (Simpan)</span>.
                  </li>
                  <li>
                    Klik tombol biru{' '}
                    <span className="font-semibold text-slate-900">
                      Deploy → New deployment
                    </span>
                    , pilih jenis{' '}
                    <span className="font-semibold text-slate-900">Web app</span>, atur{' '}
                    <span className="font-semibold text-slate-900">Execute as: Me</span>{' '}
                    dan{' '}
                    <span className="font-semibold text-slate-900">
                      Who has access: Anyone
                    </span>
                    , lalu klik <span className="font-semibold text-slate-900">Deploy</span>{' '}
                    (izinkan akses 1x saat diminta Google).
                  </li>
                  <li>
                    Salin <span className="font-semibold text-slate-900">Web app URL</span>{' '}
                    (yang berakhiran <span className="font-mono">/exec</span>) lalu tempel ke
                    kolom di atas dan klik{' '}
                    <span className="font-semibold text-slate-900">Hubungkan Tanpa Login</span>.
                  </li>
                </ol>
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-900 text-slate-100 overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-2.5">
                  <span className="font-mono text-[11px] text-slate-300">
                    Code.gs — BankSheet Web App Bridge
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyScript}
                    className="inline-flex items-center gap-1.5 rounded bg-teal-700 px-3 py-1 text-xs font-medium text-white hover:bg-teal-600 transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedScript ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Kode Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin Kode Script</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-56 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-slate-200 select-all">
                  {BANKSHEET_APPS_SCRIPT_CODE}
                </pre>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Active Connected Spreadsheet Panel (Works for BOTH Web App & Google Sign-In) */}
      {isConnectedAny && spreadsheetMeta && (
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileSpreadsheet className="h-5 w-5 text-teal-700 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900 truncate">
                  Spreadsheet Aktif: {spreadsheetMeta.title}
                </h2>
                <p className="mt-0.5 font-mono text-xs text-slate-500 truncate">
                  {isConnectedWebApp ? 'Mode Tanpa Login (Apps Script)' : 'Mode Login Google'} · ID:{' '}
                  {spreadsheetMeta.spreadsheetId}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={spreadsheetMeta.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Buka di Google Sheets</span>
              </a>
              <button
                type="button"
                onClick={onRefreshSheet}
                disabled={isConnecting}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isConnecting ? 'animate-spin' : ''}`}
                />
                <span>Sinkronkan</span>
              </button>
              <button
                type="button"
                onClick={isConnectedWebApp ? onDisconnectWebApp : onDisconnectSheet}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 hover:border-red-200 whitespace-nowrap shrink-0"
              >
                <Unlink className="h-3.5 w-3.5" />
                <span>{isConnectedWebApp ? 'Putuskan' : 'Ganti Sheet'}</span>
              </button>
            </div>
          </div>

          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label
                htmlFor="active-tx-tab-select"
                className="block text-sm font-medium text-slate-800"
              >
                Tab Input &amp; Transaksi Bank
              </label>
              <p className="mt-0.5 text-xs text-slate-500">
                Menyimpan TANGGAL (A), NAMA (B), IN / OUT (C), NAMA BANK (D), KODE HP (E), NOMINAL (F), KETERANGAN (G)
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <select
                  id="active-tx-tab-select"
                  value={activeTransactionTab}
                  onChange={(e) => onSelectTransactionTab(e.target.value)}
                  className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  {spreadsheetMeta.sheets.map((tab) => (
                    <option key={tab.sheetId} value={tab.title}>
                      {tab.title}
                    </option>
                  ))}
                </select>
                {!isConnectedWebApp && hasToken && (
                  <button
                    type="button"
                    onClick={onRequestAddTransactionTab}
                    disabled={isConnecting}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-teal-700 hover:bg-teal-50 whitespace-nowrap shrink-0"
                    title="Tambahkan tab Transaksi Bank baru di spreadsheet ini"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tab Baru</span>
                  </button>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="active-bank-tab-select"
                className="block text-sm font-medium text-slate-800"
              >
                Tab Master Bank Data (Sumber Dropdown)
              </label>
              <p className="mt-0.5 text-xs text-slate-500">
                Sumber daftar pilihan dropdown NAMA, NAMA BANK, dan KODE HP
              </p>
              <div className="mt-2.5">
                <select
                  id="active-bank-tab-select"
                  value={activeBankDataTab}
                  onChange={(e) => onSelectBankDataTab(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  <option value="">Gunakan Data CSV Bawaan (Lokal)</option>
                  {spreadsheetMeta.sheets.map((tab) => (
                    <option key={tab.sheetId} value={tab.title}>
                      {tab.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Detected Column Mapping for Active Transaction Tab */}
          {activeTransactionTab && (
            <div className="border-t border-slate-200 bg-slate-50/70 px-6 py-4 space-y-3 rounded-b-lg">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Pemetaan Kolom Aktif — Tab &quot;{activeTransactionTab}&quot;
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Uang masuk ditulis sebagai <span className="font-mono font-semibold text-emerald-700">IN</span> dan uang keluar sebagai <span className="font-mono font-semibold text-red-600">OUT</span> di kolom IN / OUT.
                  </p>
                </div>
                {(txColumnMapping.jenisIndex !== 2 || txColumnMapping.tanggalIndex !== 0) && (
                  <button
                    type="button"
                    onClick={onRequestFixInOutColumn}
                    disabled={isConnecting}
                    className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    Rapikan Kolom A (Tanggal) &amp; C (IN/OUT)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
                {[
                  { label: 'Tanggal', idx: txColumnMapping.tanggalIndex, expected: 0 },
                  { label: 'Nama', idx: txColumnMapping.namaIndex },
                  { label: 'IN / OUT', idx: txColumnMapping.jenisIndex, expected: 2 },
                  { label: 'Nama Bank', idx: txColumnMapping.namaBankIndex },
                  { label: 'Kode HP', idx: txColumnMapping.kodeHpIndex },
                  { label: 'Nominal', idx: txColumnMapping.nominalIndex },
                  { label: 'Keterangan', idx: txColumnMapping.keteranganIndex },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={`rounded-md border px-2.5 py-2 ${
                      typeof item.expected === 'number'
                        ? item.idx === item.expected
                          ? 'border-emerald-300 bg-emerald-50/70'
                          : 'border-amber-300 bg-amber-50/70'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <p className="text-[11px] text-slate-500 truncate">{item.label}</p>
                    <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                      {item.idx >= 0 ? `Kolom ${columnIndexToLetter(item.idx)}` : 'Tidak ada'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Step 2: Alternative Google Account (OAuth) */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              2. Alternatif: Login Akun Google (OAuth)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {user && hasToken
                ? `Terhubung sebagai ${user.displayName || user.email} (${user.email})`
                : 'Opsi standar bila Anda ingin membuat spreadsheet baru langsung dari aplikasi melalui akun Google.'}
            </p>
          </div>

          <div className="shrink-0">
            {user && hasToken ? (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Keluar Akun</span>
              </button>
            ) : (
              <GoogleSignInButton
                onClick={onLogin}
                disabled={isLoggingIn}
                label={
                  isLoggingIn ? 'Menghubungkan...' : 'Sign in with Google'
                }
              />
            )}
          </div>
        </div>

        {authError && (
          <div className="border-t border-red-200 bg-red-50/80 px-6 py-3.5 text-xs text-red-700 space-y-1 rounded-b-lg">
            <p className="font-semibold text-red-800">Gagal Login Google</p>
            <p className="leading-relaxed">{authError}</p>
            <p className="text-[11px] text-red-600">
              Tips: Gunakan metode <strong>1. Koneksi Langsung Tanpa Login Email</strong> di atas agar langsung terhubung tanpa terpengaruh domain login atau sesi habis.
            </p>
          </div>
        )}
      </section>

      {/* Step 3: Create New or Connect Existing Spreadsheet (OAuth) */}
      {hasToken && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* Option A: Create New Dual-Tab Google Sheet */}
          <section className="flex flex-col rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Buat Google Sheet Database Baru (3 Tab)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Otomatis membuat tab &quot;Transaksi Bank&quot;, &quot;Bank Data&quot;, dan &quot;Riwayat Hapus&quot; (retensi 7 hari)
              </p>
            </div>
            <form
              onSubmit={handleCreateSubmit}
              className="flex flex-1 flex-col justify-between p-6 space-y-4"
            >
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="new-sheet-title"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Nama Spreadsheet Baru
                  </label>
                  <input
                    id="new-sheet-title"
                    type="text"
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    placeholder="BANK_DATA_ADV"
                    className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeCurrentData}
                    onChange={(e) => setIncludeCurrentData(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  <span>
                    Impor otomatis{' '}
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      {bankRecordCount}
                    </span>{' '}
                    Master Bank Data
                    {transactionCount > 0 ? (
                      <>
                        {' '}
                        dan{' '}
                        <span className="font-mono font-medium text-slate-900 tabular-nums">
                          {transactionCount}
                        </span>{' '}
                        transaksi saat ini
                      </>
                    ) : (
                      ''
                    )}
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isConnecting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {isConnecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                <span>Buat Google Sheet Baru</span>
              </button>
            </form>
          </section>

          {/* Option B: Connect Existing Google Sheet */}
          <section className="flex flex-col rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Hubungkan Google Sheet yang Sudah Ada
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Tempel URL atau ID spreadsheet Google Sheets milik Anda
              </p>
            </div>
            <form
              onSubmit={handleConnectSubmit}
              className="flex flex-1 flex-col justify-between p-6 space-y-4"
            >
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="existing-sheet-url"
                    className="block text-xs font-medium text-slate-700"
                  >
                    URL atau Spreadsheet ID
                  </label>
                  <input
                    id="existing-sheet-url"
                    type="text"
                    value={sheetUrlInput}
                    onChange={(e) => setSheetUrlInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>

                {connectError && (
                  <p className="text-xs text-red-600 leading-relaxed">
                    {connectError}
                  </p>
                )}

                <p className="text-xs text-slate-500 leading-relaxed">
                  Setelah terhubung, Anda dapat memilih tab Transaksi dan tab Master
                  Bank Data secara terpisah atau membuat tab Transaksi baru langsung dari sini.
                </p>
              </div>

              <button
                type="submit"
                disabled={isConnecting || !sheetUrlInput.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {isConnecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Link2 className="h-4 w-4" />
                )}
                <span>Hubungkan Spreadsheet</span>
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
};
