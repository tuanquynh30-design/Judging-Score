-- Chạy lệnh này trong Supabase > SQL Editor để bổ sung cột format cho bảng rooms.
-- An toàn với dữ liệu hiện có: không xóa bảng hay reset database.
alter table rooms add column if not exists format jsonb;
