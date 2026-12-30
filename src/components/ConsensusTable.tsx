import { memo } from 'react';
import { cardClass, type PlayerRow, type RoundConfig } from '../lib/pageant';

export interface ConsensusRow {
  p: PlayerRow;
  m: (number | null)[];
  t: number | null;
}

interface ConsensusTableProps {
  rounds: RoundConfig[];
  matches: ConsensusRow[];
}

/**
 * Preserves the exact existing UI, labels, styling, and computation display
 * of the "Độ chính xác dự đoán" table, memoized to prevent unnecessary re-renders.
 */
export const ConsensusTable = memo(function ConsensusTable({
  rounds,
  matches,
}: ConsensusTableProps) {
  return (
    <section className={cardClass}>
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
  );
});
