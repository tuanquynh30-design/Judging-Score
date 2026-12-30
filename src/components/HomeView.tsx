import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import {
  ALPHA,
  btnClass,
  cardClass,
  DEFAULT_FORMAT,
  formatRoomCode,
  inpClass,
  normalizeFormat,
  type PlayerSession,
  type RoundConfig,
  type ScoringMode,
} from '../lib/pageant';
import { hasSupabaseConfig, sb } from '../lib/supabase';

interface HomeViewProps {
  initialCode?: string;
  onEnter: (session: PlayerSession) => void;
}

interface DraftRound {
  uid: string;
  name: string;
  top: string;
  advance: string;
  mode: ScoringMode;
  topLinked: boolean;
}

let uidSeq = 1;
const nextUid = () => `r_${uidSeq++}`;

function toDraftRounds(rounds: readonly RoundConfig[]): DraftRound[] {
  return rounds.map((r, idx) => ({
    uid: nextUid(),
    name: r.name,
    top: String(r.top),
    advance: String(r.mode === 'vote' ? 1 : r.advance),
    mode: r.mode,
    topLinked: idx > 0 && r.top === rounds[idx - 1].advance,
  }));
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (error && typeof error === 'object') {
    const err = error as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
    const message = typeof err.message === 'string' ? err.message.trim() : '';
    const code = typeof err.code === 'string' ? err.code.trim() : '';
    const hint = typeof err.hint === 'string' ? err.hint.trim() : '';
    if (message) {
      const prefix = code ? `[${code}] ` : '';
      const suffix = hint ? ` (${hint})` : '';
      return `${prefix}${message}${suffix}`;
    }
  }
  return 'Không thể kết nối phòng chấm điểm. Vui lòng thử lại.';
}

function formatFlowLabel(rounds: readonly Pick<DraftRound, 'top'>[]): string {
  const nums = rounds.map((r) => {
    const n = Number.parseInt(r.top, 10);
    return Number.isFinite(n) && n > 0 ? String(n) : '?';
  });
  return nums.length > 0 ? `Top ${nums.join(' → ')}` : '';
}

