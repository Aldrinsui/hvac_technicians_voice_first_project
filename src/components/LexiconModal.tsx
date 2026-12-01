import React, { useMemo, useState } from 'react';
import { BookOpen, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { applyPhoneticDictionary } from '../nlp/asrErrorCorrection';
import type { CustomLexiconCategory, CustomLexiconEntry } from '../types/dialogue';

interface LexiconModalProps {
  open: boolean;
  entries: CustomLexiconEntry[];
  onClose: () => void;
  onAddEntry: (entry: Omit<CustomLexiconEntry, 'id' | 'createdAt'>) => void;
  onDeleteEntry: (id: string) => void;
}

const CATEGORY_LABELS: Record<CustomLexiconCategory, string> = {
  part: 'Spare Part',
  distributor: 'Distributor / Brand',
  charge: 'Service Charge',
  unit: 'Unit / Gas',
};

const STARTER_SHORTCUTS: Array<Omit<CustomLexiconEntry, 'id' | 'createdAt'>> = [
  { from: 'kappu', to: 'Outdoor Capacitor', category: 'part' },
  { from: 'ramesh agency', to: 'Blue Star', category: 'distributor' },
  { from: 'full service', to: 'Service charge 1500', category: 'charge' },
  { from: 'coolant', to: 'R32', category: 'unit' },
];

export const LexiconModal: React.FC<LexiconModalProps> = ({
  open,
  entries,
  onClose,
  onAddEntry,
  onDeleteEntry,
}) => {
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [category, setCategory] = useState<CustomLexiconCategory>('part');
  const [testPhrase, setTestPhrase] = useState('');

  const previewResult = useMemo(() => {
    if (!testPhrase.trim()) return null;
    return applyPhoneticDictionary(testPhrase, entries);
  }, [testPhrase, entries]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromText.trim() || !toText.trim()) return;
    onAddEntry({
      from: fromText.trim(),
      to: toText.trim(),
      category,
    });
    setFromText('');
    setToText('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/35 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Technician Adaptive Lexicon"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-paper-border bg-paper p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-paper-border">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-copper" />
            <div>
              <h2 className="text-base font-bold text-ink">Technician-Adaptive Lexicon</h2>
              <p className="text-[11px] text-ink-muted">
                Custom local shorthand injected directly into Module 4 ICM ASR correction
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-paper-well hover:text-ink"
            aria-label="Close Adaptive Lexicon"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Add Custom Shorthand Form */}
        <form onSubmit={handleSubmit} className="mt-4 workbench-surface rounded-lg p-3.5 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                Local Shorthand / Heard ASR
              </span>
              <input
                type="text"
                value={fromText}
                onChange={(e) => setFromText(e.target.value)}
                placeholder='e.g. "kappu" or "ramesh agency"'
                className="mt-1 w-full rounded-md border border-paper-border bg-paper-card px-2.5 py-1.5 text-xs text-ink focus:border-copper focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                Canonical Replacement
              </span>
              <input
                type="text"
                value={toText}
                onChange={(e) => setToText(e.target.value)}
                placeholder='e.g. "Outdoor Capacitor" or "Blue Star"'
                className="mt-1 w-full rounded-md border border-paper-border bg-paper-card px-2.5 py-1.5 text-xs text-ink focus:border-copper focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CustomLexiconCategory)}
              aria-label="Lexicon Category"
              className="rounded-md border border-paper-border bg-paper-card px-2.5 py-1.5 text-xs font-semibold text-ink focus:border-copper focus:outline-none"
            >
              {(Object.keys(CATEGORY_LABELS) as CustomLexiconCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-copper hover:bg-copper/90 px-3.5 py-1.5 text-xs font-bold text-[#FCFBF8] transition-colors active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Shorthand
            </button>
          </div>
        </form>

        {/* One-Click Starter Field Shortcuts */}
        <div className="mt-3">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-ink-muted">
            Quick-Add Field Examples:
          </span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {STARTER_SHORTCUTS.map((s) => {
              const exists = entries.some(
                (e) => e.from.toLowerCase() === s.from.toLowerCase()
              );
              return (
                <button
                  key={s.from}
                  type="button"
                  disabled={exists}
                  onClick={() => onAddEntry(s)}
                  className="inline-flex items-center gap-1 rounded-md border border-paper-border bg-paper-card hover:border-copper px-2 py-1 font-mono text-[11px] text-ink disabled:opacity-45"
                >
                  <Sparkles className="h-3 w-3 text-copper" />
                  {s.from} → {s.to}
                </button>
              );
            })}
          </div>
        </div>

        {/* Saved Entries List */}
        <div className="mt-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted mb-2">
            Saved Shorthand Rules ({entries.length})
          </h3>
          {entries.length === 0 ? (
            <p className="rounded-lg border border-paper-border bg-paper-well/60 p-3 text-xs text-ink-subtle">
              No custom rules saved yet. Add shorthand above to teach VayuLog your local part names, distributor brands, or standard charges.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className="workbench-surface flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="rounded border border-paper-border bg-paper-well px-1.5 py-0.5 font-mono text-[10px] font-semibold text-steel mr-2">
                      {CATEGORY_LABELS[entry.category]}
                    </span>
                    <span className="font-mono text-rust">{entry.from}</span>
                    <span className="mx-1.5 text-ink-subtle">→</span>
                    <span className="font-mono font-bold text-sage">{entry.to}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(entry.id)}
                    className="rounded p-1 text-ink-subtle hover:bg-rust-soft hover:text-rust"
                    aria-label={`Delete shorthand ${entry.from}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Live Dictionary Test Sandbox */}
        <div className="mt-4 workbench-well rounded-lg p-3">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted mb-1">
            Live ICM Correction Preview
          </label>
          <input
            type="text"
            value={testPhrase}
            onChange={(e) => setTestPhrase(e.target.value)}
            placeholder='Test a phrase (e.g. "ramesh agency 1.5 ton kappu full service")'
            className="w-full rounded-md border border-paper-border bg-paper-card px-2.5 py-1.5 text-xs text-ink focus:border-copper focus:outline-none"
          />
          {previewResult && (
            <p className="mt-2 font-mono text-xs text-sage">
              Output: <strong className="text-ink">{previewResult.normalized}</strong>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
