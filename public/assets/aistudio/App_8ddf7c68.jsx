import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'

const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
const ROUNDS = [
  { n: 1, top: 20, name: 'Swimsuit' },
  { n: 2, top: 10, name: 'Evening Gown' },
  { n: 3, top: 5, name: 'Ứng xử' },
  { n: 4, top: 2, name: 'Debate' },
]
const CODES = 'AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR XK KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW PR CW AW KY GP MQ PF HK MO RE BM GI GU VI SX TC BQ'.split(' ')
const regionName = (l, c) => { try { return new Intl.DisplayNames([l], { type: 'region' }).of(c) } catch { return c } }
const COUNTRIES = CODES.map(c => ({ c, vi: regionName('vi', c), en: regionName('en', c) }))
const nameOf = c => COUNTRIES.find(x => x.c === c)?.vi || c
const flag = c => [...c].map(x => String.fromCodePoint(127397 + x.charCodeAt(0))).join('')
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase()
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const card = 'rounded-xl border border-line bg-plum/80 p-4'
const btn = 'rounded-lg bg-gold px-4 py-3 font-medium text-ink active:scale-95 disabled:opacity-40'
const ghost = 'rounded-lg border border-gold/50 px-4 py-3 text-gold-soft active:scale-95 disabled:opacity-30'
const inp = 'w-full rounded-lg border border-line bg-ink px-3 py-3 outline-none focus:border-gold'

export default function App() {
  const [me, setMe] = useState(() => JSON.parse(localStorage.getItem('pjl') || 'null'))
  const save = s => { localStorage.setItem('pjl', JSON.stringify(s)); setMe(s) }
  const leave = () => { localStorage.removeItem('pjl'); setMe(null) }
  return me ? <Room me={me} leave={leave} /> : <Home save={save} />
}

