import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import { SpreadsheetMeta, TransactionColumnMapping } from '../types/bank';
import { extractSpreadsheetId } from '../lib/sheets';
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
  const [webAppUrlInput, setWebAppUrlInput] = useState(
    webAppConfig?.url || DEFAULT_WEB_APP_URL
  );
  const [webAppSecretInput, setWebAppSecretInput] = useState(
    webAppConfig?.secret || ''
  );
  const [showPinField, setShowPinField] = useState(
    Boolean(webAppConfig?.secret)
  );
  const [webAppError, setWebAppError] = useState<string | null>(null);
  const [showScriptGuide, setShowScriptGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  const [showOAuthOptions, setShowOAuthOptions] = useState(
    Boolean((hasToken && !isConnectedWebApp) || authError)
  );
  const [newSheetTitle, setNewSheetTitle] = useState('BANK_DATA_ADV');
  const [includeCurrentData, setIncludeCurrentData] = useState(true);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [connectError, setConnectError] = useState<string | null>(null);

  const isConnectedAny = Boolean(
    (isConnectedWebApp || hasToken) && spreadsheetMeta
  );
  const needsColumnFix =
    Boolean(activeTransactionTab) &&
    (txColumnMapping.jenisIndex !== 2 || txColumnMapping.tanggalIndex !== 0);

  const handleWebAppSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = webAppUrlInput.trim();
    if (!isValidAppsScriptUrl(trimmed)) {
      setWebAppError(
        'URL Web App harus berawalan https://script.google.com/macros/s/... dan berakhiran /exec.'
      );
      return;
    }
    setWebAppError(null);
    try {
      await onConnectWebApp({
        url: trimmed,
        secret: showPinField ? webAppSecretInput.trim() : '',
      });
      setShowScriptGuide(false);
    } catch (err) {
      setWebAppError(
        err instanceof Error
          ? err.message
          : 'Gagal terhubung ke Google Sheets.'
      );
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(BANKSHEET_APPS_SCRIPT_CODE);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      setWebAppError('Salin otomatis diblokir browser. Blok teks lalu tekan Ctrl+C.');
    }
  };

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(sheetUrlInput);
    if (!id) {
      setConnectError('URL atau ID Google Sheets tidak valid.');
      return;
    }
    setConnectError(null);
    try {
      await onConnectExistingSheet(id);
      setSheetUrlInput('');
    } catch (err) {
      setConnectError(
        err instanceof Error ? err.message : 'Gagal menghubungkan spreadsheet.'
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
    <div className="space-y-5 max-w-3xl">
      {/* Main Simplified Google Sheets Card */}
      <section className="rounded-lg border border-slate-200 bg-white">
        {/* Card Header: Active Status & Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="h-5 w-5 text-teal-700 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                {isConnectedAny && spreadsheetMeta
                  ? spreadsheetMeta.title
                  : 'Koneksi Google Sheets'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isConnectedWebApp && spreadsheetMeta
                  ? 'Terhubung langsung tanpa login email'
                  : isConnectedAny && spreadsheetMeta
                  ? 'Terhubung melalui akun Google'
                  : 'Tempel URL Web App Apps Script untuk langsung terhubung tanpa login'}
              </p>
            </div>
          </div>

          {isConnectedAny && spreadsheetMeta && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={spreadsheetMeta.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Buka Sheet</span>
              </a>
              <button
                type="button"
                onClick={onRefreshSheet}
                disabled={isConnecting}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isConnecting ? 'animate-spin' : ''}`}
                />
                <span>Sinkron</span>
              </button>
              <button
                type="button"
                onClick={isConnectedWebApp ? onDisconnectWebApp : onDisconnectSheet}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 hover:border-red-200 whitespace-nowrap"
              >
                <Unlink className="h-3.5 w-3.5" />
                <span>Putuskan</span>
              </button>
            </div>
          )}
        </div>

        <div className="p-6 space-y-5">
          {/* Active Tab Pickers (only shown when connected) */}
          {isConnectedAny && spreadsheetMeta && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="active-tx-tab-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Tab Transaksi
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <select
                    id="active-tx-tab-select"
                    value={activeTransactionTab}
                    onChange={(e) => onSelectTransactionTab(e.target.value)}
                    className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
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
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-teal-700 hover:bg-teal-50 whitespace-nowrap shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Baru</span>
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="active-bank-tab-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Tab Master Bank Data
                </label>
                <select
                  id="active-bank-tab-select"
                  value={activeBankDataTab}
                  onChange={(e) => onSelectBankDataTab(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  <option value="">Data CSV Bawaan (Lokal)</option>
                  {spreadsheetMeta.sheets.map((tab) => (
                    <option key={tab.sheetId} value={tab.title}>
                      {tab.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Only show column-fix banner if columns are misaligned */}
          {isConnectedAny && needsColumnFix && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs">
              <p className="text-amber-900">
                Susunan kolom tab <span className="font-semibold">{activeTransactionTab}</span> belum standar (Kolom A: Tanggal, Kolom C: IN/OUT).
              </p>
              <button
                type="button"
                onClick={onRequestFixInOutColumn}
                disabled={isConnecting}
                className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                Rapikan Kolom
              </button>
            </div>
          )}

          {/* Single-Row Direct Web App URL Form */}
          <form
            onSubmit={handleWebAppSubmit}
            className={
              isConnectedAny ? 'border-t border-slate-200 pt-5 space-y-3' : 'space-y-3'
            }
          >
            <div>
              <label
                htmlFor="webapp-url-input"
                className="block text-xs font-medium text-slate-700"
              >
                URL Web App Google Sheets
              </label>
              <div className="mt-1.5 flex flex-col sm:flex-row gap-2">
                <input
                  id="webapp-url-input"
                  type="url"
                  value={webAppUrlInput}
                  onChange={(e) => {
                    setWebAppUrlInput(e.target.value);
                    setWebAppError(null);
                  }}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="flex-1 rounded-md border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
                <button
                  type="submit"
                  disabled={isConnecting || !webAppUrlInput.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isConnecting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  <span>{isConnectedWebApp ? 'Simpan' : 'Hubungkan'}</span>
                </button>
              </div>
            </div>

            {showPinField && (
              <div className="max-w-xs">
                <label
                  htmlFor="webapp-secret-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  PIN Akses (Opsional)
                </label>
                <input
                  id="webapp-secret-input"
                  type="password"
                  value={webAppSecretInput}
                  onChange={(e) => setWebAppSecretInput(e.target.value)}
                  placeholder="Samakan dengan API_SECRET di script"
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                />
              </div>
            )}

            {webAppError && (
              <p className="text-xs text-red-600 leading-relaxed">{webAppError}</p>
            )}

            {/* Minimal helper links */}
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <button
                type="button"
                onClick={() => setShowScriptGuide((prev) => !prev)}
                className="inline-flex items-center gap-1 font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
              >
                <span>
                  {showScriptGuide
                    ? 'Tutup Kode Script'
                    : 'Kode Script & Panduan'}
                </span>
                {showScriptGuide ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowPinField((prev) => !prev)}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 whitespace-nowrap"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{showPinField ? 'Sembunyikan PIN' : 'Pakai PIN'}</span>
              </button>
            </div>
          </form>

          {/* Collapsible Setup Script */}
          {showScriptGuide && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <ol className="list-decimal pl-5 space-y-1 text-xs text-slate-600 leading-relaxed">
                <li>
                  Di Google Sheet buka <strong>Extensions → Apps Script</strong>.
                </li>
                <li>
                  Salin kode di bawah, tempel ke editor, lalu klik <strong>Save</strong>.
                </li>
                <li>
                  Klik <strong>Deploy → New deployment → Web app</strong> (Execute as: <strong>Me</strong>, Who has access: <strong>Anyone</strong>).
                </li>
                <li>
                  Salin tautan <strong>/exec</strong> lalu tempel di kolom atas dan klik <strong>Hubungkan</strong>.
                </li>
              </ol>

              <div className="rounded-md border border-slate-200 bg-slate-900 text-slate-100 overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-3.5 py-2">
                  <span className="font-mono text-[11px] text-slate-300">
                    Code.gs
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyScript}
                    className="inline-flex items-center gap-1.5 rounded bg-teal-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-600 whitespace-nowrap shrink-0"
                  >
                    {copiedScript ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin Kode</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-48 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-slate-200 select-all">
                  {BANKSHEET_APPS_SCRIPT_CODE}
                </pre>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Collapsible Secondary Option: Google Account OAuth */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => setShowOAuthOptions((prev) => !prev)}
          className="flex w-full items-center justify-between gap-3 px-6 py-3.5 text-left hover:bg-slate-50/70 transition-colors rounded-lg"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-700">
              Opsi Lain: Login Email Google
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {user && hasToken
                ? `Masuk sebagai ${user.email}`
                : 'Opsional — untuk membuat file Google Sheet baru lewat akun Google'}
            </p>
          </div>
          {showOAuthOptions ? (
            <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
          )}
        </button>

        {showOAuthOptions && (
          <div className="border-t border-slate-200 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                {user && hasToken
                  ? `Akun aktif: ${user.email}`
                  : 'Masuk dengan akun Google jika ingin membuat atau memilih spreadsheet langsung.'}
              </p>
              {user && hasToken ? (
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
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

            {authError && (
              <div className="rounded-md border border-red-200 bg-red-50/80 px-4 py-3 text-xs text-red-700 leading-relaxed">
                {authError}
              </div>
            )}

            {hasToken && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <form onSubmit={handleCreateSubmit} className="space-y-3">
                  <p className="text-xs font-semibold text-slate-800">
                    Buat Sheet Baru
                  </p>
                  <input
                    type="text"
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    placeholder="BANK_DATA_ADV"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                  <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeCurrentData}
                      onChange={(e) => setIncludeCurrentData(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
                    />
                    <span>
                      Sertakan {bankRecordCount} bank &amp; {transactionCount} transaksi
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={isConnecting}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Buat Google Sheet</span>
                  </button>
                </form>

                <form onSubmit={handleConnectSubmit} className="space-y-3">
                  <p className="text-xs font-semibold text-slate-800">
                    Hubungkan Sheet yang Ada
                  </p>
                  <input
                    type="text"
                    value={sheetUrlInput}
                    onChange={(e) => setSheetUrlInput(e.target.value)}
                    placeholder="Tempel URL atau ID Google Sheets"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 placeholder:font-sans focus:border-teal-700 focus:outline-none"
                  />
                  {connectError && (
                    <p className="text-xs text-red-600">{connectError}</p>
                  )}
                  <button
                    type="submit"
                    disabled={isConnecting || !sheetUrlInput.trim()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Hubungkan Sheet</span>
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
