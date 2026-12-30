import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Check, Delete, Eye, Lock, RotateCcw } from 'lucide-react';
import { flag, nameOf, type ScoreRow } from '../lib/pageant';

interface JudgeControlsProps {
  countryCode: string;
  roundNumber: number;
  roundName: string;
  contestantIndex: number;
  roundCapacity: number;
  row?: ScoreRow;
  revealed: boolean;
  modalOpen?: boolean;
  onSave: (countryCode: string, value: number, locked: boolean) => Promise<void> | void;
}

function formatInitialInput(row?: ScoreRow): string {
  if (!row || row.value == null) return '';
  const n = +row.value;
  if (Number.isNaN(n)) return '';
  return n.toFixed(1);
}

function parseValidScore(input: string): number | null {
  if (!input || input.endsWith('.')) return null;
  if (/\.\d{2,}/.test(input)) return null;
  const num = Number(input);
  if (Number.isNaN(num) || num < 1 || num > 10) return null;
  return Math.round(num * 10) / 10;
}

const NUM_KEY_BASE =
  'flex h-12 sm:h-14 items-center justify-center rounded-xl border border-[#4a3241] border-t-[#634357]/70 bg-gradient-to-b from-[#2c1d27] to-[#21151d] text-xl sm:text-2xl font-medium tabular-nums text-ivory select-none shadow-[0_4px_0_#0b0709,0_6px_12px_rgba(0,0,0,0.34)] hover:from-[#34232e] hover:to-[#271923] active:translate-y-[2px] active:shadow-[0_1px_0_#0b0709] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-40';

const UTIL_KEY_BASE =
  'flex h-12 sm:h-14 items-center justify-center rounded-xl border border-[#4a3241] border-t-[#5c3e50]/60 bg-gradient-to-b from-[#251821] to-[#1b1118] text-xs sm:text-sm font-medium text-gold-soft select-none shadow-[0_4px_0_#090507,0_6px_12px_rgba(0,0,0,0.3)] hover:from-[#2d1d28] hover:to-[#21151d] active:translate-y-[2px] active:shadow-[0_1px_0_#090507] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-40';