function Home({ save }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async host => {
    const n = name.trim()
    if (!n) return setErr('Nhập tên của bạn trước.')
    setBusy(true); setErr('')
    try {
      const id = crypto.randomUUID()
      let c = code
      if (host) {
        c = Array.from({ length: 6 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('')
        const { error } = await sb.from('rooms').insert({ code: c, host_id: id })
        if (error) throw error
      } else {
        const { data } = await sb.from('rooms').select('code').eq('code', c).maybeSingle()
        if (!data) throw new Error(`Không tìm thấy phòng ${c}. Kiểm tra lại mã 6 ký tự.`)
      }
      const { error } = await sb.from('players').insert({ id, room_code: c, name: n })
      if (error) throw error
      save({ code: c, id, name: n })
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-5 py-10">
      <div className="text-center">
        <h1 className="font-display text-5xl font-bold text-gold-soft sm:text-6xl">Pageant Judge Live</h1>
        <p className="mt-2 text-ivory/70">Cùng bạn bè chấm điểm hoa hậu theo từng phần thi.</p>
      </div>
      <div className={card + ' space-y-4'}>
        <input className={inp} placeholder="Tên của bạn" maxLength={20} value={name} onChange={e => setName(e.target.value)} />
        <button className={btn + ' w-full'} disabled={busy} onClick={() => go(true)}>Tạo phòng mới</button>
        <div className="flex items-center gap-3 text-ivory/40"><hr className="flex-1 border-line" />hoặc<hr className="flex-1 border-line" /></div>
        <input className={inp + ' text-center font-display text-3xl tracking-[0.3em]'} placeholder="Mã phòng" maxLength={6} value={code} onChange={e => setCode(e.target.value.toUpperCase())} />
        <button className={ghost + ' w-full'} disabled={busy || code.length < 6} onClick={() => go(false)}>Vào phòng</button>
        {err && <p className="text-sm text-red-300">{err}</p>}
      </div>
    </main>
  )
}

function Search({ onPick, skip = [] }) {
  const [q, setQ] = useState('')
  const n = norm(q)
  const hits = n ? COUNTRIES.filter(x => !skip.includes(x.c) && norm(`${x.vi} ${x.en} ${x.c}`).includes(n)).slice(0, 6) : []
  const pick = c => { onPick(c); setQ('') }
  return (
    <div className="relative">
      <input className={inp} placeholder="Tìm quốc gia: Việt Nam, Thailand, VN…" value={q}
        onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && hits[0] && pick(hits[0].c)} />
      {hits.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-gold/40 bg-plum shadow-xl">
          {hits.map(x => (
            <li key={x.c}><button className="w-full px-3 py-3 text-left hover:bg-gold/10" onClick={() => pick(x.c)}>
              {flag(x.c)} {x.vi} {x.en !== x.vi && <span className="text-ivory/50">{x.en}</span>}
            </button></li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Judge({ row, revealed, onSave }) {
  const [v, setV] = useState(row ? +row.value : 7)
  useEffect(() => { if (row) setV(+row.value) }, [row?.value])
  const set = x => setV(Math.min(10, Math.max(1, Math.round(x * 10) / 10)))
  const locked = row?.locked
  const off = locked || revealed
  return (
    <div className="mt-4 space-y-4">
      <p className="text-center font-display text-8xl font-bold text-gold">{v.toFixed(1)}</p>
      <input type="range" min="1" max="10" step="0.1" value={v} disabled={off} onChange={e => set(+e.target.value)} className="h-10 w-full accent-gold" />
      <div className="grid grid-cols-5 gap-2">
        {[6, 7, 8, 9, 10].map(x => <button key={x} disabled={off} onClick={() => set(x)} className={ghost + ' !px-0'}>{x}</button>)}
      </div>
      <div className="flex gap-2">
        <button disabled={off} onClick={() => set(v - 0.1)} className={ghost}>−0.1</button>
        <button disabled={off} onClick={() => set(v + 0.1)} className={ghost}>+0.1</button>
        {locked
          ? <button className={ghost + ' flex-1'} disabled={revealed} onClick={() => onSave(v, false)}>Sửa điểm</button>
          : <button className={btn + ' flex-1'} disabled={revealed} onClick={() => onSave(v, true)}>Chốt {v.toFixed(1)}</button>}
      </div>
      {locked && !revealed && <p className="text-center text-sm text-gold-soft">Đã chốt. Điểm được ẩn cho đến khi mọi người xong.</p>}
    </div>
  )
}

function Room({ me, leave }) {
  const [room, setRoom] = useState(null)
  const [players, setPlayers] = useState([])
  const [scores, setScores] = useState([])
  const [tab, setTab] = useState('live')
  const [vr, setVr] = useState(null)

  const load = useCallback(async () => {
    const [r, p, s] = await Promise.all([
      sb.from('rooms').select().eq('code', me.code).maybeSingle(),
      sb.from('players').select().eq('room_code', me.code).order('created_at'),
      sb.from('scores').select().eq('room_code', me.code),
    ])
    if (r.data) setRoom(r.data)
    setPlayers(p.data || []); setScores(s.data || [])
  }, [me.code])

  useEffect(() => {
    load()
    const f = `room_code=eq.${me.code}`
    const ch = sb.channel('room-' + me.code)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `code=eq.${me.code}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: f }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scores', filter: f }, load)
      .subscribe()
    return () => { sb.removeChannel(ch) }
  }, [load, me.code])

  if (!room) return <p className="p-10 text-center text-gold-soft">Đang vào phòng…</p>

  const host = room.host_id === me.id
  const R = room.round
  const V = vr ?? R
  const top = ROUNDS[R - 1].top
  const roster = room.roster[R] || []
  const cur = roster.includes(room.current) ? room.current : null
  const patch = p => sb.from('rooms').update(p).eq('code', me.code).then(load)

  const rowOf = (p, r, c) => scores.find(s => s.player_id === p.id && s.round === r && (r === 4 || s.country === c))
  const keyOf = (r, c) => (r === 4 ? '4:*' : `${r}:${c}`)
  const isRev = (r, c) => room.revealed.includes(keyOf(r, c)) || (players.length > 0 && players.every(p => rowOf(p, r, c)?.locked))
  const avg = (r, c) => {
    const v = players.map(p => rowOf(p, r, c)).filter(x => x?.locked).map(x => +x.value)
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
  }
  const votes = c => players.filter(p => rowOf(p, 4)?.country === c).length
  const reveal = (r, c) => patch({ revealed: [...new Set([...room.revealed, keyOf(r, c)])] })

  const save = async (c, value, locked) => {
    if (R === 4) await sb.from('scores').delete().match({ room_code: me.code, round: 4, player_id: me.id })
    await sb.from('scores').upsert({ room_code: me.code, round: R, country: c, player_id: me.id, value, locked }, { onConflict: 'room_code,round,country,player_id' })
    load()
  }
  const add = c => patch({ current: c, roster: { ...room.roster, [R]: [...new Set([...roster, c])] } })

  const status = (p, c) => {
    const r = rowOf(p, R, c)
    if (!r?.locked) return ['Chưa chấm', false]
    if (!isRev(R, c)) return [R === 4 ? 'Đã chọn' : 'Đã chấm', true]
    return [R === 4 ? `${flag(r.country)} ${nameOf(r.country)}` : (+r.value).toFixed(1), true]
  }

  const matchOf = (p, r) => {
    const act = room.actual[r] || []
    if (!act.length) return null
    if (r === 4) { const row = rowOf(p, 4); return isRev(4, '*') && row ? (act.includes(row.country) ? 100 : 0) : null }
    const mine = (room.roster[r] || []).filter(c => isRev(r, c))
      .map(c => [c, rowOf(p, r, c)?.value]).filter(x => x[1] != null)
      .sort((a, b) => b[1] - a[1]).slice(0, act.length).map(x => x[0])
    return Math.round(mine.filter(c => act.includes(c)).length / act.length * 100)
  }

  const Status = ({ c }) => (
    <ul className="divide-y divide-line">
      {players.map(p => {
        const [t, ok] = status(p, c)
        return <li key={p.id} className="flex justify-between py-2.5"><span>{p.name}{p.id === room.host_id && ' ★'}</span><span className={ok ? 'text-gold' : 'text-ivory/40'}>{t}</span></li>
      })}
    </ul>
  )

  const live = (
    <div className="space-y-4 lg:grid lg:grid-cols-5 lg:gap-4 lg:space-y-0">
      <div className="space-y-4 lg:col-span-3">
        {host && (
          <section className={card + ' space-y-3'}>
            {roster.length < top ? <Search onPick={add} skip={roster} /> : <p className="text-sm text-ivory/60">Đã đủ {top} thí sinh cho vòng này.</p>}
            {R < 4 && roster.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {roster.map(c => <button key={c} onClick={() => patch({ current: c })} className={`rounded-full border px-3 py-1 text-sm ${c === cur ? 'border-gold bg-gold/20 text-gold-soft' : 'border-line text-ivory/70'}`}>{flag(c)} {c}</button>)}
              </div>
            )}
          </section>
        )}
        {R < 4 ? (
          <section className={card}>
            {cur ? (
              <>
                <p className="text-center font-display text-4xl font-bold text-gold-soft sm:text-5xl">{flag(cur)} {nameOf(cur)}</p>
                <Judge key={R + cur} row={rowOf(me, R, cur)} revealed={isRev(R, cur)} onSave={(v, l) => save(cur, v, l)} />
                {isRev(R, cur) && <p className="mt-4 text-center text-gold-soft">Trung bình nhóm: <b className="font-display text-3xl text-gold">{avg(R, cur)?.toFixed(2) ?? '–'}</b></p>}
                {host && !isRev(R, cur) && <button className={btn + ' mt-4 w-full'} onClick={() => reveal(R, cur)}>Mở điểm</button>}
              </>
            ) : <p className="py-10 text-center text-ivory/60">{host ? 'Tìm và chọn thí sinh đang trình diễn.' : 'Chờ Host chọn thí sinh…'}</p>}
          </section>
        ) : (
          <section className={card + ' space-y-3'}>
            <p className="text-center font-display text-3xl text-gold-soft">Ai xứng đáng đội vương miện?</p>
            {roster.length === 0 && <p className="py-6 text-center text-ivory/60">{host ? 'Thêm 2 thí sinh vào chung kết.' : 'Chờ Host thêm 2 thí sinh…'}</p>}
            {roster.map(c => {
              const mine = rowOf(me, 4)?.country === c
              const rev = isRev(4, '*')
              return (
                <button key={c} disabled={rev} onClick={() => save(c, 10, true)} className={`w-full rounded-xl border p-5 text-left ${mine ? 'border-gold bg-gold/15' : 'border-line'}`}>
                  <span className="font-display text-3xl font-bold">{flag(c)} {nameOf(c)}</span>
                  <span className="ml-2 text-sm text-gold">{mine && 'Bạn chọn'}{rev && ` · ${votes(c)} phiếu`}</span>
                </button>
              )
            })}
            {host && roster.length > 0 && !isRev(4, '*') && <button className={btn + ' w-full'} onClick={() => reveal(4, '*')}>Mở điểm</button>}
          </section>
        )}
      </div>
      <section className={card + ' lg:col-span-2 lg:self-start'}>
        <h3 className="mb-1 font-display text-2xl text-gold-soft">Giám khảo ({players.length})</h3>
        <Status c={cur} />
      </section>
    </div>
  )

  const ros = room.roster[V] || []
  const act = room.actual[V] || []
  const rows = ros.map(c => ({ c, rev: isRev(V, c), a: V === 4 ? votes(c) : avg(V, c) }))
    .sort((x, y) => (y.rev - x.rev) || ((y.a ?? 0) - (x.a ?? 0)))
  const toggleActual = c => patch({ actual: { ...room.actual, [V]: V === 4 ? [c] : act.includes(c) ? act.filter(x => x !== c) : [...act, c] } })
  const matches = players.map(p => { const m = ROUNDS.map(r => matchOf(p, r.n)); const ok = m.filter(x => x != null); return { p, m, t: ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : null } })
    .sort((a, b) => (b.t ?? -1) - (a.t ?? -1))

  const rank = (
    <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
      <section className={card + ' lg:self-start'}>
        <div className="mb-3 flex gap-2">
          {ROUNDS.map(r => <button key={r.n} onClick={() => setVr(r.n)} className={`flex-1 rounded-lg border py-2 text-sm ${V === r.n ? 'border-gold bg-gold text-ink' : 'border-line text-ivory/70'}`}>Vòng {r.n}</button>)}
        </div>
        <h3 className="font-display text-2xl text-gold-soft">{V === 4 ? 'Kết quả bình chọn' : 'Bảng xếp hạng điểm trung bình'}</h3>
        {rows.length === 0 && <p className="py-6 text-center text-ivory/50">Chưa có thí sinh nào.</p>}
        <ol className="divide-y divide-line">
          {rows.map((x, i) => (
            <li key={x.c} className="flex items-center gap-3 py-3">
              <span className="w-6 text-center font-display text-2xl text-gold">{x.rev ? i + 1 : '–'}</span>
              <span className="flex-1">{flag(x.c)} {nameOf(x.c)} {act.includes(x.c) && <span className="ml-1 rounded-full bg-gold/20 px-2 py-0.5 text-xs text-gold-soft">Thật: lọt Top</span>}</span>
              {x.rev ? <b className="font-display text-2xl text-gold">{V === 4 ? `${x.a} phiếu` : x.a?.toFixed(2) ?? '–'}</b>
                : host && V < 4 ? <button className="text-sm text-gold-soft underline" onClick={() => reveal(V, x.c)}>Mở</button> : <span className="text-sm text-ivory/40">Ẩn</span>}
              {host && <input type={V === 4 ? 'radio' : 'checkbox'} name="actual" className="size-5 accent-gold" checked={act.includes(x.c)} onChange={() => toggleActual(x.c)} aria-label="Lọt Top thực tế" />}
            </li>
          ))}
        </ol>
        {host && <p className="mt-3 text-sm text-ivory/50">Tích ô bên phải cho {V === 4 ? 'Hoa hậu' : `${[10, 5, 2][V - 1]} thí sinh đi tiếp`} theo kết quả thật trên TV.</p>}
      </section>
      <section className={card + ' lg:self-start'}>
        <h3 className="mb-2 font-display text-2xl text-gold-soft">Mức trùng khớp với kết quả thật</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-center text-sm">
            <thead className="text-ivory/50"><tr><th className="py-2 text-left font-normal">Giám khảo</th>{ROUNDS.map(r => <th key={r.n} className="font-normal">V{r.n}</th>)}<th className="font-normal text-gold-soft">TB</th></tr></thead>
            <tbody>{matches.map(({ p, m, t }) => (
              <tr key={p.id} className="border-t border-line">
                <td className="py-2.5 text-left">{p.name}</td>
                {m.map((x, i) => <td key={i} className="text-ivory/80">{x == null ? '–' : x + '%'}</td>)}
                <td className="font-display text-xl text-gold">{t == null ? '–' : t + '%'}</td>
              </tr>))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )

  return (
    <div className="min-h-dvh pb-10">
      <header className="sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5">
          <h1 className="hidden font-display text-2xl font-bold text-gold-soft sm:block">Pageant Judge Live</h1>
          <button title="Chép mã phòng" onClick={() => navigator.clipboard?.writeText(me.code)} className="rounded-lg border border-gold/50 px-3 py-1 font-display text-2xl tracking-[0.25em] text-gold">{me.code}</button>
          <span className="flex-1 truncate text-right text-sm text-ivory/70">{me.name}{host && ' (Host)'}</span>
          <button onClick={leave} className="text-sm text-ivory/50">Thoát</button>
        </div>
        <div className="mx-auto flex max-w-5xl px-4">
          {[['live', 'Trực tiếp'], ['rank', 'Xếp hạng']].map(([k, l]) => <button key={k} onClick={() => { setTab(k); setVr(null) }} className={`flex-1 border-b-2 py-2.5 ${tab === k ? 'border-gold text-gold-soft' : 'border-transparent text-ivory/50'}`}>{l}</button>)}
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 pt-4">
        {tab === 'live' && (
          <div>
            <div className="grid grid-cols-4 gap-2">
              {ROUNDS.map(r => <button key={r.n} disabled={!host} onClick={() => patch({ round: r.n })} className={`rounded-lg border py-2 text-sm ${R === r.n ? 'border-gold bg-gold font-medium text-ink' : 'border-line text-ivory/70'}`}>Vòng {r.n}</button>)}
            </div>
            <p className="mt-3 text-center font-display text-2xl text-ivory">Top {top}: {ROUNDS[R - 1].name}</p>
          </div>
        )}
        {tab === 'live' ? live : rank}
      </main>
    </div>
  )
}
