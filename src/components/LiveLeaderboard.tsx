import { memo, useLayoutEffect, useRef } from 'react';
import { ArrowRight, Check, Eye, Lock } from 'lucide-react';
import {
  btnClass,
  englishNameOf,
  flag,
  nameOf,
  type PlayerRow,
  type RoundConfig,
} from '../lib/pageant';
import { CountUpScore } from './CountUpScore';
import { JudgeAvatar } from './JudgesSidebar';

export interface LeaderboardJudgeCell {
  playerId: string;
  text: string;
  active: boolean;
}

export interface LeaderboardRowData {
  country: string;
  revealed: boolean;
  avgOrVotes: number | null;
  lockedCount: number;
  judgeTotal: number;
  checked: boolean;
  atLimit: boolean;
  hasRank: boolean;
  selectedLabel: string | null;
  statusLabel: string;
  statusKind: 'locked' | 'pending' | 'waiting';
  judgeCells: LeaderboardJudgeCell[];
}

interface LiveLeaderboardProps {
  roomCode: string;
  rounds: RoundConfig[];
  viewRound: RoundConfig;
  players: PlayerRow[];
  rows: LeaderboardRowData[];
  actualCount: number;
  targetCount: number;
  allRowsScored: boolean;
  isFinalScorePodium: boolean;
  host: boolean;
  busyAction: boolean;
  onSelectViewRound: (roundNum: number) => void;
  onToggleActual: (country: string) => void;
  onReveal: (country: string) => void;
  onTransferNext: () => void;
}

