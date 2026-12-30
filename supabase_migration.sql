-- Migration bổ sung cột format (JSONB) cho bảng public.rooms.
-- Có tính idempotent: chạy nhiều lần không gây lỗi và không ảnh hưởng dữ liệu hiện có.
alter table public.rooms
add column if not exists format jsonb;
