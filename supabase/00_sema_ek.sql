-- Şema eklemeleri ve mal listesi (kurallardan önce; tekrar çalıştırılabilir)
alter table oyun.isler add column if not exists sulama int not null default 0;
alter table oyun.kasabalar add column if not exists hafta jsonb not null default '{}'::jsonb;
alter table oyun.kasabalar add column if not exists olay jsonb not null default '{}'::jsonb;
alter table oyun.kasabalar add column if not exists hava text not null default 'gunes';
alter table oyun.kasabalar add column if not exists proje jsonb not null default '{}'::jsonb;
alter table oyun.oyuncular add column if not exists istatistik jsonb not null default '{}'::jsonb;
create table if not exists oyun.mesajlar (
  id bigserial primary key,
  kasaba_id uuid not null references oyun.kasabalar(id) on delete cascade,
  oyuncu_id uuid references oyun.oyuncular(id) on delete set null,
  ad text not null, rol text, metin text not null,
  zaman timestamptz not null default now()
);
create index if not exists mesajlar_kasaba on oyun.mesajlar (kasaba_id, id desc);

-- Mallar: (kod, ad, üretici taban fiyatı, kişi başı günlük tüketim, saatlik bozulma, sıra)
insert into oyun.mallar (mal, ad, taban, sepet, bozulma, sira) values
  ('bugday',  'Buğday',   3,  0,    0.002, 1),
  ('misir',   'Mısır',    3,  0,    0.002, 2),
  ('domates', 'Domates',  5,  0.5,  0.008, 3),
  ('patates', 'Patates',  4,  0.4,  0.003, 4),
  ('sut',     'Süt',      6,  0.6,  0.02,  5),
  ('yumurta', 'Yumurta',  5,  0.7,  0.004, 6),
  ('bal',     'Bal',      30, 0.04, 0,     7),
  ('un',      'Un',       6,  0.1,  0.001, 8),
  ('peynir',  'Peynir',   25, 0.12, 0.002, 9),
  ('yogurt',  'Yoğurt',   10, 0.3,  0.01,  10),
  ('tereyag', 'Tereyağı', 40, 0.04, 0.003, 11),
  ('ekmek',   'Ekmek',    7,  0.8,  0.015, 12),
  ('simit',   'Simit',    6,  0.3,  0.02,  13)
on conflict (mal) do update set ad = excluded.ad, taban = excluded.taban, sepet = excluded.sepet,
  bozulma = excluded.bozulma, sira = excluded.sira;

-- Eski "sebze" artık domates
do $$ begin
  if exists (select 1 from oyun.mallar where mal = 'sebze') then
    insert into oyun.stok (kasaba_id, rol, mal, miktar)
      select kasaba_id, rol, 'domates', miktar from oyun.stok where mal = 'sebze'
      on conflict (kasaba_id, rol, mal) do update set miktar = oyun.stok.miktar + excluded.miktar;
    delete from oyun.stok where mal = 'sebze';
    update oyun.siparisler set mal = 'domates' where mal = 'sebze';
    update oyun.ilanlar set mal = 'domates' where mal = 'sebze';
    update oyun.isler set mal = 'domates' where mal = 'sebze';
    delete from oyun.mallar where mal = 'sebze';
  end if;
end $$;

-- Enerji: kapasiteyle çalışan rollerde canlı oynamanın yakıtı (oyuncu başına)
alter table oyun.oyuncular add column if not exists enerji numeric not null default 40;
alter table oyun.oyuncular add column if not exists enerji_t timestamptz not null default now();
alter table oyun.oyuncular add column if not exists reklam jsonb not null default '{}'::jsonb;
alter table oyun.oyuncular add column if not exists vardiya jsonb not null default '{}'::jsonb;

alter table oyun.isler add column if not exists ot int not null default 0;
