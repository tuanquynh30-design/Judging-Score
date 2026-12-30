import { memo, useMemo, useState } from 'react';
import { COUNTRIES, flag, inpClass, norm } from '../lib/pageant';

const SEARCH_INDEX = COUNTRIES.map((x) => ({
  item: x,
  haystack: norm(`${x.vi} ${x.en} ${x.c}`),
}));

interface CountrySearchProps {
  onPick: (countryCode: string) => void;
  skip?: string[];
}

export const CountrySearch = memo(function CountrySearch({ onPick, skip = [] }: CountrySearchProps) {
  const [q, setQ] = useState('');

  const hits = useMemo(() => {
    const n = norm(q.trim());
    if (!n) return [];
    const skipSet = new Set(skip);
    const out = [];
    for (let i = 0; i < SEARCH_INDEX.length && out.length < 6; i++) {
      const entry = SEARCH_INDEX[i];
      if (!skipSet.has(entry.item.c) && entry.haystack.includes(n)) {
        out.push(entry.item);
      }
    }
    return out;
  }, [q, skip]);

  const pick = (c: string) => {
    onPick(c);
    setQ('');
  };

  return (
    <div className="relative">
      <input
        className={inpClass}
        placeholder="Tìm quốc gia: Việt Nam, Thailand, VN…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && hits[0]) {
            e.preventDefault();
            pick(hits[0].c);
          }
        }}
      />
      {hits.length > 0 && (
        <ul className="absolute z-20 mt-1.5 w-full overflow-hidden rounded-lg border border-gold/40 bg-plum shadow-xl">
          {hits.map((x) => (
            <li key={x.c}>
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3.5 py-3 text-left text-sm hover:bg-gold/10 focus-visible:bg-gold/15 focus-visible:outline-none"
                onClick={() => pick(x.c)}
              >
                <span className="text-base">{flag(x.c)}</span>
                <span className="font-medium text-ivory">{x.vi}</span>
                {x.en !== x.vi && <span className="text-ivory/50">{x.en}</span>}
                <span className="ml-auto font-mono text-xs text-ivory/40">{x.c}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
