-- Chạy toàn bộ file này trong Supabase > SQL Editor
create table rooms (
  code text primary key,
  host_id uuid not null,
  round int not null default 1,
  current text,                          -- mã quốc gia đang trình diễn
  roster jsonb not null default '{}',    -- {"1":["VN","TH"],...} thí sinh đã thêm theo vòng
  revealed text[] not null default '{}', -- "round:country" đã mở điểm ("4:*" cho Vòng 4)
  actual jsonb not null default '{}',    -- kết quả thực tế Host tích chọn theo vòng
  format jsonb,                          -- cấu hình format cuộc thi tùy chỉnh (null = format mặc định)
  created_at timestamptz default now()
);
create table players (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references rooms(code) on delete cascade,
  name text not null,
  created_at timestamptz default now()
);
create table scores (
  room_code text not null references rooms(code) on delete cascade,
  round int not null,
  country text not null,                 -- Vòng 4: thí sinh được chọn làm Hoa hậu
  player_id uuid not null references players(id) on delete cascade,
  value numeric(3,1),
  locked boolean not null default false,
  primary key (room_code, round, country, player_id)
);
alter table rooms enable row level security;
alter table players enable row level security;
alter table scores enable row level security;
-- Không đăng nhập: ai có anon key đều đọc/ghi được. Chỉ phù hợp nhóm bạn bè.
create policy open_rooms on rooms for all using (true) with check (true);
create policy open_players on players for all using (true) with check (true);
create policy open_scores on scores for all using (true) with check (true);
alter table scores replica identity full;
alter table players replica identity full;
alter publication supabase_realtime add table rooms, players, scores;
