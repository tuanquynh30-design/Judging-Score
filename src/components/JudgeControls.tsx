import { useCallback, useEffect, useRef, useState } from 'react';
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
  onSave: (value: number, locked: boolean) => Promise<void> | void;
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

export function JudgeControls({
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
  const [popTick, setPopTick] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const [justConfirmed, setJustConfirmed] = useState(false);
  const [lockFlash, setLockFlash] = useState(false);
  const [lockPulseTick, setLockPulseTick] = useState(0);
  const [saving, setSaving] = useState(false);

  const locked = Boolean(row?.locked);
  const off = locked || revealed || saving;
  const validScore = parseValidScore(inputStr);

  const contestantKey = `${roundNumber}:${countryCode}`;
  const prevLockRef = useRef<{ key: string; locked: boolean }>({ key: contestantKey, locked });
  const pendingLocalLockRef = useRef(false);
  const confirmTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const triggerLockFeedback = useCallback((withButtonSuccess: boolean) => {
    setLockFlash(true);
    setLockPulseTick((t) => t + 1);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setLockFlash(false), 680);

    if (withButtonSuccess) {
      setJustConfirmed(true);
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = window.setTimeout(() => setJustConfirmed(false), 1200);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setInputStr(formatInitialInput(row));
    setHint(null);
  }, [row?.value, row?.locked, countryCode, roundNumber]);

  useEffect(() => {
    const prev = prevLockRef.current;
    if (prev.key !== contestantKey) {
      prevLockRef.current = { key: contestantKey, locked };
      setLockFlash(false);
      setJustConfirmed(false);
      return;
    }
    if (!pendingLocalLockRef.current && !prev.locked && locked) {
      triggerLockFeedback(false);
    }
    prevLockRef.current = { key: contestantKey, locked };
  }, [contestantKey, locked, triggerLockFeedback]);

  const flashHint = useCallback((msg: string) => {
    setHint(msg);
    window.setTimeout(() => setHint((cur) => (cur === msg ? null : cur)), 1800);
  }, []);

  const triggerKeyVisual = useCallback((key: string) => {
    setPressedKey(key);
    window.setTimeout(() => setPressedKey((cur) => (cur === key ? null : cur)), 120);
  }, []);

  const bumpPop = useCallback(() => {
    setPopTick((t) => t + 1);
  }, []);

  const pressDigit = useCallback(
    (digit: string) => {
      if (off) return;
      triggerKeyVisual(digit);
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
          bumpPop();
          return `${intPart}.${digit}`;
        }

        if (prev === '') {
          if (digit === '0') {
            flashHint('Thang điểm bắt đầu từ 1.0 đến 10.0.');
            return prev;
          }
          bumpPop();
          return digit;
        }

        if (prev === '1' && digit === '0') {
          bumpPop();
          return '10';
        }

        flashHint('Nhấn dấu chấm (.) để nhập số thập phân, tối đa 10.0.');
        return prev;
      });
    },
    [bumpPop, flashHint, off, triggerKeyVisual],
  );

  const pressDecimal = useCallback(() => {
    if (off) return;
    triggerKeyVisual('.');
    setInputStr((prev) => {
      if (!prev) {
        flashHint('Nhập số nguyên từ 1 đến 10 trước.');
        return prev;
      }
      if (prev.includes('.')) return prev;
      bumpPop();
      return `${prev}.`;
    });
  }, [bumpPop, flashHint, off, triggerKeyVisual]);

  const pressBackspace = useCallback(() => {
    if (off) return;
    triggerKeyVisual('backspace');
    setInputStr((prev) => {
      if (!prev) return prev;
      bumpPop();
      return prev.slice(0, -1);
    });
  }, [bumpPop, off, triggerKeyVisual]);

  const pressClear = useCallback(() => {
    if (off) return;
    triggerKeyVisual('clear');
    setInputStr('');
    setHint(null);
    bumpPop();
  }, [bumpPop, off, triggerKeyVisual]);

  const pressConfirm = useCallback(async () => {
    if (off) return;
    const score = parseValidScore(inputStr);
    if (score == null) {
      flashHint(
        inputStr.endsWith('.')
          ? 'Nhập thêm chữ số thập phân hoặc xóa dấu chấm.'
          : 'Vui lòng nhập điểm hợp lệ từ 1.0 đến 10.0.',
      );
      return;
    }
    triggerKeyVisual('confirm');
    setSaving(true);
    pendingLocalLockRef.current = true;
    try {
      await onSave(score, true);
      pendingLocalLockRef.current = false;
      prevLockRef.current = { key: contestantKey, locked: true };
      setInputStr(score.toFixed(1));
      setHint(null);
      triggerLockFeedback(true);
    } catch (err) {
      pendingLocalLockRef.current = false;
      throw err;
    } finally {
      setSaving(false);
    }
  }, [contestantKey, flashHint, inputStr, off, onSave, triggerKeyVisual, triggerLockFeedback]);

  const handleUnlockToEdit = async () => {
    if (revealed || saving) return;
    const fallback = row?.value != null ? +row.value : 7.0;
    setSaving(true);
    try {
      await onSave(fallback, false);
    } finally {
      setSaving(false);
    }
  };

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

  const numKeyClass = (keyId: string) =>
    `flex h-12 sm:h-14 items-center justify-center rounded-xl border border-[#4a3241] border-t-[#634357]/70 bg-gradient-to-b from-[#2c1d27] to-[#21151d] text-xl sm:text-2xl font-medium tabular-nums text-ivory transition duration-100 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-40 ${
      pressedKey === keyId
        ? 'translate-y-[3px] from-[#21151d] to-[#1a1017] shadow-[0_1px_0_#0b0709]'
        : 'shadow-[0_4px_0_#0b0709,0_6px_14px_rgba(0,0,0,0.38)] hover:from-[#34232e] hover:to-[#271923] active:translate-y-[3px] active:shadow-[0_1px_0_#0b0709]'
    }`;

  const utilKeyClass = (keyId: string) =>
    `flex h-12 sm:h-14 items-center justify-center rounded-xl border border-[#4a3241] border-t-[#5c3e50]/60 bg-gradient-to-b from-[#251821] to-[#1b1118] text-xs sm:text-sm font-medium text-gold-soft transition duration-100 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-40 ${
      pressedKey === keyId
        ? 'translate-y-[3px] from-[#1a1017] to-[#140c12] shadow-[0_1px_0_#090507]'
        : 'shadow-[0_4px_0_#090507,0_6px_14px_rgba(0,0,0,0.34)] hover:from-[#2d1d28] hover:to-[#21151d] active:translate-y-[3px] active:shadow-[0_1px_0_#090507]'
    }`;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-stretch">
      {/* Left Column on Desktop, Top on Mobile: Contestant & Score Display */}
      <div
        className={`relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-b from-[#21151d]/95 to-[#160e14]/95 p-4 shadow-[0_18px_36px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors duration-300 sm:p-5 ${
          lockFlash
            ? 'border-gold/80 animate-confirm-flash'
            : locked
              ? 'border-gold/40'
              : 'border-gold/25'
        }`}
      >
        {lockFlash && (
          <span
            key={lockPulseTick}
            className="pointer-events-none absolute inset-y-0 left-0 w-1/2 animate-gold-sweep-once"
            aria-hidden="true"
          />
        )}
        <div>
          {/* Round & Status Header */}
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium tracking-wider text-gold uppercase">
              Round {roundNumber} · {roundName}
            </span>
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide ${
                revealed
                  ? 'border-gold/55 bg-gold/15 text-gold-soft'
                  : locked
                    ? 'border-gold/45 bg-gold/10 text-gold'
                    : 'border-gold/25 bg-ink/70 text-ivory/75'
              }`}
            >
              {revealed ? (
                <>
                  <Eye className="size-3 text-gold" />
                  <span>Đã công bố</span>
                </>
              ) : locked ? (
                <>
                  <Lock className="size-3 text-gold" />
                  <span>Đã khóa điểm</span>
                </>
              ) : (
                <>
                  <span className="size-1.5 rounded-full bg-gold" aria-hidden="true" />
                  <span>Chưa xác nhận</span>
                </>
              )}
            </span>
          </div>

          {/* Contestant Identity */}
          <div className="mt-3 flex items-center justify-between gap-3 border-b border-gold/20 pb-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 text-3xl leading-none" aria-hidden="true">
                {flag(countryCode)}
              </span>
              <h2 className="truncate font-display text-2xl sm:text-3xl font-bold tracking-wide text-gold-soft uppercase">
                {nameOf(countryCode)}
              </h2>
            </div>
            <span className="shrink-0 text-sm font-medium tracking-wider text-ivory/75">
              {countryCode}
            </span>
          </div>
        </div>

        {/* Hero Score Readout */}
        <div className="my-4 flex flex-col items-center justify-center text-center">
          <p
            key={`${popTick}-${lockPulseTick}`}
            className={`font-display text-7xl sm:text-[88px] font-bold leading-none tabular-nums ${
              lockFlash
                ? 'animate-score-lock-pulse'
                : popTick > 0
                  ? 'animate-lcd-pop'
                  : ''
            } ${
              displayValue
                ? 'text-gold [text-shadow:0_4px_24px_rgba(217,180,91,0.22)]'
                : 'text-gold/25'
            }`}
          >
            {displayValue || '0.0'}
          </p>

          <div className="mt-3 flex items-center justify-center gap-3 text-xs font-medium tracking-[0.14em] text-ivory/85 uppercase">
            <span className="h-px w-8 bg-gradient-to-r from-transparent to-gold/50" aria-hidden="true" />
            <span>Điểm đánh giá</span>
            <span className="h-px w-8 bg-gradient-to-l from-transparent to-gold/50" aria-hidden="true" />
          </div>

          <p className="mt-1 text-xs italic text-ivory/60">
            {hint ? (
              <span className="not-italic font-medium text-gold-soft">{hint}</span>
            ) : (
              'Thang điểm 1.0 – 10.0'
            )}
          </p>

          {/* Locked / Confirmed Feedback (with existing unlock option while not revealed) */}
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
                onClick={handleUnlockToEdit}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-gold/45 bg-plum px-2.5 py-1 font-medium text-gold-soft transition hover:bg-gold/15 active:scale-[0.98]"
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

        {/* Contestant Progress Dots */}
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
                    className={`size-1.5 rounded-full transition-colors ${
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
                className="h-full w-full origin-left bg-gold transition-transform duration-200 ease-out"
                style={{
                  transform: `scaleX(${Math.min(1, Math.max(0, contestantIndex / roundCapacity))})`,
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Right Column on Desktop, Bottom on Mobile: Fixed Raised Numeric Keypad */}
      <div className="flex flex-col justify-center rounded-2xl border border-gold/25 bg-gradient-to-b from-[#21151d]/95 to-[#160e14]/95 p-3.5 sm:p-5 shadow-[0_18px_36px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.04)]">
        <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
          <button type="button" disabled={off} onClick={() => pressDigit('7')} className={numKeyClass('7')}>
            7
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('8')} className={numKeyClass('8')}>
            8
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('9')} className={numKeyClass('9')}>
            9
          </button>
          <button
            type="button"
            disabled={off}
            onClick={pressBackspace}
            aria-label="Xóa ký tự cuối"
            title="Xóa ký tự cuối (Backspace)"
            className={utilKeyClass('backspace')}
          >
            <Delete className="size-5 text-gold" />
          </button>

          <button type="button" disabled={off} onClick={() => pressDigit('4')} className={numKeyClass('4')}>
            4
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('5')} className={numKeyClass('5')}>
            5
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('6')} className={numKeyClass('6')}>
            6
          </button>
          <button
            type="button"
            disabled={off}
            onClick={pressClear}
            aria-label="Xóa toàn bộ điểm"
            title="Xóa toàn bộ điểm (Esc)"
            className={utilKeyClass('clear')}
          >
            Xóa hết
          </button>

          <button type="button" disabled={off} onClick={() => pressDigit('1')} className={numKeyClass('1')}>
            1
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('2')} className={numKeyClass('2')}>
            2
          </button>
          <button type="button" disabled={off} onClick={() => pressDigit('3')} className={numKeyClass('3')}>
            3
          </button>

          <button
            type="button"
            disabled={off || validScore == null}
            onClick={() => void pressConfirm()}
            aria-label="Xác nhận điểm"
            className={`row-span-2 flex flex-col items-center justify-center gap-1.5 rounded-xl border px-1.5 text-center text-xs sm:text-sm font-semibold transition duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-soft disabled:cursor-not-allowed ${
              justConfirmed
                ? 'border-[#f9e7b2] bg-gradient-to-b from-[#f0d17f] via-[#d9b45b] to-[#c49a3d] text-ink shadow-[0_0_20px_rgba(217,180,91,0.45),0_2px_0_#7d5e19]'
                : off || validScore == null
                  ? 'border-[#3c2a36] bg-gradient-to-b from-[#261a22] to-[#1d131a] text-ivory/35 shadow-[0_2px_0_#090507]'
                  : pressedKey === 'confirm'
                    ? 'translate-y-[3px] border-[#f5dfa1]/70 bg-gradient-to-b from-[#e8c670] via-[#d9b45b] to-[#c2993c] text-ink shadow-[0_1px_0_#7d5e19]'
                    : 'border-[#f5dfa1]/70 bg-gradient-to-b from-[#e8c670] via-[#d9b45b] to-[#c2993c] text-ink shadow-[0_4px_0_#7d5e19,0_8px_18px_rgba(217,180,91,0.22)] hover:from-[#efd081] hover:to-[#cc9f42] active:translate-y-[3px] active:shadow-[0_1px_0_#7d5e19]'
            }`}
          >
            <Check
              key={justConfirmed ? 'ok' : 'idle'}
              className={`size-5 stroke-[2.5] ${justConfirmed ? 'animate-score-lock-pulse' : ''}`}
            />
            <span className="leading-tight">
              {justConfirmed ? 'Đã khóa' : locked ? 'Đã khóa' : 'Xác nhận'}
            </span>
          </button>

          <button
            type="button"
            disabled={off}
            onClick={() => pressDigit('0')}
            className={numKeyClass('0') + ' col-span-2'}
          >
            0
          </button>
          <button
            type="button"
            disabled={off}
            onClick={pressDecimal}
            aria-label="Dấu thập phân"
            className={numKeyClass('.')}
          >
            .
          </button>
        </div>
      </div>
    </div>
  );
}
