interface JudgingProgressProps {
  completed: number;
  total: number;
  ready: boolean;
}

export function JudgingProgress({ completed, total, ready }: JudgingProgressProps) {
  const safeDone = ready ? Math.min(total, Math.max(0, completed)) : 0;
  const ratio = ready && total > 0 ? safeDone / total : 0;
  const percent = Math.round(ratio * 100);
  const isComplete = ready && total > 0 && safeDone === total;

  return (
    <div className="mb-3.5 rounded-xl border border-gold/20 bg-ink/70 px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-[0.16em] text-gold-soft uppercase">
          JUDGING IN PROGRESS
        </span>
        <span className="font-lcd text-xs font-semibold tabular-nums text-gold">
          {safeDone} / {total}
        </span>
      </div>

      <div
        className="relative mt-2 h-2 w-full overflow-hidden rounded-full border border-line/80 bg-[#120c10]"
        role="progressbar"
        aria-label="Tiến trình chấm điểm của giám khảo"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={safeDone}
      >
        <div
          className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#b58a2d] via-gold to-[#f3dba0] transition-transform duration-300 ease-out"
          style={{ transform: `scaleX(${ratio})` }}
        />
        {isComplete && (
          <span
            className="pointer-events-none absolute inset-y-0 left-0 animate-gold-bar-shimmer"
            aria-hidden="true"
          />
        )}
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
        <span className={isComplete ? 'font-medium text-gold-soft' : 'text-ivory/50'}>
          {!ready
            ? 'Chờ chọn thí sinh'
            : isComplete
              ? 'Đã hoàn tất đánh giá'
              : 'Giám khảo đã hoàn thành'}
        </span>
        <span className="tabular-nums text-ivory/60">{percent}%</span>
      </div>
    </div>
  );
}