export const LiveLeaderboard = memo(function LiveLeaderboard({
  roomCode,
  rounds,
  viewRound,
  players,
  rows,
  actualCount,
  targetCount,
  allRowsScored,
  isFinalScorePodium,
  host,
  busyAction,
  onSelectViewRound,
  onToggleActual,
  onReveal,
  onTransferNext,
}: LiveLeaderboardProps) {
  const V = viewRound.n;
  const isViewVote = viewRound.mode === 'vote';
  const viewActualComplete = actualCount === targetCount;

  // Lightweight FLIP animation: only animate rows whose vertical position actually changed
  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const prevTopsRef = useRef<Map<string, number>>(new Map());
  const prevRoundRef = useRef<number>(V);

  const setRowRef = (country: string, el: HTMLTableRowElement | null) => {
    if (el) {
      rowRefs.current.set(country, el);
    } else {
      rowRefs.current.delete(country);
    }
  };

  useLayoutEffect(() => {
    const roundChanged = prevRoundRef.current !== V;
    prevRoundRef.current = V;

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const nextTops = new Map<string, number>();
    const moves: { el: HTMLTableRowElement; dy: number }[] = [];

    for (const row of rows) {
      const el = rowRefs.current.get(row.country);
      if (!el) continue;
      const top = el.getBoundingClientRect().top;
      nextTops.set(row.country, top);

      if (!roundChanged && !reduced) {
        const prevTop = prevTopsRef.current.get(row.country);
        if (prevTop !== undefined) {
          const dy = prevTop - top;
          if (Math.abs(dy) >= 2) {
            moves.push({ el, dy });
          }
        }
      }
    }

    prevTopsRef.current = nextTops;

    if (moves.length === 0) return;

    for (const { el, dy } of moves) {
      el.style.transition = 'none';
      el.style.transform = `translate3d(0, ${dy}px, 0)`;
    }

    const rafId = requestAnimationFrame(() => {
      for (const { el } of moves) {
        el.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = 'translate3d(0, 0, 0)';
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, [V, rows]);

  return (
    <section
      className="rounded-xl border border-gold/25 bg-gradient-to-b from-[#1a131f]/95 to-[#130e17]/95 p-4 sm:p-5"
      aria-label="Bảng xếp hạng trực tiếp"
    >
      {/* Round Selector Tabs */}
      <div className="mb-4 flex flex-wrap gap-2">
        {rounds.map((r) => (
          <button
            key={r.n}
            type="button"
            onClick={() => onSelectViewRound(r.n)}
            className={`min-w-[80px] flex-1 rounded-lg border px-2.5 py-2 text-center whitespace-nowrap ${
              V === r.n
                ? 'border-gold bg-gold font-semibold text-ink'
                : 'border-line bg-ink/40 text-ivory/70 hover:border-gold/45 hover:text-ivory'
            }`}
          >
            <div className="text-xs font-medium sm:text-sm">Vòng {r.n}</div>
            <div
              className={`truncate text-[10px] ${
                V === r.n ? 'text-ink/75' : 'text-ivory/45'
              }`}
            >
              {r.name}
            </div>
          </button>
        ))}
      </div>

      {/* Header */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-line/90 pb-3">
        <div>
          <p className="text-[11px] font-medium tracking-[0.14em] text-gold uppercase">
            Live Leaderboard · Vòng {V}
          </p>
          <h2 className="mt-0.5 font-display text-2xl font-bold leading-tight text-gold-soft sm:text-3xl">
            {isViewVote ? `Kết quả bình chọn · ${viewRound.name}` : `Bảng xếp hạng · ${viewRound.name}`}
          </h2>
          <p className="mt-1 text-xs text-ivory/55 tabular-nums">
            Kết quả chính thức: {actualCount}/{targetCount} thí sinh
            {allRowsScored && (
              <span className="text-gold-soft/90"> · Đã hoàn thiện xếp hạng</span>
            )}
          </p>
        </div>

        <div className="text-right">
          <span
            className={`text-xs font-semibold tabular-nums ${
              viewActualComplete ? 'text-gold' : 'text-ivory/60'
            }`}
          >
            {viewActualComplete
              ? 'Đã chọn đủ kết quả chính thức'
              : `Cần chọn ${targetCount} thí sinh`}
          </span>
        </div>
      </div>

      {/* Data Table */}
      {rows.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-sm text-ivory/60">Chưa có thí sinh trong vòng thi này.</p>
          <p className="mt-1 text-xs text-ivory/40">
            {host
              ? 'Thêm thí sinh ở mục Chấm điểm trực tiếp hoặc chuyển Top từ vòng trước.'
              : 'Đang chờ Host thêm danh sách thí sinh…'}
          </p>
        </div>
      ) : (
        <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-gold/25 text-[11px] font-medium tracking-wider text-ivory/55 uppercase">
                <th className="sticky left-0 z-10 w-14 bg-[#19121e] py-2.5 pl-2 pr-2 text-center">
                  Hạng
                </th>
                <th className="w-12 py-2.5 px-2 text-center">Cờ</th>
                <th className="min-w-[160px] py-2.5 px-2">Quốc gia</th>
                <th className="w-28 py-2.5 px-3 text-right text-gold-soft">
                  {isViewVote ? 'Số phiếu' : 'Điểm TB'}
                </th>
                {players.map((p) => (
                  <th
                    key={p.id}
                    className="w-16 py-2.5 px-1.5 text-center"
                    title={p.name}
                  >
                    <div className="flex flex-col items-center gap-1">
                      <JudgeAvatar name={p.name} seed={p.id} size="sm" />
                      <span className="max-w-[56px] truncate text-[10px] font-normal normal-case tracking-normal text-ivory/60">
                        {p.name}
                      </span>
                    </div>
                  </th>
                ))}
                <th className="w-28 py-2.5 px-2 text-center">Trạng thái</th>
                <th className="w-24 py-2.5 pl-2 pr-2 text-center text-gold-soft">
                  Vào vòng trong
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {rows.map((row, index) => {
                const eng = englishNameOf(row.country);
                const vi = nameOf(row.country);
                const subtitle = eng && eng !== vi ? `${eng} · ${row.country}` : row.country;

                return (
                  <tr
                    key={`${V}-${row.country}`}
                    ref={(el) => setRowRef(row.country, el)}
                    className={`${
                      row.checked
                        ? 'bg-gold/[0.08] hover:bg-gold/[0.12]'
                        : 'hover:bg-ivory/[0.03]'
                    }`}
                  >
                    {/* 1. Rank */}
                    <td
                      className={`sticky left-0 z-10 py-3 pl-2 pr-2 text-center font-display text-2xl font-bold tabular-nums ${
                        row.checked ? 'bg-[#261f1d]' : 'bg-[#17111b]'
                      } ${row.hasRank ? 'text-gold' : 'text-ivory/30'}`}
                    >
                      {row.hasRank ? index + 1 : '–'}
                    </td>

                    {/* 2. Flag */}
                    <td className="py-3 px-2 text-center">
                      <span className="text-2xl leading-none" aria-hidden="true">
                        {flag(row.country)}
                      </span>
                    </td>

                    {/* 3. Country (prominent) + authentic sub-label underneath */}
                    <td className="py-3 px-2">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-[15px] font-semibold tracking-wide text-ivory">
                          {vi}
                        </span>
                        {row.selectedLabel && (
                          <span className="text-xs font-medium text-gold-soft">
                            · {row.selectedLabel}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-ivory/45">{subtitle}</div>
                    </td>

                    {/* 4. Average Score / Votes (Most prominent numeric column) */}
                    <td className="py-3 px-3 text-right tabular-nums">
                      {row.revealed ? (
                        isViewVote ? (
                          <span className="font-lcd text-lg font-bold text-gold">
                            {row.avgOrVotes ?? 0} phiếu
                          </span>
                        ) : row.avgOrVotes != null ? (
                          <CountUpScore
                            key={`${roomCode}:rank:${V}:${row.country}`}
                            value={row.avgOrVotes}
                            animKey={`${roomCode}:rank:${V}:${row.country}`}
                            decimals={2}
                            durationMs={5000}
                            className="font-lcd text-xl font-bold text-gold sm:text-2xl"
                          />
                        ) : (
                          <span className="font-lcd text-lg text-ivory/35">–</span>
                        )
                      ) : (
                        <span className="font-lcd text-lg text-ivory/30">–</span>
                      )}
                    </td>

                    {/* 5. Individual Judges' Scores */}
                    {row.judgeCells.map((cell) => (
                      <td
                        key={cell.playerId}
                        className={`py-3 px-1.5 text-center font-lcd text-sm tabular-nums ${
                          row.revealed && cell.active
                            ? 'font-semibold text-ivory/90'
                            : cell.active
                              ? 'text-gold/65'
                              : 'text-ivory/25'
                        }`}
                      >
                        {cell.text}
                      </td>
                    ))}

                    {/* 6. Lock / Reveal Status */}
                    <td className="py-3 px-2 text-center">
                      {row.revealed ? (
                        <span className="inline-flex items-center justify-center gap-1 whitespace-nowrap text-xs font-medium text-gold-soft">
                          <Lock className="size-3 text-gold" />
                          <span>Đã chốt</span>
                        </span>
                      ) : host && !isViewVote ? (
                        <button
                          type="button"
                          onClick={() => onReveal(row.country)}
                          className="inline-flex items-center justify-center gap-1 whitespace-nowrap text-xs font-medium text-gold-soft underline underline-offset-4 hover:text-gold"
                        >
                          <Eye className="size-3" />
                          <span>Công bố</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center justify-center gap-1 whitespace-nowrap text-xs text-ivory/50">
                          <span>{row.statusLabel}</span>
                        </span>
                      )}
                    </td>

                    {/* 7. Advancement Selection Checkbox (Optimistic UI) */}
                    <td className="py-3 pl-2 pr-2 text-center">
                      {host ? (
                        <button
                          type="button"
                          role={targetCount === 1 ? 'radio' : 'checkbox'}
                          aria-checked={row.checked}
                          disabled={row.atLimit}
                          onClick={() => onToggleActual(row.country)}
                          aria-label={`Đánh dấu ${vi} đạt kết quả chính thức`}
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <span
                            className={`flex size-6 items-center justify-center border ${
                              targetCount === 1 ? 'rounded-full' : 'rounded-md'
                            } ${
                              row.checked
                                ? 'border-gold bg-gold text-ink'
                                : 'border-line bg-ink/90 hover:border-gold/60'
                            }`}
                          >
                            {row.checked && <Check className="size-3.5 stroke-[3]" />}
                          </span>
                        </button>
                      ) : (
                        <span
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center"
                          aria-label={row.checked ? 'Đã được chọn đi tiếp' : 'Chưa được chọn'}
                        >
                          {row.checked ? (
                            <span
                              className={`flex size-6 items-center justify-center border border-gold/80 bg-gold/20 text-gold ${
                                targetCount === 1 ? 'rounded-full' : 'rounded-md'
                              }`}
                            >
                              <Check className="size-3.5 stroke-[2.75]" />
                            </span>
                          ) : (
                            <span className="text-xs text-ivory/25">–</span>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Host Footer Controls */}
      {host && (
        <div className="mt-4 space-y-3 border-t border-line pt-3">
          <p className="text-sm text-ivory/60">
            {viewActualComplete
              ? `Đã xác nhận đủ ${targetCount} thí sinh đạt kết quả chính thức cho Vòng ${V}.`
              : `Cần tích chọn đúng ${targetCount} ${
                  isViewVote ? 'người chiến thắng' : 'thí sinh đi tiếp'
                } theo kết quả chính thức (hiện tại ${actualCount}/${targetCount}).`}
            {isFinalScorePodium && ' Thứ tự tích chọn tương ứng thứ hạng vinh danh.'}
          </p>
          {V < rounds.length && (
            <button
              type="button"
              disabled={!viewActualComplete || busyAction}
              onClick={onTransferNext}
              className={`${btnClass} flex w-full items-center justify-center gap-2 text-sm`}
            >
              <span>
                Chuyển Top thực tế sang vòng sau ({actualCount}/{targetCount})
              </span>
              <ArrowRight className="size-4 shrink-0" />
            </button>
          )}
        </div>
      )}
    </section>
  );
});
