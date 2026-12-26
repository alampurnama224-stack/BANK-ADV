import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { BankInput, BankRecord, COMMON_BANKS } from '../types/bank';

interface EditRecordModalProps {
  record: BankRecord | null;
  existingBanks: string[];
  existingHpCodes: string[];
  onClose: () => void;
  onSave: (record: BankRecord, updated: BankInput) => void;
}

export const EditRecordModal: React.FC<EditRecordModalProps> = ({
  record,
  existingBanks,
  existingHpCodes,
  onClose,
  onSave,
}) => {
  const [nama, setNama] = useState('');
  const [namaBank, setNamaBank] = useState('');
  const [kodeHp, setKodeHp] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (record) {
      setNama(record.nama);
      setNamaBank(record.namaBank);
      setKodeHp(record.kodeHp);
      setError(null);
    }
  }, [record]);

  if (!record) return null;

  const bankChoices = Array.from(new Set([...existingBanks, ...COMMON_BANKS]));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nama.trim()) {
      setError('Nama pemilik wajib diisi.');
      return;
    }
    if (!kodeHp.trim()) {
      setError('Kode HP wajib diisi.');
      return;
    }
    onSave(record, {
      nama: nama.trim().toUpperCase(),
      namaBank: namaBank.trim().toUpperCase(),
      kodeHp: kodeHp.trim().toUpperCase(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-record-title"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2
              id="edit-record-title"
              className="text-base font-semibold text-slate-900"
            >
              Edit Data Bank
            </h2>
            <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
              Baris #{record.rowNumber}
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

          <div>
            <label
              htmlFor="edit-nama"
              className="block text-sm font-medium text-slate-800"
            >
              Nama Pemilik
            </label>
            <input
              id="edit-nama"
              type="text"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <div>
            <label
              htmlFor="edit-bank"
              className="block text-sm font-medium text-slate-800"
            >
              Nama Bank
            </label>
            <input
              id="edit-bank"
              type="text"
              list="edit-bank-list"
              value={namaBank}
              onChange={(e) => setNamaBank(e.target.value)}
              placeholder="Contoh: SEABANK, BLUE BCA, BSI"
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            <datalist id="edit-bank-list">
              {bankChoices.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {bankChoices.slice(0, 6).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setNamaBank(b)}
                  className={`rounded border px-2 py-0.5 text-xs transition-colors whitespace-nowrap ${
                    namaBank.trim().toUpperCase() === b
                      ? 'border-teal-700 bg-teal-50 text-teal-800 font-medium'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-kode-hp"
              className="block text-sm font-medium text-slate-800"
            >
              Kode HP
            </label>
            <input
              id="edit-kode-hp"
              type="text"
              list="edit-hp-list"
              value={kodeHp}
              onChange={(e) => setKodeHp(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            <datalist id="edit-hp-list">
              {existingHpCodes.map((code) => (
                <option key={code} value={code} />
              ))}
            </datalist>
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
