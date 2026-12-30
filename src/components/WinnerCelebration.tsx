import { memo, useEffect, useState } from 'react';
import { Award, Crown } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { flag, nameOf } from '../lib/pageant';

export interface WinnerEntry {
  rank: 1 | 2 | 3;
  code: string;
  scoreLabel?: string;
}

interface WinnerCelebrationProps {
  winners: WinnerEntry[];
  roundNumber: number;
  roundName: string;
  celebrationKey: string;
}

const seenCelebrations = new Set<string>();

const RANK_STYLES: Record<
  1 | 2 | 3,
  {
    title: string;
    rankLabel: string;
    card: string;
    titleColor: string;
    nameColor: string;
    metaColor: string;
    sheen: string;
    halo: string;
    icon: typeof Crown;
    iconColor: string;
    glintColor: string;
  }
> = {
  1: {
    title: 'Hoa hậu',
    rankLabel: 'Hạng 1',
    card: 'border-[#e8c670]/75 bg-gradient-to-b from-[#3d2b14]/70 via-[#251816]/95 to-[#180f14] shadow-[0_14px_38px_rgba(217,180,91,0.24),inset_0_1px_0_rgba(249,233,182,0.4)]',
    titleColor: 'text-[#f3d47d]',
    nameColor: 'text-[#fbf0cf]',
    metaColor: 'text-[#e8cf8a]/80',
    sheen:
      'linear-gradient(90deg, transparent 0%, rgba(250,231,173,0.12) 38%, rgba(255,249,224,0.34) 50%, rgba(250,231,173,0.12) 62%, transparent 100%)',
    halo: 'radial-gradient(circle at 50% 0%, rgba(217,180,91,0.28), transparent 68%)',
    icon: Crown,
    iconColor: 'text-[#f5d882]',
    glintColor: 'bg-[#f8e3a1]',
  },
  2: {
    title: 'Á hậu 1',
    rankLabel: 'Hạng 2',
    card: 'border-[#cfd8e3]/60 bg-gradient-to-b from-[#2e343f]/75 via-[#201b24]/95 to-[#161018] shadow-[0_10px_28px_rgba(203,213,225,0.16),inset_0_1px_0_rgba(241,245,249,0.32)]',
    titleColor: 'text-[#dce4ee]',
    nameColor: 'text-[#f4f7fb]',
    metaColor: 'text-[#c9d3df]/75',
    sheen:
      'linear-gradient(90deg, transparent 0%, rgba(226,232,240,0.1) 38%, rgba(255,255,255,0.32) 50%, rgba(226,232,240,0.1) 62%, transparent 100%)',
    halo: 'radial-gradient(circle at 50% 0%, rgba(226,232,240,0.22), transparent 68%)',
    icon: Award,
    iconColor: 'text-[#e2e8f0]',
    glintColor: 'bg-[#edf2f7]',
  },
  3: {
    title: 'Á hậu 2',
    rankLabel: 'Hạng 3',
    card: 'border-[#cf905c]/60 bg-gradient-to-b from-[#362117]/75 via-[#221619]/95 to-[#170f14] shadow-[0_10px_28px_rgba(205,142,91,0.18),inset_0_1px_0_rgba(244,210,181,0.3)]',
    titleColor: 'text-[#e3a877]',
    nameColor: 'text-[#f8dec9]',
    metaColor: 'text-[#dfb18b]/75',
    sheen:
      'linear-gradient(90deg, transparent 0%, rgba(227,168,119,0.1) 38%, rgba(250,225,204,0.3) 50%, rgba(227,168,119,0.1) 62%, transparent 100%)',
    halo: 'radial-gradient(circle at 50% 0%, rgba(207,144,92,0.24), transparent 68%)',
    icon: Award,
    iconColor: 'text-[#e3a877]',
    glintColor: 'bg-[#f2c8a4]',
  },
};

const GLINTS = [
  { top: '14%', left: '12%', delay: '0s', duration: '3.6s' },
  { top: '24%', left: '84%', delay: '0.9s', duration: '4.1s' },
  { top: '68%', left: '18%', delay: '1.7s', duration: '3.9s' },
  { top: '76%', left: '78%', delay: '0.4s', duration: '4.4s' },
  { top: '38%', left: '50%', delay: '2.2s', duration: '3.4s' },
  { top: '18%', left: '64%', delay: '1.3s', duration: '4.2s' },
];

