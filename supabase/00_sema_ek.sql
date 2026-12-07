-- Şema eklemeleri (kurallardan önce; tekrar çalıştırılabilir)
alter table oyun.isler add column if not exists sulama int not null default 0;
