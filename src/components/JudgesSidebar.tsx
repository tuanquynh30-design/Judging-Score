import { memo } from 'react';
import { QrCode } from 'lucide-react';
import type { PlayerRow } from '../lib/pageant';
import { JudgingProgress } from './JudgingProgress';

export interface JudgeSidebarItem {
  player: PlayerRow;
  isHost: boolean;
  isMe: boolean;
  statusText: string;
  active: boolean;
  revealed: boolean;
}

interface JudgesSidebarProps {
  items: JudgeSidebarItem[];
  subtitle: string;
  onOpenInvite?: () => void;
  progress?: {
    completed: number;
    total: number;
    ready: boolean;
  };
  className?: string;
}

const AVATAR_PALETTES = [
  'border-[#d9b45b]/55 bg-[#2e2217] text-[#f0d58c]',
  'border-[#9d75a8]/45 bg-[#281b2d] text-[#e3cce9]',
  'border-[#6d8fb3]/45 bg-[#19232e] text-[#c8dcf0]',
  'border-[#b87b6f]/45 bg-[#2c1c1a] text-[#efd0c9]',
  'border-[#6f9d8c]/45 bg-[#182622] text-[#c8e8dc]',
  'border-[#c49c54]/50 bg-[#2a2015] text-[#f2dba6]',
];

export function getJudgeInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const parts = trimmed.split(/\s+/);
  const target = parts[0] || trimmed;
  return target.charAt(0).toLocaleUpperCase('vi-VN');
}

export function getAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
}

export const JudgeAvatar = memo(function JudgeAvatar({
  name,
  seed,
  size = 'md',
}: {
  name: string;
  seed: string;
  size?: 'sm' | 'md';
}) {
  const tone = getAvatarTone(seed);
  const dim = size === 'sm' ? 'size-7 text-xs' : 'size-9 text-sm';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border font-display font-bold select-none ${dim} ${tone}`}
      aria-hidden="true"
    >
      {getJudgeInitial(name)}
    </span>
  );
});

export const JudgesSidebar = memo(function JudgesSidebar({
  items,
  subtitle,
  onOpenInvite,
  progress,
  className = '',
}: JudgesSidebarProps) {
  return (
    <aside
      className={`rounded-xl border border-line bg-[#17111a]/95 p-4 sm:p-5 ${className}`}
      aria-label="Danh sách ban giám khảo"
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-2xl font-bold leading-tight text-gold-soft tabular-nums">
            Ban giám khảo ({items.length})
          </h3>
          <p className="mt-0.5 text-xs text-ivory/50">{subtitle}</p>
        </div>
        {onOpenInvite && (
          <button
            type="button"
            onClick={onOpenInvite}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-gold/40 px-2.5 py-1.5 text-xs font-medium text-gold-soft hover:bg-gold/10"
          >
            <QrCode className="size-3.5" />
            <span>Mã QR</span>
          </button>
        )}
      </div>

      {progress && (
        <JudgingProgress
          completed={progress.completed}
          total={progress.total}
          ready={progress.ready}
        />
      )}

      {items.length === 0 ? (
        <p className="py-6 text-center text-xs text-ivory/45">Chưa có giám khảo trong phòng.</p>
      ) : (
        <ul className="divide-y divide-line/80">
          {items.map((item) => (
            <li
              key={item.player.id}
              className={`flex items-center justify-between gap-3 py-2.5 ${
                item.isMe ? '-mx-2 rounded-lg bg-gold/[0.06] px-2' : ''
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <JudgeAvatar name={item.player.name} seed={item.player.id} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ivory/95">
                    {item.player.name}
                  </p>
                  <p className="flex items-center gap-1.5 text-[11px] text-ivory/50">
                    <span>{item.isHost ? 'Host' : 'Giám khảo'}</span>
                    {item.isMe && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-gold-soft">Bạn</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <span
                className={`shrink-0 text-right tabular-nums ${
                  item.revealed
                    ? 'font-lcd text-base font-bold text-gold'
                    : item.active
                      ? 'text-xs font-medium text-gold-soft'
                      : 'text-xs text-ivory/45'
                }`}
              >
                {item.statusText}
              </span>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
});
