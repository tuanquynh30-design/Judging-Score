export type ScoringMode = 'score' | 'vote';

export interface RoundConfig {
  n: number;
  name: string;
  top: number;
  advance: number;
  mode: ScoringMode;
}

export interface RoomRow {
  code: string;
  host_id: string;
  round: number;
  current: string | null;
  roster: Record<string, string[]>;
  revealed: string[];
  actual: Record<string, string[]>;
  format?: RoundConfig[] | null;
  created_at?: string;
}

export interface PlayerRow {
  id: string;
  room_code: string;
  name: string;
  created_at?: string;
}

export interface ScoreRow {
  room_code: string;
  round: number;
  country: string;
  player_id: string;
  value: number | string | null;
  locked: boolean;
}

export interface PlayerSession {
  code: string;
  id: string;
  name: string;
}

export const DEFAULT_FORMAT: RoundConfig[] = [
  { n: 1, name: 'Swimsuit', top: 20, advance: 10, mode: 'score' },
  { n: 2, name: 'Evening Gown', top: 10, advance: 5, mode: 'score' },
  { n: 3, name: 'Ứng xử', top: 5, advance: 2, mode: 'score' },
  { n: 4, name: 'Debate', top: 2, advance: 1, mode: 'vote' },
];

export function cloneFormat(rounds: readonly RoundConfig[]): RoundConfig[] {
  return rounds.map((r, idx) => ({
    n: idx + 1,
    name: r.name,
    top: r.top,
    advance: r.advance,
    mode: r.mode,
  }));
}

export function normalizeFormat(raw: unknown): RoundConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return cloneFormat(DEFAULT_FORMAT);
  }
  const normalized: RoundConfig[] = [];
  raw.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Partial<RoundConfig>;
    const rawTop = Number(obj.top);
    const top = Number.isFinite(rawTop) ? Math.max(1, Math.min(150, Math.round(rawTop))) : 1;
    const mode: ScoringMode = obj.mode === 'vote' ? 'vote' : 'score';
    const rawAdv = Number(obj.advance);
    const parsedAdvance = Number.isFinite(rawAdv) ? Math.max(1, Math.round(rawAdv)) : 1;
    const advance = mode === 'vote' ? 1 : Math.min(top, parsedAdvance);
    const roundNumber = normalized.length + 1;
    const name =
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim()
        : `Vòng ${roundNumber}`;
    normalized.push({
      n: roundNumber,
      name,
      top,
      advance,
      mode,
    });
  });
  return normalized.length > 0 ? normalized : cloneFormat(DEFAULT_FORMAT);
}

export function getRoomRounds(room?: Pick<RoomRow, 'format'> | null): RoundConfig[] {
  return normalizeFormat(room?.format);
}

const CODES =
  'AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR XK KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW PR CW AW KY GP MQ PF HK MO RE BM GI GU VI SX TC BQ'.split(
    ' ',
  );

const regionName = (lang: string, code: string) => {
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
};

export interface CountryItem {
  c: string;
  vi: string;
  en: string;
}

export const COUNTRIES: CountryItem[] = CODES.map((c) => ({
  c,
  vi: regionName('vi', c),
  en: regionName('en', c),
}));

const COUNTRY_MAP = new Map<string, CountryItem>(COUNTRIES.map((x) => [x.c, x]));

export const nameOf = (c: string): string => COUNTRY_MAP.get(c)?.vi || c;

export const englishNameOf = (c: string): string => COUNTRY_MAP.get(c)?.en || c;

const FLAG_CACHE = new Map<string, string>();

export const flag = (c: string): string => {
  const cached = FLAG_CACHE.get(c);
  if (cached) return cached;
  const emoji = [...c].map((x) => String.fromCodePoint(127397 + x.charCodeAt(0))).join('');
  FLAG_CACHE.set(c, emoji);
  return emoji;
};

export const norm = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .toLowerCase();

export const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const formatRoomCode = (raw: string): string =>
  raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);

export const cardClass = 'rounded-xl border border-line bg-plum/80 p-4 sm:p-5';
export const btnClass =
  'rounded-lg bg-gold px-4 py-3 font-medium text-ink transition active:scale-[0.98] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-soft';
export const ghostClass =
  'rounded-lg border border-gold/50 px-4 py-3 text-gold-soft transition hover:bg-gold/10 active:scale-[0.98] disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold';
export const inpClass =
  'w-full rounded-lg border border-line bg-ink px-3.5 py-3 text-ivory placeholder:text-ivory/35 outline-none transition focus:border-gold';

const PLAYER_KEY_PREFIX = 'pjl_player_';
const ACTIVE_ROOM_KEY = 'pjl_active_room';
const TAB_KEY_PREFIX = 'pjl_tab_';

export function getStoredPlayer(roomCode: string): { id: string; name: string } | null {
  const code = formatRoomCode(roomCode);
  if (!code) return null;
  try {
    const raw = localStorage.getItem(`${PLAYER_KEY_PREFIX}${code}`);
    if (raw) {
      const parsed = JSON.parse(raw) as { id?: string; name?: string };
      if (parsed?.id && parsed?.name) {
        return { id: parsed.id, name: parsed.name };
      }
    }
    const legacyRaw = localStorage.getItem('pjl');
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Partial<PlayerSession>;
      if (legacy?.code === code && legacy?.id && legacy?.name) {
        saveStoredPlayer(code, legacy.id, legacy.name);
        return { id: legacy.id, name: legacy.name };
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function saveStoredPlayer(roomCode: string, playerId: string, name: string): void {
  const code = formatRoomCode(roomCode);
  if (!code) return;
  localStorage.setItem(`${PLAYER_KEY_PREFIX}${code}`, JSON.stringify({ id: playerId, name }));
  localStorage.setItem(ACTIVE_ROOM_KEY, code);
}

export function clearStoredPlayer(roomCode: string): void {
  const code = formatRoomCode(roomCode);
  if (!code) return;
  localStorage.removeItem(`${PLAYER_KEY_PREFIX}${code}`);
  localStorage.removeItem(`${TAB_KEY_PREFIX}${code}`);
  if (localStorage.getItem(ACTIVE_ROOM_KEY) === code) {
    localStorage.removeItem(ACTIVE_ROOM_KEY);
  }
  try {
    const legacyRaw = localStorage.getItem('pjl');
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Partial<PlayerSession>;
      if (legacy?.code === code) localStorage.removeItem('pjl');
    }
  } catch {
    // ignore malformed legacy entry
  }
}

export function getActiveRoomCode(): string | null {
  const active = formatRoomCode(localStorage.getItem(ACTIVE_ROOM_KEY) || '');
  if (active.length === 6) return active;
  try {
    const legacyRaw = localStorage.getItem('pjl');
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Partial<PlayerSession>;
      if (legacy?.code && legacy.code.length === 6) return legacy.code;
    }
  } catch {
    // ignore
  }
  return null;
}

export function getStoredTab(roomCode: string): 'live' | 'rank' {
  const val = localStorage.getItem(`${TAB_KEY_PREFIX}${formatRoomCode(roomCode)}`);
  return val === 'rank' ? 'rank' : 'live';
}

export function saveStoredTab(roomCode: string, tab: 'live' | 'rank'): void {
  const code = formatRoomCode(roomCode);
  if (!code) return;
  localStorage.setItem(`${TAB_KEY_PREFIX}${code}`, tab);
}

export function getInviteUrl(roomCode: string): string {
  const code = formatRoomCode(roomCode);
  return `${window.location.origin}${window.location.pathname}?room=${code}`;
}
