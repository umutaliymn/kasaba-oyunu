-- Kasaba Oyunu — tablolar (Supabase SQL Editor'de BİR KEZ çalıştırılır).
-- DİKKAT: Tekrar çalıştırmak tüm oyun verisini siler.

drop schema if exists oyun cascade;
create schema oyun;
-- oyun şeması REST API'den görünmez; erişim sadece public.* fonksiyonlarıyla.
revoke all on schema oyun from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema oyun from anon, authenticated';
  end if;
end $$;

create table oyun.mallar (
  mal text primary key,
  ad text not null,
  taban numeric not null,       -- üretici satış fiyatı (₺)
  sepet numeric not null,       -- vatandaş başına günlük tüketim
  bozulma numeric not null,     -- saatlik bozulma oranı (stokta)
  sira int not null
);
insert into oyun.mallar values
  ('bugday', 'Buğday', 3, 0,   0.002, 1),
  ('sebze',  'Sebze',  6, 1,   0.01,  2),
  ('sut',    'Süt',    8, 1,   0.03,  3),
  ('yumurta','Yumurta',5, 1,   0.005, 4),
  ('ekmek',  'Ekmek',  7, 1,   0.02,  5),
  ('peynir', 'Peynir', 25, 0.2, 0.002, 6);

create table oyun.kasabalar (
  id uuid primary key default gen_random_uuid(),
  kod text unique not null,
  ad text not null,
  olusturma timestamptz not null default now(),
  son_tick timestamptz not null default now(),
  gun int not null default 1,
  nufus numeric not null default 50,
  mutluluk numeric not null default 60,
  kasa numeric not null default 3000,
  vergi numeric not null default 0.10,
  konut int not null default 1,        -- konut bloğu sayısı (her biri 70 kişi)
  hizmet int not null default 2,       -- hizmet birimi (her biri 30 kişiye yeter)
  hiz numeric not null default 1,      -- zaman hızı (test için 1'den büyük olabilir)
  -- son saatin göstergeleri
  g_ihtiyac numeric not null default 1,
  g_fiyat numeric not null default 1,
  g_hizmet numeric not null default 1,
  g_eglence numeric not null default 1,
  gunluk jsonb not null default '{}'::jsonb,   -- günlük sayaçlar
  dun jsonb not null default '{}'::jsonb       -- dünkü özet ("Sen yokken")
);

create table oyun.oyuncular (
  id uuid primary key default gen_random_uuid(),
  kasaba_id uuid not null references oyun.kasabalar(id) on delete cascade,
  ad text not null,
  jeton uuid unique not null default gen_random_uuid(),
  olusturma timestamptz not null default now(),
  son_gorulme timestamptz not null default now()
);

-- Her kasabada 6 işletme; oyuncu_id boşsa NPC yönetir
create table oyun.isletmeler (
  kasaba_id uuid not null references oyun.kasabalar(id) on delete cascade,
  rol text not null check (rol in ('ciftlik','depo','market','restoran','eglence','belediye')),
  oyuncu_id uuid references oyun.oyuncular(id) on delete set null,
  para numeric not null default 1500,
  seviye int not null default 1,
  yatirim numeric not null default 0,
  veri jsonb not null default '{}'::jsonb,
  son_aktif timestamptz,
  primary key (kasaba_id, rol)
);

create table oyun.stok (
  kasaba_id uuid not null references oyun.kasabalar(id) on delete cascade,
  rol text not null,
  mal text not null references oyun.mallar(mal),
  miktar numeric not null default 0 check (miktar >= -0.0001),
  primary key (kasaba_id, rol, mal)
);

-- Siparişler: acik → hazir (satıcı malı ayırdı) → yolda (Depo kamyonda) → teslim
create table oyun.siparisler (
  id bigint generated always as identity primary key,
  kasaba_id uuid not null references oyun.kasabalar(id) on delete cascade,
  alici text not null,
  satici text,                 -- null: Gümrük (bölge pazarı) veya acil ithalat
  kaynak text not null default 'kasaba' check (kaynak in ('kasaba','gumruk','acil')),
  mal text not null references oyun.mallar(mal),
  miktar int not null check (miktar > 0),
  birim_fiyat numeric not null,
  durum text not null default 'acik' check (durum in ('acik','hazir','yolda','teslim','iptal')),
  olusturma timestamptz not null default now(),
  hazir_zaman timestamptz,
  teslim_zaman timestamptz,
  nakliye text                 -- 'depo' | 'dis'
);
create index on oyun.siparisler (kasaba_id, durum);

-- Gümrük ilanları: kasaba_id null ise bot kasabanın ilanı
create table oyun.ilanlar (
  id bigint generated always as identity primary key,
  bolge text not null default 'ic-anadolu',
  kasaba_id uuid references oyun.kasabalar(id) on delete cascade,
  satici_rol text,
  bot_ad text,
  mal text not null references oyun.mallar(mal),
  miktar int not null check (miktar >= 0),
  fiyat numeric not null,
  olusturma timestamptz not null default now(),
  bitis timestamptz not null
);
create index on oyun.ilanlar (bolge, mal, fiyat);

-- Zamanlı işler: tarla, atölye
create table oyun.isler (
  id bigint generated always as identity primary key,
  kasaba_id uuid not null references oyun.kasabalar(id) on delete cascade,
  rol text not null,
  tur text not null,          -- 'tarla' | 'atolye'
  yuva int not null default 0,
  mal text not null,
  miktar numeric not null,
  bitis timestamptz not null,
  toplandi boolean not null default false,
  sulama int not null default 0
);
create index on oyun.isler (kasaba_id, rol, toplandi);

-- Kasaba gazetesi / olay akışı
create table oyun.akis (
  id bigint generated always as identity primary key,
  kasaba_id uuid not null references oyun.kasabalar(id) on delete cascade,
  zaman timestamptz not null default now(),
  rol text,
  metin text not null
);
create index on oyun.akis (kasaba_id, id desc);

-- Günlük puan geçmişi
create table oyun.gunler (
  kasaba_id uuid not null references oyun.kasabalar(id) on delete cascade,
  gun int not null,
  nufus numeric, mutluluk numeric, kasa numeric, servet numeric, puan numeric,
  primary key (kasaba_id, gun)
);

-- Belediye vatandaş kartları
create table oyun.kartlar (
  id bigint generated always as identity primary key,
  kasaba_id uuid not null references oyun.kasabalar(id) on delete cascade,
  gun int not null,
  baslik text not null,
  secenekler jsonb not null,  -- [{"etiket":..,"para":..,"mutluluk":..}, ...]
  secilen int
);

-- Tablolar API'den görünmesin
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema oyun from anon, authenticated';
  end if;
end $$;