export const WinnerCelebration = memo(function WinnerCelebration({
  winners,
  roundNumber,
  roundName,
  celebrationKey,
}: WinnerCelebrationProps) {
  const reducedMotion = useReducedMotion();
  const [shouldAnimate] = useState(
    () => !reducedMotion && !seenCelebrations.has(celebrationKey),
  );

  useEffect(() => {
    seenCelebrations.add(celebrationKey);
  }, [celebrationKey]);

  if (winners.length === 0) return null;

  const isSingle = winners.length === 1;
  const isTwo = winners.length === 2;
  const isThree = winners.length === 3;

  const revealDelay = (rank: 1 | 2 | 3) => {
    if (!shouldAnimate) return 0;
    if (isThree) return rank === 3 ? 0.05 : rank === 2 ? 0.16 : 0.28;
    if (isTwo) return rank === 2 ? 0.06 : 0.18;
    return 0.05;
  };

  return (
    <motion.section
      initial={shouldAnimate ? { opacity: 0, y: 10, scale: 0.985 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.985 }}
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
      className="relative overflow-hidden rounded-2xl border border-gold/40 bg-gradient-to-b from-[#241620] via-[#191017] to-[#120b10] p-5 shadow-[0_20px_48px_rgba(0,0,0,0.5)] sm:p-6"
      aria-label="Vinh danh kết quả chính thức"
    >
      {/* Subtle golden ambient halo */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(620px 220px at 50% -10%, rgba(217,180,91,0.22), transparent 70%)',
        }}
        aria-hidden="true"
      />

      {/* Delicate floating light particles */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {GLINTS.map((g, idx) => (
          <span
            key={idx}
            className="absolute size-1 rounded-full bg-[#f6e2a4] shadow-[0_0_8px_rgba(246,226,164,0.85)] animate-glint-float"
            style={{
              top: g.top,
              left: g.left,
              animationDelay: g.delay,
              animationDuration: g.duration,
            }}
          />
        ))}
      </div>

      <div className="relative z-10 text-center">
        <p className="text-[11px] font-semibold tracking-[0.2em] text-gold uppercase">
          Official Results · Vòng {roundNumber} · {roundName}
        </p>
        <h2 className="mt-1 font-display text-3xl font-bold text-balance text-gold-soft sm:text-4xl">
          Vinh danh kết quả chính thức
        </h2>
      </div>

      <div
        className={`relative z-10 mt-5 grid gap-3.5 ${
          isSingle
            ? 'mx-auto max-w-md grid-cols-1'
            : isTwo
              ? 'mx-auto max-w-2xl grid-cols-1 sm:grid-cols-2'
              : 'grid-cols-1 md:grid-cols-3 md:items-end'
        }`}
      >
        {winners.map((w) => {
          const style = RANK_STYLES[w.rank];
          const Icon = style.icon;
          const orderClass = isThree
            ? w.rank === 1
              ? 'order-1 md:order-2 md:py-7'
              : w.rank === 2
                ? 'order-2 md:order-1'
                : 'order-3 md:order-3'
            : '';

          return (
            <motion.div
              key={`${w.rank}-${w.code}`}
              initial={shouldAnimate ? { opacity: 0, scale: 0.94, y: 8 } : false}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{
                duration: 0.4,
                delay: revealDelay(w.rank),
                ease: [0.16, 1, 0.3, 1],
              }}
              className={`relative overflow-hidden rounded-xl border px-4 py-5 text-center ${style.card} ${orderClass}`}
            >
              <div
                className="pointer-events-none absolute inset-0"
                style={{ background: style.halo }}
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute inset-y-0 left-0 w-1/2 animate-metallic-sheen"
                style={{
                  background: style.sheen,
                  animationDelay: `${w.rank * 0.7}s`,
                }}
                aria-hidden="true"
              />

              {/* Tiny corner glints matching rank metal */}
              <span
                className={`pointer-events-none absolute top-3 right-3.5 size-1 rounded-full opacity-60 animate-glint-float ${style.glintColor}`}
                style={{ animationDelay: `${w.rank * 0.5}s` }}
                aria-hidden="true"
              />
              <span
                className={`pointer-events-none absolute bottom-3.5 left-4 size-1 rounded-full opacity-45 animate-glint-float ${style.glintColor}`}
                style={{ animationDelay: `${w.rank * 0.8 + 0.6}s` }}
                aria-hidden="true"
              />

              <div className="relative z-10 flex flex-col items-center">
                <Icon className={`${w.rank === 1 ? 'size-7' : 'size-5'} ${style.iconColor}`} />
                <div
                  className={`mt-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.16em] uppercase ${style.titleColor}`}
                >
                  <span>{style.title}</span>
                  <span aria-hidden="true">·</span>
                  <span>{style.rankLabel}</span>
                </div>
                <span className="mt-3 text-4xl leading-none" aria-hidden="true">
                  {flag(w.code)}
                </span>
                <p
                  className={`mt-2 font-display font-bold tracking-wide text-balance uppercase ${
                    w.rank === 1 ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                  } ${style.nameColor}`}
                >
                  {nameOf(w.code)}
                </p>
                <div className={`mt-1 flex items-center gap-1.5 text-xs tabular-nums ${style.metaColor}`}>
                  <span>{w.code}</span>
                  {w.scoreLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{w.scoreLabel}</span>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </motion.section>
  );
});