export function HomeView({ initialCode = '', onEnter }: HomeViewProps) {
  const invitedCode = formatRoomCode(initialCode);
  const [mode, setMode] = useState<'create' | 'join'>(() =>
    invitedCode.length === 6 ? 'join' : 'create',
  );
  const [formatMode, setFormatMode] = useState<'default' | 'custom'>('default');
  const [name, setName] = useState('');
  const [code, setCode] = useState(() => invitedCode);
  const [customRounds, setCustomRounds] = useState<DraftRound[]>(() =>
    toDraftRounds(DEFAULT_FORMAT),
  );
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const updateRound = (index: number, patch: Partial<DraftRound>) => {
    setCustomRounds((prev) => {
      const next = prev.map((r) => ({ ...r }));
      const target = { ...next[index], ...patch };

      if (patch.top !== undefined) {
        target.top = patch.top.replace(/[^\d]/g, '').slice(0, 3);
        target.topLinked = false;
      }

      if (patch.mode === 'vote') {
        target.advance = '1';
        if (next[index + 1]?.topLinked) {
          next[index + 1].top = '1';
          next[index + 1].advance = '1';
        }
      }

      if (patch.advance !== undefined) {
        const cleaned = patch.advance.replace(/[^\d]/g, '').slice(0, 3);
        target.advance = cleaned;
        const parsed = Number.parseInt(cleaned, 10);
        if (Number.isFinite(parsed) && parsed >= 1 && next[index + 1]?.topLinked) {
          next[index + 1].top = String(parsed);
        }
      }

      next[index] = target;
      return next;
    });
    setErr('');
  };

  const clampRoundOnBlur = (index: number) => {
    setCustomRounds((prev) => {
      const next = prev.map((r) => ({ ...r }));
      const target = next[index];
      if (!target) return prev;

      const parsedTop = Number.parseInt(target.top, 10);
      const safeTop = Number.isFinite(parsedTop) ? Math.max(1, Math.min(150, parsedTop)) : 1;
      target.top = String(safeTop);

      if (target.mode === 'vote') {
        target.advance = '1';
      } else {
        const parsedAdv = Number.parseInt(target.advance, 10);
        const safeAdv = Number.isFinite(parsedAdv)
          ? Math.max(1, Math.min(safeTop, parsedAdv))
          : 1;
        target.advance = String(safeAdv);
        if (next[index + 1]?.topLinked) {
          next[index + 1].top = String(safeAdv);
          const nextAdv = Number.parseInt(next[index + 1].advance, 10);
          if (next[index + 1].mode !== 'vote' && Number.isFinite(nextAdv) && nextAdv > safeAdv) {
            next[index + 1].advance = String(safeAdv);
          }
        }
      }

      return next;
    });
  };

  const addRound = () => {
    setCustomRounds((prev) => {
      const last = prev[prev.length - 1];
      const lastAdv = last ? Number.parseInt(last.advance, 10) : 10;
      const nextTop =
        Number.isFinite(lastAdv) && lastAdv >= 1 ? Math.min(150, lastAdv) : 10;
      const nextAdvance = Math.max(1, Math.min(nextTop, Math.floor(nextTop / 2) || 1));
      return [
        ...prev,
        {
          uid: nextUid(),
          name: `Vòng ${prev.length + 1}`,
          top: String(nextTop),
          advance: String(nextAdvance),
          mode: 'score',
          topLinked: true,
        },
      ];
    });
    setErr('');
  };

  const removeRound = (index: number) => {
    setCustomRounds((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((_, i) => i !== index).map((r) => ({ ...r }));
      if (next[index]) next[index].topLinked = false;
      if (next[0]) next[0].topLinked = false;
      return next;
    });
    setErr('');
  };

  const moveRound = (index: number, direction: -1 | 1) => {
    setCustomRounds((prev) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = prev.map((r) => ({ ...r }));
      const temp = next[index];
      next[index] = next[targetIndex];
      next[targetIndex] = temp;
      next[index].topLinked = false;
      next[targetIndex].topLinked = false;
      const after = next[Math.max(index, targetIndex) + 1];
      if (after) after.topLinked = false;
      if (next[0]) next[0].topLinked = false;
      return next;
    });
    setErr('');
  };

  const parseAndValidateCustom = (): RoundConfig[] | null => {
    if (customRounds.length === 0) {
      setErr('Cuộc thi phải có ít nhất 1 vòng thi.');
      return null;
    }
    const parsed: RoundConfig[] = [];
    for (let i = 0; i < customRounds.length; i++) {
      const r = customRounds[i];
      if (!r.name.trim()) {
        setErr(`Vui lòng nhập tên cho Vòng ${i + 1}.`);
        return null;
      }
      const top = Number.parseInt(r.top, 10);
      const advance = r.mode === 'vote' ? 1 : Number.parseInt(r.advance, 10);
      if (!Number.isFinite(top) || top < 1 || top > 150) {
        setErr(`Vòng ${i + 1}: số lượng thí sinh dự thi phải từ 1 đến 150.`);
        return null;
      }
      if (!Number.isFinite(advance) || advance < 1 || advance > top) {
        setErr(`Vòng ${i + 1}: số lượng đi tiếp phải từ 1 đến ${top}.`);
        return null;
      }
      parsed.push({
        n: i + 1,
        name: r.name.trim(),
        top,
        advance,
        mode: r.mode,
      });
    }
    return normalizeFormat(parsed);
  };

  const go = async (host: boolean) => {
    if (!sb) {
      setErr('Chưa cấu hình VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY.');
      return;
    }
    const n = name.trim();
    if (!n) {
      setErr('Vui lòng nhập tên giám khảo trước.');
      return;
    }

    let normalizedFormat: RoundConfig[] = normalizeFormat(DEFAULT_FORMAT);
    if (host && formatMode === 'custom') {
      const validated = parseAndValidateCustom();
      if (!validated) return;
      normalizedFormat = validated;
    }

    setBusy(true);
    setErr('');
    try {
      const id = crypto.randomUUID();
      let c = formatRoomCode(code);
      if (host) {
        c = Array.from({ length: 6 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');
        const { error } = await sb
          .from('rooms')
          .insert({ code: c, host_id: id, format: normalizedFormat });

        if (error) {
          throw new Error(`Không thể tạo phòng chấm điểm: ${getErrorMessage(error)}`);
        }
      } else {
        if (c.length < 6) throw new Error('Mã phòng phải gồm 6 ký tự.');
        const { data, error: roomErr } = await sb
          .from('rooms')
          .select('code')
          .eq('code', c)
          .maybeSingle();
        if (roomErr) {
          throw new Error(`Không thể kiểm tra phòng chấm điểm: ${getErrorMessage(roomErr)}`);
        }
        if (!data) {
          throw new Error(`Không tìm thấy phòng chấm điểm ${c}. Vui lòng kiểm tra lại mã 6 ký tự.`);
        }
      }

      const { error } = await sb.from('players').insert({ id, room_code: c, name: n });
      if (error) {
        throw new Error(`Không thể tham gia phòng chấm điểm: ${getErrorMessage(error)}`);
      }
      onEnter({ code: c, id, name: n });
    } catch (e) {
      setErr(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const isWide = mode === 'create' && formatMode === 'custom';

  return (
    <main
      className={`mx-auto flex min-h-dvh flex-col justify-center gap-6 px-4 py-8 ${
        isWide ? 'max-w-2xl' : 'max-w-md'
      }`}
    >
      <div className="text-center">
        <h1 className="font-display text-5xl font-bold text-balance text-gold-soft sm:text-6xl">
          Pageant Judge Live
        </h1>
        <p className="mt-2 text-sm text-ivory/70 sm:text-base">
          Hệ thống chấm điểm hoa hậu trực tuyến dành cho ban giám khảo.
        </p>
      </div>

      {!hasSupabaseConfig && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-950/35 p-4 text-sm text-amber-100">
          Ứng dụng cần biến môi trường <code className="font-mono text-gold-soft">VITE_SUPABASE_URL</code> và{' '}
          <code className="font-mono text-gold-soft">VITE_SUPABASE_ANON_KEY</code> để đồng bộ dữ liệu thời gian thực.
        </div>
      )}

      {invitedCode.length === 6 && (
        <div className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-center text-sm text-gold-soft">
          Bạn được mời vào phòng chấm điểm{' '}
          <b className="font-display text-lg tracking-[0.2em] tabular-nums text-gold">{invitedCode}</b>. Nhập tên giám khảo để tham gia.
        </div>
      )}

      <div className={cardClass + ' space-y-5'}>
        <div>
          <label htmlFor="judge-name" className="mb-1.5 block text-xs font-medium text-ivory/65">
            Tên giám khảo
          </label>
          <input
            id="judge-name"
            className={inpClass}
            placeholder="Nhập tên của bạn"
            maxLength={20}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-ink p-1">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setErr('');
            }}
            className={`rounded-lg py-2.5 text-sm font-medium transition ${
              mode === 'create'
                ? 'bg-gold text-ink'
                : 'text-ivory/70 hover:text-ivory'
            }`}
          >
            Tạo phòng mới
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('join');
              setErr('');
            }}
            className={`rounded-lg py-2.5 text-sm font-medium transition ${
              mode === 'join'
                ? 'bg-gold text-ink'
                : 'text-ivory/70 hover:text-ivory'
            }`}
          >
            Vào phòng
          </button>
        </div>

        {mode === 'create' ? (
          <div className="space-y-4">
            {/* Format Mode Selection: Default 4-round preset vs Custom */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-ivory/65">Format cuộc thi</span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormatMode('default');
                    setErr('');
                  }}
                  className={`rounded-xl border px-3.5 py-3 text-left transition ${
                    formatMode === 'default'
                      ? 'border-gold bg-gold/15 text-gold-soft'
                      : 'border-line bg-ink/70 text-ivory/80 hover:border-gold/40'
                  }`}
                >
                  <div className="text-sm font-semibold">Format 4 vòng</div>
                  <div className="mt-0.5 text-xs text-ivory/60 tabular-nums">
                    Top 20 → 10 → 5 → 2
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormatMode('custom');
                    setErr('');
                  }}
                  className={`rounded-xl border px-3.5 py-3 text-left transition ${
                    formatMode === 'custom'
                      ? 'border-gold bg-gold/15 text-gold-soft'
                      : 'border-line bg-ink/70 text-ivory/80 hover:border-gold/40'
                  }`}
                >
                  <div className="text-sm font-semibold">Tùy chỉnh format</div>
                  <div className="mt-0.5 text-xs text-ivory/60">
                    Tự thiết kế số vòng và quy tắc
                  </div>
                </button>
              </div>
            </div>

            {formatMode === 'default' ? (
              <div className="rounded-xl border border-line bg-ink/60 px-3.5 py-2">
                <ul className="divide-y divide-line/80 text-xs">
                  {DEFAULT_FORMAT.map((r) => (
                    <li key={r.n} className="flex items-center justify-between gap-3 py-2">
                      <span className="font-medium text-ivory/90">
                        V{r.n}. {r.name}
                      </span>
                      <span className="shrink-0 tabular-nums text-ivory/60">
                        {r.top} → {r.advance} ·{' '}
                        {r.mode === 'vote' ? 'Chọn trực tiếp' : 'Chấm điểm'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-ivory/65">
                    <span className="font-medium">
                      Danh sách vòng thi ({customRounds.length} vòng)
                    </span>
                    <span className="mx-1.5 text-ivory/35" aria-hidden="true">
                      ·
                    </span>
                    <span className="tabular-nums text-gold-soft">
                      {formatFlowLabel(customRounds)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={addRound}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-gold/45 px-3 py-1.5 text-xs font-medium text-gold-soft transition hover:bg-gold/10"
                  >
                    <Plus className="size-3.5" />
                    <span>Thêm vòng</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {customRounds.map((r, idx) => (
                    <div
                      key={r.uid}
                      className="space-y-2.5 rounded-xl border border-line bg-ink/65 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold tracking-wider text-gold">
                          Vòng {idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveRound(idx, -1)}
                            aria-label={`Di chuyển Vòng ${idx + 1} lên trên`}
                            title="Di chuyển lên"
                            className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-md border border-line text-ivory/65 transition hover:border-gold/40 hover:text-gold-soft disabled:cursor-not-allowed disabled:opacity-25"
                          >
                            <ArrowUp className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === customRounds.length - 1}
                            onClick={() => moveRound(idx, 1)}
                            aria-label={`Di chuyển Vòng ${idx + 1} xuống dưới`}
                            title="Di chuyển xuống"
                            className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-md border border-line text-ivory/65 transition hover:border-gold/40 hover:text-gold-soft disabled:cursor-not-allowed disabled:opacity-25"
                          >
                            <ArrowDown className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={customRounds.length <= 1}
                            onClick={() => removeRound(idx)}
                            aria-label={`Xóa Vòng ${idx + 1}`}
                            title="Xóa vòng"
                            className="ml-1 inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 text-xs text-ivory/55 transition hover:bg-red-500/15 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-25"
                          >
                            <Trash2 className="size-3.5" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <div className="sm:col-span-4">
                          <label className="mb-1 block text-[11px] text-ivory/55">Tên vòng</label>
                          <input
                            type="text"
                            maxLength={32}
                            value={r.name}
                            onChange={(e) => updateRound(idx, { name: e.target.value })}
                            placeholder="Ví dụ: Swimsuit"
                            className="w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm text-ivory outline-none focus:border-gold"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:col-span-4">
                          <div>
                            <label className="mb-1 block text-[11px] text-ivory/55">Dự thi</label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={r.top}
                              onChange={(e) => updateRound(idx, { top: e.target.value })}
                              onBlur={() => clampRoundOnBlur(idx)}
                              aria-label={`Số lượng thí sinh dự thi Vòng ${idx + 1}`}
                              className="w-full rounded-lg border border-line bg-ink px-2.5 py-2 text-sm tabular-nums text-ivory outline-none focus:border-gold"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-ivory/55">Đi tiếp</label>
                            <input
                              type="text"
                              inputMode="numeric"
                              disabled={r.mode === 'vote'}
                              value={r.mode === 'vote' ? '1' : r.advance}
                              onChange={(e) => updateRound(idx, { advance: e.target.value })}
                              onBlur={() => clampRoundOnBlur(idx)}
                              aria-label={`Số lượng thí sinh đi tiếp Vòng ${idx + 1}`}
                              className="w-full rounded-lg border border-line bg-ink px-2.5 py-2 text-sm tabular-nums text-ivory outline-none focus:border-gold disabled:opacity-50"
                            />
                          </div>
                        </div>

                        <div className="sm:col-span-4">
                          <label className="mb-1 block text-[11px] text-ivory/55">
                            Hình thức chấm điểm
                          </label>
                          <select
                            value={r.mode}
                            onChange={(e) =>
                              updateRound(idx, { mode: e.target.value as ScoringMode })
                            }
                            aria-label={`Hình thức chấm điểm Vòng ${idx + 1}`}
                            className="w-full rounded-lg border border-line bg-ink px-2.5 py-2 text-sm text-ivory outline-none focus:border-gold"
                          >
                            <option value="score">Chấm điểm 1.0–10.0</option>
                            <option value="vote">Chọn trực tiếp người thắng</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              className={btnClass + ' w-full'}
              disabled={busy}
              onClick={() => go(true)}
            >
              {busy ? 'Đang tạo phòng…' : 'Tạo phòng chấm điểm'}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label htmlFor="room-code" className="mb-1.5 block text-xs font-medium text-ivory/65">
                Mã phòng (6 ký tự)
              </label>
              <input
                id="room-code"
                className={inpClass + ' text-center font-display text-3xl tracking-[0.3em] tabular-nums'}
                placeholder="ABC123"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(formatRoomCode(e.target.value))}
              />
            </div>
            <button
              type="button"
              className={btnClass + ' w-full'}
              disabled={busy || code.length < 6}
              onClick={() => go(false)}
            >
              {busy ? 'Đang vào phòng…' : 'Vào phòng chấm điểm'}
            </button>
          </div>
        )}

        {err && <p className="text-sm text-red-300">{err}</p>}
      </div>
    </main>
  );
}
