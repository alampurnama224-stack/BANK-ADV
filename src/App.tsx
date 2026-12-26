import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowLeftRight,
  CloudOff,
  Database,
  FilePlus2,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  Palette,
  Plus,
  Settings2,
  Wifi,
  X,
} from 'lucide-react';
import {
  BankInput,
  BankRecord,
  ColumnMapping,
  CompletenessFilter,
  computeDeletedTimestamps,
  ConfirmDialogState,
  CustomKeteranganOptions,
  DeletedTransactionRecord,
  formatRupiah,
  getTodayIsoDate,
  isDeletedRecordExpired,
  NavigationTab,
  normalizeDateString,
  OfflineQueuedTransaction,
  OfflineQueueReason,
  SpreadsheetMeta,
  TransactionColumnMapping,
  TransactionInput,
  TransactionRecord,
  TransactionType,
  TransactionTypeFilter,
} from './types/bank';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/auth';
import {
  addTransactionsTab,
  appendBankRecords,
  appendDeletedTransactionRecord,
  appendTransactionRecords,
  BANK_DATA_HEADERS,
  createBankSpreadsheet,
  deleteBankRecord,
  DELETED_TRANSACTION_TAB_TITLE,
  ensureDeletedTransactionsTab,
  fetchDeletedTransactionRecords,
  fetchSheetRecords,
  fetchTransactionRecords,
  findTrashTab,
  getSpreadsheetMeta,
  reformatTransactionTabWithInOut,
  SheetsAuthError,
  TRANSACTION_HEADERS,
  updateBankRecord,
  updateTransactionRecord,
} from './lib/sheets';
import {
  formatTransactionTypeForSheet,
  loadInitialAttachedCsv,
} from './lib/csv';
import {
  BACKGROUND_THEMES,
  BackgroundThemeId,
  getBackgroundTheme,
  loadSavedBackgroundTheme,
  saveBackgroundTheme,
} from './lib/theme';
import {
  createOfflineQueueItems,
  loadCachedSheetTransactions,
  loadManualOfflineMode,
  loadOfflineQueue,
  offlineQueueToRecords,
  saveCachedSheetTransactions,
  saveManualOfflineMode,
  saveOfflineQueue,
} from './lib/offlineQueue';
import {
  clearWebAppConfig,
  loadWebAppConfig,
  saveWebAppConfig,
  webAppAppendBankRecords,
  webAppAppendTransactions,
  webAppDeleteBankRecord,
  webAppDeleteTransaction,
  webAppPermanentDeleteTrash,
  webAppReformatTransactionTab,
  webAppRestoreDeletedTransaction,
  webAppSync,
  webAppUpdateBankRecord,
  webAppUpdateTransaction,
  WebAppConfig,
} from './lib/appsScript';
import { DashboardView } from './components/DashboardView';
import { TransactionInputForm } from './components/TransactionInputForm';
import { TransactionTableView } from './components/TransactionTableView';
import { BankInputForm } from './components/BankInputForm';
import { DatabaseTableView } from './components/DatabaseTableView';
import { SheetConnectionView } from './components/SheetConnectionView';
import { ConfirmModal } from './components/ConfirmModal';
import { EditRecordModal } from './components/EditRecordModal';
import { EditTransactionModal } from './components/EditTransactionModal';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { OfflineQueueBanner } from './components/OfflineQueueBanner';

const SAVED_SHEET_ID_KEY = 'banksheet_last_spreadsheet_id';
const SAVED_TX_TAB_KEY = 'banksheet_last_tx_tab';
const SAVED_BANK_TAB_KEY = 'banksheet_last_bank_tab';
const SAVED_CUSTOM_OPTIONS_KEY = 'banksheet_custom_keterangan_options';
const SAVED_LOCAL_TRASH_KEY = 'banksheet_deleted_transactions';

function loadSavedLocalTrash(): DeletedTransactionRecord[] {
  try {
    const raw = localStorage.getItem(SAVED_LOCAL_TRASH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const active = parsed.filter(
      (item): item is DeletedTransactionRecord =>
        item &&
        typeof item === 'object' &&
        typeof item.deletedAt === 'string' &&
        !isDeletedRecordExpired(item)
    );
    if (active.length !== parsed.length) {
      localStorage.setItem(SAVED_LOCAL_TRASH_KEY, JSON.stringify(active));
    }
    return active;
  } catch {
    return [];
  }
}

function saveLocalTrash(items: DeletedTransactionRecord[]): void {
  try {
    const active = items.filter((item) => !isDeletedRecordExpired(item));
    localStorage.setItem(SAVED_LOCAL_TRASH_KEY, JSON.stringify(active));
  } catch {
    // ignore storage quota errors
  }
}

function loadSavedCustomOptions(): CustomKeteranganOptions {
  try {
    const raw = localStorage.getItem(SAVED_CUSTOM_OPTIONS_KEY);
    if (!raw) return { MASUK: [], KELUAR: [] };
    const parsed = JSON.parse(raw);
    return {
      MASUK: Array.isArray(parsed?.MASUK) ? parsed.MASUK : [],
      KELUAR: Array.isArray(parsed?.KELUAR) ? parsed.KELUAR : [],
    };
  } catch {
    return { MASUK: [], KELUAR: [] };
  }
}

const DEFAULT_BANK_MAPPING: ColumnMapping = {
  namaIndex: 0,
  namaBankIndex: 1,
  kodeHpIndex: 2,
  headers: BANK_DATA_HEADERS,
};

const DEFAULT_TX_MAPPING: TransactionColumnMapping = {
  tanggalIndex: 0,
  namaIndex: 1,
  jenisIndex: 2,
  namaBankIndex: 3,
  kodeHpIndex: 4,
  nominalIndex: 5,
  keteranganIndex: 6,
  headers: TRANSACTION_HEADERS,
};

interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  text: string;
}

