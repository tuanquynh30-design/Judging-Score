import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { btnClass, getInviteUrl, ghostClass } from '../lib/pageant';

interface InviteModalProps {
  code: string;
  open: boolean;
  onClose: () => void;
}

export async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for restricted iframe contexts
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function InviteModal({ code, open, onClose }: InviteModalProps) {
  const [copiedState, setCopiedState] = useState<'link' | 'code' | null>(null);
  const inviteUrl = getInviteUrl(code);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopy = async (kind: 'link' | 'code', value: string) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedState(kind);
      window.setTimeout(() => setCopiedState((cur) => (cur === kind ? null : cur)), 2200);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-gold/40 bg-plum p-5 shadow-2xl animate-stage-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="invite-modal-title" className="font-display text-3xl font-bold text-gold-soft">
              Mời giám khảo tham gia
            </h2>
            <p className="mt-1 text-sm text-ivory/65">
              Quét mã QR hoặc gửi đường dẫn để vào thẳng phòng chấm điểm.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-line text-ivory/70 transition hover:border-gold/50 hover:text-ivory"
            aria-label="Đóng cửa sổ mời"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center rounded-xl bg-white p-5">
          <QRCodeSVG
            value={inviteUrl}
            size={200}
            bgColor="#ffffff"
            fgColor="#120d11"
            level="M"
          />
          <p className="mt-3 font-display text-2xl font-bold tracking-[0.25em] text-ink tabular-nums">
            {code}
          </p>
        </div>

        <div className="mt-4 rounded-lg border border-line bg-ink px-3 py-2.5">
          <p className="truncate text-xs text-ivory/70" title={inviteUrl}>
            {inviteUrl}
          </p>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => handleCopy('link', inviteUrl)}
            className={btnClass + ' flex flex-1 items-center justify-center gap-2 whitespace-nowrap'}
          >
            {copiedState === 'link' ? <Check className="size-4" /> : <Copy className="size-4" />}
            <span>{copiedState === 'link' ? 'Đã chép Link!' : 'Copy Link mời'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleCopy('code', code)}
            className={ghostClass + ' whitespace-nowrap text-sm'}
          >
            {copiedState === 'code' ? 'Đã chép mã' : 'Chép mã'}
          </button>
        </div>
      </div>
    </div>
  );
}
