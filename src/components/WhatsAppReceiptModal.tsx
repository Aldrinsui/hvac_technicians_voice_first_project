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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/35 backdrop-blur-[2px] p-3"
      role="dialog"
      aria-modal="true"
      aria-label="WhatsApp Customer Receipt"
    >
      <div className="w-full max-w-md rounded-xl border border-sage/45 bg-paper-card p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-sage" />
            <h3 className="text-base font-bold text-ink">WhatsApp Customer Receipt</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-paper-well hover:text-ink"
            aria-label="Close receipt modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Receipt Paper Preview */}
        <div className="rounded-lg border border-sage/35 bg-sage-soft/55 p-3.5 font-mono text-xs text-ink whitespace-pre-wrap leading-relaxed">
          {completedJob.receiptText}
        </div>

        {/* Post-Commit Automation Badges */}
        <div className="mt-3 space-y-2 text-xs">
          {deductedItems.length > 0 && (
            <div className="rounded-lg border border-paper-border bg-paper-well/65 px-3 py-2 text-ink">
              <span className="font-bold text-copper">Van Stock Deducted:</span>{' '}
              {deductedItems.join(', ')}
            </div>
          )}
          {warrantyClaim && (
            <div className="rounded-lg border border-steel/30 bg-steel-soft px-3 py-2 text-steel">
              <span className="font-bold">Warranty Queued:</span> {warrantyClaim.id} ·{' '}
              {warrantyClaim.brand} {warrantyClaim.partReplaced}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-paper-border bg-paper-well hover:bg-paper-border/50 px-3 py-2.5 text-xs font-bold text-ink transition-colors"
          >
            {copied ? <Check className="h-4 w-4 text-sage" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied!' : 'Copy Bill'}
          </button>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-sage hover:bg-sage/90 px-3 py-2.5 text-xs font-bold text-[#FCFBF8] transition-colors"
          >
            <ExternalLink className="h-4 w-4" />
            Send on WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
};