const NAV_ITEMS: Array<{
  id: NavigationTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'input', label: 'Input Transaksi', icon: FilePlus2 },
  { id: 'transactions', label: 'Riwayat Transaksi', icon: ArrowLeftRight },
  { id: 'bankdata', label: 'Master Bank Data', icon: Database },
  { id: 'settings', label: 'Google Sheets', icon: Settings2 },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavigationTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAddBankDataForm, setShowAddBankDataForm] = useState(false);
  const [bgThemeId, setBgThemeId] = useState<BackgroundThemeId>(() =>
    loadSavedBackgroundTheme()
  );

  const activeTheme = useMemo(
    () => getBackgroundTheme(bgThemeId),
    [bgThemeId]
  );

  const handleSelectBgTheme = useCallback((nextId: BackgroundThemeId) => {
    setBgThemeId(nextId);
    saveBackgroundTheme(nextId);
  }, []);

  // Auth state (access token is kept strictly in memory)
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // No-login Google Apps Script Web App connection state
  const [webAppConfig, setWebAppConfig] = useState<WebAppConfig | null>(
    loadWebAppConfig
  );
  const webAppConfigRef = useRef<WebAppConfig | null>(webAppConfig);
  useEffect(() => {
    webAppConfigRef.current = webAppConfig;
  }, [webAppConfig]);
  const [isConnectedWebApp, setIsConnectedWebApp] = useState<boolean>(false);

  // Spreadsheet connection state (dual-tab: Transaksi Bank + Master Bank Data)
  const [spreadsheetMeta, setSpreadsheetMeta] = useState<SpreadsheetMeta | null>(
    null
  );
  const [activeTransactionTab, setActiveTransactionTab] = useState<string>('');
  const [activeBankDataTab, setActiveBankDataTab] = useState<string>('');
  const [activeTrashTab, setActiveTrashTab] = useState<string>('');
  const [trashHasHeader, setTrashHasHeader] = useState<boolean>(true);
  const [txColumnMapping, setTxColumnMapping] =
    useState<TransactionColumnMapping>(DEFAULT_TX_MAPPING);
  const [txHasHeader, setTxHasHeader] = useState<boolean>(true);
  const [bankColumnMapping, setBankColumnMapping] =
    useState<ColumnMapping>(DEFAULT_BANK_MAPPING);
  const [bankHasHeader, setBankHasHeader] = useState<boolean>(true);
  const [isConnectingSheet, setIsConnectingSheet] = useState(false);

  // Data state
  const [bankRecords, setBankRecords] = useState<BankRecord[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>(
    loadCachedSheetTransactions
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedTransaction[]>(
    loadOfflineQueue
  );
  const offlineQueueRef = useRef<OfflineQueuedTransaction[]>(offlineQueue);
  useEffect(() => {
    offlineQueueRef.current = offlineQueue;
  }, [offlineQueue]);

  const [manualOfflineMode, setManualOfflineMode] = useState<boolean>(
    loadManualOfflineMode
  );
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);

  const [deletedTransactions, setDeletedTransactions] = useState<
    DeletedTransactionRecord[]
  >(loadSavedLocalTrash);
  const [customOptions, setCustomOptions] = useState<CustomKeteranganOptions>(
    loadSavedCustomOptions
  );
  const [isLoadingData, setIsLoadingData] = useState(true);

  // Transaction table filters
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<TransactionTypeFilter>('ALL');
  const [txBankFilter, setTxBankFilter] = useState('');
  const [txNameFilter, setTxNameFilter] = useState('');
  const [txCategoryFilter, setTxCategoryFilter] = useState('');

  // Master Bank Data table filters
  const [bankSearch, setBankSearch] = useState('');
  const [bankFilter, setBankFilter] = useState('');
  const [hpFilter, setHpFilter] = useState('');
  const [completenessFilter, setCompletenessFilter] =
    useState<CompletenessFilter>('all');

  // Modals & notifications
  const [editingBankRecord, setEditingBankRecord] = useState<BankRecord | null>(
    null
  );
  const [editingTransaction, setEditingTransaction] =
    useState<TransactionRecord | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(
    null
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now();
    setToast({ id, type, text });
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 4500);
  }, []);

  const handleAddCustomOption = useCallback(
    (jenis: TransactionType, rawLabel: string) => {
      const label = rawLabel.trim().toUpperCase();
      if (!label) return;
      setCustomOptions((prev) => {
        if (prev[jenis].includes(label)) return prev;
        const updated: CustomKeteranganOptions = {
          ...prev,
          [jenis]: [...prev[jenis], label],
        };
        try {
          localStorage.setItem(SAVED_CUSTOM_OPTIONS_KEY, JSON.stringify(updated));
        } catch {
          // ignore storage quota errors
        }
        return updated;
      });
      showToast(
        'success',
        `Pilihan "${label}" ditambahkan ke daftar ${jenis === 'MASUK' ? 'Uang Masuk' : 'Uang Keluar'}.`
      );
    },
    [showToast]
  );

  const handleAuthExpired = useCallback(
    (customMessage?: string) => {
      clearAccessToken();
      setAccessToken(null);
      showToast(
        'error',
        customMessage ||
          'Sesi akses Google Sheets berakhir. Transaksi baru otomatis disimpan di Mode Offline sampai Anda masuk kembali.'
      );
    },
    [showToast]
  );

  const enqueueOfflineTransactions = useCallback(
    (
      inputs: TransactionInput[],
      reason: OfflineQueueReason,
      sourceLabel?: string
    ) => {
      if (inputs.length === 0) return [];
      const created = createOfflineQueueItems(inputs, reason, sourceLabel);
      setOfflineQueue((prev) => {
        const next = [...prev, ...created];
        offlineQueueRef.current = next;
        saveOfflineQueue(next);
        return next;
      });
      return created;
    },
    []
  );

  const handleRemoveOfflineQueueItem = useCallback(
    (queueId: string) => {
      setOfflineQueue((prev) => {
        const next = prev.filter((item) => item.id !== queueId);
        offlineQueueRef.current = next;
        saveOfflineQueue(next);
        return next;
      });
      showToast('success', 'Item dihapus dari antrean Mode Offline.');
    },
    [showToast]
  );

  // Track browser online / offline status
  useEffect(() => {
    const onOnline = () => {
      setIsBrowserOnline(true);
      if (offlineQueueRef.current.length > 0) {
        showToast(
          'success',
          `Koneksi internet kembali aktif. ${offlineQueueRef.current.length} data Mode Offline siap dikirim ke Google Sheets.`
        );
      }
    };
    const onOffline = () => {
      setIsBrowserOnline(false);
      showToast(
        'error',
        'Koneksi internet terputus — Mode Offline aktif otomatis. Input transaksi tetap aman di perangkat.'
      );
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [showToast]);

  // Load initial attached CSV Master Bank Data on startup
  useEffect(() => {
    let active = true;
    loadInitialAttachedCsv().then((initialRows) => {
      if (active) {
        setBankRecords(initialRows);
        setIsLoadingData(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Periodically auto-purge local Riwayat Hapus entries past 7 days
  useEffect(() => {
    const prune = () => {
      setDeletedTransactions((prev) => {
        const active = prev.filter((item) => !isDeletedRecordExpired(item));
        if (active.length !== prev.length && !spreadsheetMeta) {
          saveLocalTrash(active);
        }
        return active.length === prev.length ? prev : active;
      });
    };
    const timer = window.setInterval(prune, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [spreadsheetMeta]);

  const loadTransactionTab = useCallback(
    async (spreadsheetId: string, tabName: string, token: string) => {
      if (!tabName) return null;
      const result = await fetchTransactionRecords(spreadsheetId, tabName, token);
      setTransactions(result.records);
      saveCachedSheetTransactions(result.records);
      setTxColumnMapping(result.columnMapping);
      setTxHasHeader(result.hasHeader);
      setActiveTransactionTab(tabName);
      localStorage.setItem(SAVED_TX_TAB_KEY, tabName);
      return result;
    },
    []
  );

  const loadBankDataTab = useCallback(
    async (spreadsheetId: string, tabName: string, token: string) => {
      if (!tabName) {
        setActiveBankDataTab('');
        localStorage.removeItem(SAVED_BANK_TAB_KEY);
        const csvRows = await loadInitialAttachedCsv();
        setBankRecords(csvRows);
        return;
      }
      const result = await fetchSheetRecords(spreadsheetId, tabName, token);
      setBankRecords(result.records);
      setBankColumnMapping(result.columnMapping);
      setBankHasHeader(result.hasHeader);
      setActiveBankDataTab(tabName);
      localStorage.setItem(SAVED_BANK_TAB_KEY, tabName);
    },
    []
  );

  const loadTrashTab = useCallback(
    async (
      spreadsheetId: string,
      tabName: string,
      sheetId: number | undefined,
      token: string
    ) => {
      if (!tabName) {
        setActiveTrashTab('');
        setDeletedTransactions(loadSavedLocalTrash());
        return;
      }
      const result = await fetchDeletedTransactionRecords(
        spreadsheetId,
        tabName,
        sheetId,
        token
      );
      setDeletedTransactions(result.records);
      setTrashHasHeader(result.hasHeader);
      setActiveTrashTab(tabName);
      if (result.purgedCount > 0) {
        showToast(
          'success',
          `${result.purgedCount} data Riwayat Hapus yang melewati 7 hari telah terhapus otomatis.`
        );
      }
    },
    [showToast]
  );

  const syncAllTabs = useCallback(
    async (
      spreadsheetId: string,
      txTab: string,
      bankTab: string,
      token: string,
      trashTabInfo?: { title: string; sheetId?: number } | null
    ) => {
      setIsLoadingData(true);
      try {
        const [txResult] = await Promise.all([
          txTab
            ? loadTransactionTab(spreadsheetId, txTab, token)
            : Promise.resolve(null),
          bankTab
            ? loadBankDataTab(spreadsheetId, bankTab, token)
            : Promise.resolve(),
          trashTabInfo?.title
            ? loadTrashTab(
                spreadsheetId,
                trashTabInfo.title,
                trashTabInfo.sheetId,
                token
              )
            : Promise.resolve(),
        ]);
        return txResult;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          handleAuthExpired();
        } else {
          showToast(
            'error',
            err instanceof Error
              ? err.message
              : 'Gagal memuat data dari Google Sheets.'
          );
        }
        return null;
      } finally {
        setIsLoadingData(false);
      }
    },
    [handleAuthExpired, loadBankDataTab, loadTransactionTab, loadTrashTab, showToast]
  );

  const connectToWebAppRef = useRef<
    | ((
        config: WebAppConfig,
        options?: {
          txTab?: string;
          bankTab?: string;
          silent?: boolean;
          autoPromptOfflineSync?: boolean;
        }
      ) => Promise<void>)
    | null
  >(null);

  const requestSyncOfflineQueue = useCallback(
    (targetOverride?: {
      mode?: 'webapp' | 'oauth';
      webAppConfig?: WebAppConfig;
      spreadsheetId: string;
      title: string;
      tabName: string;
      columnMapping: TransactionColumnMapping;
      hasHeader: boolean;
      existingSheetTxCount: number;
      token?: string;
    }) => {
      const pendingItems = offlineQueueRef.current;
      if (pendingItems.length === 0) return;

      const useWebApp =
        targetOverride?.mode === 'webapp' ||
        (targetOverride?.mode !== 'oauth' &&
          isConnectedWebApp &&
          Boolean(targetOverride?.webAppConfig || webAppConfigRef.current));

      const activeWebAppCfg =
        targetOverride?.webAppConfig || webAppConfigRef.current;
      const token = targetOverride?.token || getAccessToken();
      const targetSheetId =
        targetOverride?.spreadsheetId || spreadsheetMeta?.spreadsheetId;
      const targetTitle = targetOverride?.title || spreadsheetMeta?.title;
      const targetTab = targetOverride?.tabName || activeTransactionTab;
      const targetMapping = targetOverride?.columnMapping || txColumnMapping;
      const targetHasHeader =
        targetOverride?.hasHeader ?? txHasHeader;
      const targetTxCount =
        targetOverride?.existingSheetTxCount ?? transactions.length;

      if (useWebApp) {
        if (!activeWebAppCfg || !targetTitle || !targetTab) return;
      } else {
        if (!token || !targetSheetId || !targetTitle || !targetTab) return;
      }

      const masukTotal = pendingItems
        .filter((i) => i.input.jenis === 'MASUK')
        .reduce((sum, i) => sum + i.input.nominal, 0);
      const keluarTotal = pendingItems
        .filter((i) => i.input.jenis === 'KELUAR')
        .reduce((sum, i) => sum + i.input.nominal, 0);
      const previewNames = Array.from(
        new Set(pendingItems.map((i) => i.input.nama).filter(Boolean))
      ).slice(0, 4);

      setConfirmDialog({
        isOpen: true,
        title: `Kirim ${pendingItems.length} Data Mode Offline ke Google Sheets?`,
        description: `Terdapat ${pendingItems.length} transaksi di antrean Mode Offline (Tunggu). Konfirmasi untuk memasukkan seluruh data tersebut otomatis ke spreadsheet "${targetTitle}" tab "${targetTab}".`,
        details: [
          { label: 'Spreadsheet Tujuan', value: `${targetTitle} · ${targetTab}` },
          {
            label: 'Metode Koneksi',
            value: useWebApp
              ? 'Koneksi Langsung Tanpa Login (Apps Script)'
              : 'Akun Google (OAuth)',
          },
          { label: 'Jumlah Antrean', value: `${pendingItems.length} transaksi` },
          {
            label: 'Total Masuk / Keluar',
            value: `+${formatRupiah(masukTotal)} / -${formatRupiah(keluarTotal)}`,
          },
          {
            label: 'Nama Terlibat',
            value:
              previewNames.length > 0
                ? `${previewNames.join(', ')}${
                    pendingItems.length > previewNames.length ? ', ...' : ''
                  }`
                : '—',
          },
        ],
        confirmLabel: `Kirim ${pendingItems.length} Data ke Sheets`,
        variant: 'primary',
        onConfirm: async () => {
          const snapshot = [...offlineQueueRef.current];
          if (snapshot.length === 0) return;
          setIsSyncingQueue(true);
          try {
            if (useWebApp && activeWebAppCfg) {
              await webAppAppendTransactions(
                activeWebAppCfg,
                targetTab,
                snapshot.map((item) => item.input)
              );
              const syncedIds = new Set(snapshot.map((item) => item.id));
              setOfflineQueue((prev) => {
                const remaining = prev.filter((item) => !syncedIds.has(item.id));
                offlineQueueRef.current = remaining;
                saveOfflineQueue(remaining);
                return remaining;
              });
              if (connectToWebAppRef.current) {
                await connectToWebAppRef.current(activeWebAppCfg, {
                  txTab: targetTab,
                  bankTab: activeBankDataTab,
                  silent: true,
                  autoPromptOfflineSync: false,
                });
              }
            } else if (token && targetSheetId) {
              await appendTransactionRecords(
                targetSheetId,
                targetTab,
                snapshot.map((item) => item.input),
                token,
                targetMapping,
                targetTxCount === 0 && !targetHasHeader
              );
              const syncedIds = new Set(snapshot.map((item) => item.id));
              setOfflineQueue((prev) => {
                const remaining = prev.filter((item) => !syncedIds.has(item.id));
                offlineQueueRef.current = remaining;
                saveOfflineQueue(remaining);
                return remaining;
              });
              await loadTransactionTab(targetSheetId, targetTab, token);
            }
            showToast(
              'success',
              `${snapshot.length} transaksi dari Mode Offline berhasil masuk ke Google Sheets "${targetTitle}".`
            );
          } catch (err) {
            if (err instanceof SheetsAuthError) {
              handleAuthExpired(
                'Sesi Google berakhir saat sinkronisasi. Data antrean Mode Offline tetap aman — silakan Sign In kembali.'
              );
            } else {
              showToast(
                'error',
                `${
                  err instanceof Error
                    ? err.message
                    : 'Gagal mengirim antrean offline.'
                } Data tetap tersimpan aman di antrean Mode Offline.`
              );
            }
          } finally {
            setIsSyncingQueue(false);
          }
        },
      });
    },
    [
      activeBankDataTab,
      activeTransactionTab,
      handleAuthExpired,
      isConnectedWebApp,
      loadTransactionTab,
      showToast,
      spreadsheetMeta,
      transactions.length,
      txColumnMapping,
      txHasHeader,
    ]
  );

  // Connect directly to Google Sheets via Google Apps Script Web App (no Google login required)
  const connectToWebApp = useCallback(
    async (
      config: WebAppConfig,
      options?: {
        txTab?: string;
        bankTab?: string;
        silent?: boolean;
        autoPromptOfflineSync?: boolean;
      }
    ) => {
      setIsConnectingSheet(true);
      setIsLoadingData(true);
      try {
        const useCsvBankFallback = options?.bankTab === '';
        const savedTxTab =
          options?.txTab ?? (localStorage.getItem(SAVED_TX_TAB_KEY) || '');
        const savedBankTab = useCsvBankFallback
          ? ''
          : options?.bankTab ??
            (localStorage.getItem(SAVED_BANK_TAB_KEY) || '');

        const result = await webAppSync(config, {
          txTab: savedTxTab,
          bankTab: savedBankTab,
        });

        setWebAppConfig(config);
        webAppConfigRef.current = config;
        saveWebAppConfig(config);
        setIsConnectedWebApp(true);
        setSpreadsheetMeta(result.meta);

        setTransactions(result.transactions);
        saveCachedSheetTransactions(result.transactions);
        setTxColumnMapping(result.txColumnMapping);
        setTxHasHeader(result.txHasHeader);
        setActiveTransactionTab(result.txTab);
        if (result.txTab) {
          localStorage.setItem(SAVED_TX_TAB_KEY, result.txTab);
        }

        if (useCsvBankFallback) {
          setActiveBankDataTab('');
          localStorage.removeItem(SAVED_BANK_TAB_KEY);
          const csvRows = await loadInitialAttachedCsv();
          setBankRecords(csvRows);
        } else if (result.bankTab) {
          setBankRecords(result.bankRecords);
          setBankColumnMapping(result.bankColumnMapping);
          setBankHasHeader(result.bankHasHeader);
          setActiveBankDataTab(result.bankTab);
          localStorage.setItem(SAVED_BANK_TAB_KEY, result.bankTab);
        } else {
          setActiveBankDataTab('');
        }

        setDeletedTransactions(result.deletedTransactions);
        setActiveTrashTab(result.trashTab);

        if (result.purgedCount > 0) {
          showToast(
            'success',
            `${result.purgedCount} data Riwayat Hapus yang melewati 7 hari telah terhapus otomatis.`
          );
        } else if (!options?.silent) {
          showToast(
            'success',
            `Terhubung langsung tanpa login ke "${result.meta.title}".`
          );
        }

        if (
          options?.autoPromptOfflineSync !== false &&
          offlineQueueRef.current.length > 0 &&
          result.txTab
        ) {
          requestSyncOfflineQueue({
            mode: 'webapp',
            webAppConfig: config,
            spreadsheetId: result.meta.spreadsheetId,
            title: result.meta.title,
            tabName: result.txTab,
            columnMapping: result.txColumnMapping,
            hasHeader: result.txHasHeader,
            existingSheetTxCount: result.transactions.length,
          });
        }
      } catch (err) {
        if (!options?.silent) {
          throw err;
        }
      } finally {
        setIsConnectingSheet(false);
        setIsLoadingData(false);
      }
    },
    [requestSyncOfflineQueue, showToast]
  );

  useEffect(() => {
    connectToWebAppRef.current = connectToWebApp;
  }, [connectToWebApp]);

  // Auto-connect saved no-login Apps Script Web App on startup (zero login needed)
  const webAppBootstrappedRef = useRef(false);
  useEffect(() => {
    if (webAppBootstrappedRef.current) return;
    webAppBootstrappedRef.current = true;
    const saved = loadWebAppConfig();
    if (saved && (typeof navigator === 'undefined' || navigator.onLine)) {
      connectToWebApp(saved, {
        silent: true,
        autoPromptOfflineSync: true,
      }).catch(() => {
        // Keep cached data + offline mode if unreachable on startup
      });
    }
  }, [connectToWebApp]);

  // Automatically reconnect Web App when browser comes back online
  useEffect(() => {
    if (isBrowserOnline && webAppConfigRef.current && !isConnectedWebApp) {
      connectToWebApp(webAppConfigRef.current, {
        silent: true,
        autoPromptOfflineSync: true,
      }).catch(() => {
        // Ignore silent reconnect error
      });
    }
  }, [connectToWebApp, isBrowserOnline, isConnectedWebApp]);

  const handleDisconnectWebApp = useCallback(async () => {
    clearWebAppConfig();
    setWebAppConfig(null);
    webAppConfigRef.current = null;
    setIsConnectedWebApp(false);
    if (!getAccessToken()) {
      setSpreadsheetMeta(null);
      setActiveTransactionTab('');
      setActiveBankDataTab('');
      setActiveTrashTab('');
      setDeletedTransactions(loadSavedLocalTrash());
      const csvRows = await loadInitialAttachedCsv();
      setBankRecords(csvRows);
    }
    showToast('success', 'Koneksi Langsung Tanpa Login telah dilepas.');
  }, [showToast]);

  // Connect to an existing Google Sheet by ID and smartly detect Transaksi, Bank Data & Riwayat Hapus tabs
  const connectToSpreadsheet = useCallback(
    async (
      spreadsheetId: string,
      tokenOverride?: string,
      autoPromptOfflineSync = true
    ) => {
      const token = tokenOverride || getAccessToken();
      if (!token) {
        showToast('error', 'Silakan masuk dengan Google terlebih dahulu.');
        return null;
      }

      setIsConnectingSheet(true);
      try {
        const meta = await getSpreadsheetMeta(spreadsheetId, token);
        if (meta.sheets.length === 0) {
          throw new Error('Spreadsheet tidak memiliki lembar kerja (tab).');
        }
        setIsConnectedWebApp(false);
        setSpreadsheetMeta(meta);
        localStorage.setItem(SAVED_SHEET_ID_KEY, meta.spreadsheetId);

        const savedTxTab = localStorage.getItem(SAVED_TX_TAB_KEY);
        const savedBankTab = localStorage.getItem(SAVED_BANK_TAB_KEY);

        const trashTabObj = findTrashTab(meta);

        const detectedTxTab =
          meta.sheets.find(
            (s) => s.title === savedTxTab && s.title !== trashTabObj?.title
          )?.title ||
          meta.sheets.find(
            (s) =>
              s.title !== trashTabObj?.title &&
              /transaksi|input|mutasi|kas/i.test(s.title)
          )?.title ||
          meta.sheets.find((s) => s.title !== trashTabObj?.title)?.title ||
          meta.sheets[0].title;

        const detectedBankTab =
          meta.sheets.find(
            (s) =>
              s.title === savedBankTab &&
              s.title !== detectedTxTab &&
              s.title !== trashTabObj?.title
          )?.title ||
          meta.sheets.find(
            (s) =>
              s.title !== detectedTxTab &&
              s.title !== trashTabObj?.title &&
              /bank\s*data|master|data\s*bank|rekening/i.test(s.title)
          )?.title ||
          (meta.sheets.length > 1
            ? meta.sheets.find(
                (s) =>
                  s.title !== detectedTxTab && s.title !== trashTabObj?.title
              )?.title || ''
            : '');

        if (!trashTabObj) {
          setActiveTrashTab('');
          setDeletedTransactions([]);
        }

        const txResult = await syncAllTabs(
          meta.spreadsheetId,
          detectedTxTab,
          detectedBankTab,
          token,
          trashTabObj
            ? { title: trashTabObj.title, sheetId: trashTabObj.sheetId }
            : null
        );
        showToast('success', `Terhubung ke spreadsheet "${meta.title}".`);

        if (autoPromptOfflineSync && offlineQueueRef.current.length > 0) {
          requestSyncOfflineQueue({
            spreadsheetId: meta.spreadsheetId,
            title: meta.title,
            tabName: detectedTxTab,
            columnMapping: txResult?.columnMapping ?? DEFAULT_TX_MAPPING,
            hasHeader: txResult?.hasHeader ?? true,
            existingSheetTxCount: txResult?.records.length ?? 0,
            token,
          });
        }

        return { meta, detectedTxTab, txResult };
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          handleAuthExpired();
          return null;
        } else {
          throw err;
        }
      } finally {
        setIsConnectingSheet(false);
      }
    },
    [handleAuthExpired, requestSyncOfflineQueue, showToast, syncAllTabs]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
      },
      (signedInUser) => {
        setUser(signedInUser);
        setAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setAccessToken(result.accessToken);
        setAuthError(null);

        // Automatically exit manual offline mode when user signs back in
        if (manualOfflineMode) {
          setManualOfflineMode(false);
          saveManualOfflineMode(false);
        }

        showToast('success', `Masuk sebagai ${result.user.email}`);

        const savedId = localStorage.getItem(SAVED_SHEET_ID_KEY);
        if (savedId) {
          try {
            await connectToSpreadsheet(savedId, result.accessToken, true);
          } catch {
            localStorage.removeItem(SAVED_SHEET_ID_KEY);
            if (offlineQueueRef.current.length > 0) {
              setActiveNav('settings');
              showToast(
                'error',
                `Pilih Google Sheet di tab ini untuk mengirim ${offlineQueueRef.current.length} data Mode Offline.`
              );
            }
          }
        } else if (offlineQueueRef.current.length > 0) {
          setActiveNav('settings');
          showToast(
            'success',
            `Berhasil masuk Google — pilih atau buat Google Sheet untuk mengirim ${offlineQueueRef.current.length} data Mode Offline.`
          );
        }
      }
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMessage =
        err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.';
      const combined = `${code} ${rawMessage}`;

      if (combined.includes('unauthorized-domain')) {
        const host =
          typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
        const msg = `Domain "${host}" belum diizinkan di Firebase Authentication. Buka Firebase Console → Authentication → Settings → Authorized domains, lalu tambahkan "${host}".`;
        setAuthError(msg);
        showToast('error', msg);
      } else if (combined.includes('popup-blocked')) {
        const msg =
          'Popup login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu klik Sign in with Google lagi.';
        setAuthError(msg);
        showToast('error', msg);
      } else if (!combined.includes('popup-closed-by-user')) {
        setAuthError(rawMessage);
        showToast('error', rawMessage);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setSpreadsheetMeta(null);
    setActiveTransactionTab('');
    setActiveBankDataTab('');
    setActiveTrashTab('');
    setDeletedTransactions(loadSavedLocalTrash());
    showToast(
      'success',
      offlineQueueRef.current.length > 0
        ? `Keluar dari akun Google. ${offlineQueueRef.current.length} data antrean Mode Offline tetap tersimpan aman di perangkat.`
        : 'Berhasil keluar dari akun Google.'
    );
  };

  const isConnectedTxSheet = Boolean(
    (isConnectedWebApp || accessToken) && spreadsheetMeta && activeTransactionTab
  );
  const isConnectedBankSheet = Boolean(
    (isConnectedWebApp || accessToken) && spreadsheetMeta && activeBankDataTab
  );
  const isEffectiveOfflineMode =
    manualOfflineMode || !isBrowserOnline || !isConnectedTxSheet;

  const mergedTransactions = useMemo<TransactionRecord[]>(() => {
    if (offlineQueue.length === 0) return transactions;
    return [...transactions, ...offlineQueueToRecords(offlineQueue)];
  }, [transactions, offlineQueue]);

  const handleToggleManualOfflineMode = useCallback(
    (enableOffline: boolean) => {
      setManualOfflineMode(enableOffline);
      saveManualOfflineMode(enableOffline);
      if (enableOffline) {
        showToast(
          'success',
          'Mode Offline (Tunggu) diaktifkan. Semua input transaksi disimpan aman di perangkat hingga Anda siap sinkronkan ke Google Sheets.'
        );
      } else if (
        isBrowserOnline &&
        isConnectedTxSheet &&
        offlineQueueRef.current.length > 0
      ) {
        requestSyncOfflineQueue();
      } else {
        showToast(
          'success',
          isConnectedTxSheet
            ? 'Kembali ke Mode Online (Google Sheets).'
            : 'Mode Online dipilih. Klik Sign in with Google untuk terhubung ke Google Sheets.'
        );
      }
    },
    [
      isBrowserOnline,
      isConnectedTxSheet,
      requestSyncOfflineQueue,
      showToast,
    ]
  );

  const activeTxSheetTabObj = useMemo(
    () =>
      spreadsheetMeta?.sheets.find((s) => s.title === activeTransactionTab) ||
      null,
    [spreadsheetMeta, activeTransactionTab]
  );

  const activeBankSheetTabObj = useMemo(
    () =>
      spreadsheetMeta?.sheets.find((s) => s.title === activeBankDataTab) || null,
    [spreadsheetMeta, activeBankDataTab]
  );

  const activeTrashSheetTabObj = useMemo(
    () =>
      spreadsheetMeta?.sheets.find((s) => s.title === activeTrashTab) ||
      (spreadsheetMeta ? findTrashTab(spreadsheetMeta) : null),
    [spreadsheetMeta, activeTrashTab]
  );

  // =========================================================================
  // GOOGLE SHEETS CREATION & TAB MANAGEMENT (MANDATORY CONFIRMATION)
  // =========================================================================

  const handleRequestCreateSheet = (
    title: string,
    includeCurrentData: boolean
  ) => {
    const token = getAccessToken();
    if (!token) {
      showToast('error', 'Silakan masuk dengan Google terlebih dahulu.');
      return;
    }

    const seedBanks: BankInput[] = includeCurrentData
      ? bankRecords.map((r) => ({
          nama: r.nama,
          namaBank: r.namaBank,
          kodeHp: r.kodeHp,
        }))
      : [];

    const seedTxs: TransactionInput[] = includeCurrentData
      ? mergedTransactions.map((t) => ({
          tanggal: t.tanggal,
          nama: t.nama,
          namaBank: t.namaBank,
          kodeHp: t.kodeHp,
          jenis: t.jenis,
          nominal: t.nominal,
          keterangan: t.keterangan,
        }))
      : [];

    setConfirmDialog({
      isOpen: true,
      title: 'Konfirmasi Pembuatan Google Sheet',
      description:
        'Aplikasi akan membuat file Google Sheets baru berisi 3 tab ("Transaksi Bank", "Bank Data", dan "Riwayat Hapus" 7 hari) di akun Google Anda.',
      details: [
        { label: 'Nama Spreadsheet', value: title },
        { label: 'Tab 1 (Input Transaksi)', value: `Transaksi Bank (${seedTxs.length} baris)` },
        { label: 'Tab 2 (Master Dropdown)', value: `Bank Data (${seedBanks.length} baris)` },
        { label: 'Tab 3 (Arsip 7 Hari)', value: DELETED_TRANSACTION_TAB_TITLE },
      ],
      confirmLabel: 'Buat Spreadsheet',
      variant: 'primary',
      onConfirm: async () => {
        setIsConnectingSheet(true);
        try {
          const meta = await createBankSpreadsheet(
            title,
            seedBanks,
            seedTxs,
            token
          );
          setIsConnectedWebApp(false);
          setSpreadsheetMeta(meta);
          localStorage.setItem(SAVED_SHEET_ID_KEY, meta.spreadsheetId);
          if (includeCurrentData && offlineQueueRef.current.length > 0) {
            setOfflineQueue([]);
            offlineQueueRef.current = [];
            saveOfflineQueue([]);
          }
          const trashTab = meta.sheets[2];
          await syncAllTabs(
            meta.spreadsheetId,
            meta.sheets[0].title,
            meta.sheets[1].title,
            token,
            trashTab
              ? { title: trashTab.title, sheetId: trashTab.sheetId }
              : null
          );
          showToast(
            'success',
            `Spreadsheet "${meta.title}" berhasil dibuat dengan tab Transaksi Bank, Bank Data & Riwayat Hapus.`
          );
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            handleAuthExpired();
          } else {
            showToast(
              'error',
              err instanceof Error ? err.message : 'Gagal membuat spreadsheet.'
            );
          }
        } finally {
          setIsConnectingSheet(false);
        }
      },
    });
  };

  const handleRequestAddTransactionTab = () => {
    const token = getAccessToken();
    if (!token || !spreadsheetMeta) return;

    const existingTitles = new Set(
      spreadsheetMeta.sheets.map((s) => s.title.toLowerCase())
    );
    let candidate = 'Transaksi Bank';
    let counter = 2;
    while (existingTitles.has(candidate.toLowerCase())) {
      candidate = `Transaksi Bank ${counter}`;
      counter++;
    }

    setConfirmDialog({
      isOpen: true,
      title: `Tambahkan Tab "${candidate}"?`,
      description: `Tab baru dengan kolom TANGGAL (A), NAMA (B), IN / OUT (C), NAMA BANK (D), KODE HP (E), NOMINAL (F), dan KETERANGAN (G) akan ditambahkan ke spreadsheet "${spreadsheetMeta.title}".`,
      details: [
        { label: 'Spreadsheet', value: spreadsheetMeta.title },
        { label: 'Nama Tab Baru', value: candidate },
      ],
      confirmLabel: 'Tambahkan Tab',
      variant: 'primary',
      onConfirm: async () => {
        setIsConnectingSheet(true);
        try {
          const updatedMeta = await addTransactionsTab(
            spreadsheetMeta.spreadsheetId,
            candidate,
            [],
            token
          );
          setSpreadsheetMeta(updatedMeta);
          await loadTransactionTab(
            updatedMeta.spreadsheetId,
            candidate,
            token
          );
          showToast('success', `Tab "${candidate}" berhasil dibuat dan diaktifkan.`);
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            handleAuthExpired();
          } else {
            showToast(
              'error',
              err instanceof Error ? err.message : 'Gagal menambahkan tab.'
            );
          }
        } finally {
          setIsConnectingSheet(false);
        }
      },
    });
  };

  const handleRequestFixInOutColumn = () => {
    const useWebApp = isConnectedWebApp && Boolean(webAppConfigRef.current);
    const activeCfg = webAppConfigRef.current;
    const token = getAccessToken();
    if (!spreadsheetMeta || !activeTransactionTab) return;
    if (!useWebApp && !token) {
      handleAuthExpired();
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: 'Rapikan Kolom Tanggal (A) & IN / OUT (C)?',
      description: `Header dan ${transactions.length} baris transaksi pada tab "${activeTransactionTab}" di spreadsheet "${spreadsheetMeta.title}" akan dirapikan ke susunan standar A:G sehingga Kolom A berisi TANGGAL dan Kolom C berisi keterangan IN (masuk) / OUT (keluar).`,
      details: [
        { label: 'Tab Tujuan', value: activeTransactionTab },
        { label: 'Kolom A', value: 'TANGGAL (YYYY-MM-DD)' },
        { label: 'Kolom C', value: 'IN / OUT (IN = Masuk, OUT = Keluar)' },
        {
          label: 'Urutan A–G',
          value: 'TANGGAL, NAMA, IN / OUT, NAMA BANK, KODE HP, NOMINAL, KETERANGAN',
        },
        { label: 'Data Dipertahankan', value: `${transactions.length} transaksi` },
      ],
      confirmLabel: 'Rapikan Kolom',
      variant: 'primary',
      onConfirm: async () => {
        setIsConnectingSheet(true);
        try {
          if (useWebApp && activeCfg) {
            await webAppReformatTransactionTab(activeCfg, activeTransactionTab);
            await connectToWebApp(activeCfg, {
              txTab: activeTransactionTab,
              bankTab: activeBankDataTab,
              silent: true,
              autoPromptOfflineSync: false,
            });
          } else if (token) {
            await reformatTransactionTabWithInOut(
              spreadsheetMeta.spreadsheetId,
              activeTransactionTab,
              activeTxSheetTabObj?.sheetId,
              transactions,
              token
            );
            await loadTransactionTab(
              spreadsheetMeta.spreadsheetId,
              activeTransactionTab,
              token
            );
          }
          showToast(
            'success',
            `Tab "${activeTransactionTab}" berhasil dirapikan — Kolom A = TANGGAL dan Kolom C = IN / OUT.`
          );
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            handleAuthExpired();
          } else {
            showToast(
              'error',
              err instanceof Error
                ? err.message
                : 'Gagal merapikan kolom di spreadsheet.'
            );
          }
        } finally {
          setIsConnectingSheet(false);
        }
      },
    });
  };

  // =========================================================================
  // TRANSACTION CRUD HANDLERS (MASUK / KELUAR + NOMINAL)
  // =========================================================================

  const handleSubmitTransactionSingle = (input: TransactionInput) => {
    if (isEffectiveOfflineMode) {
      const reason: OfflineQueueReason = !isBrowserOnline
        ? 'network_error'
        : manualOfflineMode
        ? 'offline_mode'
        : 'signed_out';
      enqueueOfflineTransactions([input], reason, 'Input Satuan');
      showToast(
        'success',
        `Transaksi ${input.jenis} ${formatRupiah(input.nominal)} (${input.nama}) aman disimpan ke Mode Offline (Tunggu). Saat terhubung ke Sheets, data otomatis siap dikirim.`
      );
      return;
    }

    const useWebApp = isConnectedWebApp && Boolean(webAppConfigRef.current);
    const activeCfg = webAppConfigRef.current;
    const token = getAccessToken();
    if (!spreadsheetMeta || (!useWebApp && !token)) {
      enqueueOfflineTransactions([input], 'session_expired', 'Input Satuan');
      handleAuthExpired(
        'Sesi Google berakhir — transaksi aman masuk ke Mode Offline (Tunggu). Hubungkan kembali agar otomatis masuk ke Google Sheets.'
      );
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: 'Simpan Transaksi ke Google Sheets?',
      description: `Transaksi baru akan ditambahkan ke spreadsheet "${spreadsheetMeta.title}" tab "${activeTransactionTab}".`,
      details: [
        { label: 'Tanggal', value: input.tanggal },
        { label: 'Nama · Bank', value: `${input.nama} · ${input.namaBank}` },
        {
          label: 'IN / OUT',
          value: `${formatTransactionTypeForSheet(input.jenis)} (${input.jenis})`,
        },
        { label: 'Nominal', value: formatRupiah(input.nominal) },
        { label: 'Keterangan', value: input.keterangan },
      ],
      confirmLabel: 'Konfirmasi & Simpan',
      variant: 'primary',
      onConfirm: async () => {
        try {
          if (useWebApp && activeCfg) {
            await webAppAppendTransactions(activeCfg, activeTransactionTab, [
              input,
            ]);
            await connectToWebApp(activeCfg, {
              txTab: activeTransactionTab,
              bankTab: activeBankDataTab,
              silent: true,
              autoPromptOfflineSync: false,
            });
          } else if (token) {
            await appendTransactionRecords(
              spreadsheetMeta.spreadsheetId,
              activeTransactionTab,
              [input],
              token,
              txColumnMapping,
              transactions.length === 0 && !txHasHeader
            );
            await loadTransactionTab(
              spreadsheetMeta.spreadsheetId,
              activeTransactionTab,
              token
            );
          }
          showToast(
            'success',
            `Transaksi ${input.jenis} ${formatRupiah(input.nominal)} berhasil disimpan ke Google Sheets.`
          );
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            enqueueOfflineTransactions([input], 'session_expired', 'Input Satuan');
            handleAuthExpired(
              'Sesi Google tiba-tiba keluar — transaksi aman disimpan ke Mode Offline (Tunggu). Login Google lagi agar otomatis masuk ke Sheets.'
            );
          } else {
            enqueueOfflineTransactions([input], 'network_error', 'Input Satuan');
            showToast(
              'error',
              'Pengiriman ke Google Sheets gagal — transaksi otomatis diamankan di Antrean Mode Offline agar tidak hilang.'
            );
          }
        }
      },
    });
  };

  const handleSubmitTransactionBatch = (
    inputs: TransactionInput[],
    sourceLabel = 'Input Massal'
  ) => {
    if (inputs.length === 0) return;

    if (isEffectiveOfflineMode) {
      const reason: OfflineQueueReason = !isBrowserOnline
        ? 'network_error'
        : manualOfflineMode
        ? 'offline_mode'
        : 'signed_out';
      enqueueOfflineTransactions(inputs, reason, sourceLabel);
      showToast(
        'success',
        `${inputs.length} transaksi dari ${sourceLabel} aman masuk ke Mode Offline (Tunggu). Saat terhubung ke Sheets, seluruh antrean siap dikirim.`
      );
      return;
    }

    const useWebApp = isConnectedWebApp && Boolean(webAppConfigRef.current);
    const activeCfg = webAppConfigRef.current;
    const token = getAccessToken();
    if (!spreadsheetMeta || (!useWebApp && !token)) {
      enqueueOfflineTransactions(inputs, 'session_expired', sourceLabel);
      handleAuthExpired(
        `Sesi Google berakhir — ${inputs.length} transaksi aman masuk ke Mode Offline (Tunggu). Hubungkan kembali agar otomatis masuk ke Google Sheets.`
      );
      return;
    }

    const totalNominal = inputs.reduce((acc, i) => acc + i.nominal, 0);

    setConfirmDialog({
      isOpen: true,
      title: `Simpan ${inputs.length} Transaksi ke Google Sheets?`,
      description: `Sebanyak ${inputs.length} transaksi dari ${sourceLabel} akan ditambahkan ke tab "${activeTransactionTab}" di spreadsheet "${spreadsheetMeta.title}".`,
      details: [
        { label: 'Jumlah Transaksi', value: `${inputs.length} baris` },
        { label: 'Total Nilai Nominal', value: formatRupiah(totalNominal) },
        { label: 'Tab Tujuan', value: activeTransactionTab },
      ],
      confirmLabel: `Simpan ${inputs.length} Transaksi`,
      variant: 'primary',
      onConfirm: async () => {
        try {
          if (useWebApp && activeCfg) {
            await webAppAppendTransactions(
              activeCfg,
              activeTransactionTab,
              inputs
            );
            await connectToWebApp(activeCfg, {
              txTab: activeTransactionTab,
              bankTab: activeBankDataTab,
              silent: true,
              autoPromptOfflineSync: false,
            });
          } else if (token) {
            await appendTransactionRecords(
              spreadsheetMeta.spreadsheetId,
              activeTransactionTab,
              inputs,
              token,
              txColumnMapping,
              transactions.length === 0 && !txHasHeader
            );
            await loadTransactionTab(
              spreadsheetMeta.spreadsheetId,
              activeTransactionTab,
              token
            );
          }
          showToast(
            'success',
            `${inputs.length} transaksi berhasil disimpan ke Google Sheets.`
          );
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            enqueueOfflineTransactions(inputs, 'session_expired', sourceLabel);
            handleAuthExpired(
              `Sesi Google tiba-tiba keluar — ${inputs.length} transaksi aman disimpan ke Mode Offline (Tunggu). Sign in kembali agar otomatis masuk ke Sheets.`
            );
          } else {
            enqueueOfflineTransactions(inputs, 'network_error', sourceLabel);
            showToast(
              'error',
              `Pengiriman ke Google Sheets gagal — ${inputs.length} transaksi otomatis diamankan di Antrean Mode Offline.`
            );
          }
        }
      },
    });
  };

  const handleConfirmEditTransaction = (
    tx: TransactionRecord,
    updated: TransactionInput
  ) => {
    setEditingTransaction(null);

    if (tx.isPendingSync && tx.queueId) {
      setOfflineQueue((prev) => {
        const next = prev.map((item) =>
          item.id === tx.queueId ? { ...item, input: { ...updated } } : item
        );
        offlineQueueRef.current = next;
        saveOfflineQueue(next);
        return next;
      });
      showToast('success', 'Transaksi di Antrean Mode Offline berhasil diperbarui.');
      return;
    }

    if (!isConnectedTxSheet) {
      setTransactions((prev) => {
        const next = prev.map((row) =>
          row.rowNumber === tx.rowNumber ? { ...row, ...updated } : row
        );
        saveCachedSheetTransactions(next);
        return next;
      });
      showToast('success', `Transaksi baris #${tx.rowNumber} diperbarui secara lokal.`);
      return;
    }

    const useWebApp = isConnectedWebApp && Boolean(webAppConfigRef.current);
    const activeCfg = webAppConfigRef.current;
    const token = getAccessToken();
    if (!spreadsheetMeta || (!useWebApp && !token)) {
      handleAuthExpired();
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: `Perbarui Transaksi Baris #${tx.rowNumber}?`,
      description: `Perubahan akan menimpa baris #${tx.rowNumber} pada tab "${activeTransactionTab}" di spreadsheet "${spreadsheetMeta.title}".`,
      details: [
        { label: 'Nama · Bank', value: `${updated.nama} · ${updated.namaBank}` },
        {
          label: 'IN / OUT',
          value: `${formatTransactionTypeForSheet(updated.jenis)} (${updated.jenis})`,
        },
        { label: 'Nominal', value: formatRupiah(updated.nominal) },
        { label: 'Keterangan', value: updated.keterangan },
      ],
      confirmLabel: 'Simpan Perubahan',
      variant: 'primary',
      onConfirm: async () => {
        try {
          if (useWebApp && activeCfg) {
            await webAppUpdateTransaction(
              activeCfg,
              activeTransactionTab,
              tx.rowNumber,
              updated
            );
            await connectToWebApp(activeCfg, {
              txTab: activeTransactionTab,
              bankTab: activeBankDataTab,
              silent: true,
              autoPromptOfflineSync: false,
            });
          } else if (token) {
            await updateTransactionRecord(
              spreadsheetMeta.spreadsheetId,
              activeTransactionTab,
              tx.rowNumber,
              updated,
              token,
              txColumnMapping
            );
            await loadTransactionTab(
              spreadsheetMeta.spreadsheetId,
              activeTransactionTab,
              token
            );
          }
          showToast('success', `Transaksi baris #${tx.rowNumber} berhasil diperbarui.`);
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            handleAuthExpired();
          } else {
            showToast(
              'error',
              err instanceof Error ? err.message : 'Gagal memperbarui transaksi.'
            );
          }
        }
      },
    });
  };

  const handleToggleTransactionType = (tx: TransactionRecord) => {
    const nextJenis: TransactionType = tx.jenis === 'MASUK' ? 'KELUAR' : 'MASUK';
    handleConfirmEditTransaction(tx, {
      tanggal: tx.tanggal,
      nama: tx.nama,
      namaBank: tx.namaBank,
      kodeHp: tx.kodeHp,
      jenis: nextJenis,
      nominal: tx.nominal,
      keterangan: tx.keterangan,
    });
  };

  const handleRequestDeleteTransaction = (tx: TransactionRecord) => {
    if (tx.isPendingSync && tx.queueId) {
      const targetQueueId = tx.queueId;
      setConfirmDialog({
        isOpen: true,
        title: `Hapus Transaksi Antrean Offline (${tx.nama})?`,
        description:
          'Transaksi ini masih berada di Antrean Mode Offline (belum dikirim ke Google Sheets) dan akan dipindahkan ke Riwayat Hapus lokal selama 7 hari.',
        details: [
          { label: 'Tanggal', value: tx.tanggal || getTodayIsoDate() },
          { label: 'Nama · Bank', value: `${tx.nama} · ${tx.namaBank || '—'}` },
          {
            label: 'Nominal',
            value: `${formatTransactionTypeForSheet(tx.jenis)} (${tx.jenis}) ${formatRupiah(tx.nominal)}`,
          },
          { label: 'Keterangan', value: tx.keterangan },
        ],
        confirmLabel: 'Hapus dari Antrean',
        variant: 'danger',
        onConfirm: async () => {
          setOfflineQueue((prev) => {
            const next = prev.filter((item) => item.id !== targetQueueId);
            offlineQueueRef.current = next;
            saveOfflineQueue(next);
            return next;
          });
          const { deletedAt, expiresAt } = computeDeletedTimestamps();
          const trashed: DeletedTransactionRecord = {
            id: `local-${Date.now()}-${targetQueueId}`,
            rowNumber: tx.rowNumber,
            tanggal: normalizeDateString(tx.tanggal) || getTodayIsoDate(),
            nama: tx.nama,
            namaBank: tx.namaBank,
            kodeHp: tx.kodeHp,
            jenis: tx.jenis,
            nominal: tx.nominal,
            keterangan: tx.keterangan,
            deletedAt,
            expiresAt,
          };
          setDeletedTransactions((prev) => {
            const next = [
              trashed,
              ...prev.filter((item) => !isDeletedRecordExpired(item)),
            ];
            if (!spreadsheetMeta) {
              saveLocalTrash(next);
            }
            return next;
          });
          showToast(
            'success',
            'Transaksi antrean offline dihapus dan dipindahkan ke Riwayat Hapus.'
          );
        },
      });
      return;
    }

    if (!isConnectedTxSheet) {
      setConfirmDialog({
        isOpen: true,
        title: `Pindahkan Transaksi ${tx.nama} ke Riwayat Hapus?`,
        description:
          'Data ini akan dipindahkan ke database Riwayat Hapus selama 7 hari (1 minggu) dan akan terhapus permanen secara otomatis setelah melewati batas waktu.',
        details: [
          { label: 'Tanggal', value: tx.tanggal || getTodayIsoDate() },
          { label: 'Nama · Bank', value: `${tx.nama} · ${tx.namaBank || '—'}` },
          {
            label: 'Nominal',
            value: `${formatTransactionTypeForSheet(tx.jenis)} (${tx.jenis}) ${formatRupiah(tx.nominal)}`,
          },
          { label: 'Keterangan', value: tx.keterangan },
          { label: 'Masa Simpan Arsip', value: '7 Hari (Otomatis terhapus setelahnya)' },
        ],
        confirmLabel: 'Pindahkan ke Riwayat Hapus',
        variant: 'danger',
        onConfirm: async () => {
          const { deletedAt, expiresAt } = computeDeletedTimestamps();
          const trashed: DeletedTransactionRecord = {
            id: `local-${Date.now()}-${tx.rowNumber}`,
            rowNumber: tx.rowNumber,
            tanggal: normalizeDateString(tx.tanggal) || getTodayIsoDate(),
            nama: tx.nama,
            namaBank: tx.namaBank,
            kodeHp: tx.kodeHp,
            jenis: tx.jenis,
            nominal: tx.nominal,
            keterangan: tx.keterangan,
            deletedAt,
            expiresAt,
          };
          setTransactions((prev) => {
            const next = prev.filter((row) => row.rowNumber !== tx.rowNumber);
            saveCachedSheetTransactions(next);
            return next;
          });
          setDeletedTransactions((prev) => {
            const next = [
              trashed,
              ...prev.filter((item) => !isDeletedRecordExpired(item)),
            ];
            saveLocalTrash(next);
            return next;
          });
          showToast(
            'success',
            'Transaksi dipindahkan ke Riwayat Hapus (tersimpan 7 hari).'
          );
        },
      });
      return;
    }

    const useWebApp = isConnectedWebApp && Boolean(webAppConfigRef.current);
    const activeCfg = webAppConfigRef.current;
    const token = getAccessToken();
    if (!spreadsheetMeta || (!useWebApp && (!token || !activeTxSheetTabObj))) {
      handleAuthExpired();
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: `Pindahkan Baris #${tx.rowNumber} ke Riwayat Hapus?`,
      description: `Baris #${tx.rowNumber} akan dihapus dari tab "${activeTransactionTab}" dan otomatis disimpan ke tab "${activeTrashSheetTabObj?.title || activeTrashTab || DELETED_TRANSACTION_TAB_TITLE}" di spreadsheet "${spreadsheetMeta.title}" selama 7 hari sebelum terhapus otomatis.`,
      details: [
        { label: 'Tanggal', value: tx.tanggal || getTodayIsoDate() },
        { label: 'Nama · Bank', value: `${tx.nama} · ${tx.namaBank || '—'}` },
        {
          label: 'Nominal',
          value: `${formatTransactionTypeForSheet(tx.jenis)} (${tx.jenis}) ${formatRupiah(tx.nominal)}`,
        },
        { label: 'Keterangan', value: tx.keterangan },
        {
          label: 'Database Arsip',
          value: `${activeTrashSheetTabObj?.title || activeTrashTab || DELETED_TRANSACTION_TAB_TITLE} (7 Hari)`,
        },
      ],
      confirmLabel: 'Hapus & Simpan ke Riwayat Hapus',
      variant: 'danger',
      onConfirm: async () => {
        try {
          if (useWebApp && activeCfg) {
            await webAppDeleteTransaction(
              activeCfg,
              activeTransactionTab,
              tx.rowNumber
            );
            await connectToWebApp(activeCfg, {
              txTab: activeTransactionTab,
              bankTab: activeBankDataTab,
              silent: true,
              autoPromptOfflineSync: false,
            });
            showToast(
              'success',
              `Transaksi dipindahkan ke database "${activeTrashTab || DELETED_TRANSACTION_TAB_TITLE}" (tersimpan 7 hari).`
            );
          } else if (token && activeTxSheetTabObj) {
            const { meta: updatedMeta, tab: trashTab } =
              await ensureDeletedTransactionsTab(
                spreadsheetMeta.spreadsheetId,
                spreadsheetMeta,
                token
              );
            if (updatedMeta !== spreadsheetMeta) {
              setSpreadsheetMeta(updatedMeta);
            }

            await appendDeletedTransactionRecord(
              updatedMeta.spreadsheetId,
              trashTab.title,
              tx,
              token,
              deletedTransactions.length === 0 && !trashHasHeader
            );

            await deleteBankRecord(
              updatedMeta.spreadsheetId,
              activeTxSheetTabObj.sheetId,
              tx.rowNumber,
              token
            );

            await Promise.all([
              loadTransactionTab(
                updatedMeta.spreadsheetId,
                activeTransactionTab,
                token
              ),
              loadTrashTab(
                updatedMeta.spreadsheetId,
                trashTab.title,
                trashTab.sheetId,
                token
              ),
            ]);
            showToast(
              'success',
              `Transaksi dipindahkan ke database "${trashTab.title}" (tersimpan 7 hari).`
            );
          }
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            handleAuthExpired();
          } else {
            showToast(
              'error',
              err instanceof Error ? err.message : 'Gagal menghapus transaksi.'
            );
          }
        }
      },
    });
  };

  const handleRestoreDeletedTransaction = (item: DeletedTransactionRecord) => {
    const restoredInput: TransactionInput = {
      tanggal: normalizeDateString(item.tanggal) || getTodayIsoDate(),
      nama: item.nama,
      namaBank: item.namaBank,
      kodeHp: item.kodeHp,
      jenis: item.jenis,
      nominal: item.nominal,
      keterangan: item.keterangan,
    };

    if (!isConnectedTxSheet) {
      const nextRow =
        transactions.length > 0
          ? Math.max(...transactions.map((t) => t.rowNumber)) + 1
          : 2;
      setTransactions((prev) => [...prev, { rowNumber: nextRow, ...restoredInput }]);
      setDeletedTransactions((prev) => {
        const next = prev.filter((d) => d.id !== item.id);
        saveLocalTrash(next);
        return next;
      });
      showToast('success', `Transaksi ${item.nama} berhasil dipulihkan.`);
      return;
    }

    const useWebApp = isConnectedWebApp && Boolean(webAppConfigRef.current);
    const activeCfg = webAppConfigRef.current;
    const token = getAccessToken();
    const trashTabTitle =
      activeTrashSheetTabObj?.title ||
      activeTrashTab ||
      DELETED_TRANSACTION_TAB_TITLE;

    if (!spreadsheetMeta || (!useWebApp && (!token || !activeTrashSheetTabObj))) {
      handleAuthExpired();
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: `Pulihkan Transaksi ${item.nama}?`,
      description: `Transaksi akan dikembalikan ke tab "${activeTransactionTab}" dan dihapus dari tab "${trashTabTitle}".`,
      details: [
        { label: 'Tanggal', value: restoredInput.tanggal },
        { label: 'Nama · Bank', value: `${item.nama} · ${item.namaBank || '—'}` },
        {
          label: 'Nominal',
          value: `${formatTransactionTypeForSheet(item.jenis)} (${item.jenis}) ${formatRupiah(item.nominal)}`,
        },
        { label: 'Keterangan', value: item.keterangan },
      ],
      confirmLabel: 'Pulihkan Transaksi',
      variant: 'primary',
      onConfirm: async () => {
        try {
          if (useWebApp && activeCfg) {
            await webAppRestoreDeletedTransaction(
              activeCfg,
              trashTabTitle,
              item.rowNumber,
              activeTransactionTab
            );
            await connectToWebApp(activeCfg, {
              txTab: activeTransactionTab,
              bankTab: activeBankDataTab,
              silent: true,
              autoPromptOfflineSync: false,
            });
          } else if (token && activeTrashSheetTabObj) {
            await appendTransactionRecords(
              spreadsheetMeta.spreadsheetId,
              activeTransactionTab,
              [restoredInput],
              token,
              txColumnMapping,
              transactions.length === 0 && !txHasHeader
            );
            await deleteBankRecord(
              spreadsheetMeta.spreadsheetId,
              activeTrashSheetTabObj.sheetId,
              item.rowNumber,
              token
            );
            await Promise.all([
              loadTransactionTab(
                spreadsheetMeta.spreadsheetId,
                activeTransactionTab,
                token
              ),
              loadTrashTab(
                spreadsheetMeta.spreadsheetId,
                activeTrashSheetTabObj.title,
                activeTrashSheetTabObj.sheetId,
                token
              ),
            ]);
          }
          showToast(
            'success',
            `Transaksi ${item.nama} berhasil dipulihkan ke "${activeTransactionTab}".`
          );
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            handleAuthExpired();
          } else {
            showToast(
              'error',
              err instanceof Error ? err.message : 'Gagal memulihkan transaksi.'
            );
          }
        }
      },
    });
  };

  const handlePermanentDeleteTransaction = (item: DeletedTransactionRecord) => {
    if (!isConnectedTxSheet) {
      setConfirmDialog({
        isOpen: true,
        title: `Hapus Permanen Transaksi ${item.nama}?`,
        description:
          'Data akan dihapus permanen dari Riwayat Hapus dan tidak dapat dipulihkan lagi.',
        details: [
          { label: 'Tanggal', value: item.tanggal || '—' },
          { label: 'Nama · Bank', value: `${item.nama} · ${item.namaBank || '—'}` },
          { label: 'Nominal', value: formatRupiah(item.nominal) },
        ],
        confirmLabel: 'Hapus Permanen',
        variant: 'danger',
        onConfirm: async () => {
          setDeletedTransactions((prev) => {
            const next = prev.filter((d) => d.id !== item.id);
            saveLocalTrash(next);
            return next;
          });
          showToast('success', 'Transaksi dihapus permanen dari Riwayat Hapus.');
        },
      });
      return;
    }

    const useWebApp = isConnectedWebApp && Boolean(webAppConfigRef.current);
    const activeCfg = webAppConfigRef.current;
    const token = getAccessToken();
    const trashTabTitle =
      activeTrashSheetTabObj?.title ||
      activeTrashTab ||
      DELETED_TRANSACTION_TAB_TITLE;

    if (!spreadsheetMeta || (!useWebApp && (!token || !activeTrashSheetTabObj))) {
      handleAuthExpired();
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: `Hapus Permanen Baris #${item.rowNumber} dari Riwayat Hapus?`,
      description: `Baris #${item.rowNumber} akan dihapus permanen dari tab "${trashTabTitle}" dan tidak dapat dipulihkan lagi.`,
      details: [
        { label: 'Tanggal', value: item.tanggal || '—' },
        { label: 'Nama · Bank', value: `${item.nama} · ${item.namaBank || '—'}` },
        { label: 'Nominal', value: formatRupiah(item.nominal) },
      ],
      confirmLabel: 'Hapus Permanen',
      variant: 'danger',
      onConfirm: async () => {
        try {
          if (useWebApp && activeCfg) {
            await webAppPermanentDeleteTrash(
              activeCfg,
              trashTabTitle,
              item.rowNumber
            );
            await connectToWebApp(activeCfg, {
              txTab: activeTransactionTab,
              bankTab: activeBankDataTab,
              silent: true,
              autoPromptOfflineSync: false,
            });
          } else if (token && activeTrashSheetTabObj) {
            await deleteBankRecord(
              spreadsheetMeta.spreadsheetId,
              activeTrashSheetTabObj.sheetId,
              item.rowNumber,
              token
            );
            await loadTrashTab(
              spreadsheetMeta.spreadsheetId,
              activeTrashSheetTabObj.title,
              activeTrashSheetTabObj.sheetId,
              token
            );
          }
          showToast('success', 'Data berhasil dihapus permanen dari Riwayat Hapus.');
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            handleAuthExpired();
          } else {
            showToast(
              'error',
              err instanceof Error
                ? err.message
                : 'Gagal menghapus permanen transaksi.'
            );
          }
        }
      },
    });
  };

  // =========================================================================
  // MASTER BANK DATA CRUD HANDLERS (NAMA, NAMA BANK, KODE HP)
  // =========================================================================

  const handleSubmitBankDataSingle = (input: BankInput) => {
    if (!isConnectedBankSheet) {
      const nextRow =
        bankRecords.length > 0
          ? Math.max(...bankRecords.map((r) => r.rowNumber)) + 1
          : 2;
      setBankRecords((prev) => [...prev, { rowNumber: nextRow, ...input }]);
      showToast(
        'success',
        `Master Bank Data ${input.nama} (${input.namaBank || 'Bank Kosong'}) ditambahkan dan siap dipilih di dropdown.`
      );
      return;
    }

    const useWebApp = isConnectedWebApp && Boolean(webAppConfigRef.current);
    const activeCfg = webAppConfigRef.current;
    const token = getAccessToken();
    if (!spreadsheetMeta || (!useWebApp && !token)) {
      handleAuthExpired();
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: 'Tambah Master Bank Data ke Google Sheets?',
      description: `Rekening referensi baru akan ditambahkan ke tab "${activeBankDataTab}" di spreadsheet "${spreadsheetMeta.title}".`,
      details: [
        { label: 'NAMA', value: input.nama },
        { label: 'NAMA BANK', value: input.namaBank || '(Kosong)' },
        { label: 'KODE HP', value: input.kodeHp },
      ],
      confirmLabel: 'Konfirmasi & Simpan',
      variant: 'primary',
      onConfirm: async () => {
        try {
          if (useWebApp && activeCfg) {
            await webAppAppendBankRecords(activeCfg, activeBankDataTab, [
              input,
            ]);
            await connectToWebApp(activeCfg, {
              txTab: activeTransactionTab,
              bankTab: activeBankDataTab,
              silent: true,
              autoPromptOfflineSync: false,
            });
          } else if (token) {
            await appendBankRecords(
              spreadsheetMeta.spreadsheetId,
              activeBankDataTab,
              [input],
              token,
              bankColumnMapping,
              bankRecords.length === 0 && !bankHasHeader
            );
            await loadBankDataTab(
              spreadsheetMeta.spreadsheetId,
              activeBankDataTab,
              token
            );
          }
          showToast('success', `Master Bank Data ${input.nama} berhasil disimpan.`);
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            handleAuthExpired();
          } else {
            showToast(
              'error',
              err instanceof Error ? err.message : 'Gagal menyimpan Master Bank Data.'
            );
          }
        }
      },
    });
  };

  const handleSubmitBankDataBatch = (
    inputs: BankInput[],
    sourceLabel = 'Input Massal'
  ) => {
    if (inputs.length === 0) return;

    if (!isConnectedBankSheet) {
      const startRow =
        bankRecords.length > 0
          ? Math.max(...bankRecords.map((r) => r.rowNumber)) + 1
          : 2;
      setBankRecords((prev) => [
        ...prev,
        ...inputs.map((item, idx) => ({ rowNumber: startRow + idx, ...item })),
      ]);
      showToast(
        'success',
        `${inputs.length} Master Bank Data dari ${sourceLabel} ditambahkan secara lokal.`
      );
      return;
    }

    const useWebApp = isConnectedWebApp && Boolean(webAppConfigRef.current);
    const activeCfg = webAppConfigRef.current;
    const token = getAccessToken();
    if (!spreadsheetMeta || (!useWebApp && !token)) {
      handleAuthExpired();
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: `Tambahkan ${inputs.length} Master Bank Data ke Google Sheets?`,
      description: `Sebanyak ${inputs.length} baris akan ditambahkan ke tab "${activeBankDataTab}" di spreadsheet "${spreadsheetMeta.title}".`,
      details: [
        { label: 'Jumlah Baris', value: `${inputs.length} rekening` },
        { label: 'Tab Tujuan', value: activeBankDataTab },
      ],
      confirmLabel: `Simpan ${inputs.length} Baris`,
      variant: 'primary',
      onConfirm: async () => {
        try {
          if (useWebApp && activeCfg) {
            await webAppAppendBankRecords(activeCfg, activeBankDataTab, inputs);
            await connectToWebApp(activeCfg, {
              txTab: activeTransactionTab,
              bankTab: activeBankDataTab,
              silent: true,
              autoPromptOfflineSync: false,
            });
          } else if (token) {
            await appendBankRecords(
              spreadsheetMeta.spreadsheetId,
              activeBankDataTab,
              inputs,
              token,
              bankColumnMapping,
              bankRecords.length === 0 && !bankHasHeader
            );
            await loadBankDataTab(
              spreadsheetMeta.spreadsheetId,
              activeBankDataTab,
              token
            );
          }
          showToast(
            'success',
            `${inputs.length} Master Bank Data berhasil disimpan ke Google Sheets.`
          );
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            handleAuthExpired();
          } else {
            showToast(
              'error',
              err instanceof Error ? err.message : 'Gagal menyimpan data massal.'
            );
          }
        }
      },
    });
  };

  const handleConfirmEditBankRecord = (
    record: BankRecord,
    updated: BankInput
  ) => {
    setEditingBankRecord(null);

    if (!isConnectedBankSheet) {
      setBankRecords((prev) =>
        prev.map((r) =>
          r.rowNumber === record.rowNumber ? { ...r, ...updated } : r
        )
      );
      showToast('success', `Master Bank Data ${updated.nama} diperbarui.`);
      return;
    }

    const useWebApp = isConnectedWebApp && Boolean(webAppConfigRef.current);
    const activeCfg = webAppConfigRef.current;
    const token = getAccessToken();
    if (!spreadsheetMeta || (!useWebApp && !token)) {
      handleAuthExpired();
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: `Perbarui Master Bank Data Baris #${record.rowNumber}?`,
      description: `Perubahan akan menimpa baris #${record.rowNumber} di tab "${activeBankDataTab}" spreadsheet "${spreadsheetMeta.title}".`,
      details: [
        { label: 'NAMA', value: `${record.nama || '—'} -> ${updated.nama}` },
        {
          label: 'NAMA BANK',
          value: `${record.namaBank || '(Kosong)'} -> ${updated.namaBank || '(Kosong)'}`,
        },
        {
          label: 'KODE HP',
          value: `${record.kodeHp || '—'} -> ${updated.kodeHp}`,
        },
      ],
      confirmLabel: 'Simpan Perubahan',
      variant: 'primary',
      onConfirm: async () => {
        try {
          if (useWebApp && activeCfg) {
            await webAppUpdateBankRecord(
              activeCfg,
              activeBankDataTab,
              record.rowNumber,
              updated
            );
            await connectToWebApp(activeCfg, {
              txTab: activeTransactionTab,
              bankTab: activeBankDataTab,
              silent: true,
              autoPromptOfflineSync: false,
            });
          } else if (token) {
            await updateBankRecord(
              spreadsheetMeta.spreadsheetId,
              activeBankDataTab,
              record.rowNumber,
              updated,
              token,
              bankColumnMapping
            );
            await loadBankDataTab(
              spreadsheetMeta.spreadsheetId,
              activeBankDataTab,
              token
            );
          }
          showToast('success', `Master Bank Data ${updated.nama} berhasil diperbarui.`);
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            handleAuthExpired();
          } else {
            showToast(
              'error',
              err instanceof Error ? err.message : 'Gagal memperbarui Master Bank Data.'
            );
          }
        }
      },
    });
  };

  const handleRequestDeleteBankRecord = (record: BankRecord) => {
    if (!isConnectedBankSheet) {
      setConfirmDialog({
        isOpen: true,
        title: `Hapus ${record.nama} dari Master Bank Data?`,
        description: 'Baris ini akan dihapus dari referensi dropdown lokal.',
        details: [
          { label: 'NAMA', value: record.nama || '—' },
          { label: 'NAMA BANK', value: record.namaBank || '(Kosong)' },
          { label: 'KODE HP', value: record.kodeHp || '—' },
        ],
        confirmLabel: 'Hapus Baris',
        variant: 'danger',
        onConfirm: async () => {
          setBankRecords((prev) =>
            prev.filter((r) => r.rowNumber !== record.rowNumber)
          );
          showToast('success', `${record.nama} dihapus dari Master Bank Data.`);
        },
      });
      return;
    }

    const useWebApp = isConnectedWebApp && Boolean(webAppConfigRef.current);
    const activeCfg = webAppConfigRef.current;
    const token = getAccessToken();
    if (!spreadsheetMeta || (!useWebApp && (!token || !activeBankSheetTabObj))) {
      handleAuthExpired();
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: `Hapus Baris #${record.rowNumber} dari Tab "${activeBankDataTab}"?`,
      description: `Baris #${record.rowNumber} akan dihapus permanen dari tab "${activeBankDataTab}" di spreadsheet "${spreadsheetMeta.title}".`,
      details: [
        { label: 'NAMA', value: record.nama || '—' },
        { label: 'NAMA BANK', value: record.namaBank || '(Kosong)' },
        { label: 'KODE HP', value: record.kodeHp || '—' },
      ],
      confirmLabel: 'Hapus dari Sheet',
      variant: 'danger',
      onConfirm: async () => {
        try {
          if (useWebApp && activeCfg) {
            await webAppDeleteBankRecord(
              activeCfg,
              activeBankDataTab,
              record.rowNumber
            );
            await connectToWebApp(activeCfg, {
              txTab: activeTransactionTab,
              bankTab: activeBankDataTab,
              silent: true,
              autoPromptOfflineSync: false,
            });
          } else if (token && activeBankSheetTabObj) {
            await deleteBankRecord(
              spreadsheetMeta.spreadsheetId,
              activeBankSheetTabObj.sheetId,
              record.rowNumber,
              token
            );
            await loadBankDataTab(
              spreadsheetMeta.spreadsheetId,
              activeBankDataTab,
              token
            );
          }
          showToast('success', `${record.nama} berhasil dihapus dari Google Sheets.`);
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            handleAuthExpired();
          } else {
            showToast(
              'error',
              err instanceof Error ? err.message : 'Gagal menghapus baris.'
            );
          }
        }
      },
    });
  };

  // Navigation helpers
  const handleNavigateTransactionsWithFilter = (options?: {
    bank?: string;
    name?: string;
    type?: TransactionTypeFilter;
    category?: string;
  }) => {
    setTxSearch('');
    setTxBankFilter(options?.bank ?? '');
    setTxNameFilter(options?.name ?? '');
    setTxTypeFilter(options?.type ?? 'ALL');
    setTxCategoryFilter(options?.category ?? '');
    setActiveNav('transactions');
  };

  const handleNavigateBankDataWithFilter = (options?: {
    bank?: string;
    kodeHp?: string;
    completeness?: CompletenessFilter;
  }) => {
    setBankSearch('');
    setBankFilter(options?.bank ?? '');
    setHpFilter(options?.kodeHp ?? '');
    setCompletenessFilter(options?.completeness ?? 'all');
    setShowAddBankDataForm(false);
    setActiveNav('bankdata');
  };

  const existingBanks = useMemo(
    () =>
      Array.from(
        new Set(
          bankRecords.map((r) => r.namaBank.trim().toUpperCase()).filter(Boolean)
        )
      ).sort(),
    [bankRecords]
  );

  const existingHpCodes = useMemo(
    () =>
      Array.from(
        new Set(
          bankRecords.map((r) => r.kodeHp.trim().toUpperCase()).filter(Boolean)
        )
      ).sort(),
    [bankRecords]
  );

  const currentSectionTitle =
    NAV_ITEMS.find((item) => item.id === activeNav)?.label ?? 'Dashboard';

  const isDarkChrome = activeTheme.isDarkChrome;

  return (
    <div
      className={`min-h-screen flex transition-colors duration-200 ${activeTheme.canvasClass} ${
        isDarkChrome ? 'text-slate-900' : 'text-slate-900'
      }`}
    >
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r transition-colors duration-200 ${
          isDarkChrome
            ? 'border-slate-800 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        <div
          className={`flex h-16 items-center px-6 border-b ${
            isDarkChrome ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          <span
            className={`text-lg font-bold tracking-tight whitespace-nowrap ${
              isDarkChrome ? 'text-white' : 'text-slate-900'
            }`}
          >
            BankSheet
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Menu Utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? isDarkChrome
                      ? 'bg-teal-500/15 text-teal-300'
                      : 'bg-teal-50 text-teal-800'
                    : isDarkChrome
                    ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? isDarkChrome
                        ? 'text-teal-300'
                        : 'text-teal-700'
                      : isDarkChrome
                      ? 'text-slate-400'
                      : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Mode Kerja (Online / Mode Offline Tunggu) */}
        <div
          className={`border-t px-4 py-3 space-y-2 ${
            isDarkChrome ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                isDarkChrome ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {isEffectiveOfflineMode ? (
                <CloudOff className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              ) : (
                <Wifi className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              )}
              <span>Mode Input</span>
            </span>
            {offlineQueue.length > 0 && (
              <span className="font-mono text-[11px] font-semibold text-amber-600 tabular-nums whitespace-nowrap">
                {offlineQueue.length} tunggu
              </span>
            )}
          </div>

          <div
            className={`grid grid-cols-2 gap-1 rounded-md p-1 ${
              isDarkChrome ? 'bg-slate-800' : 'bg-slate-100'
            }`}
            role="group"
            aria-label="Pilih mode input"
          >
            <button
              type="button"
              onClick={() => handleToggleManualOfflineMode(false)}
              className={`rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                !manualOfflineMode
                  ? isDarkChrome
                    ? 'bg-slate-700 text-white'
                    : 'bg-white text-slate-900 shadow-xs'
                  : isDarkChrome
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Online
            </button>
            <button
              type="button"
              onClick={() => handleToggleManualOfflineMode(true)}
              className={`rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                manualOfflineMode
                  ? isDarkChrome
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-100 text-amber-900 shadow-xs'
                  : isDarkChrome
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mode Offline
            </button>
          </div>
        </div>

        {/* Tema Background Selector */}
        <div
          className={`border-t px-4 py-3.5 space-y-2.5 ${
            isDarkChrome ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                isDarkChrome ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              <Palette className="h-3.5 w-3.5 shrink-0" />
              <span>Tema Background</span>
            </span>
            <span
              className={`text-[11px] truncate ${
                isDarkChrome ? 'text-teal-300' : 'text-teal-700'
              }`}
            >
              {activeTheme.label}
            </span>
          </div>

          <div
            className="grid grid-cols-5 gap-1.5"
            role="radiogroup"
            aria-label="Pilih tema background"
          >
            {BACKGROUND_THEMES.map((theme) => {
              const selected = theme.id === bgThemeId;
              return (
                <button
                  key={theme.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`${theme.label}: ${theme.description}`}
                  title={`${theme.label} — ${theme.description}`}
                  onClick={() => handleSelectBgTheme(theme.id)}
                  className={`h-7 w-full rounded-md border transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                    theme.swatchClass
                  } ${
                    selected
                      ? isDarkChrome
                        ? 'ring-2 ring-teal-400 ring-offset-2 ring-offset-slate-900'
                        : 'ring-2 ring-teal-700 ring-offset-2 ring-offset-white'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Bottom Spreadsheet & Account Summary */}
        <div
          className={`border-t p-4 space-y-3 ${
            isDarkChrome ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          <div className="space-y-1">
            <p
              className={`text-xs font-medium ${
                isDarkChrome ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Database Aktif
            </p>
            {isConnectedTxSheet && spreadsheetMeta ? (
              <div className="space-y-0.5">
                <p
                  className={`text-xs font-semibold truncate ${
                    isDarkChrome ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {spreadsheetMeta.title}
                </p>
                <p
                  className={`text-xs truncate ${
                    isDarkChrome ? 'text-emerald-400' : 'text-emerald-700'
                  }`}
                >
                  {isConnectedWebApp ? 'Tanpa Login' : 'Google Sheets'} ·{' '}
                  {activeTransactionTab}
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                <p
                  className={`text-xs font-semibold ${
                    isDarkChrome ? 'text-slate-100' : 'text-slate-800'
                  }`}
                >
                  BANK_DATA_ADV (Lokal)
                </p>
                <button
                  type="button"
                  onClick={() => setActiveNav('settings')}
                  className={`text-xs font-medium hover:underline ${
                    isDarkChrome ? 'text-teal-300' : 'text-teal-700'
                  }`}
                >
                  Hubungkan Google Sheets
                </button>
              </div>
            )}
          </div>

          {user && (
            <div
              className={`border-t pt-2.5 text-xs truncate ${
                isDarkChrome
                  ? 'border-slate-800 text-slate-400'
                  : 'border-slate-100 text-slate-500'
              }`}
            >
              {user.email}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            className={`fixed inset-y-0 left-0 flex w-64 flex-col border-r shadow-xl ${
              isDarkChrome
                ? 'bg-slate-900 border-slate-800 text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div
              className={`flex h-16 items-center justify-between px-5 border-b ${
                isDarkChrome ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <span
                className={`text-lg font-bold tracking-tight ${
                  isDarkChrome ? 'text-white' : 'text-slate-900'
                }`}
              >
                BankSheet
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className={`rounded-md p-1.5 ${
                  isDarkChrome
                    ? 'text-slate-300 hover:bg-slate-800'
                    : 'text-slate-500 hover:bg-slate-100'
                }`}
                aria-label="Tutup menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? isDarkChrome
                          ? 'bg-teal-500/15 text-teal-300'
                          : 'bg-teal-50 text-teal-800'
                        : isDarkChrome
                        ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Mobile Mode Kerja Switcher */}
            <div
              className={`border-t px-4 py-3 space-y-2 ${
                isDarkChrome ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    isDarkChrome ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  {isEffectiveOfflineMode ? (
                    <CloudOff className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  ) : (
                    <Wifi className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  )}
                  <span>Mode Input</span>
                </span>
                {offlineQueue.length > 0 && (
                  <span className="font-mono text-[11px] font-semibold text-amber-600 tabular-nums whitespace-nowrap">
                    {offlineQueue.length} tunggu
                  </span>
                )}
              </div>
              <div
                className={`grid grid-cols-2 gap-1 rounded-md p-1 ${
                  isDarkChrome ? 'bg-slate-800' : 'bg-slate-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleToggleManualOfflineMode(false)}
                  className={`rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    !manualOfflineMode
                      ? isDarkChrome
                        ? 'bg-slate-700 text-white'
                        : 'bg-white text-slate-900 shadow-xs'
                      : isDarkChrome
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Online
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleManualOfflineMode(true)}
                  className={`rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    manualOfflineMode
                      ? isDarkChrome
                        ? 'bg-amber-600 text-white'
                        : 'bg-amber-100 text-amber-900 shadow-xs'
                      : isDarkChrome
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Mode Offline
                </button>
              </div>
            </div>

            {/* Mobile Tema Background Selector */}
            <div
              className={`border-t p-4 space-y-2.5 ${
                isDarkChrome ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    isDarkChrome ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  <Palette className="h-3.5 w-3.5 shrink-0" />
                  <span>Tema Background</span>
                </span>
                <span
                  className={`text-[11px] truncate ${
                    isDarkChrome ? 'text-teal-300' : 'text-teal-700'
                  }`}
                >
                  {activeTheme.label}
                </span>
              </div>
              <div
                className="grid grid-cols-5 gap-1.5"
                role="radiogroup"
                aria-label="Pilih tema background"
              >
                {BACKGROUND_THEMES.map((theme) => {
                  const selected = theme.id === bgThemeId;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={theme.label}
                      title={theme.label}
                      onClick={() => handleSelectBgTheme(theme.id)}
                      className={`h-8 w-full rounded-md border transition-all ${
                        theme.swatchClass
                      } ${
                        selected
                          ? isDarkChrome
                            ? 'ring-2 ring-teal-400 ring-offset-2 ring-offset-slate-900'
                            : 'ring-2 ring-teal-700 ring-offset-2 ring-offset-white'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Top Header Bar */}
        <header
          className={`sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b px-4 sm:px-6 lg:px-8 transition-colors duration-200 ${
            isDarkChrome
              ? 'border-slate-800 bg-slate-900/95 text-slate-100 backdrop-blur-xs'
              : 'border-slate-200 bg-white/95 text-slate-900 backdrop-blur-xs'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`rounded-md p-2 lg:hidden ${
                isDarkChrome
                  ? 'text-slate-300 hover:bg-slate-800'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              aria-label="Buka navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-2 text-sm min-w-0"
            >
              <span
                className={`font-semibold lg:hidden whitespace-nowrap ${
                  isDarkChrome ? 'text-white' : 'text-slate-900'
                }`}
              >
                BankSheet
              </span>
              <span
                className={`hidden lg:inline whitespace-nowrap ${
                  isDarkChrome ? 'text-slate-400' : 'text-slate-400'
                }`}
              >
                BankSheet
              </span>
              <span
                aria-hidden="true"
                className={isDarkChrome ? 'text-slate-600' : 'text-slate-300'}
              >
                /
              </span>
              <h1
                className={`font-semibold truncate ${
                  isDarkChrome ? 'text-white' : 'text-slate-900'
                }`}
              >
                {currentSectionTitle}
              </h1>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeNav !== 'input' ? (
              <button
                type="button"
                onClick={() => setActiveNav('input')}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>Input Transaksi</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveNav('transactions')}
                className={`inline-flex items-center gap-1.5 rounded-md border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isDarkChrome
                    ? 'border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>Lihat Transaksi</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Workspace Container */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto space-y-6">
          {/* Mode Offline & Pending Sync Queue Banner */}
          <OfflineQueueBanner
            queue={offlineQueue}
            manualOfflineMode={manualOfflineMode}
            isBrowserOnline={isBrowserOnline}
            hasToken={Boolean(accessToken)}
            isConnectedToSheet={isConnectedTxSheet}
            sheetLabel={
              spreadsheetMeta
                ? `${spreadsheetMeta.title} (${activeTransactionTab})`
                : 'Google Sheets'
            }
            isLoggingIn={isLoggingIn}
            isSyncingQueue={isSyncingQueue}
            onLoginAndSync={handleLogin}
            onRequestSyncNow={() => requestSyncOfflineQueue()}
            onOpenSheetSettings={() => setActiveNav('settings')}
            onDisableManualOffline={() => handleToggleManualOfflineMode(false)}
            onRemoveQueueItem={handleRemoveOfflineQueueItem}
          />

          {/* Google Sheets Connection Prompt Bar (shown when no offline banner already covers it) */}
          {!isConnectedTxSheet &&
            activeNav !== 'settings' &&
            offlineQueue.length === 0 &&
            !manualOfflineMode &&
            isBrowserOnline && (
              <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-5 py-4">
                <div className="flex items-start gap-3 min-w-0">
                  <FileSpreadsheet className="mt-0.5 h-5 w-5 text-teal-700 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {accessToken
                        ? 'Akun Google terhubung — buat atau pilih Google Sheet database Anda'
                        : 'Hubungkan Google Sheets (Bisa Tanpa Login Email atau Sign in Google)'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {accessToken
                        ? 'Buat spreadsheet 3-tab otomatis (Transaksi Bank + Bank Data + Riwayat Hapus) atau hubungkan spreadsheet yang sudah ada.'
                        : 'Pasang Koneksi Langsung Tanpa Login (Apps Script) agar data langsung masuk ke Google Sheets tanpa pernah logout, atau gunakan Mode Offline / Sign in Google.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {accessToken ? (
                    <button
                      type="button"
                      onClick={() => setActiveNav('settings')}
                      className="rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
                    >
                      Atur Google Sheet
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveNav('settings')}
                        className="rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
                      >
                        Hubungkan Tanpa Login
                      </button>
                      <GoogleSignInButton
                        onClick={handleLogin}
                        disabled={isLoggingIn}
                        label={
                          isLoggingIn ? 'Menghubungkan...' : 'Sign in with Google'
                        }
                      />
                    </>
                  )}
                </div>
              </section>
            )}

          {/* Active Workspace View */}
          {activeNav === 'dashboard' && (
            <DashboardView
              bankRecords={bankRecords}
              transactions={mergedTransactions}
              customOptions={customOptions}
              isLoading={isLoadingData}
              isConnectedToSheet={isConnectedTxSheet}
              sheetLabel={
                spreadsheetMeta
                  ? `${spreadsheetMeta.title} (${activeTransactionTab})`
                  : 'BANK_DATA_ADV'
              }
              onNavigateInput={() => setActiveNav('input')}
              onNavigateTransactions={handleNavigateTransactionsWithFilter}
              onNavigateBankData={handleNavigateBankDataWithFilter}
              onQuickEditBankRecord={(record) => setEditingBankRecord(record)}
            />
          )}

          {activeNav === 'input' && (
            <TransactionInputForm
              bankRecords={bankRecords}
              recentTransactions={mergedTransactions}
              customOptions={customOptions}
              onAddCustomOption={handleAddCustomOption}
              isConnectedToSheet={isConnectedTxSheet}
              isOfflineQueueMode={isEffectiveOfflineMode}
              offlineQueueCount={offlineQueue.length}
              sheetTitle={spreadsheetMeta?.title || 'BANK_DATA_ADV'}
              activeTransactionTab={activeTransactionTab || 'Transaksi Bank'}
              onSubmitSingle={handleSubmitTransactionSingle}
              onSubmitBatch={(inputs) =>
                handleSubmitTransactionBatch(inputs, 'Input Massal')
              }
              onEditTransaction={(tx) => setEditingTransaction(tx)}
              onToggleTransactionType={handleToggleTransactionType}
              onOpenSheetSettings={() => setActiveNav('settings')}
              onNavigateBankData={() => setActiveNav('bankdata')}
            />
          )}

          {activeNav === 'transactions' && (
            <TransactionTableView
              bankRecords={bankRecords}
              transactions={mergedTransactions}
              deletedTransactions={deletedTransactions}
              isLoading={isLoadingData}
              isConnectedToSheet={isConnectedTxSheet}
              spreadsheetUrl={spreadsheetMeta?.spreadsheetUrl}
              sheetTitle={spreadsheetMeta?.title || 'BANK_DATA_ADV'}
              activeTabName={activeTransactionTab || 'Lokal'}
              activeTrashTabName={
                activeTrashSheetTabObj?.title || DELETED_TRANSACTION_TAB_TITLE
              }
              txColumnMapping={txColumnMapping}
              onRequestFixInOutColumn={handleRequestFixInOutColumn}
              searchQuery={txSearch}
              onSearchChange={setTxSearch}
              typeFilter={txTypeFilter}
              onTypeFilterChange={setTxTypeFilter}
              bankFilter={txBankFilter}
              onBankFilterChange={setTxBankFilter}
              nameFilter={txNameFilter}
              onNameFilterChange={setTxNameFilter}
              categoryFilter={txCategoryFilter}
              onCategoryFilterChange={setTxCategoryFilter}
              customOptions={customOptions}
              onRefresh={() => {
                if (isConnectedWebApp && webAppConfigRef.current) {
                  connectToWebApp(webAppConfigRef.current, {
                    txTab: activeTransactionTab,
                    bankTab: activeBankDataTab,
                    silent: true,
                    autoPromptOfflineSync: false,
                  }).catch((err) => {
                    showToast(
                      'error',
                      err instanceof Error
                        ? err.message
                        : 'Gagal menyegarkan data dari Google Sheets.'
                    );
                  });
                  return;
                }
                const token = getAccessToken();
                if (token && spreadsheetMeta && activeTransactionTab) {
                  syncAllTabs(
                    spreadsheetMeta.spreadsheetId,
                    activeTransactionTab,
                    activeBankDataTab,
                    token,
                    activeTrashSheetTabObj
                      ? {
                          title: activeTrashSheetTabObj.title,
                          sheetId: activeTrashSheetTabObj.sheetId,
                        }
                      : null
                  );
                }
              }}
              onEditTransaction={(tx) => setEditingTransaction(tx)}
              onToggleTransactionType={handleToggleTransactionType}
              onDeleteTransaction={handleRequestDeleteTransaction}
              onRestoreDeletedTransaction={handleRestoreDeletedTransaction}
              onPermanentDeleteTransaction={handlePermanentDeleteTransaction}
              onImportCsvRows={(rows, filename) =>
                handleSubmitTransactionBatch(rows, `berkas ${filename}`)
              }
              onNavigateInput={() => setActiveNav('input')}
            />
          )}

          {activeNav === 'bankdata' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2
                    className={`text-base font-semibold ${
                      isDarkChrome ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    Master Bank Data (Referensi Dropdown)
                  </h2>
                  <p
                    className={`mt-0.5 text-xs ${
                      isDarkChrome ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    Daftar NAMA, NAMA BANK, dan KODE HP ini digunakan sebagai pilihan
                    dropdown pada formulir Input Transaksi
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddBankDataForm((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>
                    {showAddBankDataForm
                      ? 'Sembunyikan Form Tambah'
                      : 'Tambah Master Bank Data'}
                  </span>
                </button>
              </div>

              {showAddBankDataForm && (
                <BankInputForm
                  existingRecords={bankRecords}
                  isConnectedToSheet={isConnectedBankSheet}
                  sheetTitle={spreadsheetMeta?.title || 'BANK_DATA_ADV'}
                  activeTabName={activeBankDataTab || 'Bank Data'}
                  onSubmitSingle={handleSubmitBankDataSingle}
                  onSubmitBatch={(inputs) =>
                    handleSubmitBankDataBatch(inputs, 'Input Massal Bank Data')
                  }
                  onOpenSheetSettings={() => setActiveNav('settings')}
                />
              )}

              <DatabaseTableView
                records={bankRecords}
                isLoading={isLoadingData}
                isConnectedToSheet={isConnectedBankSheet}
                spreadsheetUrl={spreadsheetMeta?.spreadsheetUrl}
                sheetTitle={spreadsheetMeta?.title || 'BANK_DATA_ADV'}
                activeTabName={activeBankDataTab || 'CSV Bawaan'}
                searchQuery={bankSearch}
                onSearchChange={setBankSearch}
                bankFilter={bankFilter}
                onBankFilterChange={setBankFilter}
                hpFilter={hpFilter}
                onHpFilterChange={setHpFilter}
                completenessFilter={completenessFilter}
                onCompletenessFilterChange={setCompletenessFilter}
                onRefresh={() => {
                  if (isConnectedWebApp && webAppConfigRef.current) {
                    connectToWebApp(webAppConfigRef.current, {
                      txTab: activeTransactionTab,
                      bankTab: activeBankDataTab,
                      silent: true,
                      autoPromptOfflineSync: false,
                    }).catch((err) => {
                      showToast(
                        'error',
                        err instanceof Error
                          ? err.message
                          : 'Gagal menyegarkan Master Bank Data.'
                      );
                    });
                    return;
                  }
                  const token = getAccessToken();
                  if (token && spreadsheetMeta && activeBankDataTab) {
                    syncAllTabs(
                      spreadsheetMeta.spreadsheetId,
                      activeTransactionTab,
                      activeBankDataTab,
                      token
                    );
                  }
                }}
                onEditRecord={(record) => setEditingBankRecord(record)}
                onDeleteRecord={handleRequestDeleteBankRecord}
                onImportCsvRows={(rows, filename) =>
                  handleSubmitBankDataBatch(rows, `berkas ${filename}`)
                }
                onNavigateInput={() => setShowAddBankDataForm(true)}
              />
            </div>
          )}

          {activeNav === 'settings' && (
            <SheetConnectionView
              user={user}
              hasToken={Boolean(accessToken)}
              isLoggingIn={isLoggingIn}
              authError={authError}
              onLogin={handleLogin}
              onLogout={handleLogout}
              webAppConfig={webAppConfig}
              isConnectedWebApp={isConnectedWebApp}
              onConnectWebApp={async (config) => {
                await connectToWebApp(config, {
                  silent: false,
                  autoPromptOfflineSync: true,
                });
              }}
              onDisconnectWebApp={handleDisconnectWebApp}
              spreadsheetMeta={spreadsheetMeta}
              activeTransactionTab={activeTransactionTab}
              activeBankDataTab={activeBankDataTab}
              txColumnMapping={txColumnMapping}
              onSelectTransactionTab={(tabName) => {
                if (isConnectedWebApp && webAppConfigRef.current) {
                  connectToWebApp(webAppConfigRef.current, {
                    txTab: tabName,
                    bankTab: activeBankDataTab,
                    silent: true,
                    autoPromptOfflineSync: false,
                  }).catch((err) => {
                    showToast(
                      'error',
                      err instanceof Error ? err.message : 'Gagal mengganti tab.'
                    );
                  });
                  return;
                }
                const token = getAccessToken();
                if (token && spreadsheetMeta) {
                  syncAllTabs(
                    spreadsheetMeta.spreadsheetId,
                    tabName,
                    activeBankDataTab,
                    token
                  );
                }
              }}
              onSelectBankDataTab={(tabName) => {
                if (isConnectedWebApp && webAppConfigRef.current) {
                  connectToWebApp(webAppConfigRef.current, {
                    txTab: activeTransactionTab,
                    bankTab: tabName,
                    silent: true,
                    autoPromptOfflineSync: false,
                  }).catch((err) => {
                    showToast(
                      'error',
                      err instanceof Error ? err.message : 'Gagal mengganti tab.'
                    );
                  });
                  return;
                }
                const token = getAccessToken();
                if (token && spreadsheetMeta) {
                  syncAllTabs(
                    spreadsheetMeta.spreadsheetId,
                    activeTransactionTab,
                    tabName,
                    token
                  );
                }
              }}
              onRequestAddTransactionTab={handleRequestAddTransactionTab}
              onRequestFixInOutColumn={handleRequestFixInOutColumn}
              isConnecting={isConnectingSheet}
              bankRecordCount={bankRecords.length}
              transactionCount={mergedTransactions.length}
              onRequestCreateSheet={handleRequestCreateSheet}
              onConnectExistingSheet={async (id) => {
                await connectToSpreadsheet(id);
              }}
              onDisconnectSheet={() => {
                if (isConnectedWebApp) {
                  handleDisconnectWebApp();
                  return;
                }
                setSpreadsheetMeta(null);
                setActiveTransactionTab('');
                setActiveBankDataTab('');
                setActiveTrashTab('');
                setDeletedTransactions(loadSavedLocalTrash());
                localStorage.removeItem(SAVED_SHEET_ID_KEY);
                localStorage.removeItem(SAVED_TX_TAB_KEY);
                localStorage.removeItem(SAVED_BANK_TAB_KEY);
                showToast(
                  'success',
                  'Koneksi spreadsheet dilepas. Anda dapat memilih atau membuat sheet lain.'
                );
              }}
              onRefreshSheet={() => {
                if (isConnectedWebApp && webAppConfigRef.current) {
                  connectToWebApp(webAppConfigRef.current, {
                    txTab: activeTransactionTab,
                    bankTab: activeBankDataTab,
                    silent: false,
                    autoPromptOfflineSync: false,
                  }).catch((err) => {
                    showToast(
                      'error',
                      err instanceof Error
                        ? err.message
                        : 'Gagal menyinkronkan data dari Google Sheets.'
                    );
                  });
                  return;
                }
                const token = getAccessToken();
                if (token && spreadsheetMeta) {
                  syncAllTabs(
                    spreadsheetMeta.spreadsheetId,
                    activeTransactionTab,
                    activeBankDataTab,
                    token,
                    activeTrashSheetTabObj
                      ? {
                          title: activeTrashSheetTabObj.title,
                          sheetId: activeTrashSheetTabObj.sheetId,
                        }
                      : null
                  );
                }
              }}
            />
          )}
        </main>
      </div>

      {/* Edit Master Bank Data Modal */}
      <EditRecordModal
        record={editingBankRecord}
        existingBanks={existingBanks}
        existingHpCodes={existingHpCodes}
        onClose={() => setEditingBankRecord(null)}
        onSave={handleConfirmEditBankRecord}
      />

      {/* Edit Transaction Modal */}
      <EditTransactionModal
        transaction={editingTransaction}
        bankRecords={bankRecords}
        customOptions={customOptions}
        onAddCustomOption={handleAddCustomOption}
        onClose={() => setEditingTransaction(null)}
        onSave={handleConfirmEditTransaction}
      />

      {/* Mandatory Confirmation Modal for Workspace API Mutations */}
      <ConfirmModal
        dialog={confirmDialog}
        onClose={() => setConfirmDialog(null)}
      />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-lg border px-4 py-3 text-sm shadow-md max-w-md ${
            toast.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-slate-200 bg-slate-900 text-white'
          }`}
        >
          <span className="leading-snug">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="shrink-0 opacity-70 hover:opacity-100"
            aria-label="Tutup notifikasi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