export const JudgeControls = memo(function JudgeControls({
  countryCode,
  roundNumber,
  roundName,
  contestantIndex,
  roundCapacity,
  row,
  revealed,
  modalOpen = false,
  onSave,
}: JudgeControlsProps) {
  const [inputStr, setInputStr] = useState<string>(() => formatInitialInput(row));
  const [hint, setHint] = useState<string | null>(null);
  const [justConfirmed, setJustConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);

  const locked = Boolean(row?.locked);
  const off = locked || revealed || saving;
  const validScore = parseValidScore(inputStr);

  const confirmTimerRef = useRef<number | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const inputRef = useRef<string>(inputStr);
  inputRef.current = inputStr;

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
      if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setInputStr(formatInitialInput(row));
    setHint(null);
    setJustConfirmed(false);
  }, [row?.value, row?.locked, countryCode, roundNumber]);

  const flashHint = useCallback((msg: string) => {
    setHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => {
      setHint((cur) => (cur === msg ? null : cur));
    }, 1800);
  }, []);

  const pressDigit = useCallback(
    (digit: string) => {
      if (off) return;
      setInputStr((prev) => {
        if (prev.includes('.')) {
          const [intPart, decPart] = prev.split('.');
          if (decPart.length >= 1) {
            flashHint('Chỉ nhập tối đa 1 chữ số thập phân (bước 0.1).');
            return prev;
          }
          if (intPart === '10' && digit !== '0') {
            flashHint('Điểm tối đa là 10.0.');
            return prev;
          }
          return `${intPart}.${digit}`;
        }

        if (prev === '') {
          if (digit === '0') {
            flashHint('Thang điểm bắt đầu từ 1.0 đến 10.0.');
            return prev;
          }
          return digit;
        }

        if (prev === '1' && digit === '0') {
          return '10';
        }

        flashHint('Nhấn dấu chấm (.) để nhập số thập phân, tối đa 10.0.');
        return prev;
      });
    },
    [flashHint, off],
  );

  const pressDecimal = useCallback(() => {
    if (off) return;
    setInputStr((prev) => {
      if (!prev) {
        flashHint('Nhập số nguyên từ 1 đến 10 trước.');
        return prev;
      }
      if (prev.includes('.')) return prev;
      return `${prev}.`;
    });
  }, [flashHint, off]);

  const pressBackspace = useCallback(() => {
    if (off) return;
    setInputStr((prev) => (prev ? prev.slice(0, -1) : prev));
  }, [off]);

  const pressClear = useCallback(() => {
    if (off) return;
    setInputStr('');
    setHint(null);
  }, [off]);

  const pressConfirm = useCallback(async () => {
    if (off) return;
    const currentInput = inputRef.current;
    const score = parseValidScore(currentInput);
    if (score == null) {
      flashHint(
        currentInput.endsWith('.')
          ? 'Nhập thêm chữ số thập phân hoặc xóa dấu chấm.'
          : 'Vui lòng nhập điểm hợp lệ từ 1.0 đến 10.0.',
      );
      return;
    }
    setSaving(true);
    try {
      await onSave(countryCode, score, true);
      setInputStr(score.toFixed(1));
      setHint(null);
      setJustConfirmed(true);
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = window.setTimeout(() => setJustConfirmed(false), 1200);
    } catch {
      // Error notice is handled in RoomView
    } finally {
      setSaving(false);
    }
  }, [countryCode, flashHint, off, onSave]);

  const handleUnlockToEdit = useCallback(async () => {
    if (revealed || saving) return;
    const fallback = row?.value != null ? +row.value : 7.0;
    setSaving(true);
    try {
      await onSave(countryCode, fallback, false);
    } finally {
      setSaving(false);
    }
  }, [countryCode, onSave, revealed, row?.value, saving]);

  useEffect(() => {
    if (off || modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        pressDigit(e.key);
      } else if (e.key === '.' || e.key === ',') {
        e.preventDefault();
        pressDecimal();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        pressBackspace();
      } else if (e.key === 'Escape' || e.key === 'Delete') {
        e.preventDefault();
        pressClear();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void pressConfirm();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, off, pressBackspace, pressClear, pressConfirm, pressDecimal, pressDigit]);

  const displayValue =
    locked || revealed
      ? row?.value != null
        ? (+row.value).toFixed(1)
        : '0.0'
      : inputStr;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-stretch">
      {/* Left Column on Desktop, Top on Mobile: Contestant & Instant Score Display */}
      <div
        className={`relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-b from-[#21151d]/95 to-[#160e14]/95 p-4 shadow-[0_14px_28px_rgba(0,0,0,0.36)] sm:p-5 ${
          locked ? 'border-gold/45' : 'border-gold/25'
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium tracking-wider text-gold uppercase">
              Round {roundNumber} · {roundName}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium tracking-wide text-ivory/75">
              {revealed ? (
                <>
                  <Eye className="size-3 text-gold" />
                  <span className="text-gold-soft">Đã công bố</span>
                </>
              ) : locked ? (
                <>
                  <Lock className="size-3 text-gold" />
                  <span className="text-gold">Đã khóa điểm</span>
                </>
              ) : (
                <span>Chưa xác nhận</span>
              )}
            </span>
          </div>

          <div className="mt-3 flex items-center justify-between gap-3 border-b border-gold/20 pb-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 text-3xl leading-none" aria-hidden="true">
                {flag(countryCode)}
              </span>
              <h2 className="truncate font-display text-2xl font-bold tracking-wide text-gold-soft uppercase sm:text-3xl">
                {nameOf(countryCode)}
              </h2>
            </div>
            <span className="shrink-0 text-sm font-medium tracking-wider text-ivory/70">
              {countryCode}
            </span>
          </div>
        </div>

        {/* Hero Score Readout - zero animation on input for instant feedback */}
        <div className="my-4 flex flex-col items-center justify-center text-center">
          <p
            className={`font-display text-7xl font-bold leading-none tabular-nums sm:text-[88px] ${
              displayValue ? 'text-gold' : 'text-gold/25'
            }`}
          >
            {displayValue || '0.0'}
          </p>

          <div className="mt-3 flex items-center justify-center gap-3 text-xs font-medium tracking-[0.14em] text-ivory/85 uppercase">
            <span
              className="h-px w-8 bg-gradient-to-r from-transparent to-gold/50"
              aria-hidden="true"
            />
            <span>Điểm đánh giá</span>
            <span
              className="h-px w-8 bg-gradient-to-l from-transparent to-gold/50"
              aria-hidden="true"
            />
          </div>

          <p className="mt-1 text-xs italic text-ivory/60">
            {hint ? (
              <span className="font-medium not-italic text-gold-soft">{hint}</span>
            ) : (
              'Thang điểm 1.0 – 10.0'
            )}
          </p>

          {locked && !revealed && (
            <div className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-gold/35 bg-ink/75 px-3 py-2 text-xs text-gold-soft">
              <span className="inline-flex items-center gap-1.5 font-medium">
                {justConfirmed ? (
                  <>
                    <Check className="size-3.5 shrink-0 text-gold" />
                    <span>Đã xác nhận &amp; khóa điểm</span>
                  </>
                ) : (
                  <>
                    <Lock className="size-3.5 shrink-0 text-gold" />
                    <span>Đã xác nhận · Chờ công bố</span>
                  </>
                )}
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleUnlockToEdit()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-gold/45 bg-plum px-2.5 py-1 font-medium text-gold-soft hover:bg-gold/15"
              >
                <RotateCcw className="size-3" />
                <span>Sửa điểm</span>
              </button>
            </div>
          )}

          {revealed && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-gold/35 bg-gold/10 px-3 py-1.5 text-xs font-medium text-gold-soft">
              <Eye className="size-3.5 text-gold" />
              <span>Điểm đã được công bố cho phòng</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-gold/15 pt-3">
          <span className="shrink-0 text-[11px] font-medium tracking-wider text-ivory/65 tabular-nums uppercase">
            Thí sinh {String(Math.max(1, contestantIndex)).padStart(2, '0')} /{' '}
            {String(roundCapacity).padStart(2, '0')}
          </span>
          {roundCapacity <= 30 ? (
            <div className="flex flex-wrap items-center justify-end gap-1" aria-hidden="true">
              {Array.from({ length: roundCapacity }, (_, i) => {
                const step = i + 1;
                const isCurrent = step === contestantIndex;
                const isPassed = step < contestantIndex;
                return (
                  <span
                    key={step}
                    className={`size-1.5 rounded-full ${
                      isCurrent
                        ? 'bg-gold ring-2 ring-gold/30'
                        : isPassed
                          ? 'bg-gold/55'
                          : 'bg-[#3c2835]'
                    }`}
                  />
                );
              })}
            </div>
          ) : (
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#3c2835]" aria-hidden="true">
              <div
                className="h-full w-full origin-left bg-gold"
                style={{
                  transform: `scaleX(${Math.min(1, Math.max(0, contestantIndex / roundCapacity))})`,
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Right Column on Desktop, Bottom on Mobile: Fixed Raised Numeric Keypad */}
      <div className="flex flex-col justify-center rounded-2xl border border-gold/25 bg-gradient-to-b from-[#21151d]/95 to-[#160e14]/95 p-3.5 shadow-[0_14px_28px_rgba(0,0,0,0.36)] sm:p-5">
        <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
          <button type="button" disabled={off} onClick={() => pressDigit('7')} className={NUM_KEY_BASE}>
            7
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('8')} className={NUM_KEY_BASE}>
            8
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('9')} className={NUM_KEY_BASE}>
            9
          </button>
          <button
            type="button"
            disabled={off}
            onClick={pressBackspace}
            aria-label="Xóa ký tự cuối"
            title="Xóa ký tự cuối (Backspace)"
            className={UTIL_KEY_BASE}
          >
            <Delete className="size-5 text-gold" />
          </button>

          <button type="button" disabled={off} onClick={() => pressDigit('4')} className={NUM_KEY_BASE}>
            4
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('5')} className={NUM_KEY_BASE}>
            5
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('6')} className={NUM_KEY_BASE}>
            6
          </button>
          <button
            type="button"
            disabled={off}
            onClick={pressClear}
            aria-label="Xóa toàn bộ điểm"
            title="Xóa toàn bộ điểm (Esc)"
            className={UTIL_KEY_BASE}
          >
            Xóa hết
          </button>

          <button type="button" disabled={off} onClick={() => pressDigit('1')} className={NUM_KEY_BASE}>
            1
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('2')} className={NUM_KEY_BASE}>
            2
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('3')} className={NUM_KEY_BASE}>
            3
          </button>

          <button
            type="button"
            disabled={off || validScore == null}
            onClick={() => void pressConfirm()}
            aria-label="Xác nhận điểm"
            className={`row-span-2 flex flex-col items-center justify-center gap-1.5 rounded-xl border px-1.5 text-center text-xs font-semibold select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-soft disabled:cursor-not-allowed sm:text-sm ${
              justConfirmed
                ? 'border-[#f9e7b2] bg-gradient-to-b from-[#f0d17f] via-[#d9b45b] to-[#c49a3d] text-ink shadow-[0_2px_0_#7d5e19]'
                : off || validScore == null
                  ? 'border-[#3c2a36] bg-gradient-to-b from-[#261a22] to-[#1d131a] text-ivory/35 shadow-[0_2px_0_#090507]'
                  : 'border-[#f5dfa1]/70 bg-gradient-to-b from-[#e8c670] via-[#d9b45b] to-[#c2993c] text-ink shadow-[0_4px_0_#7d5e19,0_6px_14px_rgba(217,180,91,0.2)] hover:from-[#efd081] hover:to-[#cc9f42] active:translate-y-[2px] active:shadow-[0_1px_0_#7d5e19]'
            }`}
          >
            <Check className="size-5 stroke-[2.5]" />
            <span className="leading-tight">
              {justConfirmed ? 'Đã khóa' : locked ? 'Đã khóa' : 'Xác nhận'}
            </span>
          </button>

          <button
            type="button"
            disabled={off}
            onClick={() => pressDigit('0')}
            className={`${NUM_KEY_BASE} col-span-2`}
          >
            0
          </button>
          <button
            type="button"
            disabled={off}
            onClick={pressDecimal}
            aria-label="Dấu thập phân"
            className={NUM_KEY_BASE}
          >
            .
          </button>
        </div>
      </div>
    </div>
  );
});
