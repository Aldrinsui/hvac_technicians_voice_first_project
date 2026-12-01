import React, { useState } from 'react';
import { Check, Copy, ExternalLink, MessageSquare, X } from 'lucide-react';
import type { CompletedJobCard, WarrantyClaim } from '../types/dialogue';

interface WhatsAppReceiptModalProps {
  completedJob: CompletedJobCard | null;
  deductedItems: string[];
  warrantyClaim: WarrantyClaim | null;
  onClose: () => void;
}

export const WhatsAppReceiptModal: React.FC<WhatsAppReceiptModalProps> = ({
  completedJob,
  deductedItems,
  warrantyClaim,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  if (!completedJob) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(completedJob.receiptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(completedJob.receiptText)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3"
      role="dialog"
      aria-modal="true"
      aria-label="WhatsApp Customer Receipt"
    >
      <div className="w-full max-w-md rounded-2xl border border-emerald-500/40 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-emerald-400" />
            <h3 className="text-base font-extrabold text-white">WhatsApp Customer Receipt</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close receipt modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* WhatsApp Message Bubble Preview */}
        <div className="rounded-xl border border-emerald-800/60 bg-emerald-950/40 p-3.5 font-mono text-xs text-emerald-50 whitespace-pre-wrap leading-relaxed">
          {completedJob.receiptText}
        </div>

        {/* Post-Commit Automation Badges */}
        <div className="mt-3 space-y-2 text-xs">
          {deductedItems.length > 0 && (
            <div className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200">
              <span className="font-bold text-amber-300">Van Stock Deducted:</span>{' '}
              {deductedItems.join(', ')}
            </div>
          )}
          {warrantyClaim && (
            <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-sky-200">
              <span className="font-bold text-sky-300">Warranty Queued:</span> {warrantyClaim.id} ·{' '}
              {warrantyClaim.brand} {warrantyClaim.partReplaced}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2.5 text-xs font-bold text-white transition-colors"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied!' : 'Copy Bill'}
          </button>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3 py-2.5 text-xs font-extrabold text-slate-950 transition-colors"
          >
            <ExternalLink className="h-4 w-4" />
            Send on WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
};
