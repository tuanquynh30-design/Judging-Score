import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { ArrowRight, Check, Copy, QrCode, X } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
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
import { ConsensusTable, type ConsensusRow } from './ConsensusTable';
import { CountUpScore } from './CountUpScore';
import { CountrySearch } from './CountrySearch';
import { copyTextSafe, InviteModal } from './InviteModal';
import { JudgeControls } from './JudgeControls';
import { JudgesSidebar, type JudgeSidebarItem } from './JudgesSidebar';
import { LiveLeaderboard, type LeaderboardRowData } from './LiveLeaderboard';
import { WinnerCelebration, type WinnerEntry } from './WinnerCelebration';

interface RoomViewProps {
  me: PlayerSession;
  leave: () => void;
}

function scoreCompositeKey(round: number, country: string, playerId: string): string {
  return `${round}:${country}:${playerId}`;
}

function voteLookupKey(round: number, playerId: string): string {
  return `${round}:${playerId}`;
}

function sortPlayers(list: PlayerRow[]): PlayerRow[] {
  return [...list].sort((a, b) => {
    const ta = a.created_at ?? '';
    const tb = b.created_at ?? '';
    if (ta !== tb) return ta < tb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

function sameScoreRow(a: ScoreRow, b: ScoreRow): boolean {
  const va = a.value == null ? null : +a.value;
  const vb = b.value == null ? null : +b.value;
  return va === vb && Boolean(a.locked) === Boolean(b.locked);
}

function sameJsonValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

function getDbErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  }
  return 'Lỗi kết nối cơ sở dữ liệu.';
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

  // Refs for latest state during optimistic mutations & incremental realtime updates
  const roomRef = useRef<RoomRow | null>(null);
  const playersRef = useRef<PlayerRow[]>([]);
  const scoresRef = useRef<ScoreRow[]>([]);
  const loadSeqRef = useRef(0);
  const pendingRoomCountsRef = useRef<Map<keyof RoomRow, number>>(new Map());
  const pendingScoreCountsRef = useRef<Map<string, number>>(new Map());
  const actualWriteQueueRef = useRef<Promise<void>>(Promise.resolve());
  const actualWriteIdRef = useRef(0);
  const lastConfirmedActualRef = useRef<Record<string, string[]>>({});
  const noticeTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  roomRef.current = room;
  playersRef.current = players;
  scoresRef.current = scores;

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const setTab = useCallback(
    (nextTab: 'live' | 'rank') => {
      setTabState(nextTab);
      saveStoredTab(me.code, nextTab);
    },
    [me.code],
  );

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 3400);
  }, []);

  const openInvite = useCallback(() => setInviteOpen(true), []);
  const closeInvite = useCallback(() => setInviteOpen(false), []);

  const markPendingRoomKeys = useCallback((keys: (keyof RoomRow)[]) => {
    const map = pendingRoomCountsRef.current;
    for (const k of keys) {
      map.set(k, (map.get(k) ?? 0) + 1);
    }
  }, []);

  const unmarkPendingRoomKeys = useCallback((keys: (keyof RoomRow)[]) => {
    const map = pendingRoomCountsRef.current;
    for (const k of keys) {
      const next = (map.get(k) ?? 0) - 1;
      if (next <= 0) map.delete(k);
      else map.set(k, next);
    }
  }, []);

  const markPendingScoreKey = useCallback((key: string) => {
    const map = pendingScoreCountsRef.current;
    map.set(key, (map.get(key) ?? 0) + 1);
  }, []);

  const unmarkPendingScoreKey = useCallback((key: string) => {
    const map = pendingScoreCountsRef.current;
    const next = (map.get(key) ?? 0) - 1;
    if (next <= 0) map.delete(key);
    else map.set(key, next);
  }, []);

  const loadAll = useCallback(async () => {
    if (!sb) return;
    const seq = ++loadSeqRef.current;
    const [r, p, s] = await Promise.all([
      sb.from('rooms').select().eq('code', me.code).maybeSingle(),
      sb.from('players').select().eq('room_code', me.code).order('created_at'),
      sb.from('scores').select().eq('room_code', me.code),
    ]);
    if (seq !== loadSeqRef.current) return;

    if (r.data) {
      const nextRoom = r.data as RoomRow;
      lastConfirmedActualRef.current = nextRoom.actual || {};
      roomRef.current = nextRoom;
      setRoom(nextRoom);
    }
    if (p.data) {
      const sorted = sortPlayers(p.data as PlayerRow[]);
      playersRef.current = sorted;
      setPlayers(sorted);
    }
    if (s.data) {
      const nextScores = s.data as ScoreRow[];
      scoresRef.current = nextScores;
      setScores(nextScores);
    }
  }, [me.code]);

  const reloadScoresOnly = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb.from('scores').select().eq('room_code', me.code);
    if (!data) return;
    const nextScores = data as ScoreRow[];
    scoresRef.current = nextScores;
    setScores(nextScores);
  }, [me.code]);

  const reloadPlayersOnly = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb
      .from('players')
      .select()
      .eq('room_code', me.code)
      .order('created_at');
    if (!data) return;
    const sorted = sortPlayers(data as PlayerRow[]);
    playersRef.current = sorted;
    setPlayers(sorted);
  }, [me.code]);

  // Single deduplicated Supabase Realtime subscription with incremental payload handling
  useEffect(() => {
    let cancelled = false;
    void loadAll();

    const client = sb;
    if (!client) return;

    const handleRoomChange = (payload: RealtimePostgresChangesPayload<RoomRow>) => {
      if (cancelled) return;
      if (payload.eventType === 'DELETE') return;
      const incoming = payload.new as RoomRow | undefined;
      if (!incoming || incoming.code !== me.code) return;

      const current = roomRef.current;
      if (!current) {
        lastConfirmedActualRef.current = incoming.actual || {};
        roomRef.current = incoming;
        setRoom(incoming);
        return;
      }

      const pending = pendingRoomCountsRef.current;
      const next: RoomRow = { ...current };
      let changed = false;

      if (!pending.has('host_id') && incoming.host_id !== current.host_id) {
        next.host_id = incoming.host_id;
        changed = true;
      }
      if (!pending.has('round') && incoming.round !== current.round) {
        next.round = incoming.round;
        changed = true;
      }
      if (!pending.has('current') && incoming.current !== current.current) {
        next.current = incoming.current;
        changed = true;
      }
      if (!pending.has('roster') && !sameJsonValue(incoming.roster, current.roster)) {
        next.roster = incoming.roster;
        changed = true;
      }
      if (!pending.has('revealed') && !sameJsonValue(incoming.revealed, current.revealed)) {
        next.revealed = incoming.revealed;
        changed = true;
      }
      if (!pending.has('actual')) {
        lastConfirmedActualRef.current = incoming.actual || {};
        if (!sameJsonValue(incoming.actual, current.actual)) {
          next.actual = incoming.actual;
          changed = true;
        }
      }
      if (!pending.has('format') && !sameJsonValue(incoming.format, current.format)) {
        next.format = incoming.format;
        changed = true;
      }

      if (changed) {
        roomRef.current = next;
        setRoom(next);
      }
    };

    const handlePlayerChange = (payload: RealtimePostgresChangesPayload<PlayerRow>) => {
      if (cancelled) return;
      if (payload.eventType === 'INSERT') {
        const incoming = payload.new as PlayerRow | undefined;
        if (!incoming?.id) return;
        setPlayers((prev) => {
          const idx = prev.findIndex((p) => p.id === incoming.id);
          if (idx >= 0) {
            if (prev[idx].name === incoming.name && prev[idx].created_at === incoming.created_at) {
              return prev;
            }
            const next = [...prev];
            next[idx] = incoming;
            playersRef.current = next;
            return next;
          }
          const next = sortPlayers([...prev, incoming]);
          playersRef.current = next;
          return next;
        });
        return;
      }

      if (payload.eventType === 'UPDATE') {
        const incoming = payload.new as PlayerRow | undefined;
        if (!incoming?.id) return;
        setPlayers((prev) => {
          const idx = prev.findIndex((p) => p.id === incoming.id);
          if (idx < 0) {
            const next = sortPlayers([...prev, incoming]);
            playersRef.current = next;
            return next;
          }
          if (prev[idx].name === incoming.name && prev[idx].created_at === incoming.created_at) {
            return prev;
          }
          const next = [...prev];
          next[idx] = incoming;
          playersRef.current = next;
          return next;
        });
        return;
      }

      if (payload.eventType === 'DELETE') {
        const oldRow = payload.old as Partial<PlayerRow> | undefined;
        if (!oldRow?.id) {
          void reloadPlayersOnly();
          return;
        }
        setPlayers((prev) => {
          const next = prev.filter((p) => p.id !== oldRow.id);
          if (next.length === prev.length) return prev;
          playersRef.current = next;
          return next;
        });
      }
    };

    const handleScoreChange = (payload: RealtimePostgresChangesPayload<ScoreRow>) => {
      if (cancelled) return;
      if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
        const incoming = payload.new as ScoreRow | undefined;
        if (!incoming || incoming.room_code !== me.code || !incoming.player_id) return;
        const key = scoreCompositeKey(incoming.round, incoming.country, incoming.player_id);
        if (pendingScoreCountsRef.current.has(key)) return;

        setScores((prev) => {
          const idx = prev.findIndex(
            (s) =>
              s.round === incoming.round &&
              s.country === incoming.country &&
              s.player_id === incoming.player_id,
          );
          if (idx >= 0) {
            if (sameScoreRow(prev[idx], incoming)) return prev;
            const next = [...prev];
            next[idx] = incoming;
            scoresRef.current = next;
            return next;
          }
          const next = [...prev, incoming];
          scoresRef.current = next;
          return next;
        });
        return;
      }

      if (payload.eventType === 'DELETE') {
        const oldRow = payload.old as Partial<ScoreRow> | undefined;
        if (
          oldRow?.round == null ||
          typeof oldRow.country !== 'string' ||
          typeof oldRow.player_id !== 'string'
        ) {
          void reloadScoresOnly();
          return;
        }
        const key = scoreCompositeKey(oldRow.round, oldRow.country, oldRow.player_id);
        if (pendingScoreCountsRef.current.has(key)) return;

        setScores((prev) => {
          const next = prev.filter(
            (s) =>
              !(
                s.round === oldRow.round &&
                s.country === oldRow.country &&
                s.player_id === oldRow.player_id
              ),
          );
          if (next.length === prev.length) return prev;
          scoresRef.current = next;
          return next;
        });
      }
    };

    const filterByRoom = `room_code=eq.${me.code}`;
    const channel = client
      .channel(`room-${me.code}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rooms', filter: `code=eq.${me.code}` },
        handleRoomChange,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: filterByRoom },
        handlePlayerChange,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scores', filter: filterByRoom },
        handleScoreChange,
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (!cancelled) void loadAll();
        }
      });

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [loadAll, me.code, reloadPlayersOnly, reloadScoresOnly]);

  // Optimistic room patch helper with rollback on DB error (zero extra SELECT reload)
  const patchRoom = useCallback(
    async (p: Partial<RoomRow>, errorPrefix = 'Không thể cập nhật dữ liệu'): Promise<boolean> => {
      if (!sb || !roomRef.current) return false;
      const keys = Object.keys(p) as (keyof RoomRow)[];
      const previousRoom = roomRef.current;
      const optimisticRoom: RoomRow = { ...previousRoom, ...p };

      markPendingRoomKeys(keys);
      roomRef.current = optimisticRoom;
      setRoom(optimisticRoom);

      try {
        const { error } = await sb.from('rooms').update(p).eq('code', me.code);
        if (error) throw error;
        if ('actual' in p && p.actual) {
          lastConfirmedActualRef.current = p.actual;
        }
        return true;
      } catch (err) {
        // Roll back only the fields touched by this failed patch
        const cur = roomRef.current;
        if (cur) {
          const rolledBack: RoomRow = { ...cur };
          for (const k of keys) {
            (rolledBack as unknown as Record<string, unknown>)[k] = previousRoom[k];
          }
          roomRef.current = rolledBack;
          setRoom(rolledBack);
        }
        showNotice(`${errorPrefix}: ${getDbErrorMessage(err)}`);
        return false;
      } finally {
        unmarkPendingRoomKeys(keys);
      }
    },
    [markPendingRoomKeys, me.code, showNotice, unmarkPendingRoomKeys],
  );

  // Derived indexed data (O(1) lookups instead of repeated linear scans)
  const rounds = useMemo(() => getRoomRounds(room), [room?.format]);

  const { scoreIndex, voteIndex } = useMemo(() => {
    const sMap = new Map<string, ScoreRow>();
    const vMap = new Map<string, ScoreRow>();
    for (let i = 0; i < scores.length; i++) {
      const s = scores[i];
      sMap.set(scoreCompositeKey(s.round, s.country, s.player_id), s);
      // Vote lookup keeps first row matching (round, player_id), matching previous scores.find()
      const vk = voteLookupKey(s.round, s.player_id);
      if (!vMap.has(vk)) vMap.set(vk, s);
    }
    return { scoreIndex: sMap, voteIndex: vMap };
  }, [scores]);

  const revealedSet = useMemo(() => new Set(room?.revealed || []), [room?.revealed]);

  const host = Boolean(room && room.host_id === me.id);
  const R = room ? Math.min(rounds.length, Math.max(1, room.round || 1)) : 1;
  const currentRound = rounds[R - 1] || rounds[0];
  const V = Math.min(rounds.length, Math.max(1, vr ?? R));
  const viewRound = rounds[V - 1] || rounds[0];

  const top = currentRound.top;
  const isVoteRound = currentRound.mode === 'vote';
  const isViewVote = viewRound.mode === 'vote';

  const roster = useMemo(() => room?.roster?.[R] || [], [room?.roster, R]);
  const cur = room && roster.includes(room.current || '') ? room.current : null;

  const getRow = useCallback(
    (playerId: string, roundCfg: RoundConfig, c: string | null): ScoreRow | undefined => {
      if (roundCfg.mode === 'vote') {
        return voteIndex.get(voteLookupKey(roundCfg.n, playerId));
      }
      if (!c) return undefined;
      return scoreIndex.get(scoreCompositeKey(roundCfg.n, c, playerId));
    },
    [scoreIndex, voteIndex],
  );

  const keyOf = (roundCfg: RoundConfig, c: string | null) =>
    roundCfg.mode === 'vote' ? `${roundCfg.n}:*` : `${roundCfg.n}:${c}`;

  const isRev = useCallback(
    (roundCfg: RoundConfig, c: string | null): boolean => {
      if (revealedSet.has(keyOf(roundCfg, c))) return true;
      if (players.length === 0) return false;
      for (let i = 0; i < players.length; i++) {
        if (!getRow(players[i].id, roundCfg, c)?.locked) return false;
      }
      return true;
    },
    [getRow, players, revealedSet],
  );

  const avgOf = useCallback(
    (roundCfg: RoundConfig, c: string): number | null => {
      let sum = 0;
      let count = 0;
      for (let i = 0; i < players.length; i++) {
        const r = getRow(players[i].id, roundCfg, c);
        if (r?.locked && r.value != null) {
          sum += +r.value;
          count++;
        }
      }
      return count > 0 ? sum / count : null;
    },
    [getRow, players],
  );

  const votesOf = useCallback(
    (roundNum: number, c: string): number => {
      let count = 0;
      for (let i = 0; i < players.length; i++) {
        if (voteIndex.get(voteLookupKey(roundNum, players[i].id))?.country === c) {
          count++;
        }
      }
      return count;
    },
    [players, voteIndex],
  );

  // Optimistic score save (instant UI + rollback on DB error)
  const saveScore = useCallback(
    async (c: string, value: number, locked: boolean) => {
      if (!sb) return;
      const roundNum = currentRound.n;
      const voteMode = currentRound.mode === 'vote';
      const pendingKey = scoreCompositeKey(roundNum, c, me.id);
      const prevScores = scoresRef.current;

      const optimisticRow: ScoreRow = {
        room_code: me.code,
        round: roundNum,
        country: c,
        player_id: me.id,
        value,
        locked,
      };

      const nextScores = voteMode
        ? [
            ...prevScores.filter((s) => !(s.round === roundNum && s.player_id === me.id)),
            optimisticRow,
          ]
        : (() => {
            const idx = prevScores.findIndex(
              (s) => s.round === roundNum && s.country === c && s.player_id === me.id,
            );
            if (idx >= 0) {
              const copy = [...prevScores];
              copy[idx] = optimisticRow;
              return copy;
            }
            return [...prevScores, optimisticRow];
          })();

      markPendingScoreKey(pendingKey);
      scoresRef.current = nextScores;
      setScores(nextScores);

      try {
        if (voteMode) {
          const { error: delErr } = await sb
            .from('scores')
            .delete()
            .match({ room_code: me.code, round: roundNum, player_id: me.id });
          if (delErr) throw delErr;
        }
        const { error: upErr } = await sb.from('scores').upsert(
          optimisticRow,
          { onConflict: 'room_code,round,country,player_id' },
        );
        if (upErr) throw upErr;
      } catch (err) {
        scoresRef.current = prevScores;
        setScores(prevScores);
        showNotice(`Không thể lưu điểm: ${getDbErrorMessage(err)}`);
        throw err;
      } finally {
        unmarkPendingScoreKey(pendingKey);
      }
    },
    [
      currentRound.mode,
      currentRound.n,
      markPendingScoreKey,
      me.code,
      me.id,
      showNotice,
      unmarkPendingScoreKey,
    ],
  );

  const reveal = useCallback(
    (roundCfg: RoundConfig, c: string | null) => {
      const currentRoom = roomRef.current;
      if (!currentRoom) return;
      const nextKey = keyOf(roundCfg, c);
      if ((currentRoom.revealed || []).includes(nextKey)) return;
      void patchRoom(
        { revealed: [...(currentRoom.revealed || []), nextKey] },
        'Không thể công bố điểm',
      );
    },
    [patchRoom],
  );

  const revealInViewRound = useCallback(
    (c: string) => reveal(viewRound, c),
    [reveal, viewRound],
  );

  const addContestant = useCallback(
    (c: string) => {
      const currentRoom = roomRef.current;
      if (!currentRoom) return;
      const currentList = currentRoom.roster?.[R] || [];
      if (currentList.length >= top) {
        showNotice(`Vòng ${R} đã đủ ${top} thí sinh.`);
        return;
      }
      if (currentList.includes(c)) return;
      void patchRoom(
        {
          current: c,
          roster: { ...(currentRoom.roster || {}), [R]: [...currentList, c] },
        },
        'Không thể thêm thí sinh',
      );
    },
    [R, patchRoom, showNotice, top],
  );

  const removeContestant = useCallback(
    async (c: string) => {
      const currentRoom = roomRef.current;
      if (!host || !sb || !currentRoom || busyAction) return;
      setBusyAction(true);
      try {
        const currentList = currentRoom.roster?.[R] || [];
        const nextRoster = currentList.filter((x) => x !== c);
        const nextActual = (currentRoom.actual?.[R] || []).filter((x) => x !== c);
        const nextRevealed = (currentRoom.revealed || []).filter((x) => x !== `${R}:${c}`);
        const nextCurrent = currentRoom.current === c ? (nextRoster[0] ?? null) : currentRoom.current;

        const prevScores = scoresRef.current;
        const filteredScores = prevScores.filter((s) => !(s.round === R && s.country === c));
        scoresRef.current = filteredScores;
        setScores(filteredScores);

        const { error: delErr } = await sb
          .from('scores')
          .delete()
          .match({ room_code: me.code, round: R, country: c });
        if (delErr) {
          scoresRef.current = prevScores;
          setScores(prevScores);
          showNotice(`Không thể xóa điểm thí sinh: ${getDbErrorMessage(delErr)}`);
          return;
        }

        const ok = await patchRoom(
          {
            current: nextCurrent,
            roster: { ...(currentRoom.roster || {}), [R]: nextRoster },
            actual: { ...(currentRoom.actual || {}), [R]: nextActual },
            revealed: nextRevealed,
          },
          'Không thể xóa thí sinh',
        );
        if (ok) {
          showNotice(`Đã xóa thí sinh ${nameOf(c)} khỏi Vòng ${R}.`);
        }
      } finally {
        setBusyAction(false);
      }
    },
    [R, busyAction, host, me.code, patchRoom, showNotice],
  );

  const transferActualToRound = useCallback(
    async (sourceRoundNum: number, switchToNextTab: boolean) => {
      const currentRoom = roomRef.current;
      if (!host || busyAction || !currentRoom || sourceRoundNum >= rounds.length) return;
      const sourceRound = rounds[sourceRoundNum - 1];
      const targetRound = rounds[sourceRoundNum];
      if (!sourceRound || !targetRound) return;

      const sourceActual = currentRoom.actual?.[sourceRoundNum] || [];
      const requiredSource = sourceRound.mode === 'vote' ? 1 : sourceRound.advance;
      if (sourceActual.length !== requiredSource) {
        showNotice(
          `Vòng ${sourceRoundNum} cần chọn đủ ${requiredSource} thí sinh đi tiếp trước khi chuyển vòng.`,
        );
        return;
      }

      const existingTarget = currentRoom.roster?.[targetRound.n] || [];
      const nextList = [...new Set([...existingTarget, ...sourceActual])].slice(0, targetRound.top);

      setBusyAction(true);
      try {
        const ok = await patchRoom(
          {
            roster: { ...(currentRoom.roster || {}), [targetRound.n]: nextList },
            round: targetRound.n,
            current: nextList[0] ?? null,
          },
          'Không thể chuyển vòng thi',
        );
        if (ok) {
          if (switchToNextTab) {
            setTab('live');
            setVr(null);
          }
          showNotice(
            `Đã chuyển ${nextList.length} thí sinh đạt kết quả chính thức sang Vòng ${targetRound.n}: ${targetRound.name}.`,
          );
        }
      } finally {
        setBusyAction(false);
      }
    },
    [busyAction, host, patchRoom, rounds, setTab, showNotice],
  );

  const handleTransferFromView = useCallback(() => {
    void transferActualToRound(V, true);
  }, [V, transferActualToRound]);

  // Optimistic checkbox toggle with queued DB writes & rollback on error
  const toggleActual = useCallback(
    (c: string) => {
      const currentRoom = roomRef.current;
      if (!host || !sb || !currentRoom) return;

      const currentTargetCount = isViewVote ? 1 : viewRound.advance;
      const currentActualMap = currentRoom.actual || {};
      const actList = currentActualMap[V] || [];

      let nextList: string[];
      if (currentTargetCount === 1) {
        nextList = actList.includes(c) ? [] : [c];
      } else if (actList.includes(c)) {
        nextList = actList.filter((x) => x !== c);
      } else {
        if (actList.length >= currentTargetCount) {
          showNotice(`Vòng ${V} chỉ được chọn tối đa ${currentTargetCount} thí sinh đi tiếp.`);
          return;
        }
        nextList = [...actList, c];
      }

      const nextActualMap: Record<string, string[]> = {
        ...currentActualMap,
        [V]: nextList,
      };

      // 1. Instant optimistic UI update
      markPendingRoomKeys(['actual']);
      const optimisticRoom: RoomRow = { ...currentRoom, actual: nextActualMap };
      roomRef.current = optimisticRoom;
      setRoom(optimisticRoom);

      // 2. Serialize Supabase writes so rapid ticks never overwrite one another
      const writeId = ++actualWriteIdRef.current;
      actualWriteQueueRef.current = actualWriteQueueRef.current
        .then(async () => {
          const { error } = await sb!
            .from('rooms')
            .update({ actual: nextActualMap })
            .eq('code', me.code);
          if (error) throw error;
          lastConfirmedActualRef.current = nextActualMap;
          if (actualWriteIdRef.current === writeId && roomRef.current) {
            if (!sameJsonValue(roomRef.current.actual, nextActualMap)) {
              const synced: RoomRow = { ...roomRef.current, actual: nextActualMap };
              roomRef.current = synced;
              setRoom(synced);
            }
          }
        })
        .catch((err) => {
          if (actualWriteIdRef.current === writeId && roomRef.current) {
            const rolledBack: RoomRow = {
              ...roomRef.current,
              actual: lastConfirmedActualRef.current,
            };
            roomRef.current = rolledBack;
            setRoom(rolledBack);
          }
          showNotice(`Không thể lưu lựa chọn thí sinh: ${getDbErrorMessage(err)}`);
        })
        .finally(() => {
          unmarkPendingRoomKeys(['actual']);
        });
    },
    [
      V,
      host,
      isViewVote,
      markPendingRoomKeys,
      me.code,
      showNotice,
      unmarkPendingRoomKeys,
      viewRound.advance,
    ],
  );

  const handleCopyInviteLink = useCallback(async () => {
    const ok = await copyTextSafe(getInviteUrl(me.code));
    if (ok) {
      setCopiedBanner('link');
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedBanner((cur) => (cur === 'link' ? null : cur));
      }, 2000);
    }
  }, [me.code]);

  const handleCopyCode = useCallback(async () => {
    const ok = await copyTextSafe(me.code);
    if (ok) {
      setCopiedBanner('code');
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedBanner((cur) => (cur === 'code' ? null : cur));
      }, 2000);
    }
  }, [me.code]);

  // Live sidebar items (memoized)
  const liveSidebarItems = useMemo<JudgeSidebarItem[]>(() => {
    if (!room) return [];
    const curRevealed = isRev(currentRound, cur);
    return players.map((p) => {
      const r = getRow(p.id, currentRound, cur);
      let statusText = 'Chưa xác nhận';
      let active = false;
      let revealed = false;

      if (r?.locked) {
        active = true;
        if (!curRevealed) {
          statusText = isVoteRound ? 'Đã bình chọn' : 'Đã khóa điểm';
        } else {
          revealed = true;
          statusText = isVoteRound
            ? `${flag(r.country)} ${nameOf(r.country)}`
            : (+(r.value ?? 0)).toFixed(1);
        }
      }

      return {
        player: p,
        isHost: p.id === room.host_id,
        isMe: p.id === me.id,
        statusText,
        active,
        revealed,
      };
    });
  }, [cur, currentRound, getRow, isRev, isVoteRound, me.id, players, room]);

  const judgingReady = isVoteRound ? roster.length > 0 : Boolean(cur);
  const completedJudges = useMemo(() => {
    if (!judgingReady) return 0;
    const key = isVoteRound ? '*' : cur;
    let count = 0;
    for (let i = 0; i < players.length; i++) {
      if (getRow(players[i].id, currentRound, key)?.locked) count++;
    }
    return count;
  }, [cur, currentRound, getRow, isVoteRound, judgingReady, players]);

  const liveAvg = useMemo(() => {
    if (!cur || isVoteRound || !isRev(currentRound, cur)) return null;
    return avgOf(currentRound, cur);
  }, [avgOf, cur, currentRound, isRev, isVoteRound]);

  // Winner celebration computation (memoized, exact same business logic)
  const finalRound = rounds[rounds.length - 1];
  const finalWinners = useMemo<WinnerEntry[]>(() => {
    if (!room) return [];
    const finalRoster = room.roster?.[finalRound.n] || [];
    const finalActual = room.actual?.[finalRound.n] || [];
    const finalRequired = finalRound.mode === 'vote' ? 1 : finalRound.advance;
    if (finalActual.length !== finalRequired) return [];

    const out: WinnerEntry[] = [];
    if (finalRound.mode === 'vote') {
      const winner = finalActual[0];
      if (winner) {
        const rev = isRev(finalRound, '*');
        out.push({
          rank: 1,
          code: winner,
          scoreLabel: rev ? `${votesOf(finalRound.n, winner)} phiếu` : undefined,
        });
        const others = finalRoster.filter((c) => c !== winner);
        if (finalRound.top === 2 && others.length === 1) {
          out.push({
            rank: 2,
            code: others[0],
            scoreLabel: rev ? `${votesOf(finalRound.n, others[0])} phiếu` : undefined,
          });
        }
      }
    } else if (finalActual.length >= 1 && finalActual.length <= 3) {
      finalActual.forEach((code, idx) => {
        const rev = isRev(finalRound, code);
        const val = rev ? avgOf(finalRound, code) : null;
        out.push({
          rank: (idx + 1) as 1 | 2 | 3,
          code,
          scoreLabel: val != null ? `${(Math.round(val * 10) / 10).toFixed(1)} điểm` : undefined,
        });
      });
    }
    return out;
  }, [avgOf, finalRound, isRev, room, votesOf]);

  const celebrationKey = `${me.code}:${finalRound.n}:${finalWinners
    .map((w) => `${w.rank}-${w.code}`)
    .join(',')}`;
  const showCelebration =
    finalWinners.length > 0 &&
    ((tab === 'live' && R === finalRound.n) || (tab === 'rank' && V === finalRound.n));

  // Leaderboard data (memoized, exact same sorting & advancement rules)
  const viewRoster = useMemo(() => room?.roster?.[V] || [], [room?.roster, V]);
  const viewActual = useMemo(() => room?.actual?.[V] || [], [room?.actual, V]);
  const viewTargetCount = isViewVote ? 1 : viewRound.advance;
  const isFinalScorePodium =
    V === finalRound.n && !isViewVote && viewTargetCount >= 2 && viewTargetCount <= 3;

  const leaderboardRows = useMemo<LeaderboardRowData[]>(() => {
    const actSet = new Set(viewActual);
    const rosterPos = new Map(viewRoster.map((c, idx) => [c, idx]));

    const computed = viewRoster
      .map((c) => {
        const rev = isRev(viewRound, c);
        const avgOrVotes = isViewVote ? votesOf(V, c) : avgOf(viewRound, c);
        return { c, rev, avgOrVotes };
      })
      .sort(
        (x, y) =>
          Number(y.rev) - Number(x.rev) ||
          Number(y.avgOrVotes != null) - Number(x.avgOrVotes != null) ||
          (y.avgOrVotes ?? -1) - (x.avgOrVotes ?? -1) ||
          (rosterPos.get(x.c) ?? 0) - (rosterPos.get(y.c) ?? 0),
      );

    return computed.map((item) => {
      const checked = actSet.has(item.c);
      const atLimit = !checked && viewTargetCount > 1 && viewActual.length >= viewTargetCount;
      const hasRank = item.rev && (isViewVote || item.avgOrVotes != null);

      let selectedLabel: string | null = null;
      if (checked) {
        if (isViewVote) selectedLabel = V === finalRound.n ? 'Hoa hậu' : 'Người chiến thắng';
        else if (V === finalRound.n && viewTargetCount === 1) selectedLabel = 'Hoa hậu';
        else if (isFinalScorePodium) {
          const pos = viewActual.indexOf(item.c);
          if (pos === 0) selectedLabel = 'Hoa hậu';
          else if (pos === 1) selectedLabel = 'Á hậu 1';
          else if (pos === 2) selectedLabel = 'Á hậu 2';
          else selectedLabel = 'Chính thức: lọt Top';
        } else {
          selectedLabel = 'Chính thức: lọt Top';
        }
      }

      let lockedCount = 0;
      const judgeCells = players.map((p) => {
        const r = getRow(p.id, viewRound, item.c);
        const isLocked = Boolean(r?.locked);
        if (isLocked) lockedCount++;

        if (isViewVote) {
          if (!item.rev) {
            return {
              playerId: p.id,
              text: isLocked ? '•' : '–',
              active: isLocked,
            };
          }
          const votedThis = isLocked && r?.country === item.c;
          return {
            playerId: p.id,
            text: votedThis ? '✓' : '–',
            active: votedThis,
          };
        }

        if (!isLocked) {
          return { playerId: p.id, text: '–', active: false };
        }
        if (!item.rev) {
          return { playerId: p.id, text: 'Khóa', active: true };
        }
        return {
          playerId: p.id,
          text: r?.value != null ? (+r.value).toFixed(1) : '–',
          active: r?.value != null,
        };
      });

      const statusKind: 'locked' | 'pending' | 'waiting' = item.rev
        ? 'locked'
        : lockedCount > 0
          ? 'pending'
          : 'waiting';
      const statusLabel = item.rev
        ? 'Đã chốt'
        : lockedCount > 0
          ? `Chờ chốt (${lockedCount}/${players.length})`
          : 'Chờ chấm';

      return {
        country: item.c,
        revealed: item.rev,
        avgOrVotes: item.avgOrVotes,
        lockedCount,
        judgeTotal: players.length,
        checked,
        atLimit,
        hasRank,
        selectedLabel,
        statusLabel,
        statusKind,
        judgeCells,
      };
    });
  }, [
    V,
    avgOf,
    finalRound.n,
    getRow,
    isFinalScorePodium,
    isRev,
    isViewVote,
    players,
    viewActual,
    viewRoster,
    viewRound,
    viewTargetCount,
    votesOf,
  ]);

  const allRowsScored = useMemo(
    () =>
      leaderboardRows.length > 0 &&
      leaderboardRows.every((x) => x.revealed && (isViewVote || x.avgOrVotes != null)),
    [isViewVote, leaderboardRows],
  );

  // Leaderboard sidebar items: real locked progress in viewed round
  const rankSidebarItems = useMemo<JudgeSidebarItem[]>(() => {
    if (!room) return [];
    return players.map((p) => {
      if (isViewVote) {
        const voted = Boolean(getRow(p.id, viewRound, null)?.locked);
        return {
          player: p,
          isHost: p.id === room.host_id,
          isMe: p.id === me.id,
          statusText: voted ? 'Đã bình chọn' : 'Chưa chọn',
          active: voted,
          revealed: false,
        };
      }
      let done = 0;
      for (let i = 0; i < viewRoster.length; i++) {
        if (getRow(p.id, viewRound, viewRoster[i])?.locked) done++;
      }
      const total = viewRoster.length;
      return {
        player: p,
        isHost: p.id === room.host_id,
        isMe: p.id === me.id,
        statusText: total > 0 ? `${done}/${total} đã chốt` : 'Chờ thí sinh',
        active: total > 0 && done > 0,
        revealed: total > 0 && done === total,
      };
    });
  }, [getRow, isViewVote, me.id, players, room, viewRoster, viewRound]);

  // Consensus / Prediction Accuracy table data (exact existing formula)
  const matches = useMemo<ConsensusRow[]>(() => {
    if (!room) return [];
    return players
      .map((p) => {
        const m = rounds.map((roundCfg) => {
          const act = room.actual?.[roundCfg.n] || [];
          const targetCount = roundCfg.mode === 'vote' ? 1 : roundCfg.advance;
          if (act.length !== targetCount) return null;

          if (roundCfg.mode === 'vote') {
            const row = getRow(p.id, roundCfg, null);
            return isRev(roundCfg, '*') && row?.locked ? (act.includes(row.country) ? 100 : 0) : null;
          }

          const mine = (room.roster?.[roundCfg.n] || [])
            .filter((c) => isRev(roundCfg, c))
            .map((c) => [c, getRow(p.id, roundCfg, c)?.value] as const)
            .filter((x): x is readonly [string, number | string] => x[1] != null)
            .sort((a, b) => +b[1] - +a[1])
            .slice(0, targetCount)
            .map((x) => x[0]);

          if (mine.length === 0) return null;
          return Math.round((mine.filter((c) => act.includes(c)).length / act.length) * 100);
        });
        const ok = m.filter((x): x is number => x != null);
        return {
          p,
          m,
          t: ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : null,
        };
      })
      .sort((a, b) => (b.t ?? -1) - (a.t ?? -1));
  }, [getRow, isRev, players, room, rounds]);

  const handleSelectViewRound = useCallback((roundNum: number) => {
    setVr(roundNum);
  }, []);

  if (!room) {
    return <p className="p-10 text-center text-gold-soft">Đang kết nối phòng chấm điểm…</p>;
  }

  const prevRound = R > 1 ? rounds[R - 2] : null;
  const prevActual = prevRound ? room.actual?.[prevRound.n] || [] : [];
  const prevActualComplete = prevRound
    ? prevActual.length === (prevRound.mode === 'vote' ? 1 : prevRound.advance)
    : false;
  const currentRowForMe = cur ? getRow(me.id, currentRound, cur) : undefined;
  const currentRevealed = isRev(currentRound, cur);

  return (
    <div className="min-h-dvh pb-10">
      <header className="sticky top-0 z-30 border-b border-line bg-ink/92 backdrop-blur">
        <div
          className={`mx-auto flex items-center justify-between gap-2 px-4 py-2 sm:gap-3 ${
            tab === 'rank' ? 'max-w-7xl' : 'max-w-6xl'
          }`}
        >
          <h1 className="hidden whitespace-nowrap font-display text-2xl font-bold text-gold-soft sm:block">
            Pageant Judge Live
          </h1>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              title="Chép mã phòng chấm điểm"
              onClick={() => void handleCopyCode()}
              className="rounded-lg border border-gold/50 px-2.5 py-1 font-display text-xl tracking-[0.2em] tabular-nums text-gold hover:bg-gold/10 sm:px-3 sm:text-2xl sm:tracking-[0.25em]"
            >
              {copiedBanner === 'code' ? 'ĐÃ CHÉP' : me.code}
            </button>
            <button
              type="button"
              onClick={() => void handleCopyInviteLink()}
              className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-gold/40 bg-plum/90 px-2.5 py-1.5 text-xs font-medium text-gold-soft hover:bg-gold/15 sm:px-3"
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
              onClick={openInvite}
              aria-label="Hiển thị mã QR mời giám khảo"
              className="inline-flex min-h-[36px] min-w-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-plum/80 px-2.5 py-1.5 text-xs font-medium text-ivory/85 hover:border-gold/50 hover:text-gold-soft"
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
            className="shrink-0 whitespace-nowrap text-sm text-ivory/55 hover:text-ivory"
          >
            Thoát
          </button>
        </div>

        <div className={`mx-auto flex px-4 ${tab === 'rank' ? 'max-w-7xl' : 'max-w-6xl'}`}>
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
              className={`flex-1 border-b-2 py-2 text-sm font-medium whitespace-nowrap ${
                tab === k
                  ? 'border-gold text-gold-soft'
                  : 'border-transparent text-ivory/50 hover:text-ivory/80'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      </header>

      <main
        className={`mx-auto space-y-4 px-4 pt-3.5 ${tab === 'rank' ? 'max-w-7xl' : 'max-w-6xl'}`}
      >
        {notice && (
          <div className="rounded-lg border border-gold/40 bg-gold/10 px-4 py-2.5 text-center text-sm text-gold-soft">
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
                  onClick={() => void patchRoom({ round: r.n }, 'Không thể chuyển vòng')}
                  className={`min-w-[80px] flex-1 rounded-lg border px-2 py-2 text-center ${
                    R === r.n
                      ? 'border-gold bg-gold font-medium text-ink'
                      : 'border-line text-ivory/70 hover:border-gold/40 disabled:opacity-60'
                  }`}
                >
                  <div className="text-xs font-medium sm:text-sm">Vòng {r.n}</div>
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
                className="h-full w-full origin-left bg-gold transition-transform duration-200 ease-out"
                style={{ transform: `scaleX(${R / rounds.length})` }}
              />
            </div>
            <div className="text-center">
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

        {tab === 'live' ? (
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
                    <CountrySearch onPick={addContestant} skip={roster} />
                  ) : (
                    <p className="text-sm text-ivory/65">Đã đủ {top} thí sinh cho vòng thi này.</p>
                  )}

                  {prevRound && prevActualComplete && roster.length < top && (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void transferActualToRound(prevRound.n, false)}
                      className={
                        ghostClass + ' flex w-full items-center justify-center gap-2 !py-2.5 text-sm'
                      }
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
                            className={`inline-flex items-center overflow-hidden rounded-lg border text-sm ${
                              active
                                ? 'border-gold bg-gold/20 text-gold-soft'
                                : 'border-line bg-ink/50 text-ivory/80'
                            }`}
                          >
                            {!isVoteRound ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void patchRoom({ current: c }, 'Không thể chọn thí sinh')
                                }
                                title={nameOf(c)}
                                className="px-3 py-2 text-left hover:bg-gold/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold"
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
                              onClick={() => void removeContestant(c)}
                              aria-label={`Xóa thí sinh ${nameOf(c)}`}
                              title={`Xóa thí sinh ${nameOf(c)}`}
                              className={`flex min-h-[36px] min-w-[34px] items-center justify-center border-l px-2 hover:bg-red-500/20 hover:text-red-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-red-400 ${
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
                  <div className="space-y-3">
                    <JudgeControls
                      countryCode={cur}
                      roundNumber={R}
                      roundName={currentRound.name}
                      contestantIndex={roster.indexOf(cur) + 1}
                      roundCapacity={top}
                      row={currentRowForMe}
                      revealed={currentRevealed}
                      modalOpen={inviteOpen}
                      onSave={saveScore}
                    />

                    {currentRevealed && (
                      <div className="rounded-xl border border-gold/40 bg-ink/75 px-4 py-3.5 text-center">
                        <p className="text-xs text-ivory/65">
                          Điểm trung bình nhóm · Official Average
                        </p>
                        <p className="mt-0.5 font-display text-4xl font-bold tabular-nums text-gold sm:text-5xl">
                          {liveAvg != null ? (
                            <CountUpScore
                              key={`${me.code}:live:${R}:${cur}`}
                              value={liveAvg}
                              animKey={`${me.code}:live:${R}:${cur}`}
                              decimals={2}
                              durationMs={5000}
                              className="inline-block"
                            />
                          ) : (
                            '–'
                          )}
                        </p>
                      </div>
                    )}

                    {host && !currentRevealed && (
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
                  {roster.map((c) => {
                    const mine = getRow(me.id, currentRound, null)?.country === c;
                    const rev = isRev(currentRound, '*');
                    return (
                      <button
                        key={c}
                        type="button"
                        disabled={rev}
                        onClick={() => void saveScore(c, 10, true)}
                        className={`w-full rounded-xl border p-5 text-left ${
                          mine ? 'border-gold bg-gold/15' : 'border-line hover:border-gold/40'
                        }`}
                      >
                        <span className="font-display text-3xl font-bold">
                          {flag(c)} {nameOf(c)}
                        </span>
                        <span className="ml-2 text-sm tabular-nums text-gold">
                          {mine && '· Giám khảo đã chọn'}
                          {rev && ` · ${votesOf(R, c)} phiếu`}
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

            <div className="lg:col-span-4 lg:self-start">
              <JudgesSidebar
                items={liveSidebarItems}
                subtitle="Hội đồng chấm điểm"
                onOpenInvite={openInvite}
                progress={{
                  completed: completedJudges,
                  total: players.length,
                  ready: judgingReady,
                }}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-4 xl:grid xl:grid-cols-12 xl:gap-5 xl:space-y-0">
              <div className="xl:col-span-9">
                <LiveLeaderboard
                  roomCode={me.code}
                  rounds={rounds}
                  viewRound={viewRound}
                  players={players}
                  rows={leaderboardRows}
                  actualCount={viewActual.length}
                  targetCount={viewTargetCount}
                  allRowsScored={allRowsScored}
                  isFinalScorePodium={isFinalScorePodium}
                  host={host}
                  busyAction={busyAction}
                  onSelectViewRound={handleSelectViewRound}
                  onToggleActual={toggleActual}
                  onReveal={revealInViewRound}
                  onTransferNext={handleTransferFromView}
                />
              </div>

              <div className="xl:col-span-3 xl:self-start">
                <JudgesSidebar
                  items={rankSidebarItems}
                  subtitle={`Tiến độ Vòng ${V} · ${viewRound.name}`}
                  onOpenInvite={openInvite}
                />
              </div>
            </div>

            <ConsensusTable rounds={rounds} matches={matches} />
          </div>
        )}
      </main>

      <InviteModal code={me.code} open={inviteOpen} onClose={closeInvite} />
    </div>
  );
}
