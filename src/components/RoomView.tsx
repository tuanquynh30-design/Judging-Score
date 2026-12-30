import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, QrCode, X } from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  btnClass,
  cardClass,
  flag,
  getInviteUrl,
  getRoomRounds,
  getStoredTab,
  ghostClass,
  nameOf,
  saveStoredTab,
  type PlayerRow,
  type PlayerSession,
  type RoomRow,
  type RoundConfig,
  type ScoreRow,
} from '../lib/pageant';
import { sb } from '../lib/supabase';
import { CountUpScore } from './CountUpScore';
import { CountrySearch } from './CountrySearch';
import { copyTextSafe, InviteModal } from './InviteModal';
import { JudgeControls } from './JudgeControls';
import { JudgingProgress } from './JudgingProgress';
import { WinnerCelebration, type WinnerEntry } from './WinnerCelebration';

interface RoomViewProps {
  me: PlayerSession;
  leave: () => void;
}

export function RoomView({ me, leave }: RoomViewProps) {
  const [room, setRoom] = useState<RoomRow | null>(null);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [scores, setScores] = useState<ScoreRow[]>([]);
  const [tab, setTabState] = useState<'live' | 'rank'>(() => getStoredTab(me.code));
  const [vr, setVr] = useState<number | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [copiedBanner, setCopiedBanner] = useState<'link' | 'code' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const setTab = (nextTab: 'live' | 'rank') => {
    setTabState(nextTab);
    saveStoredTab(me.code, nextTab);
  };

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 3400);
  }, []);

  const load = useCallback(async () => {
    if (!sb) return;
    const [r, p, s] = await Promise.all([
      sb.from('rooms').select().eq('code', me.code).maybeSingle(),
      sb.from('players').select().eq('room_code', me.code).order('created_at'),
      sb.from('scores').select().eq('room_code', me.code),
    ]);
    if (r.data) setRoom(r.data as RoomRow);
    setPlayers((p.data as PlayerRow[]) || []);
    setScores((s.data as ScoreRow[]) || []);
  }, [me.code]);

  useEffect(() => {
    load();
    const client = sb;
    if (!client) return;
    const f = `room_code=eq.${me.code}`;
    const ch = client
      .channel('room-' + me.code)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rooms', filter: `code=eq.${me.code}` },
        load,
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: f }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scores', filter: f }, load)
      .subscribe();
    return () => {
      client.removeChannel(ch);
    };
  }, [load, me.code]);

  if (!room) {
    return <p className="p-10 text-center text-gold-soft">Đang kết nối phòng chấm điểm…</p>;
  }

  const rounds = getRoomRounds(room);
  const host = room.host_id === me.id;
  const R = Math.min(rounds.length, Math.max(1, room.round || 1));
  const currentRound = rounds[R - 1] || rounds[0];
  const V = Math.min(rounds.length, Math.max(1, vr ?? R));
  const viewRound = rounds[V - 1] || rounds[0];

  const top = currentRound.top;
  const isVoteRound = currentRound.mode === 'vote';
  const isViewVote = viewRound.mode === 'vote';

  const roster = room.roster?.[R] || [];
  const cur = roster.includes(room.current || '') ? room.current : null;

  const patch = async (p: Partial<RoomRow>) => {
    if (!sb) return;
    await sb.from('rooms').update(p).eq('code', me.code);
    await load();
  };

  const rowOf = (p: { id: string }, roundCfg: RoundConfig, c: string | null) =>
    scores.find(
      (s) =>
        s.player_id === p.id &&
        s.round === roundCfg.n &&
        (roundCfg.mode === 'vote' || s.country === c),
    );

  const keyOf = (roundCfg: RoundConfig, c: string | null) =>
    roundCfg.mode === 'vote' ? `${roundCfg.n}:*` : `${roundCfg.n}:${c}`;

  const isRev = (roundCfg: RoundConfig, c: string | null) =>
    (room.revealed || []).includes(keyOf(roundCfg, c)) ||
    (players.length > 0 && players.every((p) => rowOf(p, roundCfg, c)?.locked));

  const avg = (roundCfg: RoundConfig, c: string) => {
    const v = players
      .map((p) => rowOf(p, roundCfg, c))
      .filter((x): x is ScoreRow => Boolean(x?.locked && x.value != null))
      .map((x) => +x.value!);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };

  const votes = (roundNum: number, c: string) =>
    players.filter(
      (p) => scores.find((s) => s.player_id === p.id && s.round === roundNum)?.country === c,
    ).length;

  const reveal = (roundCfg: RoundConfig, c: string | null) =>
    patch({ revealed: [...new Set([...(room.revealed || []), keyOf(roundCfg, c)])] });

  const save = async (c: string, value: number, locked: boolean) => {
    if (!sb) return;
    if (isVoteRound) {
      await sb.from('scores').delete().match({ room_code: me.code, round: R, player_id: me.id });
    }
    await sb.from('scores').upsert(
      { room_code: me.code, round: R, country: c, player_id: me.id, value, locked },
      { onConflict: 'room_code,round,country,player_id' },
    );
    await load();
  };

  const add = (c: string) => {
    if (roster.length >= top) {
      showNotice(`Vòng ${R} đã đủ ${top} thí sinh.`);
      return;
    }
    patch({
      current: c,
      roster: { ...(room.roster || {}), [R]: [...new Set([...roster, c])] },
    });
  };

  const removeContestant = async (c: string) => {
    if (!host || !sb || busyAction) return;
    setBusyAction(true);
    try {
      const nextRoster = roster.filter((x) => x !== c);
      const nextActual = (room.actual?.[R] || []).filter((x) => x !== c);
      const nextRevealed = (room.revealed || []).filter((x) => x !== `${R}:${c}`);
      const nextCurrent = room.current === c ? (nextRoster[0] ?? null) : room.current;

      await sb.from('scores').delete().match({ room_code: me.code, round: R, country: c });
      await patch({
        current: nextCurrent,
        roster: { ...(room.roster || {}), [R]: nextRoster },
        actual: { ...(room.actual || {}), [R]: nextActual },
        revealed: nextRevealed,
      });
      showNotice(`Đã xóa thí sinh ${nameOf(c)} khỏi Vòng ${R}.`);
    } finally {
      setBusyAction(false);
    }
  };

  const transferActualToRound = async (sourceRoundNum: number, switchToNextTab: boolean) => {
    if (!host || busyAction || sourceRoundNum >= rounds.length) return;
    const sourceRound = rounds[sourceRoundNum - 1];
    const targetRound = rounds[sourceRoundNum];
    if (!sourceRound || !targetRound) return;

    const sourceActual = room.actual?.[sourceRoundNum] || [];
    const requiredSource = sourceRound.mode === 'vote' ? 1 : sourceRound.advance;
    if (sourceActual.length !== requiredSource) {
      showNotice(
        `Vòng ${sourceRoundNum} cần chọn đủ ${requiredSource} thí sinh đi tiếp trước khi chuyển vòng.`,
      );
      return;
    }

    const existingTarget = room.roster?.[targetRound.n] || [];
    const nextList = [...new Set([...existingTarget, ...sourceActual])].slice(0, targetRound.top);

    setBusyAction(true);
    try {
      await patch({
        roster: { ...(room.roster || {}), [targetRound.n]: nextList },
        round: targetRound.n,
        current: nextList[0] ?? null,
      });
      if (switchToNextTab) {
        setTab('live');
        setVr(null);
      }
      showNotice(
        `Đã chuyển ${nextList.length} thí sinh đạt kết quả chính thức sang Vòng ${targetRound.n}: ${targetRound.name}.`,
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyInviteLink = async () => {
    const ok = await copyTextSafe(getInviteUrl(me.code));
    if (ok) {
      setCopiedBanner('link');
      window.setTimeout(() => setCopiedBanner((cur) => (cur === 'link' ? null : cur)), 2000);
    }
  };

  const handleCopyCode = async () => {
    const ok = await copyTextSafe(me.code);
    if (ok) {
      setCopiedBanner('code');
      window.setTimeout(() => setCopiedBanner((cur) => (cur === 'code' ? null : cur)), 2000);
    }
  };

  const status = (
    p: PlayerRow,
    c: string | null,
  ): { text: string; active: boolean; revealed: boolean } => {
    const r = rowOf(p, currentRound, c);
    if (!r?.locked) return { text: 'Chưa xác nhận', active: false, revealed: false };
    if (!isRev(currentRound, c)) {
      return {
        text: isVoteRound ? 'Đã bình chọn' : 'Đã khóa điểm',
        active: true,
        revealed: false,
      };
    }
    return {
      text: isVoteRound ? `${flag(r.country)} ${nameOf(r.country)}` : (+(r.value ?? 0)).toFixed(1),
      active: true,
      revealed: true,
    };
  };

  const matchOf = (p: PlayerRow, roundCfg: RoundConfig): number | null => {
    const act = room.actual?.[roundCfg.n] || [];
    const targetCount = roundCfg.mode === 'vote' ? 1 : roundCfg.advance;
    if (act.length !== targetCount) return null;

    if (roundCfg.mode === 'vote') {
      const row = rowOf(p, roundCfg, null);
      return isRev(roundCfg, '*') && row?.locked ? (act.includes(row.country) ? 100 : 0) : null;
    }

    const mine = (room.roster?.[roundCfg.n] || [])
      .filter((c) => isRev(roundCfg, c))
      .map((c) => [c, rowOf(p, roundCfg, c)?.value] as const)
      .filter((x): x is readonly [string, number | string] => x[1] != null)
      .sort((a, b) => +b[1] - +a[1])
      .slice(0, targetCount)
      .map((x) => x[0]);

    if (mine.length === 0) return null;
    return Math.round((mine.filter((c) => act.includes(c)).length / act.length) * 100);
  };

  const prevRound = R > 1 ? rounds[R - 2] : null;
  const prevActual = prevRound ? room.actual?.[prevRound.n] || [] : [];
  const prevActualComplete = prevRound
    ? prevActual.length === (prevRound.mode === 'vote' ? 1 : prevRound.advance)
    : false;

  const judgingReady = isVoteRound ? roster.length > 0 : Boolean(cur);
  const completedJudges = judgingReady
    ? players.filter((p) => rowOf(p, currentRound, isVoteRound ? '*' : cur)?.locked).length
    : 0;
  const liveAvg = cur && !isVoteRound && isRev(currentRound, cur) ? avg(currentRound, cur) : null;

  const live = (
    <div className="space-y-4 lg:grid lg:grid-cols-12 lg:gap-5 lg:space-y-0">
      <div className="space-y-4 lg:col-span-8">
        {host && (
          <section className={cardClass + ' space-y-3'}>
            <div className="flex items-center justify-between gap-2 text-xs text-ivory/55">
              <span>Quản lý thí sinh · Contestant</span>
              <span className="tabular-nums">
                {roster.length}/{top}
              </span>
            </div>

            {roster.length < top ? (
              <CountrySearch onPick={add} skip={roster} />
            ) : (
              <p className="text-sm text-ivory/65">Đã đủ {top} thí sinh cho vòng thi này.</p>
            )}

            {prevRound && prevActualComplete && roster.length < top && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => transferActualToRound(prevRound.n, false)}
                className={ghostClass + ' flex w-full items-center justify-center gap-2 !py-2.5 text-sm'}
              >
                <ArrowRight className="size-4 shrink-0" />
                <span>
                  Lấy Top thực tế từ Vòng {prevRound.n} ({prevActual.length} thí sinh)
                </span>
              </button>
            )}

            {roster.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {roster.map((c) => {
                  const active = !isVoteRound && c === cur;
                  return (
                    <div
                      key={c}
                      className={`inline-flex items-center overflow-hidden rounded-lg border text-sm transition ${
                        active
                          ? 'border-gold bg-gold/20 text-gold-soft'
                          : 'border-line bg-ink/50 text-ivory/80'
                      }`}
                    >
                      {!isVoteRound ? (
                        <button
                          type="button"
                          onClick={() => patch({ current: c })}
                          title={nameOf(c)}
                          className="px-3 py-2 text-left transition hover:bg-gold/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold"
                        >
                          {flag(c)} {nameOf(c)}
                        </button>
                      ) : (
                        <span className="px-3 py-2" title={nameOf(c)}>
                          {flag(c)} {nameOf(c)}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => removeContestant(c)}
                        aria-label={`Xóa thí sinh ${nameOf(c)}`}
                        title={`Xóa thí sinh ${nameOf(c)}`}
                        className={`flex min-h-[36px] min-w-[34px] items-center justify-center border-l px-2 transition hover:bg-red-500/20 hover:text-red-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-red-400 ${
                          active ? 'border-gold/40 text-gold-soft/80' : 'border-line text-ivory/50'
                        }`}
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {!isVoteRound ? (
          cur ? (
            <div key={`${R}-${cur}`} className="space-y-3 animate-stage-enter">
              <JudgeControls
                countryCode={cur}
                roundNumber={R}
                roundName={currentRound.name}
                contestantIndex={roster.indexOf(cur) + 1}
                roundCapacity={top}
                row={rowOf(me, currentRound, cur)}
                revealed={isRev(currentRound, cur)}
                modalOpen={inviteOpen}
                onSave={(v, l) => save(cur, v, l)}
              />

              {isRev(currentRound, cur) && (
                <div className="rounded-xl border border-gold/40 bg-ink/70 px-4 py-3 text-center">
                  <p className="text-xs text-ivory/65">Điểm trung bình nhóm · Official Average</p>
                  <p className="mt-0.5 font-display text-4xl font-bold tabular-nums text-gold">
                    {liveAvg != null ? (
                      <CountUpScore
                        key={`${me.code}:live:${R}:${cur}`}
                        value={liveAvg}
                        animKey={`${me.code}:live:${R}:${cur}`}
                        className="inline-block"
                      />
                    ) : (
                      '–'
                    )}
                  </p>
                </div>
              )}

              {host && !isRev(currentRound, cur) && (
                <button
                  type="button"
                  className={btnClass + ' w-full'}
                  onClick={() => reveal(currentRound, cur)}
                >
                  Công bố điểm
                </button>
              )}
            </div>
          ) : (
            <section className={cardClass}>
              <p className="py-12 text-center text-sm text-ivory/60">
                {host
                  ? 'Tìm kiếm và chọn thí sinh đang trình diễn để bắt đầu chấm điểm.'
                  : 'Đang chờ Host chọn thí sinh tiếp theo…'}
              </p>
            </section>
          )
        ) : (
          <section className={cardClass + ' space-y-3'}>
            <div className="text-center">
              <h2 className="font-display text-3xl font-bold text-gold-soft">
                Chọn trực tiếp người thắng · {currentRound.name}
              </h2>
              <p className="mt-1 text-xs text-ivory/60">
                Mỗi giám khảo chọn 1 thí sinh xuất sắc nhất trong số {top} thí sinh.
              </p>
            </div>
            {roster.length === 0 && (
              <p className="py-6 text-center text-sm text-ivory/60">
                {host
                  ? `Thêm ${top} thí sinh vào vòng ${currentRound.name}.`
                  : `Đang chờ Host thêm thí sinh cho vòng ${currentRound.name}…`}
              </p>
            )}
            {roster.map((c, idx) => {
              const mine = rowOf(me, currentRound, null)?.country === c;
              const rev = isRev(currentRound, '*');
              return (
                <button
                  key={c}
                  type="button"
                  disabled={rev}
                  onClick={() => save(c, 10, true)}
                  style={rev ? { animationDelay: `${idx * 90}ms` } : undefined}
                  className={`w-full rounded-xl border p-5 text-left transition ${
                    mine ? 'border-gold bg-gold/15' : 'border-line hover:border-gold/40'
                  } ${rev ? 'animate-reveal-in' : ''}`}
                >
                  <span className="font-display text-3xl font-bold">
                    {flag(c)} {nameOf(c)}
                  </span>
                  <span className="ml-2 text-sm tabular-nums text-gold">
                    {mine && '· Giám khảo đã chọn'}
                    {rev && ` · ${votes(R, c)} phiếu`}
                  </span>
                </button>
              );
            })}
            {host && roster.length > 0 && !isRev(currentRound, '*') && (
              <button
                type="button"
                className={btnClass + ' w-full'}
                onClick={() => reveal(currentRound, '*')}
              >
                Công bố điểm
              </button>
            )}
          </section>
        )}
      </div>

      <section className={cardClass + ' lg:col-span-4 lg:self-start'}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-2xl font-bold text-gold-soft tabular-nums">
              Giám khảo ({players.length})
            </h3>
            <p className="text-xs text-ivory/50">Judging Panel</p>
          </div>
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-gold/40 px-3 py-1.5 text-xs font-medium text-gold-soft transition hover:bg-gold/10"
          >
            <QrCode className="size-3.5" />
            <span>Mã QR mời</span>
          </button>
        </div>

        <JudgingProgress completed={completedJudges} total={players.length} ready={judgingReady} />

        <ul className="divide-y divide-line">
          {players.map((p, idx) => {
            const st = status(p, cur);
            return (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="truncate text-ivory/90">
                  {p.name}
                  {p.id === room.host_id && ' · Host'}
                </span>
                <span
                  key={st.revealed ? `${p.id}-${cur}-${st.text}` : p.id}
                  style={st.revealed ? { animationDelay: `${idx * 80}ms` } : undefined}
                  className={`shrink-0 tabular-nums ${
                    st.revealed
                      ? 'font-lcd text-base font-bold text-gold animate-reveal-in'
                      : st.active
                        ? 'text-xs font-medium text-gold-soft'
                        : 'text-xs text-ivory/40'
                  }`}
                >
                  {st.text}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );

  const finalRound = rounds[rounds.length - 1];
  const finalRoster = room.roster?.[finalRound.n] || [];
  const finalActual = room.actual?.[finalRound.n] || [];
  const finalRequired = finalRound.mode === 'vote' ? 1 : finalRound.advance;
  const finalConfirmed = finalActual.length === finalRequired;
  const finalWinners: WinnerEntry[] = [];
  if (finalConfirmed) {
    if (finalRound.mode === 'vote') {
      const winner = finalActual[0];
      if (winner) {
        const rev = isRev(finalRound, '*');
        finalWinners.push({
          rank: 1,
          code: winner,
          scoreLabel: rev ? `${votes(finalRound.n, winner)} phiếu` : undefined,
        });
        const others = finalRoster.filter((c) => c !== winner);
        if (finalRound.top === 2 && others.length === 1) {
          finalWinners.push({
            rank: 2,
            code: others[0],
            scoreLabel: rev ? `${votes(finalRound.n, others[0])} phiếu` : undefined,
          });
        }
      }
    } else if (finalActual.length >= 1 && finalActual.length <= 3) {
      finalActual.forEach((code, idx) => {
        const rev = isRev(finalRound, code);
        const val = rev ? avg(finalRound, code) : null;
        finalWinners.push({
          rank: (idx + 1) as 1 | 2 | 3,
          code,
          scoreLabel: val != null ? `${(Math.round(val * 10) / 10).toFixed(1)} điểm` : undefined,
        });
      });
    }
  }
  const celebrationKey = `${me.code}:${finalRound.n}:${finalWinners
    .map((w) => `${w.rank}-${w.code}`)
    .join(',')}`;
  const showCelebration =
    finalWinners.length > 0 &&
    ((tab === 'live' && R === finalRound.n) || (tab === 'rank' && V === finalRound.n));

  const ros = room.roster?.[V] || [];
  const act = room.actual?.[V] || [];
  const viewTargetCount = isViewVote ? 1 : viewRound.advance;
  const viewActualComplete = act.length === viewTargetCount;
  const isFinalScorePodium =
    V === finalRound.n && !isViewVote && viewTargetCount >= 2 && viewTargetCount <= 3;

  const selectedLabelFor = (code: string) => {
    if (isViewVote) return V === finalRound.n ? 'Hoa hậu' : 'Người chiến thắng';
    if (V === finalRound.n && viewTargetCount === 1) return 'Hoa hậu';
    if (isFinalScorePodium) {
      const pos = act.indexOf(code);
      if (pos === 0) return 'Hoa hậu';
      if (pos === 1) return 'Á hậu 1';
      if (pos === 2) return 'Á hậu 2';
    }
    return 'Chính thức: lọt Top';
  };

  const rows = ros
    .map((c) => ({
      c,
      rev: isRev(viewRound, c),
      a: isViewVote ? votes(V, c) : avg(viewRound, c),
    }))
    .sort(
      (x, y) =>
        Number(y.rev) - Number(x.rev) ||
        Number(y.a != null) - Number(x.a != null) ||
        (y.a ?? -1) - (x.a ?? -1) ||
        ros.indexOf(x.c) - ros.indexOf(y.c),
    );
  const allRowsScored =
    rows.length > 0 && rows.every((x) => x.rev && (isViewVote || x.a != null));

  const toggleActual = (c: string) => {
    if (viewTargetCount === 1) {
      const next = act.includes(c) ? [] : [c];
      void patch({ actual: { ...(room.actual || {}), [V]: next } });
      return;
    }

    if (act.includes(c)) {
      void patch({
        actual: { ...(room.actual || {}), [V]: act.filter((x) => x !== c) },
      });
      return;
    }

    if (act.length >= viewTargetCount) {
      showNotice(`Vòng ${V} chỉ được chọn tối đa ${viewTargetCount} thí sinh đi tiếp.`);
      return;
    }

    void patch({
      actual: { ...(room.actual || {}), [V]: [...act, c] },
    });
  };

  const matches = players
    .map((p) => {
      const m = rounds.map((r) => matchOf(p, r));
      const ok = m.filter((x): x is number => x != null);
      return {
        p,
        m,
        t: ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : null,
      };
    })
    .sort((a, b) => (b.t ?? -1) - (a.t ?? -1));

  const rank = (
    <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-5 lg:space-y-0">
      <section className={cardClass + ' lg:self-start'}>
        <div className="mb-3 flex flex-wrap gap-2">
          {rounds.map((r) => (
            <button
              key={r.n}
              type="button"
              onClick={() => setVr(r.n)}
              className={`min-w-[80px] flex-1 rounded-lg border px-2 py-2 text-center transition ${
                V === r.n
                  ? 'border-gold bg-gold font-medium text-ink'
                  : 'border-line text-ivory/70 hover:border-gold/40'
              }`}
            >
              <div className="text-xs sm:text-sm font-medium">Vòng {r.n}</div>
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

        <div className="mb-2 flex items-start justify-between gap-2">
          <div>
            <h3 className="font-display text-2xl font-bold text-gold-soft">
              {isViewVote ? `Kết quả bình chọn · ${viewRound.name}` : `Bảng xếp hạng · ${viewRound.name}`}
            </h3>
            <p className="text-xs text-ivory/50">
              Official Results · Kết quả chính thức ({act.length}/{viewTargetCount})
              {allRowsScored && (
                <span className="text-gold-soft/85"> · Đã hoàn thiện xếp hạng</span>
              )}
            </p>
          </div>
          <span
            className={`shrink-0 text-xs font-medium tabular-nums ${
              viewActualComplete ? 'text-gold' : 'text-ivory/45'
            }`}
          >
            {viewActualComplete ? 'Đã hoàn tất' : `Chọn ${viewTargetCount} thí sinh`}
          </span>
        </div>

        {rows.length === 0 && (
          <p className="py-6 text-center text-sm text-ivory/50">Chưa có thí sinh trong vòng thi này.</p>
        )}

        <LayoutGroup id={`rank-${me.code}-${V}`}>
          <ol key={V} className="relative">
            <AnimatePresence>
              {rows.map((x, i) => {
                const checked = act.includes(x.c);
                const atLimit = !checked && viewTargetCount > 1 && act.length >= viewTargetCount;
                const hasRank = x.rev && (isViewVote || x.a != null);
                const enterDelay = Math.min(i * 0.04, 0.32);
                return (
                  <motion.li
                    key={`${V}-${x.c}`}
                    layout="position"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{
                      opacity: { duration: 0.22, delay: enterDelay },
                      y: { duration: 0.24, delay: enterDelay, ease: [0.16, 1, 0.3, 1] },
                      layout: { duration: 0.34, ease: [0.22, 1, 0.36, 1] },
                    }}
                    className={`-mx-2 flex items-center gap-3 rounded-lg border-b border-line/80 px-2 py-3 transition-colors duration-200 last:border-b-0 ${
                      checked ? 'bg-gold/[0.09]' : 'bg-transparent'
                    }`}
                  >
                    <span className="w-6 text-center font-display text-2xl tabular-nums text-gold">
                      {hasRank ? i + 1 : '–'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-ivory">
                          {flag(x.c)} {nameOf(x.c)}
                        </span>
                        <AnimatePresence initial={false}>
                          {checked && (
                            <motion.span
                              key="sel-label"
                              initial={{ opacity: 0, scale: 0.92 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.92 }}
                              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                              className="text-xs font-medium text-gold-soft"
                            >
                              · {selectedLabelFor(x.c)}
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </span>
                    </span>
                    {x.rev ? (
                      <b className="font-lcd text-xl font-bold tabular-nums text-gold">
                        {isViewVote ? (
                          `${x.a} phiếu`
                        ) : x.a != null ? (
                          <CountUpScore
                            key={`${me.code}:rank:${V}:${x.c}`}
                            value={x.a}
                            animKey={`${me.code}:rank:${V}:${x.c}`}
                            className="inline-block"
                          />
                        ) : (
                          '–'
                        )}
                      </b>
                    ) : host && !isViewVote ? (
                      <button
                        type="button"
                        className="text-sm text-gold-soft underline transition hover:text-gold"
                        onClick={() => reveal(viewRound, x.c)}
                      >
                        Công bố
                      </button>
                    ) : (
                      <span className="text-xs text-ivory/40">Chưa công bố</span>
                    )}
                    {host && (
                      <button
                        type="button"
                        role={viewTargetCount === 1 ? 'radio' : 'checkbox'}
                        aria-checked={checked}
                        disabled={atLimit}
                        onClick={() => toggleActual(x.c)}
                        aria-label={`Đánh dấu ${nameOf(x.c)} đạt kết quả chính thức`}
                        className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <span
                          className={`flex size-6 items-center justify-center border transition-all duration-200 ${
                            viewTargetCount === 1 ? 'rounded-full' : 'rounded-md'
                          } ${
                            checked
                              ? 'border-gold bg-gold text-ink shadow-[0_0_12px_rgba(217,180,91,0.35)]'
                              : 'border-line bg-ink hover:border-gold/55'
                          }`}
                        >
                          <AnimatePresence initial={false}>
                            {checked && (
                              <motion.span
                                key="check-icon"
                                initial={{ scale: 0.35, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.35, opacity: 0 }}
                                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                                className="flex items-center justify-center"
                              >
                                <Check className="size-3.5 stroke-[3]" />
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </span>
                      </button>
                    )}
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ol>
        </LayoutGroup>

        {host && (
          <div className="mt-4 space-y-3 border-t border-line pt-3">
            <p className="text-sm text-ivory/60">
              {viewActualComplete
                ? `Đã xác nhận đủ ${viewTargetCount} thí sinh đạt kết quả chính thức cho Vòng ${V}.`
                : `Cần tích chọn đúng ${viewTargetCount} ${
                    isViewVote ? 'người chiến thắng' : 'thí sinh đi tiếp'
                  } theo kết quả chính thức (hiện tại ${act.length}/${viewTargetCount}).`}
              {isFinalScorePodium && ' Thứ tự tích chọn tương ứng thứ hạng vinh danh.'}
            </p>
            {V < rounds.length && (
              <button
                type="button"
                disabled={!viewActualComplete || busyAction}
                onClick={() => transferActualToRound(V, true)}
                className={btnClass + ' flex w-full items-center justify-center gap-2 text-sm'}
              >
                <span>
                  Chuyển Top thực tế sang vòng sau ({act.length}/{viewTargetCount})
                </span>
                <ArrowRight className="size-4 shrink-0" />
              </button>
            )}
          </div>
        )}
      </section>

      <section className={cardClass + ' lg:self-start'}>
        <div className="mb-2">
          <h3 className="font-display text-2xl font-bold text-gold-soft">Độ chính xác dự đoán</h3>
          <p className="text-xs text-ivory/50">
            Prediction Accuracy · Tự động tính khi Host chọn đủ kết quả chính thức của vòng
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-center text-sm tabular-nums">
            <thead className="text-ivory/50">
              <tr>
                <th className="py-2 text-left font-normal">Giám khảo</th>
                {rounds.map((r) => (
                  <th key={r.n} className="px-1.5 py-2 font-normal" title={r.name}>
                    <div>V{r.n}</div>
                    <div className="mx-auto max-w-[68px] truncate text-[10px] text-ivory/40">
                      {r.name}
                    </div>
                  </th>
                ))}
                <th className="px-1.5 py-2 font-normal text-gold-soft">TB</th>
              </tr>
            </thead>
            <tbody>
              {matches.map(({ p, m, t }) => (
                <tr key={p.id} className="border-t border-line">
                  <td className="py-2.5 text-left">{p.name}</td>
                  {m.map((x, i) => (
                    <td key={i} className="px-1.5 text-ivory/80">
                      {x == null ? '–' : `${x}%`}
                    </td>
                  ))}
                  <td className="px-1.5 font-lcd text-lg font-bold text-gold">
                    {t == null ? '–' : `${t}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );

  return (
    <div className="min-h-dvh pb-10">
      <header className="sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2 sm:gap-3">
          <h1 className="hidden whitespace-nowrap font-display text-2xl font-bold text-gold-soft sm:block">
            Pageant Judge Live
          </h1>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              title="Chép mã phòng chấm điểm"
              onClick={handleCopyCode}
              className="rounded-lg border border-gold/50 px-2.5 py-1 font-display text-xl tracking-[0.2em] tabular-nums text-gold transition hover:bg-gold/10 sm:px-3 sm:text-2xl sm:tracking-[0.25em]"
            >
              {copiedBanner === 'code' ? 'ĐÃ CHÉP' : me.code}
            </button>
            <button
              type="button"
              onClick={handleCopyInviteLink}
              className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-gold/40 bg-plum/90 px-2.5 py-1.5 text-xs font-medium text-gold-soft transition hover:bg-gold/15 sm:px-3"
            >
              {copiedBanner === 'link' ? (
                <Check className="size-3.5 shrink-0 text-gold" />
              ) : (
                <Copy className="size-3.5 shrink-0 text-gold" />
              )}
              <span>{copiedBanner === 'link' ? 'Đã chép link!' : 'Copy Link mời'}</span>
            </button>
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              aria-label="Hiển thị mã QR mời giám khảo"
              className="inline-flex min-h-[36px] min-w-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-plum/80 px-2.5 py-1.5 text-xs font-medium text-ivory/85 transition hover:border-gold/50 hover:text-gold-soft"
            >
              <QrCode className="size-3.5 shrink-0 text-gold" />
              <span className="hidden sm:inline">Mã QR</span>
            </button>
          </div>

          <span className="min-w-0 flex-1 truncate text-right text-sm text-ivory/75">
            {me.name}
            {host && ' (Host)'}
          </span>
          <button
            type="button"
            onClick={leave}
            className="shrink-0 whitespace-nowrap text-sm text-ivory/55 transition hover:text-ivory"
          >
            Thoát
          </button>
        </div>

        <div className="mx-auto flex max-w-6xl px-4">
          {(
            [
              ['live', 'Chấm điểm trực tiếp'],
              ['rank', 'Kết quả & Xếp hạng'],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setTab(k);
                setVr(null);
              }}
              className={`flex-1 border-b-2 py-2 text-sm font-medium transition ${
                tab === k ? 'border-gold text-gold-soft' : 'border-transparent text-ivory/50 hover:text-ivory/80'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-4 pt-3.5">
        {notice && (
          <div className="rounded-lg border border-gold/40 bg-gold/10 px-4 py-2.5 text-center text-sm text-gold-soft animate-stage-enter">
            {notice}
          </div>
        )}

        {tab === 'live' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-2">
              {rounds.map((r) => (
                <button
                  key={r.n}
                  type="button"
                  disabled={!host}
                  onClick={() => patch({ round: r.n })}
                  className={`min-w-[80px] flex-1 rounded-lg border px-2 py-2 text-center transition ${
                    R === r.n
                      ? 'border-gold bg-gold font-medium text-ink'
                      : 'border-line text-ivory/70 hover:border-gold/40 disabled:opacity-60'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-medium">Vòng {r.n}</div>
                  <div
                    className={`truncate text-[10px] ${
                      R === r.n ? 'text-ink/75' : 'text-ivory/45'
                    }`}
                  >
                    {r.name}
                  </div>
                </button>
              ))}
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-line/70">
              <div
                className="h-full w-full origin-left bg-gold transition-transform duration-300 ease-out"
                style={{ transform: `scaleX(${R / rounds.length})` }}
              />
            </div>
            <div key={R} className="text-center animate-stage-enter">
              <p className="font-display text-2xl font-bold text-ivory">
                Top {top}: {currentRound.name}
              </p>
              <p className="text-xs text-ivory/55">
                {isVoteRound
                  ? `Chọn trực tiếp 1 người thắng từ ${top} thí sinh`
                  : `Chấm điểm 1.0–10.0 · Chọn ${currentRound.advance} thí sinh đi tiếp`}
              </p>
            </div>
          </div>
        )}

        <AnimatePresence>
          {showCelebration && (
            <WinnerCelebration
              key={celebrationKey}
              winners={finalWinners}
              roundNumber={finalRound.n}
              roundName={finalRound.name}
              celebrationKey={celebrationKey}
            />
          )}
        </AnimatePresence>

        {tab === 'live' ? live : rank}
      </main>

      <InviteModal code={me.code} open={inviteOpen} onClose={() => setInviteOpen(false)} />
    </div>
  );
}
