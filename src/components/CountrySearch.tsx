import { useState } from 'react';
import { COUNTRIES, flag, inpClass, norm } from '../lib/pageant';

interface CountrySearchProps {
  onPick: (countryCode: string) => void;
  skip?: string[];
}

export function CountrySearch({ onPick, skip = [] }: CountrySearchProps) {
  const [q, setQ] = useState('');
  const n = norm(q.trim());
  const hits = n
    ? COUNTRIES.filter((x) => !skip.includes(x.c) && norm(`${x.vi} ${x.en} ${x.c}`).includes(n)).slice(0, 6)
    : [];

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
                className="flex w-full items-center gap-2 px-3.5 py-3 text-left text-sm transition hover:bg-gold/10 focus-visible:bg-gold/15 focus-visible:outline-none"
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
}
