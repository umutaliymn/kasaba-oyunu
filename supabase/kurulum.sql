-- Kasaba Oyunu — İLK KURULUM (tablolar + kurallar). Supabase > SQL Editor'e yapıştır > Run.
-- UYARI: Tekrar çalıştırmak tüm oyun verisini siler. Güncellemeler için guncelle.sql kullanılır.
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
-- Kasaba Oyunu — oyun kuralları (Supabase SQL Editor'de çalıştırılır).
-- Bu dosya verileri silmez; kurallar her güncellendiğinde tekrar çalıştırılabilir.

create table if not exists oyun.bolgeler (
  bolge text primary key,
  son_yenileme timestamptz not null default 'epoch'
);
insert into oyun.bolgeler (bolge) values ('ic-anadolu') on conflict do nothing;

-- =====================================================================
-- AYARLAR: tüm denge sayıları burada. Değiştirip dosyayı tekrar çalıştırmak yeterli.
-- =====================================================================
create or replace function oyun.ayarlar() returns jsonb language sql immutable as $$
select '{
  "adim_dk": 10,
  "max_adim": 288,
  "kar_markup": 2.0,
  "depo_ucret": 0.35,
  "gumruk_ucret": 0.08,
  "gumruk_nakliye": 0.05,
  "acil_carpan": 3,
  "acil_limit": 0.10,
  "kamyon_dk": 20,
  "dis_nakliye_bekle_dk": 45,
  "dis_nakliye_dk": 60,
  "npc_nakliye_dk": 30,
  "otomatik_kabul_dk": 60,
  "npc_verim": 0.6,
  "npc_devral_saat": 8,
  "konut_kisi": 70,
  "konut_maliyet": 900,
  "konut_artis": 1.12,
  "hizmet_kisi": 30,
  "hizmet_maliyet": 700,
  "hizmet_bakim": 6,
  "yukseltme_taban": 1500,
  "yukseltme_artis": 1.7,
  "max_seviye": 5, "seviye_nufus": [0, 0, 70, 110, 160, 220],
  "mutluluk_agirlik": {"I": 35, "F": 15, "H": 25, "E": 25},
  "gida_kapisi": 0.7,
  "gorevler": {
    "ciftlik":  [{"id": "sut", "ad": "%s süt sağ", "anahtar": "uretim_sut", "hedef": 30},
                 {"id": "hasat", "ad": "%s buğday hasat et", "anahtar": "uretim_bugday", "hedef": 40},
                 {"id": "kazanc", "ad": "%s ₺ satış yap", "anahtar": "gelir_ciftlik", "hedef": 300}],
    "depo":     [{"id": "tasi", "ad": "%s adet mal taşı", "anahtar": "teslim", "hedef": 80},
                 {"id": "sefer", "ad": "%s kamyon seferi yap", "anahtar": "sefer", "hedef": 3, "sabit": true},
                 {"id": "kazanc", "ad": "%s ₺ nakliye ücreti kazan", "anahtar": "gelir_depo", "hedef": 150}],
    "market":   [{"id": "ekmek", "ad": "%s ekmek sat", "anahtar": "satis_ekmek", "hedef": 30},
                 {"id": "firin", "ad": "Fırında %s ekmek pişir", "anahtar": "uretim_ekmek", "hedef": 40},
                 {"id": "kazanc", "ad": "%s ₺ ciro yap", "anahtar": "gelir_market", "hedef": 500}],
    "restoran": [{"id": "servis", "ad": "%s müşteriye kendin servis yap", "anahtar": "canli_musteri", "hedef": 10},
                 {"id": "porsiyon", "ad": "%s porsiyon çıkar", "anahtar": "porsiyon", "hedef": 30},
                 {"id": "kazanc", "ad": "%s ₺ ciro yap", "anahtar": "gelir_restoran", "hedef": 500}],
    "eglence":  [{"id": "etkinlik", "ad": "Etkinlikle %s ziyaretçi ağırla", "anahtar": "canli_ziyaretci", "hedef": 15},
                 {"id": "ziyaret", "ad": "%s ziyaretçiye ulaş", "anahtar": "ziyaretci", "hedef": 60},
                 {"id": "kazanc", "ad": "%s ₺ ciro yap", "anahtar": "gelir_eglence", "hedef": 400}],
    "belediye": [{"id": "sikayet", "ad": "%s şikayeti yerinde çöz", "anahtar": "sikayet", "hedef": 3, "sabit": true},
                 {"id": "kart", "ad": "%s vatandaş kartına karar ver", "anahtar": "kart", "hedef": 2, "sabit": true},
                 {"id": "vergi", "ad": "%s ₺ vergi topla", "anahtar": "vergi", "hedef": 250}]
  },
  "gorev_odul": 80,
  "gorev_bonus": 150,
  "hafta_hedefleri": [
    {"anahtar": "satis_ekmek", "ad": "ekmek satılsın", "en_az": 200, "kisi": 0.55},
    {"anahtar": "porsiyon", "ad": "porsiyon yemek çıksın", "en_az": 120, "kisi": 0.2},
    {"anahtar": "ziyaretci", "ad": "kişi eğlenceye gitsin", "en_az": 250, "kisi": 0.4},
    {"anahtar": "teslim", "ad": "adet mal taşınsın", "en_az": 1500, "kisi": 5},
    {"anahtar": "uretim_sut", "ad": "litre süt sağılsın", "en_az": 600, "kisi": 3},
    {"anahtar": "satis_yumurta", "ad": "yumurta satılsın", "en_az": 200, "kisi": 0.5},
    {"anahtar": "sikayet", "ad": "şikayet çözülsün", "en_az": 15, "kisi": 0}
  ],
  "olaylar": {
    "kuraklik": {"ad": "Kuraklık", "metin": "Yağmur yağmıyor, tarlalar az veriyor. Depo su tankeri ve yem taşırsa kasaba atlatır.", "anahtar": "teslim", "hedef_ad": "adet mal taşınsın", "kisi": 1.95},
    "grev":     {"ad": "Kamyoncu grevi", "metin": "Nakliyeciler grevde, kamyonlar yavaş. Restoran grevcilere sıcak yemek çıkarırsa anlaşma olur.", "anahtar": "porsiyon", "hedef_ad": "porsiyon yemek çıksın", "kisi": 0.078},
    "firtina":  {"ad": "Fırtına", "metin": "Fırtınada eğlence yerleri boş. Mahsur kalanlara Market''ten ekmek ulaşsın.", "anahtar": "satis_ekmek", "hedef_ad": "ekmek satılsın", "kisi": 0.195},
    "salgin":   {"ad": "Grip salgını", "metin": "Kasabada grip var, sağlık hizmetleri zorlanıyor. Halka süt ve yoğurt ulaşırsa çabuk iyileşir.", "anahtar": "satis_sut", "hedef_ad": "süt satılsın", "kisi": 0.195}
  },
  "sezon_gun": 28,
  "olay_olasilik": 0.3, "olay_dk": 360, "olay_odul": 800,
  "projeler": {
    "stadyum": {"ad": "Stadyum", "emoji": "🏟️", "aciklama": "Maç günleri komşu kasabalardan seyirci gelir: Eğlence kapasitesi ve turist her aşamada artar.",
      "asamalar": [{"ad": "Temel ve saha", "para": 8000, "mallar": {"ekmek": 120, "sut": 100}},
                   {"ad": "Tribünler", "para": 16000, "mallar": {"un": 150, "yumurta": 200, "peynir": 50}},
                   {"ad": "Açılış maçı", "para": 28000, "mallar": {"simit": 150, "yogurt": 120, "bal": 25}}]},
    "hastane": {"ad": "Devlet hastanesi", "emoji": "🏥", "aciklama": "Sağlık hizmeti her aşamada güçlenir, salgınlar daha hafif geçer.",
      "asamalar": [{"ad": "Temel", "para": 8000, "mallar": {"ekmek": 100, "yogurt": 80}},
                   {"ad": "Poliklinikler", "para": 16000, "mallar": {"sut": 200, "domates": 150, "un": 100}},
                   {"ad": "Ameliyathane", "para": 28000, "mallar": {"peynir": 60, "bal": 30, "tereyag": 30}}]},
    "carsi": {"ad": "Kapalı çarşı", "emoji": "🏪", "aciklama": "Komşu kasabalardan alışverişe gelinir: turist ve Market''in canlı müşteri sınırı her aşamada artar.",
      "asamalar": [{"ad": "Temel", "para": 8000, "mallar": {"ekmek": 120, "patates": 100}},
                   {"ad": "Dükkanlar", "para": 16000, "mallar": {"domates": 150, "yumurta": 200, "un": 120}},
                   {"ad": "Büyük açılış", "para": 28000, "mallar": {"simit": 150, "peynir": 60, "bal": 25}}]},
    "bahce": {"ad": "Millet bahçesi", "emoji": "🌳", "aciklama": "Kasabanın nefes alacağı yer: her aşamada mutluluk ve büyüme artar.",
      "asamalar": [{"ad": "Fidanlar", "para": 8000, "mallar": {"ekmek": 100, "sut": 100}},
                   {"ad": "Gölet ve yürüyüş yolu", "para": 16000, "mallar": {"misir": 200, "un": 120, "yumurta": 150}},
                   {"ad": "Çay bahçesi", "para": 28000, "mallar": {"simit": 120, "bal": 30, "yogurt": 100}}]}
  },
  "proje_mutluluk": 1,
  "maas": {"kasiyer": 90, "asci": 100, "garson": 80, "gorevli": 80, "bakim": 60, "coban": 80, "zabita": 60, "temizlik": 60, "mudur": 120, "filo": 90, "komi": 50, "bufeci": 60, "temizlikci": 50, "reyoncu": 60}, "proje_asama_odul": 3, "enerji_max": 100, "enerji_dk": 4, "enerji_maliyet": {"market": 1, "restoran": 1, "eglence": 0.25}, "reklam_enerji": 0, "reklam_gunluk": 3, "reklam_kat": 1, "reklam_tavan": 5000, "bufe_rezerv": 20, "festival_taban": 3000, "festival_kisi": 30, "festival_dk": 360, "festival_ara_dk": 1440, "festival_mutluluk": 4, "hafta_zorlasma": 0.15, "kampanya_dk": 480, "kampanya_indirim": 0.15, "kampanya_ek": 0.5,
  "hava_olasilik": {"gunes": 45, "bulut": 15, "yagmur": 25, "kar": 15},
  "mevsimler": {
    "ilkbahar": {"ad": "İlkbahar", "emoji": "🌸", "tarla_hiz": 1.2, "tarla_verim": 1.0, "eglence": 1.0, "bakim": 1.0,
                 "hava": {"gunes": 40, "bulut": 20, "yagmur": 40, "kar": 0}, "talep": {"yumurta": 1.15, "bal": 1.1},
                 "aciklama": "Tarlalar %20 hızlı büyür, yağmur sık yağar. Yumurta ve bal daha çok satılır."},
    "yaz":      {"ad": "Yaz", "emoji": "☀️", "tarla_hiz": 1.0, "tarla_verim": 0.9, "eglence": 1.25, "bakim": 1.0,
                 "hava": {"gunes": 75, "bulut": 15, "yagmur": 10, "kar": 0}, "talep": {"yogurt": 1.3, "sut": 1.15, "domates": 1.2},
                 "aciklama": "Eğlenceye %25 fazla kişi gelir. Yoğurt, süt ve domates daha çok satılır. Sıcakta tarlalar %10 az verir."},
    "sonbahar": {"ad": "Sonbahar", "emoji": "🍂", "tarla_hiz": 1.0, "tarla_verim": 1.25, "eglence": 0.9, "bakim": 1.0,
                 "hava": {"gunes": 35, "bulut": 35, "yagmur": 30, "kar": 0}, "talep": {"patates": 1.2, "un": 1.15, "ekmek": 1.1},
                 "aciklama": "Hasat zamanı: tarlalar %25 fazla verir. Patates, un ve ekmek daha çok satılır."},
    "kis":      {"ad": "Kış", "emoji": "❄️", "tarla_hiz": 0.7, "tarla_verim": 0.9, "eglence": 0.8, "bakim": 1.3,
                 "hava": {"gunes": 25, "bulut": 25, "yagmur": 10, "kar": 40}, "talep": {"bal": 1.3, "sut": 1.15, "peynir": 1.15, "tereyag": 1.2},
                 "aciklama": "Tarlalar yavaş büyür, eğlenceye az kişi gelir, binaların ısınma gideri %30 artar. Bal, süt, peynir ve tereyağı daha çok satılır."}
  },
  "beklenti_baslangic": 40, "beklenti_kisi": 8, "beklenti_max": 30,
  "hafta_odul": 1500,
  "buyume_carpan": 0.5,
  "altyapi_etkisi": 0.4,
  "tarla": {
    "bugday":  {"ad": "Buğday",  "dk": 120, "verim": 30, "tohum": 15, "sv": 1},
    "domates": {"ad": "Domates", "dk": 180, "verim": 25, "tohum": 30, "sv": 1},
    "patates": {"ad": "Patates", "dk": 160, "verim": 30, "tohum": 20, "sv": 1},
    "misir":   {"ad": "Mısır",   "dk": 150, "verim": 30, "tohum": 15, "sv": 2}
  },
  "hayvan": {
    "tavuk": {"ad": "Tavuk", "urun": "yumurta", "saatlik": 1,    "fiyat": 120, "max_sv": 10, "sv": 1, "yem": 0.15},
    "inek":  {"ad": "İnek",  "urun": "sut",     "saatlik": 3,    "fiyat": 500, "max_sv": 4,  "sv": 1, "yem": 0.6},
    "ari":   {"ad": "Arı kovanı", "urun": "bal", "saatlik": 0.25, "fiyat": 600, "max_sv": 4,  "sv": 1}
  },
  "yem_orani": 0.35,
  "birikim_saat": 8,
  "tezgah_gunluk": 15,
  "tezgah_fiyat": 1.8,
  "market_kasa": [0, 150, 280, 450, 700, 1000],
  "restoran_masa": [0, 40, 75, 120, 180, 260],
  "atolye": {
    "un":      {"rol": "ciftlik", "yer": "Değirmen", "girdi": {"bugday": 2}, "dk": 30, "parti": 20, "sv": 1},
    "peynir":  {"rol": "ciftlik", "yer": "Mandıra",  "girdi": {"sut": 3},    "dk": 60, "parti": 10, "sv": 1},
    "yogurt":  {"rol": "ciftlik", "yer": "Mandıra",  "girdi": {"sut": 2},    "dk": 40, "parti": 15, "sv": 1},
    "tereyag": {"rol": "ciftlik", "yer": "Mandıra",  "girdi": {"sut": 5},    "dk": 90, "parti": 5,  "sv": 2},
    "ekmek":   {"rol": "market",  "yer": "Fırın",    "girdi": {"un": 1},     "dk": 40, "parti": 20, "sv": 1},
    "simit":   {"rol": "market",  "yer": "Fırın",    "girdi": {"un": 1, "tereyag": 0.1}, "dk": 35, "parti": 20, "sv": 2}
  },
  "yemekler": {
    "menemen":  {"ad": "Menemen",          "fiyat": 45, "sv": 1, "ist": "ocak",   "grup": "kahvalti", "malzeme": {"domates": 1, "yumurta": 2}},
    "omlet":    {"ad": "Peynirli omlet",   "fiyat": 48, "sv": 1, "ist": "ocak",   "grup": "kahvalti", "malzeme": {"yumurta": 2, "peynir": 0.3}},
    "tost":     {"ad": "Kaşarlı tost",     "fiyat": 45, "sv": 1, "ist": "izgara", "grup": "kahvalti", "malzeme": {"ekmek": 1, "peynir": 0.5}},
    "corba":    {"ad": "Sebze çorbası",    "fiyat": 30, "sv": 1, "ist": "ocak",   "grup": "esnaf", "malzeme": {"domates": 1, "patates": 1, "un": 0.2}, "mevsim": {"yaz": 0.6, "sonbahar": 1.3, "kis": 1.8}},
    "salata":   {"ad": "Çoban salatası",   "fiyat": 28, "sv": 1, "ist": "tezgah", "grup": "esnaf", "malzeme": {"domates": 2}, "mevsim": {"ilkbahar": 1.3, "yaz": 1.7, "kis": 0.6}},
    "ayran":    {"ad": "Ayran",            "fiyat": 22, "sv": 1, "ist": "icecek", "icecek": true, "malzeme": {"yogurt": 1}, "mevsim": {"yaz": 1.8, "kis": 0.6}},
    "ballisut": {"ad": "Ballı süt",        "fiyat": 26, "sv": 1, "ist": "icecek", "icecek": true, "malzeme": {"sut": 1, "bal": 0.1}, "mevsim": {"yaz": 0.4, "sonbahar": 1.4, "kis": 2}},
    "muhallebi": {"ad": "Muhallebi",       "fiyat": 40, "sv": 1, "ist": "ocak",   "tatli": true, "malzeme": {"sut": 1, "un": 0.15, "bal": 0.1}, "mevsim": {"yaz": 1.3}},
    "kahvalti": {"ad": "Kahvaltı tabağı",  "fiyat": 95, "sv": 2, "ist": "tezgah", "grup": "kahvalti", "malzeme": {"ekmek": 1, "peynir": 0.5, "yumurta": 1, "bal": 0.2, "tereyag": 0.1}},
    "patates":  {"ad": "Patates kızartması", "fiyat": 30, "sv": 2, "ist": "izgara", "grup": "esnaf", "malzeme": {"patates": 2}},
    "gozleme":  {"ad": "Peynirli gözleme", "fiyat": 55, "sv": 2, "ist": "firin",  "grup": "kahvalti", "malzeme": {"un": 1, "peynir": 0.4, "tereyag": 0.1}},
    "pure":     {"ad": "Patates püresi",   "fiyat": 38, "sv": 2, "ist": "ocak",   "grup": "esnaf", "malzeme": {"patates": 2, "sut": 0.5, "tereyag": 0.1}, "mevsim": {"sonbahar": 1.2, "kis": 1.3}},
    "misir":    {"ad": "Közde mısır",      "fiyat": 25, "sv": 2, "ist": "izgara", "malzeme": {"misir": 1, "tereyag": 0.05}, "mevsim": {"ilkbahar": 0.7, "yaz": 1.8, "sonbahar": 1.4, "kis": 0.3}},
    "pide":     {"ad": "Kaşarlı pide",     "fiyat": 70, "sv": 3, "ist": "firin",  "grup": "esnaf", "malzeme": {"un": 1, "peynir": 0.5, "yumurta": 1}},
    "borek":    {"ad": "Su böreği",        "fiyat": 80, "sv": 3, "ist": "firin",  "grup": "esnaf", "malzeme": {"un": 1, "peynir": 0.6, "yumurta": 1, "tereyag": 0.2}},
    "kek":      {"ad": "Ballı kek",        "fiyat": 45, "sv": 3, "ist": "firin",  "tatli": true, "malzeme": {"un": 0.8, "yumurta": 1, "sut": 0.5, "bal": 0.2}},
    "balkaymak": {"ad": "Bal kaymak",      "fiyat": 75, "sv": 4, "ist": "tezgah", "grup": "kahvalti", "malzeme": {"bal": 0.3, "tereyag": 0.3, "ekmek": 1}}
  },
  "uzmanlik": {
    "restoran": {
      "kahvalti": {"ad": "Kahvaltı salonu", "emoji": "🍳", "aciklama": "Kahvaltılık yemekler %20 pahalı satılır ve %15 hızlı pişer."},
      "esnaf":    {"ad": "Esnaf lokantası", "emoji": "🥘", "aciklama": "Çorba, pide, börek, püre ve salata %20 pahalı satılır ve %15 hızlı pişer."}
    }
  },
  "uzmanlik_sv": 3, "uzmanlik_fiyat": 0.2, "ot_olasilik": 0.35, "pazar_odul": 1.3,
  "pazar_kisiler": ["Ayşe teyze", "Kahveci Hasan", "Okul kantini", "Fırıncı Mehmet", "Muhtar", "Pazarcı Zeynep", "Komşu köy", "Düğün evi", "Lokantacı Rıza", "Yayla kampı"],
  "ihale_yerler": ["Komşu kasaba", "Liman", "Yayla köyü", "Organize sanayi", "Şehir hali", "Maden ocağı", "Sahil kasabası", "Askeri birlik", "Fuar alanı", "Dağ evi"],
  "ihale_yukler": ["un çuvalı", "kereste", "tuğla", "gübre", "beyaz eşya", "taze balık", "fide", "inşaat demiri", "mobilya", "kırtasiye"],
  "kademe": {
    "restoran": {
      "tezgah": {"ad": "Hazırlık tezgahı", "emoji": "🥗", "taban": 60, "artis": 1.1},
      "icecek": {"ad": "İçecek dolabı", "emoji": "🥤", "taban": 50, "artis": 1.1},
      "ocak":   {"ad": "Ocak", "emoji": "🍳", "taban": 80, "artis": 1.1},
      "izgara": {"ad": "Izgara ve fritöz", "emoji": "🍟", "taban": 110, "artis": 1.1},
      "firin":  {"ad": "Taş fırın", "emoji": "🥧", "taban": 140, "artis": 1.1}
    },
    "eglence": {
      "c1": {"ad": "1. oyuncak / salon", "emoji": "🎠", "taban": 90, "artis": 1.1, "sv": 1},
      "c2": {"ad": "2. oyuncak / salon", "emoji": "🚂", "taban": 105, "artis": 1.1, "sv": 1},
      "c3": {"ad": "3. oyuncak / salon", "emoji": "🎡", "taban": 150, "artis": 1.1, "sv": 2},
      "c4": {"ad": "4. oyuncak / salon", "emoji": "🚗", "taban": 195, "artis": 1.1, "sv": 3},
      "c5": {"ad": "5. oyuncak / salon", "emoji": "🎢", "taban": 240, "artis": 1.1, "sv": 4}
    },
    "market": {
      "kasa":   {"ad": "Kasa bankosu", "emoji": "🧾", "taban": 35, "artis": 1.1, "sv": 1},
      "manav":  {"ad": "Manav reyonu", "emoji": "🍅", "taban": 25, "artis": 1.1, "sv": 1, "mallar": ["domates", "patates"]},
      "sut":    {"ad": "Süt ve kahvaltılık", "emoji": "🥛", "taban": 30, "artis": 1.1, "sv": 1, "mallar": ["sut", "yumurta", "peynir", "yogurt", "tereyag"]},
      "firin":  {"ad": "Ekmek reyonu", "emoji": "🥖", "taban": 30, "artis": 1.1, "sv": 1, "mallar": ["ekmek", "simit"]},
      "bakkal": {"ad": "Bakkaliye", "emoji": "🍯", "taban": 50, "artis": 1.1, "sv": 2, "mallar": ["un", "bal"]}
    },
    "ciftlik": {
      "tarla":    {"ad": "Tarlalar", "emoji": "🌾", "taban": 30, "artis": 1.1, "sv": 1},
      "kumes":    {"ad": "Kümes", "emoji": "🐔", "taban": 30, "artis": 1.1, "sv": 1},
      "ahir":     {"ad": "Ahır", "emoji": "🐄", "taban": 40, "artis": 1.1, "sv": 1},
      "degirmen": {"ad": "Değirmen", "emoji": "🌀", "taban": 35, "artis": 1.1, "sv": 1},
      "mandira":  {"ad": "Mandıra", "emoji": "🧀", "taban": 50, "artis": 1.1, "sv": 2},
      "kovan":    {"ad": "Arılık", "emoji": "🐝", "taban": 60, "artis": 1.1, "sv": 3}
    },
    "depo": {
      "rampa":  {"ad": "Yükleme rampası", "emoji": "📦", "taban": 35, "artis": 1.1, "sv": 1},
      "kamyon": {"ad": "Kamyon motoru", "emoji": "🚚", "taban": 40, "artis": 1.1, "sv": 1},
      "ofis":   {"ad": "Sevkiyat ofisi", "emoji": "📋", "taban": 35, "artis": 1.1, "sv": 1},
      "garaj":  {"ad": "Bakım garajı", "emoji": "🔧", "taban": 45, "artis": 1.1, "sv": 2}
    },
    "belediye": {
      "fen":      {"ad": "Fen işleri", "emoji": "🚧", "taban": 40, "artis": 1.1, "sv": 1},
      "temizlik": {"ad": "Temizlik", "emoji": "🧹", "taban": 40, "artis": 1.1, "sv": 1},
      "zabita":   {"ad": "Zabıta", "emoji": "👮", "taban": 50, "artis": 1.1, "sv": 2},
      "acil":     {"ad": "Acil (sağlık, itfaiye)", "emoji": "🚑", "taban": 60, "artis": 1.1, "sv": 3}
    }
  },
  "esyalar": {
    "restoran": {
      "kavanoz": {"ad": "Bahşiş kavanozu", "emoji": "🫙", "etki": "Bahşiş +%6", "oran": 0.06, "max": 10, "taban": 3, "artis": 1.4},
      "kepce":   {"ad": "Altın kepçe", "emoji": "🥄", "etki": "Yemek fiyatı +%3", "oran": 0.03, "max": 10, "taban": 4, "artis": 1.45},
      "terlik":  {"ad": "Rahat terlik", "emoji": "🩴", "etki": "Sen ve garsonlar %5 hızlı", "oran": 0.05, "max": 10, "taban": 3, "artis": 1.4},
      "zil":     {"ad": "Servis zili", "emoji": "🛎️", "etki": "Müşteri sabrı +%6", "oran": 0.06, "max": 10, "taban": 3, "artis": 1.4},
      "tabela":  {"ad": "Neon tabela", "emoji": "🪧", "etki": "Kendi halinde gelen müşteri +%4", "oran": 0.04, "max": 10, "taban": 5, "artis": 1.5}
    },
    "eglence": {
      "kumbara": {"ad": "Hatıra kumbarası", "emoji": "🪙", "etki": "Tur bonusları +%6", "oran": 0.06, "max": 10, "taban": 3, "artis": 1.4},
      "zimba":   {"ad": "Altın bilet zımbası", "emoji": "🎟️", "etki": "Bilet fiyatı +%3", "oran": 0.03, "max": 10, "taban": 4, "artis": 1.45},
      "duduk":   {"ad": "Görevli düdüğü", "emoji": "📯", "etki": "Turlar %5 kısa", "oran": 0.05, "max": 10, "taban": 3, "artis": 1.4},
      "maskot":  {"ad": "Maskot kostümü", "emoji": "🧸", "etki": "Ziyaretçi sabrı +%6", "oran": 0.06, "max": 10, "taban": 3, "artis": 1.4},
      "afis":    {"ad": "Dev afiş", "emoji": "🪧", "etki": "Kendi halinde gelen ziyaretçi +%4", "oran": 0.04, "max": 10, "taban": 5, "artis": 1.5}
    },
    "market": {
      "kart":    {"ad": "Sadakat kartı", "emoji": "💳", "etki": "Kasa serisi bonusu +%6", "oran": 0.06, "max": 10, "taban": 3, "artis": 1.4},
      "etiket":  {"ad": "Fiyat etiket makinesi", "emoji": "🏷️", "etki": "Kasada satış fiyatı +%3", "oran": 0.03, "max": 10, "taban": 4, "artis": 1.45},
      "barkod":  {"ad": "Lazer barkod okuyucu", "emoji": "🔦", "etki": "Okutma %5 hızlı", "oran": 0.05, "max": 10, "taban": 3, "artis": 1.4},
      "muzik":   {"ad": "Market müziği", "emoji": "🎶", "etki": "Müşteri sabrı +%6", "oran": 0.06, "max": 10, "taban": 3, "artis": 1.4},
      "tabela":  {"ad": "Işıklı tabela", "emoji": "🪧", "etki": "Kendi halinde satış +%4", "oran": 0.04, "max": 10, "taban": 5, "artis": 1.5}
    },
    "ciftlik": {
      "gubre":   {"ad": "Altın gübre", "emoji": "🧪", "etki": "Tarla hasadı +%4", "oran": 0.04, "max": 10, "taban": 3, "artis": 1.4},
      "can":     {"ad": "Pirinç çan", "emoji": "🔔", "etki": "Hayvan ürünü +%4", "oran": 0.04, "max": 10, "taban": 4, "artis": 1.45},
      "elek":    {"ad": "Usta eleği", "emoji": "🪣", "etki": "Atölye ürünü +%4", "oran": 0.04, "max": 10, "taban": 4, "artis": 1.45},
      "sepet":   {"ad": "Hasır pazar sepeti", "emoji": "🧺", "etki": "Pazar tahtası ödülü +%6", "oran": 0.06, "max": 10, "taban": 3, "artis": 1.4}
    },
    "depo": {
      "eldiven": {"ad": "Usta eldiveni", "emoji": "🧤", "etki": "Sefer primleri +%6", "oran": 0.06, "max": 10, "taban": 3, "artis": 1.4},
      "harita":  {"ad": "Kestirme haritası", "emoji": "🗺️", "etki": "Seferler %3 kısa", "oran": 0.03, "max": 10, "taban": 4, "artis": 1.45},
      "termos":  {"ad": "Şoför termosu", "emoji": "☕", "etki": "Yıpranma %5 az", "oran": 0.05, "max": 10, "taban": 3, "artis": 1.4},
      "telsiz":  {"ad": "Telsiz", "emoji": "📻", "etki": "İhale ödülü +%5", "oran": 0.05, "max": 10, "taban": 4, "artis": 1.45}
    },
    "belediye": {
      "rozet":   {"ad": "Başkan rozeti", "emoji": "🎖️", "etki": "Şikayet çözümü mutluluğu +%4", "oran": 0.04, "max": 10, "taban": 3, "artis": 1.4},
      "kask":    {"ad": "Ekip kaskı", "emoji": "⛑️", "etki": "Ekipler %5 hızlı", "oran": 0.05, "max": 10, "taban": 3, "artis": 1.4},
      "muhur":   {"ad": "Altın mühür", "emoji": "🔏", "etki": "Konut ve hizmet binası %3 ucuz", "oran": 0.03, "max": 10, "taban": 4, "artis": 1.45}
    }
  },
  "kademe_yildiz": [10, 25, 50, 75, 100], "kademe_tavan": [0, 30, 45, 60, 80, 100], "evre_kademe": [0, 0, 10, 25, 40, 55],
  "evre_ad": {"restoran": ["", "Köfte büfesi", "Esnaf lokantası", "Restoran", "Ünlü restoran", "Restoran zinciri"],
    "eglence": ["", "Mahalle eğlencesi", "Eğlence parkı", "Gözde park", "Tema parkı", "Eğlence dünyası"],
    "eglence_sinema": ["", "Mahalle sineması", "Sinema salonu", "Multipleks", "Gala sineması", "Sinema zinciri"],
    "market": ["", "Bakkal", "Mahalle marketi", "Süpermarket", "Hipermarket", "Market zinciri"],
    "ciftlik": ["", "Bahçe", "Aile çiftliği", "Çiftlik", "Büyük çiftlik", "Tarım işletmesi"],
    "depo": ["", "Ardiye", "Nakliye deposu", "Lojistik merkezi", "Bölge deposu", "Lojistik zinciri"],
    "belediye": ["", "Köy muhtarlığı", "Belde belediyesi", "İlçe belediyesi", "Büyük belediye", "Büyükşehir"]},
  "altyapi_kisi": 15, "ekspres_dk": 10, "ekspres_prim": 0.25, "gec_dk": 45, "rota_prim": 0.1, "yipranma_sefer": 7, "yipranma_sinir": 70, "bakim_ucret": 120,
  "vardiya_hedef": {"market": 18, "restoran": 14, "eglence": 36}, "usta_xp": 100,
  "itibar_kizgin": 0.02, "itibar_mukemmel": 0.0025, "itibar_elestirmen": 0.3, "itibar_etki": 0.07,
  "bufe": {
    "patlamis": {"ad": "Patlamış mısır", "fiyat": 20, "malzeme": {"misir": 1}},
    "tost":     {"ad": "Tost",           "fiyat": 30, "malzeme": {"ekmek": 1, "peynir": 0.3}},
    "ayran":    {"ad": "Ayran",          "fiyat": 15, "malzeme": {"yogurt": 1}}
  },
  "mekanlar": {
    "sinema":   {"ad": "Sinema", "kapasite": 60, "bilet": 18, "yipranma": 1.0},
    "lunapark": {"ad": "Lunapark", "kapasite": 80, "bilet": 22, "yipranma": 2.5}
  },
  "eglence_sv": [0, 1, 1.8, 3, 4.8, 7.5],
  "eglence_cevre": 15,
  "gelisim": {
    "restoran": {
      "istasyon": {"ad": "Ocak", "taban": 60, "artis": 1.16, "max": 60},
      "masa":     {"ad": "Masa", "taban": 250, "artis": 1.45, "max_sv": [0, 3, 5, 7, 9, 12], "baslangic": 3},
      "asci":     {"ad": "Aşçı", "taban": 600, "artis": 1.9, "max_sv": [0, 1, 2, 3, 4, 5]},
      "garson":   {"ad": "Garson", "taban": 500, "artis": 1.9, "max_sv": [0, 1, 2, 3, 4, 5]},
      "mudur":    {"ad": "Vardiya müdürü", "taban": 600, "artis": 1, "max": 1},
      "dekor":    {"ad": "Dekorasyon", "taban": 300, "artis": 1.5, "max": 15},
      "komi":     {"ad": "Komi", "taban": 350, "artis": 1.8, "max_sv": [0, 1, 1, 2, 2, 3]}
    },
    "ciftlik": {
      "ek_tarla": {"ad": "Yeni tarla", "taban": 350, "artis": 1.5, "max_sv": [0, 1, 2, 3, 4, 5]},
      "traktor":  {"ad": "Traktör", "taban": 400, "artis": 1.55, "max": 10},
      "sagim":    {"ad": "Sağım makinesi", "taban": 300, "artis": 1.45, "max": 10},
      "kumes":    {"ad": "Kümes ısıtma", "taban": 200, "artis": 1.45, "max": 10},
      "ahir":     {"ad": "Ahır genişletme", "taban": 450, "artis": 1.6, "max_sv": [0, 2, 4, 6, 8, 10]},
      "coban":    {"ad": "Çoban", "taban": 500, "artis": 1.8, "max_sv": [0, 1, 2, 3, 4, 5]},
      "mandira":  {"ad": "Mandıra ekipmanı", "taban": 350, "artis": 1.5, "max": 8}
    },
    "market": {
      "raf":      {"ad": "Raf", "taban": 200, "artis": 1.35, "max": 15},
      "bant":     {"ad": "Kasa bandı", "taban": 500, "artis": 1.7, "max_sv": [0, 1, 2, 3, 4, 5]},
      "kasiyer":  {"ad": "Kasiyer", "taban": 700, "artis": 1.9, "max_sv": [0, 1, 1, 2, 2, 3]},
      "mudur":    {"ad": "Vardiya müdürü", "taban": 600, "artis": 1, "max": 1},
      "reyoncu":  {"ad": "Reyon görevlisi", "taban": 400, "artis": 1.8, "max_sv": [0, 1, 1, 2, 2, 3]},
      "firin":    {"ad": "Fırın", "taban": 350, "artis": 1.5, "max": 8},
      "sogutucu": {"ad": "Soğutucu dolap", "taban": 400, "artis": 1.6, "max": 5},
      "vitrin":   {"ad": "Vitrin", "taban": 250, "artis": 1.45, "max": 15}
    },
    "depo": {
      "kasa":     {"ad": "Kamyon kasası", "taban": 300, "artis": 1.45, "max": 10},
      "filo":     {"ad": "Yeni kamyon", "taban": 1200, "artis": 1.8, "max_sv": [0, 1, 1, 2, 2, 3]},
      "sogutma":  {"ad": "Soğuk oda", "taban": 400, "artis": 1.6, "max": 5},
      "forklift": {"ad": "Forklift", "taban": 350, "artis": 1.55, "max": 5},
      "rota":     {"ad": "Rota planlama", "taban": 300, "artis": 1.5, "max": 5}
    },
    "eglence": {
      "koltuk":   {"ad": "Kapasite", "taban": 300, "artis": 1.4, "max": 15},
      "bufe":     {"ad": "Büfe tezgahı", "taban": 250, "artis": 1.45, "max": 10},
      "bakim":    {"ad": "Bakım ekibi", "taban": 400, "artis": 1.6, "max": 5},
      "reklam":   {"ad": "Reklam", "taban": 300, "artis": 1.5, "max": 10},
      "gorevli":  {"ad": "Görevli", "taban": 500, "artis": 1.8, "max_sv": [0, 1, 2, 3, 4, 5]},
      "bufeci":   {"ad": "Büfeci", "taban": 400, "artis": 1.8, "max_sv": [0, 1, 1, 2, 2, 3]},
      "temizlikci": {"ad": "Temizlikçi", "taban": 300, "artis": 1.8, "max_sv": [0, 1, 1, 2, 2, 3]},
      "mudur":    {"ad": "Vardiya müdürü", "taban": 600, "artis": 1, "max": 1}
    },
    "belediye": {
      "zabita":   {"ad": "Zabıta", "taban": 300, "artis": 1.6, "max": 5},
      "temizlik": {"ad": "Temizlik işleri", "taban": 400, "artis": 1.55, "max": 6},
      "saglik":   {"ad": "Sağlık ocağı", "taban": 600, "artis": 1.6, "max": 6},
      "imar":     {"ad": "İmar planı", "taban": 500, "artis": 1.6, "max": 5},
      "park":     {"ad": "Park ve bahçe", "taban": 350, "artis": 1.5, "max": 6}
    }
  },
  "depo_markup": 1.2,
  "market_canli": [0, 30, 45, 60, 80, 100],
  "sikayet_gunluk": 12, "sikayet_maliyet": 25, "sikayet_mutluluk": 0.4,
  "sulama_hizlanma": 0.25, "sulama_verim": 0.05,
  "tam_sefer_bonus": 0.3,
  "tedarik": {
    "satar": {"ciftlik": ["bugday", "misir", "domates", "patates", "sut", "yumurta", "bal", "un", "peynir", "yogurt", "tereyag"],
              "market": ["ekmek", "simit"],
              "depo": ["bugday", "misir", "domates", "patates", "sut", "yumurta", "bal", "un", "peynir", "yogurt", "tereyag", "ekmek", "simit"]},
    "alir":  {"market": ["depo", "ciftlik"], "restoran": ["depo", "ciftlik", "market"],
              "eglence": ["depo", "ciftlik", "market"], "depo": ["ciftlik", "market"]},
    "ihtiyac": {"market": ["domates", "patates", "sut", "yumurta", "bal", "un", "peynir", "yogurt", "tereyag", "ekmek", "simit"],
                "restoran": ["domates", "patates", "sut", "yumurta", "peynir", "yogurt", "tereyag", "bal", "un", "ekmek", "misir"],
                "eglence": ["misir", "ekmek", "peynir", "yogurt"],
                "depo": ["bugday", "misir", "domates", "patates", "sut", "yumurta", "bal", "un", "peynir", "yogurt", "tereyag", "ekmek", "simit"]}
  },
  "bot_ilan": {"bugday": 110, "misir": 80, "domates": 90, "patates": 80, "sut": 150, "yumurta": 100, "bal": 10,
               "un": 80, "peynir": 25, "yogurt": 40, "tereyag": 8, "ekmek": 70, "simit": 40},
  "bot_alim": {"bugday": 120, "misir": 80, "domates": 90, "patates": 80, "sut": 120, "yumurta": 90, "bal": 30,
               "un": 80, "peynir": 50, "yogurt": 60, "tereyag": 20, "ekmek": 80, "simit": 50},
  "botlar": ["Yeşilova", "Karapınar", "Akçakent", "Gölbaşı"],
  "baslangic_para": 1500
}'::jsonb
$$;

create or replace function oyun.a(p text) returns numeric language sql immutable as $$ select (oyun.ayarlar()->>p)::numeric $$;
create or replace function oyun.aj(variadic p text[]) returns jsonb language sql immutable as $$ select oyun.ayarlar() #> p $$;
-- Mevsim: sezonun her haftası bir mevsim (1. hafta ilkbahar ... 4. hafta kış)
create or replace function oyun.mevsim(p_gun int) returns text language sql immutable as $$
  select (array['ilkbahar', 'yaz', 'sonbahar', 'kis'])[((greatest(p_gun, 1) - 1) / 7) % 4 + 1] $$;
create or replace function oyun.ms(p_gun int, p_anahtar text) returns numeric language sql immutable as $$
  select coalesce((oyun.ayarlar() #>> array['mevsimler', oyun.mevsim(p_gun), p_anahtar])::numeric, 1) $$;
create or replace function oyun.ms_talep(p_gun int, p_mal text) returns numeric language sql immutable as $$
  select coalesce((oyun.ayarlar() #>> array['mevsimler', oyun.mevsim(p_gun), 'talep', p_mal])::numeric, 1) $$;

-- Kim kimden ne alabilir: üretici veya Depo'dan, ve sadece işine yarayan malı
create or replace function oyun.tedarik_gecerli(p_alici text, p_satici text, p_mal text) returns boolean language sql immutable as $$
  select coalesce(oyun.aj('tedarik', 'alir', p_alici) ? p_satici, false)
     and coalesce(oyun.aj('tedarik', 'satar', p_satici) ? p_mal, false)
     and coalesce(oyun.aj('tedarik', 'ihtiyac', p_alici) ? p_mal, false)
$$;

-- Deterministik "zar": aynı girdi hep aynı 0..1 sayıyı verir (bot kişilikleri, NPC tepki süreleri)
create or replace function oyun.zar(p text) returns numeric language sql immutable as $$
  select ('x' || substr(md5(p), 1, 8))::bit(32)::bigint / 4294967296.0
$$;

-- Bot kasaba kişilikleri: her bot bir malda uzman (ucuza satar, almaz), bir mala muhtaç (pahalıya da alır)
create or replace function oyun.bot_kisilik(p_bot text) returns jsonb language sql immutable as $$
  select case p_bot
    when 'Yeşilova'  then '{"uzman": ["domates", "patates", "yumurta"], "muhtac": ["peynir", "ekmek", "tereyag"]}'
    when 'Karapınar' then '{"uzman": ["bugday", "misir", "un", "ekmek"], "muhtac": ["sut", "domates", "yogurt"]}'
    when 'Akçakent'  then '{"uzman": ["sut", "peynir", "yogurt", "tereyag"], "muhtac": ["bugday", "yumurta", "bal"]}'
    when 'Gölbaşı'   then '{"uzman": ["yumurta", "bal", "simit"], "muhtac": ["patates", "peynir", "misir"]}'
    else '{"uzman": [], "muhtac": []}' end::jsonb
$$;

-- İşletme gelişimi: veri.gelisim.<anahtar> seviyesi (istasyonlar "ist_<ürün>")
create or replace function oyun.gelisim(p_k uuid, p_rol text, p_anahtar text) returns int language sql stable as $$
  select coalesce((select (veri->'gelisim'->>p_anahtar)::int from oyun.isletmeler where kasaba_id = p_k and rol = p_rol), 0)
$$;
-- Kalıcı eşyalar: oyuncunun kendisine ait (sezonlar arası kalır), vardiya yıldızlarıyla alınır.
-- İşletmeye etkisi: o rolü tutan oyuncunun eşya seviyesi × oran.
create or replace function oyun.esya(p_k uuid, p_rol text, p_anahtar text) returns numeric language sql stable as $$
  select coalesce((select (o.istatistik->'esya'->p_rol->>p_anahtar)::int from oyun.isletmeler i join oyun.oyuncular o on o.id = i.oyuncu_id
                   where i.kasaba_id = p_k and i.rol = p_rol), 0) * coalesce((oyun.aj('esyalar', p_rol, p_anahtar)->>'oran')::numeric, 0) $$;
create or replace function oyun.yildiz_bakiye(p_ist jsonb) returns int language sql immutable as $$
  select coalesce((select sum(value::int) from jsonb_each_text(p_ist) where key like 'yildiz\_%' and key <> 'yildiz_harcanan'), 0)::int
       - coalesce((p_ist->>'yildiz_harcanan')::int, 0) $$;

-- Kademe merdiveni (Eatventure tarzı): her istasyon/makine 1-100 seviye. Eşiklerde yıldız (10/25/50/75/100):
-- 10, 50, 100'de yeni göz; 25 ve 75'te ürün fiyatı ×1,25. Her seviye fiyata +%1, hıza +%2.
create or replace function oyun.kademe(p_k uuid, p_rol text, p_anahtar text) returns int language sql stable as $$
  select coalesce((select (veri->'kademe'->>p_anahtar)::int from oyun.isletmeler where kasaba_id = p_k and rol = p_rol), 1)
$$;
create or replace function oyun.kademe_goz(p_lv int) returns int language sql immutable as $$
  select 1 + (p_lv >= 10)::int + (p_lv >= 50)::int + (p_lv >= 100)::int $$;
create or replace function oyun.kademe_carpan(p_lv int) returns numeric language sql immutable as $$
  select (1 + 0.01 * p_lv) * power(1.25, (p_lv >= 25)::int + (p_lv >= 75)::int)::numeric $$;
-- sadece işletmenin evresinde açılmış istasyonlar (sv ≤ seviye) sayılır
create or replace function oyun.kademe_ort(p_k uuid, p_rol text) returns numeric language sql stable as $$
  select coalesce(avg(oyun.kademe(p_k, p_rol, x.key)), 1) from jsonb_each(coalesce(oyun.aj('kademe', p_rol), '{}')) x
  where coalesce((x.value->>'sv')::int, 1) <= coalesce((select seviye from oyun.isletmeler where kasaba_id = p_k and rol = p_rol), 1) $$;
-- üretim/teslim gibi miktar artışlarında yarım etki (ekonomiyi taşırmasın)
create or replace function oyun.kademe_verim(p_lv int) returns numeric language sql immutable as $$
  select 1 + (oyun.kademe_carpan(p_lv) - 1) * 0.5 $$;
create or replace function oyun.kademe_hiz(p_lv int) returns numeric language sql immutable as $$ select 1 + 0.02 * (p_lv - 1) $$;
-- Market: malın bulunduğu reyonun kademesi
create or replace function oyun.reyon_lv(p_k uuid, p_mal text) returns int language sql stable as $$
  select coalesce((select oyun.kademe(p_k, 'market', x.key) from jsonb_each(oyun.aj('kademe', 'market')) x where x.value->'mallar' ? p_mal limit 1), 1) $$;
-- Çiftlik: açık tarla sayısı (seviye + yeni tarla geliştirmesi + tarla kademesinin gözleri)
create or replace function oyun.tarla_sayi(p_k uuid) returns int language sql stable as $$
  select 3 + 2 * (coalesce((select seviye from oyun.isletmeler where kasaba_id = p_k and rol = 'ciftlik'), 1) - 1) + oyun.gelisim(p_k, 'ciftlik', 'ek_tarla')
       + oyun.kademe_goz(oyun.kademe(p_k, 'ciftlik', 'tarla')) - 1 $$;
-- Depo: kamyon sayısı (seviye + yeni kamyon + motor kademesinin gözleri) ve kasa kapasitesi (rampa kademesi)
create or replace function oyun.kamyon_sayi(p_k uuid) returns int language sql stable as $$
  select coalesce((select seviye from oyun.isletmeler where kasaba_id = p_k and rol = 'depo'), 1) + oyun.gelisim(p_k, 'depo', 'filo')
       + oyun.kademe_goz(oyun.kademe(p_k, 'depo', 'kamyon')) - 1 $$;
create or replace function oyun.kamyon_kap(p_k uuid) returns int language sql stable as $$
  select (round((60 + 40 * (coalesce((select seviye from oyun.isletmeler where kasaba_id = p_k and rol = 'depo'), 1) - 1) + 20 * oyun.gelisim(p_k, 'depo', 'kasa'))
         * (1 + 0.01 * (oyun.kademe(p_k, 'depo', 'rampa') - 1))) + 20 * (oyun.kademe_goz(oyun.kademe(p_k, 'depo', 'rampa')) - 1))::int $$;

-- Restoran yemek fiyat çarpanı: istasyon seviyesi başına %10
create or replace function oyun.yemek_carpan(p_k uuid, p_yemek text) returns numeric language sql stable as $$
  -- tarif ustalığı (+%10/sv) ve uzmanlık (seçilen gruptaki yemekler +%20)
  select (1 + 0.1 * oyun.gelisim(p_k, 'restoran', 'ist_' || p_yemek))
    -- yemeğin piştiği istasyonun kademesi
    * oyun.kademe_carpan(oyun.kademe(p_k, 'restoran', coalesce(oyun.aj('yemekler', p_yemek, 'ist') #>> '{}', 'ocak')))
    + case when (select veri->>'uzmanlik' from oyun.isletmeler where kasaba_id = p_k and rol = 'restoran') = oyun.aj('yemekler', p_yemek, 'grup') #>> '{}'
           then oyun.a('uzmanlik_fiyat') else 0 end
$$;

-- Oyuncu ustalık seviyesi (XP'den): 1. sv 0, 2. sv 100, 3. sv 300, 4. sv 600 ... XP
create or replace function oyun.usta_sv(p_xp numeric) returns int language sql immutable as $$
  select floor((sqrt(1 + 8 * greatest(coalesce(p_xp, 0), 0) / 100.0) - 1) / 2)::int + 1
$$;

-- Test için zaman: SET kasaba.simdi = '...' ile değiştirilebilir
create or replace function oyun.simdi() returns timestamptz language sql stable as $$
  select coalesce(nullif(current_setting('kasaba.simdi', true), '')::timestamptz, now())
$$;

create or replace function oyun.sure(p_k oyun.kasabalar, p_dk numeric) returns interval language sql immutable as $$
  select make_interval(secs => p_dk * 60 / greatest(p_k.hiz, 0.01))
$$;

create or replace function oyun.taban(p_mal text) returns numeric language sql stable as $$
  select taban from oyun.mallar where mal = p_mal
$$;

create or replace function oyun.mal_ad(p_mal text) returns text language sql stable as $$
  select coalesce((select ad from oyun.mallar where mal = p_mal), p_mal)
$$;

create or replace function oyun.rol_ad(p_rol text) returns text language sql immutable as $$
  select case p_rol when 'ciftlik' then 'Çiftlik' when 'depo' then 'Depo' when 'market' then 'Market'
    when 'restoran' then 'Restoran' when 'eglence' then 'Eğlence' when 'belediye' then 'Belediye' when 'gumruk' then 'Gümrük' when 'proje' then 'Şantiye' else coalesce(p_rol, 'Gümrük') end
$$;

-- =====================================================================
-- YARDIMCILAR
-- =====================================================================
create or replace function oyun.stok(p_k uuid, p_rol text, p_mal text) returns numeric language sql stable as $$
  select coalesce((select miktar from oyun.stok where kasaba_id = p_k and rol = p_rol and mal = p_mal), 0)
$$;

create or replace function oyun.stok_ekle(p_k uuid, p_rol text, p_mal text, p_miktar numeric) returns void language plpgsql as $$
begin
  if p_miktar = 0 then return; end if;
  insert into oyun.stok (kasaba_id, rol, mal, miktar) values (p_k, p_rol, p_mal, round(greatest(p_miktar, 0), 3))
  on conflict (kasaba_id, rol, mal) do update set miktar = round(greatest(oyun.stok.miktar + p_miktar, 0), 3);
end $$;

create or replace function oyun.stok_dus(p_k uuid, p_rol text, p_mal text, p_miktar numeric) returns void language plpgsql as $$
begin
  if oyun.stok(p_k, p_rol, p_mal) < p_miktar - 0.0001 then
    raise exception 'Yeterli % yok (elde %, gereken %)', oyun.mal_ad(p_mal), floor(oyun.stok(p_k, p_rol, p_mal)), p_miktar;
  end if;
  perform oyun.stok_ekle(p_k, p_rol, p_mal, -p_miktar);
end $$;

create or replace function oyun.para(p_k uuid, p_rol text, p_miktar numeric) returns void language plpgsql as $$
begin
  if p_rol = 'belediye' then
    update oyun.kasabalar set kasa = round(kasa + p_miktar, 2) where id = p_k;
  else
    update oyun.isletmeler set para = round(para + p_miktar, 2) where kasaba_id = p_k and rol = p_rol;
  end if;
end $$;

create or replace function oyun.harca(p_k uuid, p_rol text, p_miktar numeric) returns void language plpgsql as $$
declare v numeric;
begin
  if p_rol = 'belediye' then select kasa into v from oyun.kasabalar where id = p_k;
  else select para into v from oyun.isletmeler where kasaba_id = p_k and rol = p_rol; end if;
  if v < p_miktar then raise exception 'Paran yetmiyor (gereken % ₺, elde % ₺)', round(p_miktar), round(v); end if;
  perform oyun.para(p_k, p_rol, -p_miktar);
end $$;

-- Satış geliri: vergi Belediye kasasına, kalanı işletmeye
create or replace function oyun.gelir(p_k uuid, p_rol text, p_tutar numeric) returns void language plpgsql as $$
declare v_vergi numeric;
begin
  if p_tutar <= 0 then return; end if;
  select vergi into v_vergi from oyun.kasabalar where id = p_k;
  if p_rol = 'belediye' then perform oyun.para(p_k, 'belediye', p_tutar); return; end if;
  perform oyun.para(p_k, p_rol, p_tutar * (1 - v_vergi));
  update oyun.kasabalar set kasa = round(kasa + p_tutar * v_vergi, 2),
    gunluk = jsonb_set(gunluk, '{vergi}', to_jsonb(round(coalesce((gunluk->>'vergi')::numeric, 0) + p_tutar * v_vergi, 2)))
  where id = p_k;
  perform oyun.sayac(p_k, 'gelir_' || p_rol, p_tutar);
end $$;

create or replace function oyun.sayac(p_k uuid, p_ad text, p_miktar numeric) returns void language sql as $$
  update oyun.kasabalar set gunluk = jsonb_set(gunluk, array[p_ad], to_jsonb(round(coalesce((gunluk->>p_ad)::numeric, 0) + p_miktar, 2))),
    hafta = case when hafta->'ilerleme' ? p_ad
      then jsonb_set(hafta, array['ilerleme', p_ad], to_jsonb(round(coalesce((hafta->'ilerleme'->>p_ad)::numeric, 0) + p_miktar, 2))) else hafta end,
    olay = case when olay->>'anahtar' = p_ad and not coalesce((olay->>'bitti')::boolean, true)
      then jsonb_set(olay, '{ilerleme}', to_jsonb(round(coalesce((olay->>'ilerleme')::numeric, 0) + p_miktar, 2))) else olay end
  where id = p_k
$$;

-- Çiftliğin süt kalitesi fiyat çarpanı: 20 → 0,8 · 60 → 1 · 100 → 1,2
create or replace function oyun.kalite_carpan(p_k uuid) returns numeric language sql stable as $$
  select 1 + (coalesce((veri->>'kalite')::numeric, 60) - 60) / 200 from oyun.isletmeler where kasaba_id = p_k and rol = 'ciftlik'
$$;

-- Kasabada şu an süren olay bu mu? (çözülmüş ya da süresi bitmiş olay etkisizdir)
create or replace function oyun.olay_var(p_k oyun.kasabalar, p_tur text) returns boolean language sql stable as $$
  select coalesce(p_k.olay->>'tur' = p_tur and not coalesce((p_k.olay->>'bitti')::boolean, true), false)
$$;
-- Yollardaki gecikme: kar yağışı ve kamyoncu grevi
create or replace function oyun.yol_carpan(p_k oyun.kasabalar) returns numeric language sql stable as $$
  select (case when p_k.hava = 'kar' then 1.3 else 1 end) * (case when oyun.olay_var(p_k, 'grev') then 1.8 else 1 end)
$$;


-- =====================================================================
-- KASABA PROJESİ: Belediye seçer, herkes para ve mal verir (mallar Depo kamyonuyla şantiyeye gider)
-- =====================================================================
create or replace function oyun.proje_seviye(p_k oyun.kasabalar, p_tur text) returns int language sql stable as $$
  select coalesce((p_k.proje->'biten'->>p_tur)::int, 0) + case when p_k.proje->>'tur' = p_tur then coalesce((p_k.proje->>'asama')::int, 0) else 0 end
$$;
create or replace function oyun.proje_toplam(p_k oyun.kasabalar) returns int language sql stable as $$
  select coalesce((select sum(value::int) from jsonb_each_text(coalesce(p_k.proje->'biten', '{}'))), 0)::int + coalesce((p_k.proje->>'asama')::int, 0)
$$;
-- aktif aşamanın ihtiyacı (yoksa null)
create or replace function oyun.proje_asama(p_k oyun.kasabalar) returns jsonb language sql stable as $$
  select oyun.aj('projeler', p_k.proje->>'tur', 'asamalar') -> coalesce((p_k.proje->>'asama')::int, 0)
$$;
-- bir mal için daha ne kadar gerekiyor (yolda olanlar düşülür)
create or replace function oyun.proje_kalan(p_k oyun.kasabalar, p_mal text) returns numeric language sql stable as $$
  select greatest(0, coalesce((oyun.proje_asama(p_k)->'mallar'->>p_mal)::numeric, 0) - coalesce((p_k.proje->'mallar'->>p_mal)::numeric, 0)
    - coalesce((select sum(miktar) from oyun.siparisler where kasaba_id = p_k.id and alici = 'proje' and mal = p_mal and durum in ('hazir', 'yolda')), 0))
$$;

create or replace function oyun.proje_kontrol(p_k uuid, p_zaman timestamptz) returns void language plpgsql as $$
declare k oyun.kasabalar; a jsonb; c jsonb; v_n int; v_asama int;
begin
  select * into k from oyun.kasabalar where id = p_k for update;
  a := oyun.proje_asama(k);
  if a is null then return; end if;
  if coalesce((k.proje->>'para')::numeric, 0) < (a->>'para')::numeric then return; end if;
  if exists (select 1 from jsonb_each_text(a->'mallar') m where coalesce((k.proje->'mallar'->>m.key)::numeric, 0) < m.value::numeric) then return; end if;
  c := oyun.aj('projeler', k.proje->>'tur');
  v_n := jsonb_array_length(c->'asamalar');
  v_asama := coalesce((k.proje->>'asama')::int, 0) + 1;
  update oyun.kasabalar set mutluluk = least(100, mutluluk + oyun.a('proje_asama_odul')),
    proje = case when v_asama >= v_n
      then jsonb_build_object('biten', coalesce(proje->'biten', '{}') || jsonb_build_object(proje->>'tur', v_n), 'son', proje->>'tur')
      else proje || jsonb_build_object('asama', v_asama, 'para', 0, 'mallar', '{}'::jsonb) end
    where id = p_k;
  perform oyun.sayac(p_k, 'proje_asama', 1);
  if v_asama >= v_n then
    perform oyun.akis_ekle(p_k, 'belediye', format('🎉 %s %s tamamlandı! Kasaba bayram havasında. Belediye yeni bir proje seçebilir.', c->>'emoji', c->>'ad'), p_zaman);
  else
    perform oyun.akis_ekle(p_k, 'belediye', format('🏗️ %s: "%s" aşaması bitti! Sırada "%s".', c->>'ad', a->>'ad', c->'asamalar'->v_asama->>'ad'), p_zaman);
  end if;
end $$;

-- NPC'ler de projeye katkı verir: Belediye kasadan, üreticiler ellerindeki maldan, zenginleşen işletmeler bağışla
-- Enerji: zamanla dolar, canlı oyunda harcanır
create or replace function oyun.enerji_simdi(p_o oyun.oyuncular, p_zaman timestamptz) returns numeric language sql stable as $$
  select greatest(p_o.enerji, least(oyun.a('enerji_max'), p_o.enerji + extract(epoch from (p_zaman - p_o.enerji_t))::numeric / 60 / oyun.a('enerji_dk'))) $$;
create or replace function oyun.enerji_harca(p_oid uuid, p_miktar numeric, p_zaman timestamptz) returns void language plpgsql as $$
declare o oyun.oyuncular; v numeric;
begin
  select * into o from oyun.oyuncular where id = p_oid for update;
  v := oyun.enerji_simdi(o, p_zaman);
  if v < p_miktar - 0.0001 then raise exception 'Enerjin bitti ⚡ Biraz dinlen ya da reklam izle.'; end if;
  update oyun.oyuncular set enerji = v - p_miktar, enerji_t = p_zaman where id = p_oid;
end $$;

-- Vardiya: oyuncunun şu anki canlı oturumunda kazandığı (özet ekranı ve reklamla ikiye katlama için)
create or replace function oyun.vardiya_ekle(p_oid uuid, p_rol text, p_kazanc numeric, p_n numeric) returns void language sql as $$
  update oyun.oyuncular set vardiya = case when vardiya->>'rol' = p_rol and not coalesce((vardiya->>'kat')::boolean, false)
      then vardiya || jsonb_build_object('kazanc', round(coalesce((vardiya->>'kazanc')::numeric, 0) + p_kazanc, 2), 'n', coalesce((vardiya->>'n')::numeric, 0) + p_n)
      else jsonb_build_object('rol', p_rol, 'kazanc', round(p_kazanc, 2), 'n', p_n, 'bas', now(), 'kat', false) end
  where id = p_oid $$;

-- Vardiya becerisi: mükemmel sayısı, en iyi kombo, kızgın müşteri ve eleştirmen → vardiya istatistiği ve işletme itibarı (1-5)
create or replace function oyun.vardiya_beceri(p_oid uuid, p_k uuid, p_rol text, p_arg jsonb) returns void language plpgsql as $$
declare v_m int := greatest(0, least(20, coalesce((p_arg->>'m')::int, 0)));
  v_kiz int := greatest(0, least(10, coalesce((p_arg->>'kizgin')::int, 0)));
  v_it numeric; o oyun.oyuncular;
begin
  select * into o from oyun.oyuncular where id = p_oid;
  select coalesce((veri->>'itibar')::numeric, 3) into v_it from oyun.isletmeler where kasaba_id = p_k and rol = p_rol;
  v_it := v_it + v_m * oyun.a('itibar_mukemmel') - v_kiz * oyun.a('itibar_kizgin');
  if p_arg->'elestirmen' is not null and o.vardiya->>'rol' = p_rol and not coalesce((o.vardiya->>'elestirmen')::boolean, false) then
    v_it := v_it + case when (p_arg->>'elestirmen')::boolean then oyun.a('itibar_elestirmen') else -oyun.a('itibar_elestirmen') * 0.7 end;
    update oyun.oyuncular set vardiya = vardiya || '{"elestirmen": true}' where id = p_oid;
    perform oyun.akis_ekle(p_k, p_rol, case when (p_arg->>'elestirmen')::boolean
      then format('🧐 %s eleştirmenden tam not aldı! İtibar yükseldi.', oyun.rol_ad(p_rol)) else format('🧐 Eleştirmen %s için pek iyi yazmadı, itibar düştü.', oyun.rol_ad(p_rol)) end);
  end if;
  update oyun.isletmeler set veri = veri || jsonb_build_object('itibar', round(least(5, greatest(1, v_it)), 3)) where kasaba_id = p_k and rol = p_rol;
  update oyun.oyuncular set vardiya = vardiya || jsonb_build_object('mukemmel', coalesce((vardiya->>'mukemmel')::int, 0) + v_m,
    'kombo', greatest(coalesce((vardiya->>'kombo')::int, 0), least(coalesce((p_arg->>'kombo')::int, 0), coalesce((vardiya->>'n')::int, 0))))
    where id = p_oid and vardiya->>'rol' = p_rol;
end $$;

-- Oyuncuya ustalık XP'si (vardiyasız işler için: hasat, toplama, teslim, karar...)
create or replace function oyun.xp_ekle(p_oid uuid, p_n numeric) returns void language sql as $$
  update oyun.oyuncular set istatistik = istatistik || jsonb_build_object('xp', coalesce((istatistik->>'xp')::numeric, 0) + p_n) where id = p_oid
$$;

-- Pazar tahtası: kasabalıların günlük özel siparişleri (Çiftlik). Seviyede açılmış mallardan 1-3 kalem, ödül taban değerin üstünde.
create or replace function oyun.pazar_yenile(p_k uuid) returns void language plpgsql as $$
declare v_sv int; v_liste jsonb := '[]'; v_mallar jsonb; v_deger numeric; v_mal text; v_n int; i int; j int;
  v_aday text[];
begin
  select seviye into v_sv from oyun.isletmeler where kasaba_id = p_k and rol = 'ciftlik';
  select array_agg(m) into v_aday from jsonb_array_elements_text(oyun.aj('tedarik', 'satar', 'ciftlik')) m
    where coalesce((oyun.aj('tarla', m, 'sv') #>> '{}')::int, (select min((h.value->>'sv')::int) from jsonb_each(oyun.aj('hayvan')) h where h.value->>'urun' = m), 1) <= v_sv
       or m in ('peynir', 'yogurt', 'tereyag', 'un');
  for i in 1..3 loop
    v_mallar := '{}'; v_deger := 0;
    for j in 1..(1 + floor(random() * least(3, 1 + v_sv / 2))::int) loop
      v_mal := v_aday[1 + floor(random() * array_length(v_aday, 1))::int];
      v_n := (5 + floor(random() * 8)::int) * (1 + v_sv / 2);
      v_mallar := v_mallar || jsonb_build_object(v_mal, coalesce((v_mallar->>v_mal)::int, 0) + v_n);
    end loop;
    select sum(oyun.taban(x.key) * x.value::numeric) into v_deger from jsonb_each_text(v_mallar) x;
    v_liste := v_liste || jsonb_build_array(jsonb_build_object('kim', oyun.aj('pazar_kisiler') ->> floor(random() * jsonb_array_length(oyun.aj('pazar_kisiler')))::int,
      'mallar', v_mallar, 'odul', round(v_deger * oyun.a('pazar_odul')), 'tamam', false));
  end loop;
  update oyun.isletmeler set veri = veri || jsonb_build_object('pazar', v_liste) where kasaba_id = p_k and rol = 'ciftlik';
end $$;

create or replace function oyun.itibar_c(p_k uuid, p_rol text) returns numeric language sql stable as $$
  select 1 + oyun.a('itibar_etki') * (coalesce((select (veri->>'itibar')::numeric from oyun.isletmeler where kasaba_id = p_k and rol = p_rol), 3) - 3) $$;

-- Nakliye ihaleleri (Depo): dış firmaların günlük taşıma işleri. Bir kamyonu saatlerce bağlar, ödülü peşin.
create or replace function oyun.ihale_yenile(p_k uuid) returns void language plpgsql as $$
declare v_sv int; v_liste jsonb := '[]'; v_dk int; i int;
begin
  select seviye into v_sv from oyun.isletmeler where kasaba_id = p_k and rol = 'depo';
  for i in 1..3 loop
    v_dk := (array[60, 120, 180, 240])[1 + floor(random() * 4)::int];
    v_liste := v_liste || jsonb_build_array(jsonb_build_object(
      'yer', oyun.aj('ihale_yerler') ->> floor(random() * jsonb_array_length(oyun.aj('ihale_yerler')))::int,
      'yuk', oyun.aj('ihale_yukler') ->> floor(random() * jsonb_array_length(oyun.aj('ihale_yukler')))::int,
      'dk', v_dk, 'odul', round((70 + 35 * coalesce(v_sv, 1)) * v_dk / 60.0 * (0.85 + random()::numeric * 0.3), -1), 'tamam', false));
  end loop;
  update oyun.isletmeler set veri = veri || jsonb_build_object('ihale', v_liste) where kasaba_id = p_k and rol = 'depo';
end $$;

-- Belediye festivali: kasadaki fazla parayı kasabaya geri döndüren tekrarlanabilir harcama
create or replace function oyun.festival_ucret(p_k oyun.kasabalar) returns numeric language sql stable as $$
  select round(oyun.a('festival_taban') + oyun.a('festival_kisi') * p_k.nufus, -2) $$;
create or replace function oyun.festival_hazir(p_k oyun.kasabalar) returns timestamptz language sql stable as $$
  select coalesce((p_k.hafta->>'festival_son')::timestamptz + oyun.sure(p_k, oyun.a('festival_ara_dk')::int), '-infinity'::timestamptz) $$;
create or replace function oyun.festival_yap(p_k oyun.kasabalar, p_zaman timestamptz, p_kim text) returns void language plpgsql as $$
declare v numeric := oyun.festival_ucret(p_k);
begin
  update oyun.kasabalar set kasa = kasa - v, mutluluk = least(100, mutluluk + oyun.a('festival_mutluluk')),
    hafta = coalesce(hafta, '{}') || jsonb_build_object('festival_son', p_zaman,
      'bayram_bitis', greatest(coalesce((hafta->>'bayram_bitis')::timestamptz, p_zaman), p_zaman + oyun.sure(p_k, oyun.a('festival_dk')::int)))
    where id = p_k.id;
  perform oyun.sayac(p_k.id, 'festival', 1);
  perform oyun.akis_ekle(p_k.id, 'belediye', format('🎉 %s kasaba festivali düzenledi (%s ₺). 6 saat bayram: eğlenceye, markete, restorana kalabalık geliyor!', p_kim, round(v)), p_zaman);
end $$;

create or replace function oyun.npc_proje(p_k oyun.kasabalar, p_zaman timestamptz) returns void language plpgsql as $$
declare r record; m record; a jsonb; v numeric; v_tur text;
begin
  if p_k.proje->>'tur' is null then
    if p_k.gun >= 3 and not oyun.aktif(p_k.id, 'belediye', p_zaman) then
      select key into v_tur from jsonb_each(oyun.aj('projeler')) where not coalesce(p_k.proje->'biten', '{}') ? key order by random() limit 1;
      if v_tur is not null then
        update oyun.kasabalar set proje = coalesce(proje, '{}') || jsonb_build_object('tur', v_tur, 'asama', 0, 'para', 0, 'mallar', '{}'::jsonb, 'baslangic', p_zaman) where id = p_k.id;
        perform oyun.akis_ekle(p_k.id, 'belediye', format('Kaymakam kasaba projesi olarak %s %s yapılmasına karar verdi. Herkes katkı verebilir!',
          oyun.aj('projeler', v_tur, 'emoji') #>> '{}', oyun.aj('projeler', v_tur, 'ad') #>> '{}'), p_zaman);
      end if;
    end if;
    return;
  end if;
  a := oyun.proje_asama(p_k);
  if a is null then return; end if;
  for r in select rol, para from oyun.isletmeler where kasaba_id = p_k.id loop
    continue when oyun.aktif(p_k.id, r.rol, p_zaman);
    -- para
    v := (a->>'para')::numeric - coalesce((p_k.proje->>'para')::numeric, 0);
    if v > 0 then
      v := least(v, case when r.rol = 'belediye' then greatest(0, p_k.kasa - 3000) * 0.2 else greatest(0, r.para - 5000) * 0.1 end);
      if v >= 50 then
        perform oyun.para(p_k.id, r.rol, -v);
        update oyun.kasabalar set proje = jsonb_set(proje, '{para}', to_jsonb(round(coalesce((proje->>'para')::numeric, 0) + v))) where id = p_k.id;
        select * into p_k from oyun.kasabalar where id = p_k.id;
      end if;
    end if;
    -- mal (üreticiler ve Depo)
    continue when r.rol not in ('ciftlik', 'market', 'depo');
    for m in select key as mal from jsonb_each(a->'mallar') loop
      v := floor(least(oyun.proje_kalan(p_k, m.mal), greatest(oyun.stok(p_k.id, r.rol, m.mal) * 0.3, least(oyun.stok(p_k.id, r.rol, m.mal), 5))));
      continue when v < least(5, oyun.proje_kalan(p_k, m.mal)) or v < 1;
      perform oyun.stok_dus(p_k.id, r.rol, m.mal, v);
      insert into oyun.siparisler (kasaba_id, alici, satici, kaynak, mal, miktar, birim_fiyat, durum, olusturma, hazir_zaman)
      values (p_k.id, 'proje', r.rol, 'kasaba', m.mal, v, 0, 'hazir', p_zaman, p_zaman);
    end loop;
  end loop;
  perform oyun.proje_kontrol(p_k.id, p_zaman);
end $$;

-- Eğlence canlı etkinlik günlük sınırı: mekan kapasitesi ama kasabanın nüfusu ve çevreden gelenlerle sınırlı
create or replace function oyun.eglence_canli_kap(p_k oyun.kasabalar) returns int language sql stable as $$
  select floor(least(
    (oyun.aj('mekanlar', coalesce(i.veri->>'mekan', 'sinema'), 'kapasite') #>> '{}')::numeric * (oyun.aj('eglence_sv')->>i.seviye)::numeric
      * (1 + 0.1 * coalesce((i.veri->'gelisim'->>'koltuk')::int, 0)),
    (20 + 0.25 * p_k.nufus + 10 * i.seviye) * (1 + 0.1 * coalesce((i.veri->'gelisim'->>'koltuk')::int, 0))) * (1 + 0.1 * oyun.proje_seviye(p_k, 'stadyum')))::int
  from oyun.isletmeler i where i.kasaba_id = p_k.id and i.rol = 'eglence'
$$;

-- Kriz olayı başlat: herkesin birlikte çözeceği bir ortak hedefle
create or replace function oyun.olay_baslat(p_k uuid, p_zaman timestamptz, p_tur text default null) returns void language plpgsql as $$
declare k oyun.kasabalar; v_tur text := p_tur; c jsonb;
begin
  select * into k from oyun.kasabalar where id = p_k;
  if v_tur is null then select key into v_tur from jsonb_each(oyun.aj('olaylar')) order by random() limit 1; end if;
  c := oyun.aj('olaylar', v_tur);
  update oyun.kasabalar set olay = jsonb_build_object('tur', v_tur, 'ad', c->>'ad', 'metin', c->>'metin', 'anahtar', c->>'anahtar',
    'hedef_ad', c->>'hedef_ad', 'hedef', greatest(10, round(k.nufus * (c->>'kisi')::numeric / 5) * 5), 'ilerleme', 0,
    'baslangic', p_zaman, 'bitis', p_zaman + oyun.sure(k, oyun.a('olay_dk')), 'bitti', false) where id = p_k;
  perform oyun.akis_ekle(p_k, null, format('⚠️ %s! %s', c->>'ad', c->>'metin'), p_zaman);
end $$;

-- Olay çözüldü mü, süresi doldu mu?
create or replace function oyun.olay_kontrol(p_k uuid, p_zaman timestamptz) returns void language plpgsql as $$
declare k oyun.kasabalar;
begin
  select * into k from oyun.kasabalar where id = p_k;
  if k.olay = '{}'::jsonb or coalesce((k.olay->>'bitti')::boolean, true) then return; end if;
  if (k.olay->>'ilerleme')::numeric >= (k.olay->>'hedef')::numeric then
    update oyun.kasabalar set olay = olay || '{"bitti": true, "sonuc": "cozuldu"}', kasa = kasa + oyun.a('olay_odul'), mutluluk = least(100, mutluluk + 4) where id = p_k;
    perform oyun.akis_ekle(p_k, null, format('🎉 %s birlikte atlatıldı! Kasabaya %s ₺ yardım geldi, herkes rahatladı.', k.olay->>'ad', oyun.a('olay_odul')), p_zaman);
  elsif (k.olay->>'bitis')::timestamptz <= p_zaman then
    update oyun.kasabalar set olay = olay || '{"bitti": true, "sonuc": "kacti"}', mutluluk = greatest(0, mutluluk - 6) where id = p_k;
    perform oyun.akis_ekle(p_k, null, format('%s zor geçti, halk kırgın (-6 mutluluk).', k.olay->>'ad'), p_zaman);
  end if;
end $$;

-- Haftalık kasaba hedefi: 3 ortak hedef, dünkü tempoya göre biraz zorlayıcı. Hepsi tutarsa ödül ve 1 günlük bayram.
create or replace function oyun.hafta_yeni(p_k uuid, p_zaman timestamptz) returns void language plpgsql as $$
declare k oyun.kasabalar; h jsonb; v_hedefler jsonb := '[]'; v_ilerleme jsonb := '{}'; v_zorluk numeric;
begin
  select * into k from oyun.kasabalar where id = p_k;
  -- tutan haftadan sonra hedefler %15 zorlaşır, tutmayınca biraz kolaylaşır (en az 1)
  v_zorluk := coalesce((k.hafta->>'zorluk')::numeric, 1);
  if k.hafta ? 'tamam' then
    v_zorluk := case when (k.hafta->>'tamam')::boolean then v_zorluk * (1 + oyun.a('hafta_zorlasma')) else greatest(1, v_zorluk * 0.9) end;
  end if;
  for h in select x from jsonb_array_elements(oyun.aj('hafta_hedefleri')) x
           where x->>'anahtar' <> 'sikayet' or exists (select 1 from oyun.isletmeler where kasaba_id = p_k and rol = 'belediye' and oyuncu_id is not null)
           order by random() limit 3 loop
    v_hedefler := v_hedefler || jsonb_build_object('anahtar', h->>'anahtar', 'ad', h->>'ad',
      'hedef', greatest((h->>'en_az')::numeric, round(k.nufus * coalesce((h->>'kisi')::numeric, 0) * 7 * 1.25 * v_zorluk / 10) * 10));
    v_ilerleme := v_ilerleme || jsonb_build_object(h->>'anahtar', 0);
  end loop;
  update oyun.kasabalar set hafta = jsonb_build_object('no', coalesce((hafta->>'no')::int, 0) + 1, 'bitis_gun', k.gun + 7,
    'hedefler', v_hedefler, 'ilerleme', v_ilerleme, 'odul', round(oyun.a('hafta_odul') * v_zorluk), 'tamam', false, 'zorluk', round(v_zorluk, 3),
    'bayram_bitis', hafta->'bayram_bitis') where id = p_k;
  perform oyun.akis_ekle(p_k, null, 'Yeni haftanın kasaba hedefleri belli oldu. Hepsi tutarsa kasabada bayram var!', p_zaman);
end $$;

create or replace function oyun.hafta_kontrol(p_k uuid, p_zaman timestamptz) returns void language plpgsql as $$
declare k oyun.kasabalar;
begin
  select * into k from oyun.kasabalar where id = p_k;
  if k.hafta = '{}'::jsonb or k.hafta->'hedefler' is null then perform oyun.hafta_yeni(p_k, p_zaman); return; end if;
  if not (k.hafta->>'tamam')::boolean and not exists (select 1 from jsonb_array_elements(k.hafta->'hedefler') h
       where coalesce((k.hafta->'ilerleme'->>(h->>'anahtar'))::numeric, 0) < (h->>'hedef')::numeric) then
    update oyun.kasabalar set kasa = kasa + (hafta->>'odul')::numeric, mutluluk = least(100, mutluluk + 5),
      hafta = hafta || jsonb_build_object('tamam', true, 'bayram_bitis', p_zaman + oyun.sure(k, 1440)) where id = p_k;
    perform oyun.akis_ekle(p_k, null, format('Haftalık hedefler tuttu! Kasabaya %s ₺ ödül ve 1 gün bayram.', k.hafta->>'odul'), p_zaman);
  end if;
  if k.gun >= (k.hafta->>'bitis_gun')::int then perform oyun.hafta_yeni(p_k, p_zaman); end if;
end $$;

create or replace function oyun.akis_ekle(p_k uuid, p_rol text, p_metin text, p_zaman timestamptz default null) returns void language sql as $$
  insert into oyun.akis (kasaba_id, rol, metin, zaman) values (p_k, p_rol, p_metin, coalesce(p_zaman, oyun.simdi()))
$$;

-- Rol bir oyuncu tarafından aktif yönetiliyor mu? (48 saat girmeyen oyuncunun rolünü NPC devralır)
create or replace function oyun.aktif(p_k uuid, p_rol text, p_zaman timestamptz default null) returns boolean language sql stable as $$
  select exists (
    select 1 from oyun.isletmeler i join oyun.oyuncular o on o.id = i.oyuncu_id
    where i.kasaba_id = p_k and i.rol = p_rol
      and o.son_gorulme > coalesce(p_zaman, oyun.simdi()) - make_interval(hours => oyun.a('npc_devral_saat')::int)
      -- oyuncu oyunda ama bu rolüne 8 saattir hiç dokunmadıysa NPC yardım eder (iki rol alıp birini unutan)
      and coalesce(i.son_aktif, '-infinity') > coalesce(p_zaman, oyun.simdi()) - make_interval(hours => oyun.a('npc_devral_saat')::int)
  )
$$;

create or replace function oyun.seviye(p_k uuid, p_rol text) returns int language sql stable as $$
  select seviye from oyun.isletmeler where kasaba_id = p_k and rol = p_rol
$$;

create or replace function oyun.altyapi(p_k oyun.kasabalar) returns numeric language sql stable as $$
  select 1 - oyun.a('altyapi_etkisi') * (1 - least(1, p_k.hizmet * oyun.a('hizmet_kisi') / greatest(p_k.nufus, 1)))
$$;

create or replace function oyun.yukseltme_maliyet(p_sv int) returns numeric language sql immutable as $$
  select round(oyun.a('yukseltme_taban') * power(oyun.a('yukseltme_artis'), p_sv - 1))
$$;

create or replace function oyun.konut_maliyet(p_konut int) returns numeric language sql immutable as $$
  select round(oyun.a('konut_maliyet') * power(oyun.a('konut_artis'), p_konut))
$$;

create or replace function oyun.servet(p_k uuid) returns numeric language sql stable as $$
  select k.kasa + coalesce((select sum(para + yatirim * 0.7) from oyun.isletmeler where kasaba_id = k.id), 0)
       + k.konut * oyun.a('konut_maliyet') + k.hizmet * oyun.a('hizmet_maliyet')
  from oyun.kasabalar k where k.id = p_k
$$;

create or replace function oyun.puan(p_k uuid) returns numeric language sql stable as $$
  select round(k.nufus * k.mutluluk / 10 + oyun.servet(k.id) / 50) from oyun.kasabalar k where k.id = p_k
$$;

create or replace function oyun.buyume(p_m numeric) returns numeric language sql immutable as $$
  select case
    when p_m <= 20 then -0.2 + (p_m / 20) * 0.05
    when p_m <= 50 then -0.15 + ((p_m - 20) / 30) * 0.15
    when p_m <= 70 then ((p_m - 50) / 20) * 0.10
    else 0.10 + ((least(p_m, 100) - 70) / 30) * 0.15 end
$$;

-- =====================================================================
-- SİPARİŞ TESLİMİ (zamanı gelen siparişleri sonuçlandır)
-- =====================================================================
create or replace function oyun.teslimleri_isle(p_k uuid, p_zaman timestamptz) returns void language plpgsql as $$
declare s record; v_ucret numeric;
begin
  for s in select * from oyun.siparisler where kasaba_id = p_k and durum = 'yolda' and teslim_zaman <= p_zaman order by teslim_zaman loop
    if s.alici = 'proje' then
      -- kasaba projesine katkı: şantiyeye ulaştı; nakliyeyi Belediye öder
      update oyun.kasabalar set proje = jsonb_set(proje, array['mallar', s.mal], to_jsonb(coalesce((proje->'mallar'->>s.mal)::numeric, 0) + s.miktar))
        where id = p_k and proje->>'tur' is not null;
      v_ucret := s.miktar * oyun.taban(s.mal) * oyun.a('depo_ucret');
      perform oyun.para(p_k, 'belediye', -v_ucret);
      if s.nakliye = 'depo' then perform oyun.gelir(p_k, 'depo', v_ucret * oyun.itibar_c(p_k, 'depo')); end if;
      update oyun.siparisler set durum = 'teslim' where id = s.id;
      perform oyun.sayac(p_k, 'teslim', s.miktar);
      perform oyun.akis_ekle(p_k, s.satici, format('🏗️ Şantiyeye ulaştı: %s %s (%s).', s.miktar, oyun.mal_ad(s.mal), oyun.rol_ad(s.satici)), s.teslim_zaman);
      perform oyun.proje_kontrol(p_k, s.teslim_zaman);
      continue;
    end if;
    if s.alici = 'gumruk' then
      -- ihracat: mal kapıdaki Gümrük'e ulaştı, bölge pazarında ilan açılır; nakliyeyi satıcı öder
      insert into oyun.ilanlar (bolge, kasaba_id, satici_rol, bot_ad, mal, miktar, fiyat, olusturma, bitis)
      select 'ic-anadolu', p_k, s.satici, k.ad, s.mal, s.miktar, s.birim_fiyat, s.teslim_zaman, s.teslim_zaman + oyun.sure(k, 2880)
        from oyun.kasabalar k where k.id = p_k;
      v_ucret := s.miktar * oyun.taban(s.mal) * oyun.a('gumruk_ucret');
      perform oyun.para(p_k, s.satici, -v_ucret);
      if s.nakliye = 'depo' then perform oyun.gelir(p_k, 'depo', v_ucret * oyun.itibar_c(p_k, 'depo')); end if;
      update oyun.siparisler set durum = 'teslim' where id = s.id;
      perform oyun.sayac(p_k, 'teslim', s.miktar);
      perform oyun.akis_ekle(p_k, s.satici, format('Kasaba kapısına ulaştı: %s %s bölge pazarında satışa çıktı.', s.miktar, oyun.mal_ad(s.mal)), s.teslim_zaman);
      continue;
    end if;
    perform oyun.stok_ekle(p_k, s.alici, s.mal, s.miktar);
    -- kaliteli çiftlik sütü ve süt ürünleri daha pahalıya gider (kalite 60 = normal fiyat)
    if s.kaynak = 'kasaba' and s.satici = 'ciftlik' and s.mal in ('sut', 'peynir', 'yogurt', 'tereyag') then
      s.birim_fiyat := s.birim_fiyat * oyun.kalite_carpan(p_k);
    end if;
    if s.kaynak = 'kasaba' then
      perform oyun.para(p_k, s.alici, -s.miktar * s.birim_fiyat);
      perform oyun.gelir(p_k, s.satici, s.miktar * s.birim_fiyat);
      v_ucret := s.miktar * oyun.taban(s.mal) * oyun.a('depo_ucret');
    else
      v_ucret := case when s.kaynak = 'gumruk' then s.miktar * oyun.taban(s.mal) * oyun.a('gumruk_ucret') else 0 end;
    end if;
    if v_ucret > 0 then
      perform oyun.para(p_k, s.alici, -v_ucret);
      if s.nakliye = 'depo' then perform oyun.gelir(p_k, 'depo', v_ucret * oyun.itibar_c(p_k, 'depo')); end if;
    end if;
    update oyun.siparisler set durum = 'teslim' where id = s.id;
    perform oyun.sayac(p_k, 'teslim', s.miktar);
    perform oyun.akis_ekle(p_k, s.alici, format('Teslim: %s %s, %s → %s.', s.miktar, oyun.mal_ad(s.mal),
      case s.kaynak when 'kasaba' then oyun.rol_ad(s.satici) when 'gumruk' then 'Bölge pazarı (kapı)' else 'Acil ithalat' end, oyun.rol_ad(s.alici)), s.teslim_zaman);
  end loop;
end $$;

-- =====================================================================
-- NPC ve otomatik kurallar (her adımda)
-- =====================================================================
-- NPC işletmeciler insan gibi karar verir: fiyat ayarı, menü, fazla malı Gümrük'e koyma, para birikince büyüme
-- NPC Depo eksik malı Gümrük'teki bot ilanlarından en ucuzundan başlayarak alır (gelişi anında sayılır)
create or replace function oyun.npc_depo_tedarik(p_k oyun.kasabalar, p_mal text, p_miktar numeric, p_zaman timestamptz) returns void language plpgsql as $$
declare il record; v_q numeric; v_kalan numeric; v_top numeric := 0; v_maliyet numeric; v_gelen numeric;
begin
  -- Gümrük'ten zaten yola çıkmış mal varsa onu sayar, tekrar almaz
  select coalesce(sum(miktar), 0) into v_gelen from oyun.siparisler
    where kasaba_id = p_k.id and alici = 'depo' and kaynak = 'gumruk' and mal = p_mal and durum in ('hazir', 'yolda');
  v_kalan := ceil(p_miktar - v_gelen);
  for il in select * from oyun.ilanlar where bolge = 'ic-anadolu' and kasaba_id is null and mal = p_mal and miktar > 0 order by fiyat for update loop
    exit when v_kalan <= 0;
    v_q := least(il.miktar, v_kalan);
    v_maliyet := v_q * il.fiyat * 1.1;
    exit when (select para from oyun.isletmeler where kasaba_id = p_k.id and rol = 'depo') < v_maliyet;
    update oyun.ilanlar set miktar = miktar - v_q where id = il.id;
    perform oyun.para(p_k.id, 'depo', -v_maliyet);
    -- mal kasaba kapısındaki Gümrük'e gelir, Depo kamyonu oradan depoya taşır
    insert into oyun.siparisler (kasaba_id, alici, satici, kaynak, mal, miktar, birim_fiyat, durum, olusturma, hazir_zaman)
    values (p_k.id, 'depo', null, 'gumruk', p_mal, v_q, round(v_maliyet / v_q, 2), 'hazir', p_zaman, p_zaman);
    v_kalan := v_kalan - v_q; v_top := v_top + v_q;
  end loop;
  if v_top > 0 then
    perform oyun.akis_ekle(p_k.id, 'depo', format('Depo eksik %s için bölge pazarından %s adet aldı; kamyon kasaba kapısından getirecek.', oyun.mal_ad(p_mal), v_top), p_zaman);
  end if;
end $$;

create or replace function oyun.npc_kararlar(p_k oyun.kasabalar, p_zaman timestamptz) returns void language plpgsql as $$
declare r record; m record; v_veri jsonb; v_stok numeric; v_gunluk numeric; v_carpan numeric; v_menu jsonb; y record;
  v_porsiyon numeric; v_fazla numeric; v_g record; v_gn int; v_gm numeric;
begin
  -- Belediye NPC'sinin parası kasaba kasasıdır; konut ve hizmete öncelik vermek için daha temkinli harcar
  for r in select i.rol, i.seviye, case when i.rol = 'belediye' then k2.kasa / 2 else i.para end as para, i.veri, i.oyuncu_id
           from oyun.isletmeler i join oyun.kasabalar k2 on k2.id = i.kasaba_id where i.kasaba_id = p_k.id loop
    continue when oyun.aktif(p_k.id, r.rol, p_zaman);
    -- parası eksiye düşen NPC, ödeyemeyeceği açık siparişlerini geri çeker
    if r.rol <> 'belediye' and r.para < 0 then
      update oyun.siparisler set durum = 'iptal' where kasaba_id = p_k.id and alici = r.rol and durum = 'acik';
    end if;
    -- Oyuncusu olan (ama şu an uzakta) işletmede NPC yardımcı sadece sipariş ve üretim yapar:
    -- fiyat, menü, büyüme ve geliştirme kararları oyuncuya kalır
    -- Market: stok azsa fiyatı biraz artırır, raf taşıyorsa indirim yapar
    if r.rol = 'market' and r.oyuncu_id is null then
      v_veri := coalesce(r.veri->'fiyat', '{}');
      for m in select * from oyun.mallar where sepet > 0 loop
        v_stok := oyun.stok(p_k.id, 'market', m.mal); v_gunluk := greatest(1, p_k.nufus * m.sepet);
        v_carpan := case when v_stok < v_gunluk * 0.4 then 1.1 when v_stok > v_gunluk * 3 then 0.9 else 1 end;
        v_veri := jsonb_set(v_veri, array[m.mal], to_jsonb(v_carpan));
      end loop;
      update oyun.isletmeler set veri = jsonb_set(veri, '{fiyat}', v_veri) where kasaba_id = p_k.id and rol = 'market';
    -- Restoran: menüyü elindeki malzemeye göre seçer
    elsif r.rol = 'restoran' and r.oyuncu_id is null then
      v_menu := '[]';
      for y in select key, value from jsonb_each(oyun.aj('yemekler')) loop
        select min(oyun.stok(p_k.id, 'restoran', x.key) / (x.value)::numeric) into v_porsiyon from jsonb_each_text(y.value->'malzeme') x;
        if v_porsiyon >= 5 and jsonb_array_length(v_menu) < 2 + 2 * r.seviye then v_menu := v_menu || to_jsonb(y.key); end if;
      end loop;
      if jsonb_array_length(v_menu) = 0 then v_menu := '["menemen", "tost"]'; end if;
      update oyun.isletmeler set veri = jsonb_set(veri, '{menu}', v_menu) where kasaba_id = p_k.id and rol = 'restoran';
    -- Çiftlik: ambar taşıyorsa fazlayı Gümrük'e makul fiyata koyar
    elsif r.rol = 'ciftlik' then
      for m in select * from oyun.mallar where mal in ('bugday', 'misir', 'domates', 'patates', 'sut', 'yumurta', 'bal', 'un', 'peynir', 'yogurt', 'tereyag') loop
        v_fazla := floor(oyun.stok(p_k.id, 'ciftlik', m.mal) - 60 * r.seviye);
        continue when v_fazla < 20 or exists (select 1 from oyun.ilanlar where kasaba_id = p_k.id and satici_rol = 'ciftlik' and mal = m.mal and miktar > 0)
          or exists (select 1 from oyun.siparisler where kasaba_id = p_k.id and alici = 'gumruk' and satici = 'ciftlik' and mal = m.mal and durum in ('hazir', 'yolda'));
        perform oyun.stok_ekle(p_k.id, 'ciftlik', m.mal, -v_fazla);
        insert into oyun.siparisler (kasaba_id, alici, satici, kaynak, mal, miktar, birim_fiyat, durum, olusturma, hazir_zaman)
        values (p_k.id, 'gumruk', 'ciftlik', 'gumruk', m.mal, v_fazla, round(m.taban * (0.85 + random()::numeric * 0.1), 2), 'hazir', p_zaman, p_zaman);
        perform oyun.akis_ekle(p_k.id, 'ciftlik', format('Çiftlik fazla %s %s''ı bölge pazarında satmak için kasaba kapısına yolluyor.', v_fazla, oyun.mal_ad(m.mal)), p_zaman);
      end loop;
    -- Depo: elinde çok biriken malın fazlasını Gümrük'e satmaya gönderir
    elsif r.rol = 'depo' then
      -- toptancı gibi un ve ekmeklik buğdaydan küçük bir yedek tutar (fırınlar durmasın)
      if oyun.stok(p_k.id, 'depo', 'un') < p_k.nufus * 0.4 then
        perform oyun.npc_depo_tedarik(p_k, 'un', p_k.nufus * 0.8 - oyun.stok(p_k.id, 'depo', 'un'), p_zaman);
      end if;
      for m in select * from oyun.mallar loop
        v_fazla := floor(oyun.stok(p_k.id, 'depo', m.mal) - 150 * r.seviye);
        continue when v_fazla < 30 or exists (select 1 from oyun.siparisler where kasaba_id = p_k.id and alici = 'gumruk' and satici = 'depo' and mal = m.mal and durum in ('hazir', 'yolda'));
        perform oyun.stok_ekle(p_k.id, 'depo', m.mal, -v_fazla);
        insert into oyun.siparisler (kasaba_id, alici, satici, kaynak, mal, miktar, birim_fiyat, durum, olusturma, hazir_zaman)
        values (p_k.id, 'gumruk', 'depo', 'gumruk', m.mal, v_fazla, round(m.taban * (0.85 + random()::numeric * 0.1), 2), 'hazir', p_zaman, p_zaman);
        perform oyun.akis_ekle(p_k.id, 'depo', format('Depo fazla %s %s''ı bölge pazarında satmak için kasaba kapısına yolluyor.', v_fazla, oyun.mal_ad(m.mal)), p_zaman);
      end loop;
    -- Eğlence: bakım yarıya inince tamir ettirir
    elsif r.rol = 'eglence' and coalesce((r.veri->>'durum')::numeric, 100) < 50 and r.para > (100 - (r.veri->>'durum')::numeric) * 4 * r.seviye * 2 then
      perform oyun.para(p_k.id, 'eglence', -round((100 - (r.veri->>'durum')::numeric) * 4 * r.seviye));
      update oyun.isletmeler set veri = jsonb_set(veri, '{durum}', '100') where kasaba_id = p_k.id and rol = 'eglence';
    end if;
    -- oyuncunun işletmesinde büyüme ve geliştirme kararlarını NPC vermez
    continue when r.oyuncu_id is not null;
    -- Para iyice birikince işletmesini büyütür (temkinli: maliyetin 3 katı kasada olmalı)
    if r.seviye < oyun.a('max_seviye') and r.para > 1.6 * oyun.yukseltme_maliyet(r.seviye)
       and p_k.nufus >= (oyun.aj('seviye_nufus')->>(r.seviye + 1))::numeric then
      perform oyun.para(p_k.id, r.rol, -oyun.yukseltme_maliyet(r.seviye));
      update oyun.isletmeler set seviye = seviye + 1, yatirim = yatirim + oyun.yukseltme_maliyet(r.seviye) where kasaba_id = p_k.id and rol = r.rol;
      perform oyun.akis_ekle(p_k.id, r.rol, format('%s %s. seviyeye büyüdü.', oyun.rol_ad(r.rol), r.seviye + 1), p_zaman);
    end if;
    -- Ara sıra bir geliştirme alır (raf, kamyon kasası, traktör...): kasada maliyetin 4 katı varsa
    select key, value into v_g from jsonb_each(coalesce(oyun.aj('gelisim', r.rol), '{}')) where key <> 'istasyon' order by random() limit 1;
    if v_g.key is not null then
      v_gn := coalesce((r.veri->'gelisim'->>v_g.key)::int, 0);
      v_gm := round((v_g.value->>'taban')::numeric * power((v_g.value->>'artis')::float8, v_gn)::numeric);
      if v_gn < coalesce((v_g.value->>'max')::int, (v_g.value->'max_sv'->>r.seviye)::int, 0) and r.para > 4 * v_gm then
        perform oyun.para(p_k.id, r.rol, -v_gm);
        update oyun.isletmeler set veri = jsonb_set(veri, '{gelisim}', coalesce(veri->'gelisim', '{}') || jsonb_build_object(v_g.key, v_gn + 1)),
          yatirim = yatirim + v_gm where kasaba_id = p_k.id and rol = r.rol;
      end if;
    end if;
    -- İstasyon merdiveni: en düşük açık istasyona birkaç seviye (kasada maliyetin 5 katı varsa)
    select x.key, x.value into v_g from jsonb_each(coalesce(oyun.aj('kademe', r.rol), '{}')) x
      where coalesce((x.value->>'sv')::int, 1) <= r.seviye order by coalesce((r.veri->'kademe'->>x.key)::int, 1), random() limit 1;
    if v_g.key is not null then
      v_gn := coalesce((r.veri->'kademe'->>v_g.key)::int, 1);
      v_gm := 0;
      for i in 1..3 loop
        exit when v_gn + i - 1 >= (oyun.aj('kademe_tavan')->>r.seviye)::int;
        exit when r.para - v_gm < 5 * round((v_g.value->>'taban')::numeric * power((v_g.value->>'artis')::float8, v_gn + i - 2)::numeric);
        v_gm := v_gm + round((v_g.value->>'taban')::numeric * power((v_g.value->>'artis')::float8, v_gn + i - 2)::numeric);
        update oyun.isletmeler set veri = jsonb_set(veri, '{kademe}', coalesce(veri->'kademe', '{}') || jsonb_build_object(v_g.key, v_gn + i))
          where kasaba_id = p_k.id and rol = r.rol;
      end loop;
      if v_gm > 0 then
        perform oyun.para(p_k.id, r.rol, -v_gm);
        update oyun.isletmeler set yatirim = yatirim + v_gm where kasaba_id = p_k.id and rol = r.rol;
      end if;
    end if;
  end loop;
end $$;

create or replace function oyun.npc_adim(p_k oyun.kasabalar, p_zaman timestamptz, p_f numeric) returns void language plpgsql as $$
declare
  v_verim numeric := oyun.a('npc_verim');
  s record; r record; v_sv int; v numeric; v_olcek numeric;
begin
  -- Çiftlik NPC: sürekli düşük hızda üretir, mandıra ve değirmeni de çalıştırır
  if not oyun.aktif(p_k.id, 'ciftlik', p_zaman) then
    -- kasaba büyüdükçe NPC çiftçi de ekip dikimi artırır (en az seviyesi kadar, ~60 kişi başına bir ölçek)
    v_olcek := greatest(oyun.seviye(p_k.id, 'ciftlik'), p_k.nufus / 60.0);
    for r in select * from (values ('bugday', 460), ('misir', 50), ('domates', 80), ('patates', 60), ('sut', 400), ('yumurta', 100), ('bal', 12)) t(mal, gunluk) loop
      v := r.gunluk * v_olcek * v_verim * p_f
           * (case when r.mal in ('bugday', 'misir', 'domates', 'patates') then (case when oyun.olay_var(p_k, 'kuraklik') then 0.6 when p_k.hava = 'yagmur' then 1.1 else 1 end)
              * oyun.ms(p_k.gun, 'tarla_hiz') * oyun.ms(p_k.gun, 'tarla_verim') else 1 end);
      perform oyun.stok_ekle(p_k.id, 'ciftlik', r.mal, v);
      perform oyun.sayac(p_k.id, 'uretim_' || r.mal, v);
      perform oyun.para(p_k.id, 'ciftlik', -v * oyun.taban(r.mal) * oyun.a('yem_orani'));
    end loop;
    for r in select * from (values ('peynir', 'sut', 3, 30), ('yogurt', 'sut', 2, 70), ('tereyag', 'sut', 5, 15), ('un', 'bugday', 2, 180)) t(urun, girdi, oran, gunluk) loop
      v := least(oyun.stok(p_k.id, 'ciftlik', r.girdi) / r.oran * 0.3, r.gunluk * v_olcek * v_verim * p_f);
      if v > 0 then perform oyun.stok_ekle(p_k.id, 'ciftlik', r.girdi, -v * r.oran); perform oyun.stok_ekle(p_k.id, 'ciftlik', r.urun, v); perform oyun.sayac(p_k.id, 'uretim_' || r.urun, v); end if;
    end loop;
  end if;
  -- Market NPC: fırında undan ekmek ve simit pişirir
  if not oyun.aktif(p_k.id, 'market', p_zaman) then
    v := least(oyun.stok(p_k.id, 'market', 'un') * 0.8, p_k.nufus * 1.3 * p_f);
    if v > 0 then perform oyun.stok_ekle(p_k.id, 'market', 'un', -v); perform oyun.stok_ekle(p_k.id, 'market', 'ekmek', v); perform oyun.sayac(p_k.id, 'uretim_ekmek', v); end if;
    v := least(oyun.stok(p_k.id, 'market', 'un'), oyun.stok(p_k.id, 'market', 'tereyag') / 0.1, p_k.nufus * 0.35 * p_f);
    if v > 0 then
      perform oyun.stok_ekle(p_k.id, 'market', 'un', -v); perform oyun.stok_ekle(p_k.id, 'market', 'tereyag', -v * 0.1);
      perform oyun.stok_ekle(p_k.id, 'market', 'simit', v); perform oyun.sayac(p_k.id, 'uretim_simit', v);
    end if;
  elsif not exists (select 1 from oyun.isler where kasaba_id = p_k.id and rol = 'market' and tur = 'atolye' and mal = 'ekmek' and not toplandi) then
    -- Oyuncu fırına bakmıyorsa çırak yarım hızla ekmek pişirir (kasaba ekmeksiz kalmasın; oyuncunun partisi çok daha verimli)
    v := least(oyun.stok(p_k.id, 'market', 'un') * 0.8, p_k.nufus * 0.65 * p_f);
    if v > 0 then perform oyun.stok_ekle(p_k.id, 'market', 'un', -v); perform oyun.stok_ekle(p_k.id, 'market', 'ekmek', v);
      perform oyun.sayac(p_k.id, 'uretim_ekmek', v); perform oyun.sayac(p_k.id, 'cirak_ekmek', v); end if;
  end if;
  -- Çiftlik oyuncusu değirmene bakmıyorsa çırak yarım hızla un öğütür (ambarın buğdayının %30'una kadar)
  if oyun.aktif(p_k.id, 'ciftlik', p_zaman)
     and not exists (select 1 from oyun.isler where kasaba_id = p_k.id and rol = 'ciftlik' and tur = 'atolye' and mal = 'un' and not toplandi) then
    v := least(oyun.stok(p_k.id, 'ciftlik', 'bugday') / 2 * 0.3, 90 * greatest(oyun.seviye(p_k.id, 'ciftlik'), p_k.nufus / 60.0) * v_verim * p_f);
    if v > 0 then perform oyun.stok_ekle(p_k.id, 'ciftlik', 'bugday', -v * 2); perform oyun.stok_ekle(p_k.id, 'ciftlik', 'un', v);
      perform oyun.sayac(p_k.id, 'uretim_un', v); perform oyun.sayac(p_k.id, 'cirak_un', v); end if;
  end if;

  -- Satıcı tarafı. NPC insan gibi: her siparişe 5-30 dk içinde bakar; elinde yoksa 2 saat bekleyip "yok" der.
  -- Oyuncunun vardiya müdürü 60 dk sonra stok varsa kabul eder.
  for s in select * from oyun.siparisler where kasaba_id = p_k.id and durum = 'acik' and kaynak = 'kasaba' order by id loop
    if not oyun.aktif(p_k.id, s.satici, p_zaman) then
      continue when p_zaman < s.olusturma + oyun.sure(p_k, 5 + 25 * oyun.zar('kabul' || s.id));
      -- NPC Depo toptancıdır: elinde yoksa Gümrük'teki bot ilanlarından tamamlar
      if s.satici = 'depo' and oyun.stok(p_k.id, 'depo', s.mal) < s.miktar then
        perform oyun.npc_depo_tedarik(p_k, s.mal, s.miktar - oyun.stok(p_k.id, 'depo', s.mal), p_zaman);
      end if;
      v := floor(oyun.stok(p_k.id, s.satici, s.mal));
      if v >= s.miktar then
        perform oyun.stok_ekle(p_k.id, s.satici, s.mal, -s.miktar);
        update oyun.siparisler set durum = 'hazir', hazir_zaman = p_zaman where id = s.id;
        perform oyun.akis_ekle(p_k.id, s.alici, format('%s siparişini hazırladı: %s %s.', oyun.rol_ad(s.satici), s.miktar, oyun.mal_ad(s.mal)), p_zaman);
      elsif p_zaman > s.olusturma + oyun.sure(p_k, 60) and v >= greatest(5, s.miktar * 0.3) then
        -- elindekini gönderir
        perform oyun.stok_ekle(p_k.id, s.satici, s.mal, -v);
        update oyun.siparisler set durum = 'hazir', hazir_zaman = p_zaman, miktar = v where id = s.id;
        perform oyun.akis_ekle(p_k.id, s.alici, format('%s: "%s %s istemiştin, elimde %s vardı, onu gönderiyorum."',
          oyun.rol_ad(s.satici), s.miktar, oyun.mal_ad(s.mal), v), p_zaman);
      elsif p_zaman > s.olusturma + oyun.sure(p_k, 120) then
        update oyun.siparisler set durum = 'iptal' where id = s.id;
        -- alıcı bunu hatırlar: bir süre bu malı başka yerden ister
        update oyun.isletmeler set veri = jsonb_set(veri, '{ret}', coalesce(veri->'ret', '{}') || jsonb_build_object(s.mal, jsonb_build_object('satici', s.satici, 't', p_zaman)))
          where kasaba_id = p_k.id and rol = s.alici;
        perform oyun.akis_ekle(p_k.id, s.alici, format('%s: "Kusura bakma, %s %s yok elimde." Siparişi geri çevirdi.',
          oyun.rol_ad(s.satici), s.miktar, oyun.mal_ad(s.mal)), p_zaman);
      end if;
    elsif s.olusturma <= p_zaman - oyun.sure(p_k, oyun.a('otomatik_kabul_dk')) and oyun.stok(p_k.id, s.satici, s.mal) >= s.miktar then
      perform oyun.stok_ekle(p_k.id, s.satici, s.mal, -s.miktar);
      update oyun.siparisler set durum = 'hazir', hazir_zaman = p_zaman where id = s.id;
    end if;
  end loop;

  -- Nakliye. Depo NPC ise kamyonu doldurmayı bekler (en çok 20 dk), sonra tek seferde durak durak götürür.
  -- Depo oyuncusu 45 dk içinde almazsa dış nakliyeci 60 dk'da taşır.
  if not oyun.aktif(p_k.id, 'depo', p_zaman) then
    v_sv := oyun.seviye(p_k.id, 'depo');
    v := 0;
    if (select count(distinct teslim_zaman) from oyun.siparisler where kasaba_id = p_k.id and durum = 'yolda' and nakliye = 'depo') < v_sv
       and ((select coalesce(sum(miktar), 0) from oyun.siparisler where kasaba_id = p_k.id and durum = 'hazir') >= 0.6 * (60 + 40 * (v_sv - 1))
            or exists (select 1 from oyun.siparisler where kasaba_id = p_k.id and durum = 'hazir' and hazir_zaman <= p_zaman - oyun.sure(p_k, 20))) then
      for s in select * from oyun.siparisler where kasaba_id = p_k.id and durum = 'hazir' order by id loop
        exit when v + s.miktar > 60 + 40 * (v_sv - 1) and v > 0;
        update oyun.siparisler set durum = 'yolda', nakliye = 'depo', teslim_zaman = p_zaman + oyun.sure(p_k, oyun.a('npc_nakliye_dk') * oyun.yol_carpan(p_k)) where id = s.id;
        v := v + s.miktar;
      end loop;
    end if;
  else
    for s in select * from oyun.siparisler where kasaba_id = p_k.id and durum = 'hazir' and hazir_zaman <= p_zaman - oyun.sure(p_k, oyun.a('dis_nakliye_bekle_dk')) order by id loop
      update oyun.siparisler set durum = 'yolda', nakliye = 'dis', teslim_zaman = p_zaman + oyun.sure(p_k, oyun.a('dis_nakliye_dk') * oyun.yol_carpan(p_k)) where id = s.id;
      perform oyun.akis_ekle(p_k.id, 'depo', format('Depo yetişemedi: %s %s dış nakliyeciyle gidiyor.', s.miktar, oyun.mal_ad(s.mal)), p_zaman);
    end loop;
  end if;

  -- NPC'lerin işletme kararları: ortalama saatte bir göz atar
  if random() < p_f * 24 then perform oyun.npc_kararlar(p_k, p_zaman); end if;
  if random() < p_f * 24 then perform oyun.npc_proje(p_k, p_zaman); end if;
  if not oyun.aktif(p_k.id, 'belediye', p_zaman) and p_k.kasa > 4 * oyun.festival_ucret(p_k) and oyun.festival_hazir(p_k) <= p_zaman and random() < p_f * 6 then
    perform oyun.festival_yap(p_k, p_zaman, 'Kaymakam');
  end if;

  -- Alıcı tarafı otomatik kurallar (Market/Restoran/Eğlence oyuncusunun kuralları ya da NPC'nin varsayılanı)
  for r in select i.rol, i.veri from oyun.isletmeler i where i.kasaba_id = p_k.id and i.rol in ('market', 'restoran', 'eglence') loop
    -- oyuncu buradayken kuralları ancak işe aldığı vardiya müdürü uygular; oyuncu uzaktayken NPC yardımcı kendi kurallarıyla sipariş verir
    if oyun.aktif(p_k.id, r.rol, p_zaman) then
      if coalesce((r.veri->'gelisim'->>'mudur')::int, 0) >= 1 then perform oyun.otomatik_siparis(p_k, r.rol, r.veri, p_zaman, false); end if;
    else
      perform oyun.otomatik_siparis(p_k, r.rol, r.veri, p_zaman, true);
    end if;
  end loop;
end $$;

create or replace function oyun.npc_kurallari_ham(p_rol text, p_nufus numeric) returns jsonb language sql stable as $$
  select case p_rol
    -- Market: halkın sepetindeki her malı (ekmek ve simit hariç, onları kendi fırını yapar) ve fırın için unu ister
    when 'market' then (
      select jsonb_agg(jsonb_build_object('mal', m.mal, 'esik', ceil(p_nufus * m.sepet * 0.5), 'miktar', ceil(p_nufus * m.sepet * case when m.bozulma >= 0.01 then 0.6 else 0.9 end), 'satici', 'ciftlik') order by m.sira)
      from oyun.mallar m where m.sepet > 0 and m.mal not in ('ekmek', 'simit', 'un'))
      || jsonb_build_array(jsonb_build_object('mal', 'un', 'esik', ceil(p_nufus * 0.7), 'miktar', ceil(p_nufus * 1.4), 'satici', 'ciftlik'))
    when 'restoran' then jsonb_build_array(
      jsonb_build_object('mal', 'domates', 'esik', 15, 'miktar', 30, 'satici', 'ciftlik'),
      jsonb_build_object('mal', 'yumurta', 'esik', 15, 'miktar', 30, 'satici', 'ciftlik'),
      jsonb_build_object('mal', 'patates', 'esik', 10, 'miktar', 20, 'satici', 'ciftlik'),
      jsonb_build_object('mal', 'peynir', 'esik', 8, 'miktar', 15, 'satici', 'ciftlik'),
      jsonb_build_object('mal', 'yogurt', 'esik', 5, 'miktar', 10, 'satici', 'ciftlik'),
      jsonb_build_object('mal', 'un', 'esik', 5, 'miktar', 10, 'satici', 'ciftlik'),
      jsonb_build_object('mal', 'sut', 'esik', 8, 'miktar', 15, 'satici', 'ciftlik'),
      jsonb_build_object('mal', 'bal', 'esik', 2, 'miktar', 4, 'satici', 'ciftlik'),
      jsonb_build_object('mal', 'ekmek', 'esik', 10, 'miktar', 20, 'satici', 'market'))
    when 'eglence' then jsonb_build_array(
      jsonb_build_object('mal', 'misir', 'esik', 35, 'miktar', 40, 'satici', 'ciftlik'),
      jsonb_build_object('mal', 'ekmek', 'esik', 35, 'miktar', 40, 'satici', 'market'),
      jsonb_build_object('mal', 'peynir', 'esik', 12, 'miktar', 15, 'satici', 'ciftlik'),
      jsonb_build_object('mal', 'yogurt', 'esik', 20, 'miktar', 25, 'satici', 'ciftlik'))
    else '[]'::jsonb end
$$;

-- Önerilen (otomatik) kurallar: Restoran ve Eğlence'nin sabit listesi kasaba büyüdükçe ölçeklenir
create or replace function oyun.npc_kurallari(p_rol text, p_nufus numeric) returns jsonb language sql stable as $$
  select case when p_rol = 'market' then oyun.npc_kurallari_ham(p_rol, p_nufus)
    else coalesce((select jsonb_agg(x || jsonb_build_object('esik', ceil((x->>'esik')::numeric * greatest(1, p_nufus / 60.0)),
                                                          'miktar', ceil((x->>'miktar')::numeric * greatest(1, p_nufus / 60.0))))
                   from jsonb_array_elements(oyun.npc_kurallari_ham(p_rol, p_nufus)) x), '[]'::jsonb) end
$$;

create or replace function oyun.otomatik_siparis(p_k oyun.kasabalar, p_rol text, p_veri jsonb, p_zaman timestamptz, p_npc boolean) returns void language plpgsql as $$
declare kural jsonb; v_kurallar jsonb; v_yolda numeric; v_mal text; v_satici text;
begin
  v_kurallar := case when p_npc or coalesce((p_veri->>'kural_oto')::boolean, false) then oyun.npc_kurallari(p_rol, p_k.nufus) else coalesce(p_veri->'kurallar', '[]'::jsonb) end;
  for kural in select * from jsonb_array_elements(v_kurallar) loop
    v_mal := kural->>'mal'; v_satici := kural->>'satici';
    -- yakın zamanda "yok" dendiyse: 1 saat bekler, sonra müdür başka tedarikçiye (çoğunlukla Depo'ya) yönelir
    if (p_veri->'ret'->v_mal->>'t')::timestamptz > p_zaman - oyun.sure(p_k, 60) then continue; end if;
    if p_rol <> 'depo' and p_veri->'ret'->v_mal->>'satici' = v_satici
       and (p_veri->'ret'->v_mal->>'t')::timestamptz > p_zaman - oyun.sure(p_k, 360) then
      v_satici := case when v_satici = 'depo' then coalesce((select x from jsonb_array_elements_text(oyun.aj('tedarik', 'alir', p_rol)) x
                    where x <> 'depo' and oyun.tedarik_gecerli(p_rol, x, v_mal) limit 1), v_satici) else 'depo' end;
    end if;
    if not oyun.tedarik_gecerli(p_rol, v_satici, v_mal) then continue; end if;
    select coalesce(sum(miktar), 0) into v_yolda from oyun.siparisler
      where kasaba_id = p_k.id and alici = p_rol and mal = v_mal and durum in ('acik', 'hazir', 'yolda');
    -- NPC parası yetmeyecek siparişi vermez (borca girmez)
    if p_npc and (select para from oyun.isletmeler where kasaba_id = p_k.id and rol = p_rol)
       < greatest(1, (kural->>'miktar')::int) * oyun.satis_tabani(v_satici, v_mal) * 1.5 then continue; end if;
    if oyun.stok(p_k.id, p_rol, v_mal) + v_yolda < (kural->>'esik')::numeric then
      insert into oyun.siparisler (kasaba_id, alici, satici, mal, miktar, birim_fiyat, olusturma)
      values (p_k.id, p_rol, v_satici, v_mal, greatest(1, (kural->>'miktar')::int),
        oyun.satis_tabani(v_satici, v_mal), p_zaman);
    end if;
  end loop;
  -- NPC alıcı 3 saattir bekleyen siparişi iptal edip sonra tekrar dener
  if p_npc then
    update oyun.siparisler set durum = 'iptal' where kasaba_id = p_k.id and alici = p_rol and durum = 'acik'
      and olusturma < p_zaman - oyun.sure(p_k, 180);
  end if;
end $$;

-- =====================================================================
-- EKONOMİ ADIMI (10 dakikalık; uzun aralarda 30)
drop function if exists oyun.ekonomi_adim(uuid, timestamptz);
-- =====================================================================
create or replace function oyun.ekonomi_adim(p_kid uuid, p_zaman timestamptz, p_dk numeric) returns void language plpgsql as $$
declare
  k oyun.kasabalar;
  f numeric;               -- adımın gün içindeki payı
  m record; v_altyapi numeric; v_sv int; v_veri jsonb;
  v_talep_top numeric := 0; v_karsilanan numeric := 0; v_fiyat_top numeric := 0; v_fiyat_w numeric := 0;
  v_kasa_kap numeric; v_kap_oran numeric; v_carpan numeric; v_talep numeric; v_satis numeric; v_fiyat numeric;
  v_ziyaret numeric; v_yemek record; v_menu jsonb; v_kalan numeric; v_porsiyon numeric; v_yapilan numeric; v_masa numeric;
  v_mekan jsonb; v_eg_kap numeric; v_eg_ziyaret numeric; v_bufe numeric; v_bufe_carpan numeric := 1; v_turist numeric;
  v_I numeric; v_F numeric; v_H numeric; v_E numeric; v_hedef numeric; v_buyume numeric; v_w jsonb; v_aktif boolean;
  v_rest_kap numeric := 0; v_tezgah numeric; v_kampanya boolean;
begin
  select * into k from oyun.kasabalar where id = p_kid;
  f := p_dk / 1440.0;
  v_altyapi := oyun.altyapi(k);
  v_w := oyun.aj('mutluluk_agirlik');

  perform oyun.teslimleri_isle(k.id, p_zaman);

  -- Bozulma
  update oyun.stok s set miktar = round(s.miktar * (1 - m2.bozulma * p_dk / 60.0
      * case when s.rol = 'depo' then 0.3 * (1 - 0.12 * oyun.gelisim(k.id, 'depo', 'sogutma'))
             when s.rol = 'market' and s.mal in ('sut', 'yogurt', 'peynir', 'tereyag') then 1 - 0.1 * oyun.gelisim(k.id, 'market', 'sogutucu')
             else 1 end), 3)
    from oyun.mallar m2 where s.kasaba_id = k.id and s.mal = m2.mal and s.miktar > 0;

  -- ---------- MARKET: halk alışverişi
  select seviye, veri into v_sv, v_veri from oyun.isletmeler where kasaba_id = k.id and rol = 'market';
  v_aktif := oyun.aktif(k.id, 'market', p_zaman);
  v_kasa_kap := (oyun.aj('market_kasa')->>v_sv)::numeric * v_altyapi * case when v_aktif then 1 else oyun.a('npc_verim') * greatest(1, k.nufus / (90.0 * v_sv)) end
                * (1 + 0.08 * coalesce((v_veri->'gelisim'->>'raf')::int, 0)) * (1 + 0.12 * coalesce((v_veri->'gelisim'->>'kasiyer')::int, 0))
                * (1 + 0.004 * (oyun.kademe(k.id, 'market', 'kasa') - 1)) * (1 + oyun.esya(k.id, 'market', 'tabela'));
  if (v_veri->>'hizli_bitis')::timestamptz > p_zaman then v_kasa_kap := v_kasa_kap * 1.5; end if;
  v_kap_oran := least(1, v_kasa_kap * (1 + oyun.a('itibar_etki') * (coalesce((v_veri->>'itibar')::numeric, 3) - 3)) / greatest(k.nufus, 1));
  v_tezgah := coalesce((k.gunluk->>'tezgah_bekleyen')::numeric, 0);
  for m in select * from oyun.mallar where sepet > 0 loop
    v_carpan := coalesce((v_veri->'fiyat'->>m.mal)::numeric, 1);
    v_kampanya := v_veri->'kampanya'->>'mal' = m.mal and (v_veri->'kampanya'->>'bitis')::timestamptz > p_zaman;
    -- kampanyalı mal: indirimli satılır, komşu kasabalardan da müşteri gelir
    if v_kampanya then v_carpan := v_carpan * (1 - oyun.a('kampanya_indirim')); end if;
    v_fiyat := m.taban * oyun.a('kar_markup') * v_carpan;
    v_talep := k.nufus * m.sepet * f * oyun.ms_talep(k.gun, m.mal);
    v_satis := least(oyun.stok(k.id, 'market', m.mal), v_talep * (case when v_kampanya then 1 + oyun.a('kampanya_ek') else 1 end)
               * v_kap_oran * greatest(0.2, 1 - greatest(0, v_carpan - 1) * 1.5));
    if v_satis > 0 then
      perform oyun.stok_ekle(k.id, 'market', m.mal, -v_satis);
      perform oyun.gelir(k.id, 'market', v_satis * v_fiyat * (1 + 0.02 * coalesce((v_veri->'gelisim'->>'vitrin')::int, 0)) * (1 + 0.01 * (oyun.reyon_lv(k.id, m.mal) - 1)));
      perform oyun.sayac(k.id, 'satis_' || m.mal, v_satis);
    end if;
    v_talep_top := v_talep_top + v_talep;
    v_karsilanan := v_karsilanan + least(v_satis, v_talep);
    v_fiyat_top := v_fiyat_top + greatest(0, least(1, 1 - 2.5 * (v_carpan - 1))) * v_talep;
    v_fiyat_w := v_fiyat_w + v_talep;
  end loop;
  v_karsilanan := v_karsilanan + least(v_tezgah, v_talep_top);
  update oyun.kasabalar set gunluk = gunluk - 'tezgah_bekleyen' where id = k.id;

  -- ---------- EĞLENCE (turist Restoran ve Market'e de harcar)
  select seviye, veri into v_sv, v_veri from oyun.isletmeler where kasaba_id = k.id and rol = 'eglence';
  v_aktif := oyun.aktif(k.id, 'eglence', p_zaman);
  v_mekan := oyun.aj('mekanlar', coalesce(v_veri->>'mekan', 'sinema'));
  v_eg_kap := (v_mekan->>'kapasite')::numeric * (oyun.aj('eglence_sv')->>v_sv)::numeric * v_altyapi
              -- NPC işletmeci kasaba büyüdükçe ek seans/vardiya açar
              * case when v_aktif then coalesce((v_veri->>'durum')::numeric, 100) / 100 else oyun.a('npc_verim') * greatest(1, k.nufus / (70.0 * v_sv)) end
              * (1 + 0.1 * coalesce((v_veri->'gelisim'->>'koltuk')::int, 0)) * (1 + 0.1 * oyun.proje_seviye(k, 'stadyum'));
  v_carpan := coalesce((v_veri->>'bilet')::numeric, 1);
  -- çevre kasabalardan gelenler: kasaba küçükken de mekan dolsun (seviyeyle artar)
  v_eg_ziyaret := least(v_eg_kap * f, ((k.nufus * 0.25 * (k.mutluluk / 60) + oyun.a('eglence_cevre') * v_sv * (1 + 0.1 * coalesce((v_veri->'gelisim'->>'reklam')::int, 0)) * (1 + 0.15 * oyun.proje_seviye(k, 'stadyum'))) * greatest(0.2, 1.6 - v_carpan * 0.6)
                  + k.nufus * 0.08) * f);
  -- bayramda herkes eğlenceye çıkar (kapasite yine sınır)
  if (k.hafta->>'bayram_bitis')::timestamptz > p_zaman then v_eg_ziyaret := least(v_eg_kap * f, v_eg_ziyaret * 1.4); end if;
  v_eg_ziyaret := least(v_eg_kap * f, v_eg_ziyaret * oyun.ms(k.gun, 'eglence') * (case k.hava when 'gunes' then 1.1 when 'kar' then 0.8 when 'yagmur' then 0.9 else 1 end)
                  * (case when oyun.olay_var(k, 'firtina') then 0.4 else 1 end)
                  * (1 + oyun.a('itibar_etki') * (coalesce((v_veri->>'itibar')::numeric, 3) - 3)) * (1 + oyun.esya(k.id, 'eglence', 'afis')));
  if v_eg_ziyaret > 0 then
    perform oyun.gelir(k.id, 'eglence', v_eg_ziyaret * (v_mekan->>'bilet')::numeric * v_carpan * (1 + 0.006 * (oyun.kademe_ort(k.id, 'eglence') - 1)));
    perform oyun.sayac(k.id, 'ziyaretci', v_eg_ziyaret);
    -- Büfe: ziyaretçinin bir kısmı tost alır (1 ekmek + 0,3 peynir)
    if v_aktif then
      -- Büfe: ziyaretçilerin bir kısmı büfede olan şeylerden birini alır
      v_bufe := 0;
      for v_yemek in select key, value from jsonb_each(oyun.aj('bufe')) loop
        -- tezgahta canlı oyun için bir miktar ayrılır; kendi halinde gelenler kalanından alır
        select min(oyun.stok(k.id, 'eglence', x.key) / (x.value)::numeric) - oyun.a('bufe_rezerv') into v_porsiyon from jsonb_each_text(v_yemek.value->'malzeme') x;
        v_porsiyon := least(coalesce(v_porsiyon, 0), v_eg_ziyaret * oyun.a('bufe_oran') * (1 + 0.1 * coalesce((v_veri->'gelisim'->>'bufe')::int, 0)) - v_bufe, v_eg_ziyaret * oyun.a('bufe_oran') * (1 + 0.1 * coalesce((v_veri->'gelisim'->>'bufe')::int, 0)) * 0.6);
        continue when v_porsiyon <= 0;
        perform oyun.stok_ekle(k.id, 'eglence', x.key, -v_porsiyon * (x.value)::numeric) from jsonb_each_text(v_yemek.value->'malzeme') x;
        perform oyun.gelir(k.id, 'eglence', v_porsiyon * (v_yemek.value->>'fiyat')::numeric);
        v_bufe := v_bufe + v_porsiyon;
      end loop;
      v_bufe_carpan := 0.6 + 0.4 * least(1, v_bufe / greatest(v_eg_ziyaret * oyun.a('bufe_oran') * (1 + 0.1 * coalesce((v_veri->'gelisim'->>'bufe')::int, 0)), 0.0001));
      if (v_veri->>'bufe_canli')::timestamptz > p_zaman - oyun.sure(k, 180) then v_bufe_carpan := greatest(v_bufe_carpan, 0.9); end if;
      -- yıpranma
      update oyun.isletmeler set veri = jsonb_set(veri, '{durum}', to_jsonb(greatest(0, coalesce((veri->>'durum')::numeric, 100)
        - (v_mekan->>'yipranma')::numeric * p_dk / 60.0 * (1 - 0.12 * coalesce((v_veri->'gelisim'->>'bakim')::int, 0))))) where kasaba_id = k.id and rol = 'eglence';
    else
      v_bufe_carpan := 0.8;
    end if;
  end if;
  v_turist := v_eg_ziyaret * oyun.a('turist_oran') * (1 + 0.2 * oyun.proje_seviye(k, 'carsi'));
  -- festival/bayramda çevre kasabalardan daha çok turist gelir
  if (k.hafta->>'bayram_bitis')::timestamptz > p_zaman then v_turist := v_turist * 1.3; end if;
  if v_turist > 0 then perform oyun.gelir(k.id, 'market', v_turist * oyun.a('turist_market')); end if;

  -- ---------- RESTORAN: servis
  select seviye, veri into v_sv, v_veri from oyun.isletmeler where kasaba_id = k.id and rol = 'restoran';
  v_aktif := oyun.aktif(k.id, 'restoran', p_zaman);
  v_masa := (oyun.aj('restoran_masa')->>v_sv)::numeric * v_altyapi * case when v_aktif then 1 else oyun.a('npc_verim') * greatest(1, k.nufus / (90.0 * v_sv)) end
            * (1 + 0.1 * oyun.gelisim(k.id, 'restoran', 'masa')) * (1 + 0.1 * oyun.gelisim(k.id, 'restoran', 'garson'))
            * (1 + 0.006 * (oyun.kademe_ort(k.id, 'restoran') - 1)) * (1 + oyun.esya(k.id, 'restoran', 'tabela'));
  if (v_veri->>'hizli_bitis')::timestamptz > p_zaman then v_masa := v_masa * 1.5; end if;
  v_rest_kap := v_masa;
  v_ziyaret := least(v_masa * f, (k.nufus * (0.1 + k.mutluluk / 500) + v_turist / f * 0.6) * f)
              * (1 + oyun.a('itibar_etki') * (coalesce((v_veri->>'itibar')::numeric, 3) - 3));
  v_menu := case when v_aktif then coalesce(v_veri->'menu', '["menemen","tost"]'::jsonb) else '["menemen","tost","corba"]'::jsonb end;
  v_kalan := v_ziyaret; v_yapilan := 0;
  for v_yemek in select key, value from jsonb_each(oyun.aj('yemekler')) where v_menu ? key order by random() loop
    exit when v_kalan <= 0;
    -- bu yemekten kaç porsiyon çıkar (malzeme sınırı), müşteri menüye eşit dağılır
    select min(oyun.stok(k.id, 'restoran', x.key) / (x.value)::numeric) into v_porsiyon from jsonb_each_text(v_yemek.value->'malzeme') x;
    v_porsiyon := least(coalesce(v_porsiyon, 0), v_kalan, v_ziyaret / greatest(jsonb_array_length(v_menu), 1) * 1.5);
    if v_porsiyon > 0 then
      perform oyun.stok_ekle(k.id, 'restoran', x.key, -v_porsiyon * (x.value)::numeric) from jsonb_each_text(v_yemek.value->'malzeme') x;
      perform oyun.gelir(k.id, 'restoran', v_porsiyon * (v_yemek.value->>'fiyat')::numeric * oyun.yemek_carpan(k.id, v_yemek.key));
      v_kalan := v_kalan - v_porsiyon; v_yapilan := v_yapilan + v_porsiyon;
    end if;
  end loop;
  perform oyun.sayac(k.id, 'porsiyon', v_yapilan);
  v_karsilanan := v_karsilanan + v_yapilan;

  -- ---------- MUTLULUK
  v_I := least(1, v_karsilanan / greatest(v_talep_top, 0.0001));
  v_F := case when v_fiyat_w > 0 then v_fiyat_top / v_fiyat_w else 1 end;
  v_H := least(1, k.hizmet * oyun.a('hizmet_kisi') * (1 + 0.05 * oyun.gelisim(k.id, 'belediye', 'saglik')) / greatest(k.nufus, 1))
         * (case when oyun.olay_var(k, 'salgin') then least(1, 0.7 + 0.1 * oyun.proje_seviye(k, 'hastane')) else 1 end)
         * (1 + 0.05 * oyun.proje_seviye(k, 'hastane'));
  v_E := least(1, (v_rest_kap + v_eg_kap) / greatest(k.nufus, 1)) * v_bufe_carpan;
  v_hedef := (v_w->>'I')::numeric * v_I + (v_w->>'F')::numeric * v_F + (v_w->>'H')::numeric * v_H + (v_w->>'E')::numeric * v_E
             - greatest(0, (k.vergi * 100 - 10) * 1.5)
             + 0.6 * oyun.gelisim(k.id, 'belediye', 'temizlik') + 0.8 * oyun.gelisim(k.id, 'belediye', 'park')
             -- büyük kasabanın halkı daha çok şey bekler
             - least(oyun.a('beklenti_max'), greatest(0, (k.nufus - oyun.a('beklenti_baslangic')) / oyun.a('beklenti_kisi')))
             -- kasaba projeleri: her biten aşama +1, Millet bahçesi aşaması +1,5 daha
             + oyun.a('proje_mutluluk') * oyun.proje_toplam(k) + 1.5 * oyun.proje_seviye(k, 'bahce')
             -- imar planı (komşuluk) ve halkın belediyeye güveni (itibar)
             + coalesce((select coalesce((veri->>'komsuluk')::numeric, 0) + 0.8 * (coalesce((veri->>'itibar')::numeric, 3) - 3)
                         from oyun.isletmeler where kasaba_id = k.id and rol = 'belediye'), 0)
             -- belediye ekiplerinin donanımı (kademe ortalaması) en fazla +4
             + least(4, 0.04 * (oyun.kademe_ort(k.id, 'belediye') - 1));
  -- saatte farkın %10'u kadar kayar
  k.mutluluk := greatest(0, least(100, k.mutluluk + (v_hedef - k.mutluluk) * (1 - power(0.9::float8, (p_dk / 60.0)::float8)::numeric)));

  -- ---------- NÜFUS (gıda kapısı: sepet %70 karşılanmıyorsa büyümez)
  k.g_ihtiyac := k.g_ihtiyac + (v_I - k.g_ihtiyac) * 0.05;
  v_buyume := oyun.buyume(k.mutluluk) + case when k.mutluluk between 75 and 90 then 0.02 else 0 end;
  -- 4 haftalık sezon boyunca büyüme sürsün: artış yavaşlatılır ve kasaba büyüdükçe azalır (düşüş aynı kalır)
  if v_buyume > 0 then v_buyume := v_buyume * oyun.a('buyume_carpan') * 250 / (250 + k.nufus) * (1 + 0.06 * oyun.proje_seviye(k, 'bahce')); end if;
  if k.g_ihtiyac < oyun.a('gida_kapisi') then v_buyume := least(v_buyume, (k.g_ihtiyac - oyun.a('gida_kapisi')) * 0.3); end if;
  if k.mutluluk <= 30 and v_buyume < 0 then v_buyume := v_buyume * 2; end if;
  k.nufus := greatest(10, least(k.nufus * (1 + v_buyume * f), k.konut * oyun.a('konut_kisi')));

  update oyun.kasabalar set mutluluk = round(k.mutluluk, 4), nufus = round(k.nufus, 3), g_ihtiyac = round(k.g_ihtiyac, 4),
    g_fiyat = round(v_F, 3), g_hizmet = round(v_H, 3), g_eglence = round(v_E, 3) where id = k.id;

  -- ---------- Bot kasabalar bizim Gümrük ilanlarımızdan alır
  perform oyun.botlar_alir(k.id, p_zaman, f);
  perform oyun.hafta_kontrol(k.id, p_zaman);
  perform oyun.olay_kontrol(k.id, p_zaman);
  -- yağmur oyuncunun tarlalarını kendisi sular (sulama hakkı kadar)
  if k.hava = 'yagmur' and random() < p_dk / 240.0 then
    update oyun.isler set sulama = sulama + 1, bitis = p_zaman + (bitis - p_zaman) * (1 - oyun.a('sulama_hizlanma')),
      miktar = round(miktar * (1 + oyun.a('sulama_verim')), 2)
      where kasaba_id = k.id and tur = 'tarla' and not toplandi and bitis > p_zaman and sulama < 2;
  end if;

  -- ---------- NPC ve otomatik kurallar
  select * into k from oyun.kasabalar where id = p_kid;
  perform oyun.npc_adim(k, p_zaman, f);
end $$;

create or replace function oyun.botlar_alir(p_k uuid, p_zaman timestamptz, p_f numeric) returns void language plpgsql as $$
-- Bot kasabalar ilanlarımıza insan gibi bakar: her birinin o güne ait bir fiyat sınırı ve ihtiyacı var.
-- Fiyat sınırının altındaki ilanı ara ara, parça parça alır; ucuzsa daha sık ve daha çok alır.
declare
  i record; v_bot text; v_kis jsonb; v_gun text := to_char(p_zaman, 'YYYY-MM-DD'); v_taban numeric;
  v_sinir numeric; v_ihtiyac numeric; v_alinan numeric; v_oran numeric; v_q numeric; v_gelir numeric; v_kalan numeric;
  v_anahtar text; v_dk numeric := p_f * 1440;
begin
  for i in select * from oyun.ilanlar where kasaba_id = p_k and miktar > 0 order by olusturma loop
    if i.bitis <= p_zaman then
      perform oyun.stok_ekle(p_k, i.satici_rol, i.mal, i.miktar);
      perform oyun.akis_ekle(p_k, i.satici_rol, format('Gümrükte satılmayan %s %s geri geldi.', i.miktar, oyun.mal_ad(i.mal)), p_zaman);
      update oyun.ilanlar set miktar = 0 where id = i.id;
      continue;
    end if;
    v_taban := oyun.taban(i.mal); v_kalan := i.miktar;
    for v_bot in select jsonb_array_elements_text(oyun.aj('botlar')) loop
      exit when v_kalan < 1;
      v_kis := oyun.bot_kisilik(v_bot);
      continue when v_kis->'uzman' ? i.mal;   -- kendi ürettiğini almaz
      -- bugünkü fiyat sınırı ve ihtiyaç (bota ve güne göre sabit)
      v_sinir := v_taban * (0.88 + 0.32 * oyun.zar(v_bot || i.mal || v_gun) + case when v_kis->'muhtac' ? i.mal then 0.25 else 0 end);
      continue when i.fiyat > v_sinir;
      v_ihtiyac := round((oyun.aj('bot_alim')->>i.mal)::numeric / 4 * (0.5 + oyun.zar(v_gun || v_bot || i.mal))
                   * case when v_kis->'muhtac' ? i.mal then 2 else 1 end
                   -- büyük ilan dikkat çeker: ilanın bir kısmını da ihtiyacına ekler
                   + 0.12 * i.miktar);
      v_anahtar := 'bot_' || v_bot || '_' || i.mal;
      v_alinan := coalesce((select (gunluk->>v_anahtar)::numeric from oyun.kasabalar where id = p_k), 0);
      continue when v_alinan >= v_ihtiyac;
      -- saatlik bakma ihtimali: ucuz ilana daha sık gelir
      v_oran := least(2.5, 0.35 + 2 * (v_sinir - i.fiyat) / v_taban);
      continue when random() > 1 - exp(-v_oran * v_dk / 60.0);
      v_q := least(v_kalan, v_ihtiyac - v_alinan, greatest(3, round((5 + random() * 20) * (1 + (v_sinir - i.fiyat) / v_taban))));
      continue when v_q < 1;
      v_gelir := v_q * i.fiyat * 0.9;
      v_kalan := v_kalan - v_q;
      update oyun.ilanlar set miktar = miktar - v_q where id = i.id;
      perform oyun.gelir(p_k, i.satici_rol, v_gelir);
      perform oyun.sayac(p_k, 'ihracat', v_q);
      perform oyun.sayac(p_k, v_anahtar, v_q);
      perform oyun.akis_ekle(p_k, i.satici_rol, format('Bölge pazarı: %s kasabası %s ilanından %s %s aldı (+%s ₺).',
        v_bot, oyun.rol_ad(i.satici_rol), v_q, oyun.mal_ad(i.mal), round(v_gelir)), p_zaman);
    end loop;
  end loop;
end $$;

-- Bölgedeki bot kasabaların günlük ilanları
create or replace function oyun.bot_ilanlari_yenile(p_bolge text, p_zaman timestamptz) returns void language plpgsql as $$
-- Bot kasabaların Gümrük tezgahı birkaç saatte bir değişir: kimi ilan satılıp biter, kimi yenilenir.
-- Uzman oldukları malı ucuza ve bol satarlar, muhtaç oldukları malı satmazlar.
declare m record; v_bot text; v_kis jsonb; v_top numeric; v_fiyat numeric; v_eski oyun.ilanlar; v_uzman boolean;
begin
  for m in select * from oyun.mallar loop
    v_top := (oyun.aj('bot_ilan')->>m.mal)::numeric;
    for v_bot in select jsonb_array_elements_text(oyun.aj('botlar')) loop
      v_kis := oyun.bot_kisilik(v_bot);
      v_uzman := v_kis->'uzman' ? m.mal;
      select * into v_eski from oyun.ilanlar where bolge = p_bolge and kasaba_id is null and bot_ad = v_bot and mal = m.mal;
      if v_kis->'muhtac' ? m.mal then
        delete from oyun.ilanlar where id = v_eski.id;
        continue;
      end if;
      -- her yenilemede ilanların yaklaşık üçte biri değişir; süresi dolan ya da biten mutlaka değişir
      continue when v_eski.id is not null and v_eski.miktar > 0 and v_eski.bitis > p_zaman and random() > 0.35;
      delete from oyun.ilanlar where id = v_eski.id;
      continue when not v_uzman and random() < 0.4;
      v_fiyat := round(m.taban * case when v_uzman then 0.6 + random()::numeric * 0.2 else 0.8 + random()::numeric * 0.25 end, 2);
      insert into oyun.ilanlar (bolge, bot_ad, mal, miktar, fiyat, olusturma, bitis)
      values (p_bolge, v_bot, m.mal, greatest(5, round(v_top / 3 * case when v_uzman then 1.6 else 0.6 end * (0.6 + random()::numeric * 0.8))),
        v_fiyat, p_zaman, p_zaman + interval '12 hours');
    end loop;
  end loop;
  update oyun.bolgeler set son_yenileme = p_zaman where bolge = p_bolge;
end $$;

-- Belediye vatandaş kartları havuzu
create or replace function oyun.kart_havuzu() returns jsonb language sql immutable as $$
select '[
  {"baslik": "Mahalle sakinleri parka bank istiyor.", "secenekler": [{"etiket": "Bank koy (300 ₺)", "para": -300, "mutluluk": 3}, {"etiket": "Bütçe yok", "para": 0, "mutluluk": -1}]},
  {"baslik": "Bir yatırımcı kasabaya reklam panosu dikmek istiyor.", "secenekler": [{"etiket": "Kabul (+600 ₺)", "para": 600, "mutluluk": -3}, {"etiket": "Reddet", "para": 0, "mutluluk": 1}]},
  {"baslik": "Okul bahçesinin duvarı yıkıldı.", "secenekler": [{"etiket": "Hemen onar (500 ₺)", "para": -500, "mutluluk": 4}, {"etiket": "Sonra bakarız", "para": 0, "mutluluk": -3}]},
  {"baslik": "Gençler cuma akşamı konser istiyor.", "secenekler": [{"etiket": "Destekle (400 ₺)", "para": -400, "mutluluk": 4}, {"etiket": "Gürültü olur, hayır", "para": 0, "mutluluk": -2}]},
  {"baslik": "Sokak lambaları yanmıyor diye şikayet var.", "secenekler": [{"etiket": "Değiştir (350 ₺)", "para": -350, "mutluluk": 3}, {"etiket": "Bekle", "para": 0, "mutluluk": -2}]},
  {"baslik": "Pazarcılar Cumartesi pazarı kurmak için izin istiyor.", "secenekler": [{"etiket": "İzin ver (+200 ₺ harç)", "para": 200, "mutluluk": 2}, {"etiket": "Market''i koru, izin verme", "para": 0, "mutluluk": -1}]},
  {"baslik": "Sahipsiz köpekler için barınak isteniyor.", "secenekler": [{"etiket": "Barınak yap (450 ₺)", "para": -450, "mutluluk": 3}, {"etiket": "Şimdilik olmaz", "para": 0, "mutluluk": -2}]},
  {"baslik": "Bir vatandaş belediyeye bağış yapmak istiyor ama adının meydana yazılmasını şart koşuyor.", "secenekler": [{"etiket": "Kabul (+500 ₺)", "para": 500, "mutluluk": -1}, {"etiket": "Kibarca reddet", "para": 0, "mutluluk": 1}]},
  {"baslik": "Yağmurdan sonra ana yolda çukurlar oluştu.", "secenekler": [{"etiket": "Asfaltla (600 ₺)", "para": -600, "mutluluk": 4}, {"etiket": "Kum dök (100 ₺)", "para": -100, "mutluluk": 1}]},
  {"baslik": "Esnaf, gece kepenk açık kalabilsin diye izin istiyor.", "secenekler": [{"etiket": "İzin ver", "para": 150, "mutluluk": 1}, {"etiket": "Huzur önemli, hayır", "para": 0, "mutluluk": 1}]}
]'::jsonb
$$;

-- =====================================================================
-- GÜN SONU
-- =====================================================================
create or replace function oyun.gun_sonu(p_kid uuid, p_zaman timestamptz) returns void language plpgsql as $$
declare k oyun.kasabalar; v_maliyet numeric; v_kart jsonb; v_kapsam numeric; v_altyapi numeric;
begin
  select * into k from oyun.kasabalar where id = p_kid;
  insert into oyun.gunler (kasaba_id, gun, nufus, mutluluk, kasa, servet, puan)
  values (k.id, k.gun, round(k.nufus), round(k.mutluluk, 1), round(k.kasa), round(oyun.servet(k.id)), oyun.puan(k.id))
  on conflict (kasaba_id, gun) do update set nufus = excluded.nufus, mutluluk = excluded.mutluluk, kasa = excluded.kasa,
    servet = excluded.servet, puan = excluded.puan;

  -- hizmet bakımı
  update oyun.kasabalar set kasa = kasa - hizmet * oyun.a('hizmet_bakim') * oyun.ms(k.gun, 'bakim') where id = k.id;
  -- altyapı gideri: yol, su, çöp, aydınlatma (nüfusla artar; geç oyunda kasanın şişmesini frenler)
  select round(least(greatest(kasa, 0) * 0.15, oyun.a('altyapi_kisi') * nufus)) into v_altyapi from oyun.kasabalar where id = k.id;
  update oyun.kasabalar set kasa = kasa - v_altyapi where id = k.id;
  perform oyun.sayac(k.id, 'altyapi', v_altyapi);

  perform oyun.pazar_yenile(p_kid);
  perform oyun.ihale_yenile(p_kid);
  -- itibar her gün biraz ortalamaya (3) döner: korumak için her gün iyi iş çıkarmak gerekir
  update oyun.isletmeler set veri = veri || jsonb_build_object('itibar', round(3 + ((veri->>'itibar')::numeric - 3) * 0.88, 3))
    where kasaba_id = p_kid and veri ? 'itibar';
  -- çalışan maaşları (her gün): kasiyer, aşçı, garson, görevli, çoban, şoför, vardiya müdürü...
  -- büyüyen işletmede maaşlar da artar (her seviye +%25)
  for v_kart in select jsonb_build_object('rol', i.rol, 'tutar', sum(g.value::numeric * (oyun.aj('maas')->>g.key)::numeric) * (1 + 0.25 * (i.seviye - 1))) from oyun.isletmeler i
      cross join lateral jsonb_each_text(coalesce(i.veri->'gelisim', '{}')) g
      where i.kasaba_id = k.id and oyun.aj('maas') ? g.key group by i.rol, i.seviye loop
    continue when (v_kart->>'tutar')::numeric <= 0;
    perform oyun.para(k.id, v_kart->>'rol', -(v_kart->>'tutar')::numeric);
    perform oyun.sayac(k.id, 'maas_' || (v_kart->>'rol'), (v_kart->>'tutar')::numeric);
    if (select case when v_kart->>'rol' = 'belediye' then kasa else para end from oyun.isletmeler i2 join oyun.kasabalar k2 on k2.id = i2.kasaba_id
        where i2.kasaba_id = k.id and i2.rol = v_kart->>'rol') < 0 then
      perform oyun.akis_ekle(k.id, v_kart->>'rol', format('%s çalışanlarının maaşını (%s ₺) ödeyecek parası yoktu, borca girdi.', oyun.rol_ad(v_kart->>'rol'), round((v_kart->>'tutar')::numeric)), p_zaman);
    end if;
  end loop;

  -- yeni günün havası (aralık: kış) ve belki bir kriz
  update oyun.kasabalar set hava = (select h.key from jsonb_each_text(coalesce(oyun.aj('mevsimler', oyun.mevsim(k.gun + 1), 'hava'), oyun.aj('hava_olasilik'))) h
      order by -ln(random()) / greatest((h.value)::numeric, 0.001) limit 1) where id = k.id;
  select * into k from oyun.kasabalar where id = p_kid;
  -- kriz uzun süre gelmediyse ihtimal artar (her sakin gün +%10)
  if k.gun >= 3 and coalesce((k.olay->>'bitti')::boolean, true)
     and random() < oyun.a('olay_olasilik') + 0.1 * greatest(0, extract(epoch from (p_zaman - coalesce((k.olay->>'bitis')::timestamptz, p_zaman))) / extract(epoch from oyun.sure(k, 1440)) - 1) then
    perform oyun.olay_baslat(k.id, p_zaman);
  end if;

  -- Belediye NPC (Kaymakam): günde en fazla 2 yatırım
  if not oyun.aktif(k.id, 'belediye', p_zaman) then
    for i in 1..2 loop
      select * into k from oyun.kasabalar where id = p_kid;
      v_maliyet := oyun.konut_maliyet(k.konut);
      v_kapsam := k.hizmet * oyun.a('hizmet_kisi') / greatest(k.nufus, 1);
      if k.nufus > k.konut * oyun.a('konut_kisi') * 0.9 and k.kasa > v_maliyet then
        update oyun.kasabalar set kasa = kasa - v_maliyet, konut = konut + 1 where id = k.id;
        perform oyun.akis_ekle(k.id, 'belediye', 'Kaymakam yeni bir konut bloğu yaptırdı.', p_zaman);
      elsif v_kapsam < 0.8 and k.kasa > oyun.a('hizmet_maliyet') then
        update oyun.kasabalar set kasa = kasa - oyun.a('hizmet_maliyet'), hizmet = hizmet + 1 where id = k.id;
        perform oyun.akis_ekle(k.id, 'belediye', 'Kaymakam yeni bir hizmet binası açtı.', p_zaman);
      end if;
    end loop;
  end if;

  -- Dünün özeti, sayaçları sıfırla, yeni gün
  update oyun.kasabalar set dun = gunluk || jsonb_build_object('gun', gun), gunluk = '{}'::jsonb, gun = gun + 1 where id = k.id;
  perform oyun.hafta_kontrol(k.id, p_zaman);

  -- 3 yeni vatandaş kartı
  delete from oyun.kartlar where kasaba_id = k.id and secilen is null;
  insert into oyun.kartlar (kasaba_id, gun, baslik, secenekler)
  select k.id, k.gun + 1, c->>'baslik', c->'secenekler'
  from (select c from jsonb_array_elements(oyun.kart_havuzu()) c order by random() limit 3) t;

  perform oyun.akis_ekle(k.id, null, format('%s. gün başladı. Nüfus %s, mutluluk %s.', k.gun + 1, round(k.nufus), round(k.mutluluk)), p_zaman);
  if oyun.mevsim(k.gun + 1) <> oyun.mevsim(k.gun) then
    perform oyun.akis_ekle(k.id, null, format('%s %s geldi! %s', oyun.aj('mevsimler', oyun.mevsim(k.gun + 1), 'emoji') #>> '{}',
      oyun.aj('mevsimler', oyun.mevsim(k.gun + 1), 'ad') #>> '{}', oyun.aj('mevsimler', oyun.mevsim(k.gun + 1), 'aciklama') #>> '{}'), p_zaman);
  end if;
end $$;

-- =====================================================================
-- ZAMANI İLERLET: son_tick'ten şimdiye kadar tüm adımları işler
-- =====================================================================
create or replace function oyun.ilerlet(p_kid uuid) returns void language plpgsql as $$
declare
  k oyun.kasabalar; v_simdi timestamptz := oyun.simdi(); v_t timestamptz; v_dk numeric; v_hedef timestamptz;
  v_gun_uzunluk interval; v_bolge_yenileme timestamptz; v_kisa interval; v_uzun interval; v_bas timestamptz := clock_timestamp();
begin
  select * into k from oyun.kasabalar where id = p_kid for update;
  v_kisa := oyun.sure(k, oyun.a('adim_dk'));
  v_uzun := oyun.sure(k, oyun.a('adim_dk') * 3);
  v_gun_uzunluk := oyun.sure(k, 1440);
  v_t := greatest(k.son_tick, v_simdi - oyun.sure(k, oyun.a('max_adim') * oyun.a('adim_dk')));
  -- Uzun aradan sonra hız için 60 dakikalık, son 6 saatte 30, son saatte 10 dakikalık adımlar (Supabase 3 sn sınırı)
  while v_t + v_kisa <= v_simdi loop
    -- Supabase'in 3 sn sınırı: bir çağrıda en fazla ~1,2 sn yetiştir, kalanı sonraki yoklamada (15 sn) devam eder
    exit when clock_timestamp() - v_bas > interval '1200 milliseconds';
    if v_simdi - v_t > oyun.sure(k, 1440) then v_t := v_t + v_uzun * 4; v_dk := oyun.a('adim_dk') * 12;
    elsif v_simdi - v_t > oyun.sure(k, 360) then v_t := v_t + v_uzun * 2; v_dk := oyun.a('adim_dk') * 6;
    elsif v_simdi - v_t > oyun.sure(k, 60) then v_t := v_t + v_uzun; v_dk := oyun.a('adim_dk') * 3;
    else v_t := v_t + v_kisa; v_dk := oyun.a('adim_dk'); end if;
    select son_yenileme into v_bolge_yenileme from oyun.bolgeler where bolge = 'ic-anadolu' for update;
    if v_bolge_yenileme <= v_t - interval '3 hours' then perform oyun.bot_ilanlari_yenile('ic-anadolu', v_t); end if;
    perform oyun.ekonomi_adim(k.id, v_t, v_dk);
    if floor(extract(epoch from (v_t - k.olusturma)) / extract(epoch from v_gun_uzunluk)) + 1 > (select gun from oyun.kasabalar where id = k.id) then
      perform oyun.gun_sonu(k.id, v_t);
    end if;
  end loop;
  if v_t > k.son_tick then update oyun.kasabalar set son_tick = v_t where id = k.id; end if;
  perform oyun.teslimleri_isle(k.id, v_simdi);
end $$;
-- Kasaba Oyunu — telefonların çağırdığı fonksiyonlar (public şeması, REST API'den görünür).

-- =====================================================================
-- OTURUM
-- =====================================================================
create or replace function oyun.oyuncu(p_jeton uuid) returns oyun.oyuncular language plpgsql as $$
declare o oyun.oyuncular;
begin
  update oyun.oyuncular set son_gorulme = oyun.simdi() where jeton = p_jeton returning * into o;
  if o.id is null then raise exception 'Oturum bulunamadı, kasabaya tekrar katıl.'; end if;
  return o;
end $$;

create or replace function oyun.rolum(p_o oyun.oyuncular, p_rol text) returns void language plpgsql as $$
begin
  if not exists (select 1 from oyun.isletmeler where kasaba_id = p_o.kasaba_id and rol = p_rol and oyuncu_id = p_o.id) then
    raise exception '% senin rolün değil.', oyun.rol_ad(p_rol);
  end if;
  update oyun.isletmeler set son_aktif = oyun.simdi() where kasaba_id = p_o.kasaba_id and rol = p_rol;
end $$;

create or replace function oyun.kasaba_olustur(p_ad text) returns oyun.kasabalar language plpgsql as $$
declare k oyun.kasabalar; v_kod text; r text;
begin
  loop
    v_kod := upper(substr(md5(random()::text), 1, 5));
    exit when not exists (select 1 from oyun.kasabalar where kod = v_kod);
  end loop;
  insert into oyun.kasabalar (kod, ad, olusturma, son_tick) values (v_kod, p_ad, oyun.simdi(), oyun.simdi()) returning * into k;
  foreach r in array array['ciftlik','depo','market','restoran','eglence','belediye'] loop
    insert into oyun.isletmeler (kasaba_id, rol, para, veri) values (k.id, r, oyun.a('baslangic_para'),
      case r
        when 'ciftlik' then '{"hayvan": {"tavuk": 6, "inek": 3}}'::jsonb || jsonb_build_object('hayvan_son', oyun.simdi())
        when 'depo' then '{"kamyonlar": []}'::jsonb
        when 'market' then jsonb_build_object('fiyat', '{}'::jsonb, 'kurallar', oyun.npc_kurallari('market', 50), 'kural_oto', true)
        when 'restoran' then jsonb_build_object('menu', '["menemen", "tost"]'::jsonb, 'kurallar', oyun.npc_kurallari('restoran', 50), 'kural_oto', true)
        when 'eglence' then jsonb_build_object('durum', 100, 'bilet', 1, 'kurallar', oyun.npc_kurallari('eglence', 50), 'kural_oto', true)
        else '{}'::jsonb end);
  end loop;
  -- başlangıç stokları
  perform oyun.stok_ekle(k.id, x.rol, x.mal, x.n) from (values
    ('ciftlik', 'sut', 60), ('ciftlik', 'yumurta', 40), ('ciftlik', 'domates', 40), ('ciftlik', 'patates', 30), ('ciftlik', 'bugday', 60),
    ('ciftlik', 'peynir', 5), ('ciftlik', 'un', 20),
    ('market', 'sut', 30), ('market', 'yumurta', 30), ('market', 'domates', 25), ('market', 'patates', 20), ('market', 'ekmek', 30),
    ('market', 'peynir', 6), ('market', 'yogurt', 15), ('market', 'un', 40), ('market', 'simit', 10), ('market', 'tereyag', 3), ('market', 'bal', 2),
    ('restoran', 'domates', 20), ('restoran', 'yumurta', 30), ('restoran', 'ekmek', 20), ('restoran', 'peynir', 10),
    ('restoran', 'patates', 15), ('restoran', 'yogurt', 10), ('restoran', 'un', 5), ('restoran', 'sut', 15), ('restoran', 'bal', 3),
    ('eglence', 'ekmek', 10), ('eglence', 'peynir', 3), ('eglence', 'misir', 20), ('eglence', 'yogurt', 10)) x(rol, mal, n);
  insert into oyun.kartlar (kasaba_id, gun, baslik, secenekler)
  select k.id, 1, c->>'baslik', c->'secenekler' from (select c from jsonb_array_elements(oyun.kart_havuzu()) c order by random() limit 3) t;
  perform oyun.akis_ekle(k.id, null, format('%s kuruldu! Nüfus 50.', p_ad));
  if (select son_yenileme from oyun.bolgeler where bolge = 'ic-anadolu') <= oyun.simdi() - interval '1 day' then
    perform oyun.bot_ilanlari_yenile('ic-anadolu', oyun.simdi());
  end if;
  return k;
end $$;

create or replace function public.kasaba_kur(p_kasaba text, p_ad text) returns jsonb
language plpgsql security definer set search_path = oyun, public as $$
declare k oyun.kasabalar; o oyun.oyuncular;
begin
  if length(trim(coalesce(p_kasaba, ''))) < 2 or length(trim(coalesce(p_ad, ''))) < 2 then raise exception 'Kasaba adı ve adın en az 2 harf olmalı.'; end if;
  k := oyun.kasaba_olustur(left(trim(p_kasaba), 30));
  insert into oyun.oyuncular (kasaba_id, ad) values (k.id, left(trim(p_ad), 20)) returning * into o;
  return jsonb_build_object('jeton', o.jeton, 'kod', k.kod);
end $$;

create or replace function public.kasabaya_katil(p_kod text, p_ad text) returns jsonb
language plpgsql security definer set search_path = oyun, public as $$
declare k oyun.kasabalar; o oyun.oyuncular;
begin
  select * into k from oyun.kasabalar where kod = upper(trim(p_kod));
  if k.id is null then raise exception 'Bu kodla bir kasaba yok.'; end if;
  if length(trim(coalesce(p_ad, ''))) < 2 then raise exception 'Adın en az 2 harf olmalı.'; end if;
  select * into o from oyun.oyuncular where kasaba_id = k.id and lower(ad) = lower(trim(p_ad));
  if o.id is not null then raise exception 'Bu isimde biri zaten var. Başka bir isim seç.'; end if;
  insert into oyun.oyuncular (kasaba_id, ad) values (k.id, left(trim(p_ad), 20)) returning * into o;
  perform oyun.akis_ekle(k.id, null, format('%s kasabaya katıldı.', o.ad));
  return jsonb_build_object('jeton', o.jeton, 'kod', k.kod);
end $$;

-- =====================================================================
-- DURUM: ekranın ihtiyacı olan her şey
-- =====================================================================
create or replace function oyun.durum_json(p_o oyun.oyuncular) returns jsonb language plpgsql as $$
declare k oyun.kasabalar; v_simdi timestamptz := oyun.simdi();
begin
  select * into k from oyun.kasabalar where id = p_o.kasaba_id;
  return jsonb_build_object(
    'simdi', v_simdi,
    'ben', jsonb_build_object('id', p_o.id, 'ad', p_o.ad,
      'roller', coalesce((select jsonb_agg(rol) from oyun.isletmeler where kasaba_id = k.id and oyuncu_id = p_o.id), '[]'::jsonb),
      'enerji', (select jsonb_build_object('deger', round(oyun.enerji_simdi(x, v_simdi), 3), 'max', oyun.a('enerji_max'), 'dk', oyun.a('enerji_dk'),
        'maliyet', oyun.aj('enerji_maliyet'), 'reklam_enerji', oyun.a('reklam_enerji'), 'vardiya', x.vardiya, 'reklam_tavan', oyun.a('reklam_tavan'),
        'xp', coalesce((x.istatistik->>'xp')::numeric, 0), 'usta', oyun.usta_sv((x.istatistik->>'xp')::numeric),
        'reklam_kalan', oyun.a('reklam_gunluk') - case when (x.reklam->>'gun')::int = k.gun then (x.reklam->>'n')::int else 0 end)
        from oyun.oyuncular x where x.id = p_o.id)),
    'kasaba', jsonb_build_object('ad', k.ad, 'kod', k.kod, 'gun', k.gun, 'nufus', round(k.nufus), 'mutluluk', round(k.mutluluk, 1),
      'kasa', round(k.kasa), 'vergi', k.vergi, 'konut', k.konut, 'konut_kap', k.konut * oyun.a('konut_kisi'), 'hizmet', k.hizmet,
      'hizmet_kap', k.hizmet * oyun.a('hizmet_kisi'), 'hiz', k.hiz, 'yetisiyor', k.son_tick < v_simdi - oyun.sure(k, 30),
      'konut_maliyet', round(oyun.konut_maliyet(k.konut) * (1 - 0.04 * oyun.gelisim(k.id, 'belediye', 'imar'))), 'hizmet_maliyet', round(oyun.a('hizmet_maliyet') * (1 - 0.04 * oyun.gelisim(k.id, 'belediye', 'imar'))),
      'gosterge', jsonb_build_object('ihtiyac', round(k.g_ihtiyac, 2), 'fiyat', round(k.g_fiyat, 2), 'hizmet', round(k.g_hizmet, 2), 'eglence', round(k.g_eglence, 2)),
      'puan', oyun.puan(k.id), 'servet', round(oyun.servet(k.id)), 'gunluk', k.gunluk, 'dun', k.dun, 'hafta', k.hafta,
      'olay', k.olay, 'hava', k.hava, 'sezon_gun', oyun.a('sezon_gun'), 'proje', k.proje || jsonb_build_object('gerek', oyun.proje_asama(k), 'toplam', oyun.proje_toplam(k),
        'yolda', coalesce((select jsonb_object_agg(mal, n) from (select mal, sum(miktar) n from oyun.siparisler where kasaba_id = k.id and alici = 'proje' and durum in ('hazir', 'yolda') group by mal) t), '{}'::jsonb)),
      'projeler', oyun.aj('projeler'), 'mevsim', oyun.mevsim(k.gun), 'mevsimler', oyun.aj('mevsimler'), 'festival', jsonb_build_object('ucret', oyun.festival_ucret(k), 'hazir', oyun.festival_hazir(k)),
      'gun_bitis', k.olusturma + oyun.sure(k, 1440) * k.gun),
    'oyuncular', coalesce((select jsonb_agg(jsonb_build_object('ad', o.ad, 'son_gorulme', o.son_gorulme, 'istatistik', o.istatistik, 'ben', o.id = p_o.id,
        'roller', coalesce((select jsonb_agg(rol) from oyun.isletmeler where oyuncu_id = o.id), '[]'::jsonb)) order by o.olusturma)
      from oyun.oyuncular o where o.kasaba_id = k.id), '[]'::jsonb),
    'isletmeler', (select jsonb_object_agg(i.rol, jsonb_build_object(
        'oyuncu', (select ad from oyun.oyuncular where id = i.oyuncu_id), 'benim', i.oyuncu_id = p_o.id,
        'aktif', oyun.aktif(k.id, i.rol), 'para', round(case when i.rol = 'belediye' then k.kasa else i.para end),
        'seviye', i.seviye, 'yukseltme', case when i.seviye < oyun.a('max_seviye') then oyun.yukseltme_maliyet(i.seviye) end, 'yukseltme_nufus', case when i.seviye < oyun.a('max_seviye') then (oyun.aj('seviye_nufus')->>(i.seviye + 1))::int end,
        'veri', i.veri,
        'stok', coalesce((select jsonb_object_agg(s.mal, round(s.miktar, 1)) from oyun.stok s where s.kasaba_id = k.id and s.rol = i.rol), '{}'::jsonb)))
      from oyun.isletmeler i where i.kasaba_id = k.id),
    'siparisler', coalesce((select jsonb_agg(to_jsonb(s) order by s.id desc) from (
        select id, alici, satici, kaynak, mal, miktar, birim_fiyat, durum, olusturma, hazir_zaman, teslim_zaman, nakliye
        from oyun.siparisler where kasaba_id = k.id and (durum in ('acik','hazir','yolda') or olusturma > v_simdi - interval '1 day')
        order by id desc limit 60) s), '[]'::jsonb),
    'ilanlar', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'bot', bot_ad, 'benim', kasaba_id = k.id, 'rol', satici_rol,
        'mal', mal, 'miktar', miktar, 'fiyat', fiyat, 'alis', round(fiyat + oyun.taban(mal) * (1 + oyun.a('gumruk_nakliye')), 2), 'bitis', bitis) order by mal, fiyat)
      from oyun.ilanlar where bolge = 'ic-anadolu' and miktar > 0 and (kasaba_id is null or kasaba_id = k.id)), '[]'::jsonb),
    'isler', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'rol', rol, 'tur', tur, 'yuva', yuva, 'mal', mal, 'miktar', miktar, 'bitis', bitis, 'sulama', sulama, 'ot', ot) order by id)
      from oyun.isler where kasaba_id = k.id and not toplandi), '[]'::jsonb),
    'akis', coalesce((select jsonb_agg(jsonb_build_object('zaman', zaman, 'rol', rol, 'metin', metin) order by id desc)
      from (select * from oyun.akis where kasaba_id = k.id order by id desc limit 40) a), '[]'::jsonb),
    'kartlar', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'baslik', baslik, 'secenekler', secenekler, 'secilen', secilen) order by id)
      from oyun.kartlar where kasaba_id = k.id and gun = k.gun), '[]'::jsonb),
    'gunler', coalesce((select jsonb_agg(to_jsonb(g) - 'kasaba_id' order by gun) from oyun.gunler g where kasaba_id = k.id), '[]'::jsonb),
    'acil_kalan', jsonb_build_object('limit', floor(k.nufus * oyun.a('acil_limit'))),
    'mesajlar', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'ad', ad, 'rol', rol, 'metin', metin, 'zaman', zaman, 'ben', oyuncu_id = p_o.id) order by id)
      from (select * from oyun.mesajlar where kasaba_id = k.id order by id desc limit 30) m), '[]'::jsonb),
    'lig', oyun.lig(k),
    'ayar', jsonb_build_object(
      'mallar', (select jsonb_agg(to_jsonb(m) order by sira) from oyun.mallar m),
      'tarla', oyun.aj('tarla'), 'hayvan', oyun.aj('hayvan'), 'atolye', oyun.aj('atolye'), 'yemekler', oyun.aj('yemekler'), 'gorevler', oyun.aj('gorevler'), 'gorev_odul', oyun.a('gorev_odul'), 'gorev_bonus', oyun.a('gorev_bonus'),
      'mekanlar', oyun.aj('mekanlar'), 'kar_markup', oyun.a('kar_markup'), 'depo_ucret', oyun.a('depo_ucret'), 'kademe', oyun.aj('kademe'), 'esyalar', oyun.aj('esyalar'), 'kademe_yildiz', oyun.aj('kademe_yildiz'), 'kademe_tavan', oyun.aj('kademe_tavan'), 'evre_kademe', oyun.aj('evre_kademe'), 'evre_ad', oyun.aj('evre_ad'), 'ekspres_dk', round(oyun.a('ekspres_dk') / k.hiz, 1), 'gec_dk', round(oyun.a('gec_dk') / k.hiz, 1), 'yipranma_sinir', oyun.a('yipranma_sinir'), 'bakim_ucret', oyun.a('bakim_ucret'), 'ekspres_prim', oyun.a('ekspres_prim'),
      'tarla_sayi', least(18, oyun.tarla_sayi(k.id)),
      'kamyon_kapasite', oyun.kamyon_kap(k.id), 'kamyon_sayi', oyun.kamyon_sayi(k.id),
      'kamyon_dk', round(oyun.a('kamyon_dk') / k.hiz, 1), 'birikim_saat', oyun.a('birikim_saat'),
      'tezgah_gunluk', oyun.a('tezgah_gunluk') * oyun.seviye(k.id, 'ciftlik'), 'tezgah_fiyat', oyun.a('tezgah_fiyat'),
      'market_kasa', oyun.aj('market_kasa'), 'restoran_masa', oyun.aj('restoran_masa'),
      'acil_carpan', oyun.a('acil_carpan'), 'max_seviye', oyun.a('max_seviye'), 'gelisim', oyun.aj('gelisim'), 'bufe', oyun.aj('bufe'), 'tedarik', oyun.aj('tedarik'),
      'eglence_sv', oyun.aj('eglence_sv'), 'maas', oyun.aj('maas'), 'eglence_canli', oyun.eglence_canli_kap(k), 'oto_kurallar', jsonb_build_object('market', oyun.npc_kurallari('market', k.nufus), 'restoran', oyun.npc_kurallari('restoran', k.nufus), 'eglence', oyun.npc_kurallari('eglence', k.nufus)), 'bufe_fiyat', oyun.a('bufe_fiyat'), 'bufe_oran', oyun.a('bufe_oran'),
      'depo_markup', oyun.a('depo_markup'), 'market_canli', oyun.aj('market_canli'),
      'sikayet_gunluk', oyun.a('sikayet_gunluk'), 'konut_kisi', oyun.a('konut_kisi'), 'sikayet_maliyet', oyun.a('sikayet_maliyet'), 'tam_sefer_bonus', oyun.a('tam_sefer_bonus'))
  );
end $$;

create or replace function public.durum(p_jeton uuid) returns jsonb
language plpgsql security definer set search_path = oyun, public as $$
declare o oyun.oyuncular;
begin
  o := oyun.oyuncu(p_jeton);
  perform oyun.ilerlet(o.kasaba_id);
  return oyun.durum_json(o);
end $$;

-- =====================================================================
-- EYLEMLER
-- =====================================================================
-- Bölge ligi: bölgedeki gerçek kasabalar ve bot kasabalar (botların puanı güne göre büyür, her birinin kendi temposu var)
create or replace function oyun.bot_puan(p_ad text, p_gun int) returns numeric language sql immutable as $$
  select round(55 * power(1.045, p_gun) * f * (65 + (h % 15)) / 10 + (30000 + 2200 * p_gun * f) / 50)
  from (select 0.75 + (abs(hashtext(p_ad)) % 50) / 100.0 f, abs(hashtext(p_ad || 'm')) h) t
$$;
create or replace function oyun.lig(p_k oyun.kasabalar) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(x order by (x->>'puan')::numeric desc), '[]'::jsonb) from (
    select jsonb_build_object('ad', ad, 'puan', oyun.puan(id), 'nufus', round(nufus), 'ben', id = p_k.id, 'bot', false) x
      from (select * from oyun.kasabalar order by (id = p_k.id) desc, son_tick desc limit 12) gercek
    union all
    select jsonb_build_object('ad', b, 'puan', oyun.bot_puan(b, p_k.gun), 'nufus', round(55 * power(1.045, p_k.gun) * (0.75 + (abs(hashtext(b)) % 50) / 100.0)), 'ben', false, 'bot', true)
      from jsonb_array_elements_text(oyun.aj('botlar')) b
  ) t
$$;

create or replace function oyun.satis_tabani(p_satici text, p_mal text) returns numeric language sql stable as $$
  select oyun.taban(p_mal) * case p_satici when 'market' then oyun.a('kar_markup') when 'depo' then oyun.a('depo_markup') else 1 end
$$;

-- Komşuluk (imar planı): konutun yanında park +1, okul/sağlık +0,5, trafo -0,5 (konut başına -1..+2).
-- Toplam puan mutluluğa ×0,35 eklenir (-3..+6).
create or replace function oyun.komsuluk(p_harita jsonb) returns numeric language sql immutable as $$
  select round(least(6, greatest(-3, coalesce(sum(p), 0) * 0.35)), 2) from (
    select least(2, greatest(-1, coalesce(sum(case n.value->>'tur' when 'park' then 1 when 'okul' then 0.5 when 'saglik' then 0.5 when 'enerji' then -0.5 else 0 end), 0))) p
    from jsonb_array_elements(p_harita) b
    left join jsonb_array_elements(p_harita) n on abs((n.value->>'x')::int - (b.value->>'x')::int) <= 1 and abs((n.value->>'y')::int - (b.value->>'y')::int) <= 1
      and not (n.value->>'x' = b.value->>'x' and n.value->>'y' = b.value->>'y')
    where b.value->>'tur' = 'konut' group by b.value) t
$$;

-- Belediye haritası: binanın yeri (x, y) belediye işletmesinin verisinde tutulur
create or replace function oyun.harita_koy(p_k uuid, p_tur text, p_arg jsonb) returns void language plpgsql as $$
declare v_harita jsonb; v_x int := (p_arg->>'x')::int; v_y int := (p_arg->>'y')::int;
begin
  if v_x is null or v_y is null then return; end if;
  if v_x < 0 or v_x > 5 or v_y < 0 or v_y > 7 then raise exception 'Harita dışı.'; end if;
  select coalesce(veri->'harita', '[]') into v_harita from oyun.isletmeler where kasaba_id = p_k and rol = 'belediye';
  if exists (select 1 from jsonb_array_elements(v_harita) b where (b->>'x')::int = v_x and (b->>'y')::int = v_y) then
    raise exception 'Bu arsa dolu.'; end if;
  v_harita := v_harita || jsonb_build_array(jsonb_build_object('x', v_x, 'y', v_y, 'tur', p_tur));
  update oyun.isletmeler set veri = jsonb_set(veri, '{harita}', v_harita) || jsonb_build_object('komsuluk', oyun.komsuluk(v_harita))
    where kasaba_id = p_k and rol = 'belediye';
end $$;

create or replace function public.eylem(p_jeton uuid, p_eylem text, p_arg jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = oyun, public as $$
declare
  o oyun.oyuncular; k oyun.kasabalar; v_simdi timestamptz := oyun.simdi();
  v_rol text; v_mal text; v_miktar numeric; v_fiyat numeric; v_id bigint; v_sv int; v_veri jsonb; v_maliyet numeric;
  s oyun.siparisler; il oyun.ilanlar; j oyun.isler; v_cfg jsonb; v_n int; v_top numeric; v_saat numeric; v_kart oyun.kartlar;
  v_kamyon jsonb; v_bos int; v_ids bigint[]; v_tur text; v_kd text;
  v_tb jsonb; v_kova numeric; v_tur2 text; v_bahsis numeric; v_canli numeric; v_kazanc numeric := 0; v_kap numeric; v_dk numeric; v_yem numeric; v_kalan numeric; v_oran numeric;
begin
  o := oyun.oyuncu(p_jeton);
  perform oyun.ilerlet(o.kasaba_id);
  select * into k from oyun.kasabalar where id = o.kasaba_id;
  v_rol := p_arg->>'rol';

  case p_eylem
  -- ---------------- ROLLER
  when 'rol_al' then
    if (select count(*) from oyun.isletmeler where kasaba_id = k.id and oyuncu_id = o.id) >= 2 then
      raise exception 'En fazla 2 rol alabilirsin.'; end if;
    update oyun.isletmeler set oyuncu_id = o.id, son_aktif = v_simdi where kasaba_id = k.id and rol = v_rol and oyuncu_id is null;
    if not found then raise exception 'Bu rol dolu.'; end if;
    perform oyun.akis_ekle(k.id, v_rol, format('%s artık %s rolünde.', o.ad, oyun.rol_ad(v_rol)));
  when 'rol_birak' then
    perform oyun.rolum(o, v_rol);
    update oyun.isletmeler set oyuncu_id = null where kasaba_id = k.id and rol = v_rol;
    perform oyun.akis_ekle(k.id, v_rol, format('%s, %s rolünü bıraktı. NPC devraldı.', o.ad, oyun.rol_ad(v_rol)));

  -- ---------------- YÜKSELTME
  when 'yukselt' then
    perform oyun.rolum(o, v_rol);
    -- Belediye de evre atlar (kasadan ödenir): ekip merdivenlerinin tavanı ve yeni ekipler açılır
    select seviye into v_sv from oyun.isletmeler where kasaba_id = k.id and rol = v_rol;
    if v_sv >= oyun.a('max_seviye') then raise exception 'En üst seviyedesin.'; end if;
    if k.nufus < (oyun.aj('seviye_nufus')->>(v_sv + 1))::numeric then
      raise exception 'Kasaba % kişiye ulaşınca %. seviyeye çıkabilirsin (şu an %).', oyun.aj('seviye_nufus')->>(v_sv + 1), v_sv + 1, round(k.nufus); end if;
    if exists (select 1 from jsonb_each(coalesce(oyun.aj('kademe', v_rol), '{}')) x
               where coalesce((x.value->>'sv')::int, 1) <= v_sv and oyun.kademe(k.id, v_rol, x.key) < (oyun.aj('evre_kademe')->>(v_sv + 1))::int) then
      raise exception 'Yeni evre için bütün istasyonlar en az % seviye olmalı.', oyun.aj('evre_kademe')->>(v_sv + 1); end if;
    v_maliyet := oyun.yukseltme_maliyet(v_sv);
    perform oyun.harca(k.id, v_rol, v_maliyet);
    update oyun.isletmeler set seviye = seviye + 1, yatirim = yatirim + v_maliyet where kasaba_id = k.id and rol = v_rol;
    perform oyun.akis_ekle(k.id, v_rol, format('%s %s. seviyeye çıktı!', oyun.rol_ad(v_rol), v_sv + 1));

  when 'kademe' then
    -- İstasyon merdiveni: adet kadar (ya da para yettiğince, en fazla 100) seviye al
    perform oyun.rolum(o, v_rol);
    v_tur := p_arg->>'anahtar';
    v_cfg := oyun.aj('kademe', v_rol, v_tur);
    if v_cfg is null then raise exception 'Böyle bir istasyon yok.'; end if;
    select veri, seviye into v_veri, v_sv from oyun.isletmeler where kasaba_id = k.id and rol = v_rol;
    v_n := coalesce((v_veri->'kademe'->>v_tur)::int, 1);
    if coalesce((v_cfg->>'sv')::int, 1) > v_sv then raise exception '% işletme %. seviyeye çıkınca açılır.', v_cfg->>'ad', v_cfg->>'sv'; end if;
    v_kap := (oyun.aj('kademe_tavan')->>v_sv)::int;
    if v_n >= v_kap then raise exception 'Bu evrede en fazla % seviye. İşletmeyi büyüt.', v_kap; end if;
    v_top := 0; v_bos := 0;
    -- Belediye kasa parasıyla alır
    v_kalan := case when v_rol = 'belediye' then (select kasa from oyun.kasabalar where id = k.id) else (select para from oyun.isletmeler where kasaba_id = k.id and rol = v_rol) end;
    while v_bos < least(100, greatest(1, coalesce((p_arg->>'adet')::int, 1))) and v_n + v_bos < v_kap loop
      v_maliyet := round((v_cfg->>'taban')::numeric * power((v_cfg->>'artis')::float8, v_n + v_bos - 1)::numeric);
      exit when v_top + v_maliyet > v_kalan;
      v_top := v_top + v_maliyet; v_bos := v_bos + 1;
    end loop;
    if v_bos = 0 then raise exception 'Paran yetmiyor (gereken % ₺).', round((v_cfg->>'taban')::numeric * power((v_cfg->>'artis')::float8, v_n - 1)::numeric); end if;
    perform oyun.harca(k.id, v_rol, v_top);
    update oyun.isletmeler set veri = jsonb_set(veri, '{kademe}', coalesce(veri->'kademe', '{}') || jsonb_build_object(v_tur, v_n + v_bos)),
      yatirim = yatirim + v_top where kasaba_id = k.id and rol = v_rol;
    -- eşik geçildiyse yıldız: akışa yaz, XP ver
    select count(*) into v_id from jsonb_array_elements_text(oyun.aj('kademe_yildiz')) y where y::int > v_n and y::int <= v_n + v_bos;
    if v_id > 0 then
      perform oyun.xp_ekle(o.id, 10 * v_id);
      -- kademe yıldızları da eşya almak için harcanabilir (her rolde yıldız kazanma yolu)
      update oyun.oyuncular set istatistik = istatistik || jsonb_build_object('yildiz_kd_' || v_rol, coalesce((istatistik->>('yildiz_kd_' || v_rol))::int, 0) + v_id) where id = o.id;
      perform oyun.akis_ekle(k.id, v_rol, format('⭐ %s %s. seviyeye ulaştı ve yıldız kazandı!', v_cfg->>'ad', v_n + v_bos));
    end if;
  when 'esya_al' then
    -- Kalıcı eşya: vardiya yıldızlarıyla alınır, oyuncunun kendisinde kalır
    v_tur := p_arg->>'anahtar';
    v_cfg := oyun.aj('esyalar', v_rol, v_tur);
    if v_cfg is null then raise exception 'Böyle bir eşya yok.'; end if;
    v_n := coalesce((o.istatistik->'esya'->v_rol->>v_tur)::int, 0);
    if v_n >= (v_cfg->>'max')::int then raise exception 'Bu eşya en üst seviyede.'; end if;
    v_maliyet := round((v_cfg->>'taban')::numeric * power((v_cfg->>'artis')::float8, v_n)::numeric);
    if oyun.yildiz_bakiye(o.istatistik) < v_maliyet then raise exception 'Yeterli yıldızın yok (gereken ⭐%).', v_maliyet; end if;
    update oyun.oyuncular set istatistik = jsonb_set(istatistik || jsonb_build_object('yildiz_harcanan', coalesce((istatistik->>'yildiz_harcanan')::int, 0) + v_maliyet,
        'esya', coalesce(istatistik->'esya', '{}') || jsonb_build_object(v_rol, coalesce(istatistik->'esya'->v_rol, '{}'))),
      array['esya', v_rol, v_tur], to_jsonb(v_n + 1)) where id = o.id;
  when 'sandik_ac' then
    -- Günlük ekipman sandığı: o gün bir rolünde en az 2 görev ödülü alındıysa açılır; rastgele eşyaya +1/+2/+3 (sıradan/nadir/efsane)
    if coalesce((o.istatistik->>'sandik_gun')::int, 0) >= k.gun then raise exception 'Bugünkü sandığını açtın. Yarın yenisi gelir.'; end if;
    if not exists (select 1 from oyun.isletmeler where kasaba_id = k.id and oyuncu_id = o.id
                   and (veri->'gorev'->>'gun')::int = k.gun and jsonb_array_length(coalesce(veri->'gorev'->'alinan', '[]')) >= 2) then
      raise exception 'Sandık için bugün bir işletmende en az 2 günlük görev ödülü al.'; end if;
    v_oran := random();
    v_n := case when v_oran < 0.05 then 3 when v_oran < 0.30 then 2 else 1 end;
    select i.rol, x.key, x.value into v_rol, v_tur, v_cfg
      from oyun.isletmeler i, jsonb_each(oyun.aj('esyalar', i.rol)) x
      where i.kasaba_id = k.id and i.oyuncu_id = o.id and coalesce((o.istatistik->'esya'->i.rol->>x.key)::int, 0) < (x.value->>'max')::int
      order by random() limit 1;
    if v_tur is null then
      -- bütün eşyalar dolu: yıldız ver
      update oyun.oyuncular set istatistik = istatistik || jsonb_build_object('sandik_gun', k.gun, 'yildiz_sandik', coalesce((istatistik->>'yildiz_sandik')::int, 0) + 5 * v_n,
        'sandik_son', jsonb_build_object('nadir', v_n, 'yildiz', 5 * v_n)) where id = o.id;
    else
      v_sv := least((v_cfg->>'max')::int, coalesce((o.istatistik->'esya'->v_rol->>v_tur)::int, 0) + v_n);
      update oyun.oyuncular set istatistik = jsonb_set(istatistik || jsonb_build_object('sandik_gun', k.gun,
          'sandik_son', jsonb_build_object('nadir', v_n, 'rol', v_rol, 'esya', v_tur, 'lv', v_sv, 'yildiz', case when v_n = 3 then 5 else 0 end),
          'yildiz_sandik', coalesce((istatistik->>'yildiz_sandik')::int, 0) + case when v_n = 3 then 5 else 0 end,
          'esya', coalesce(istatistik->'esya', '{}') || jsonb_build_object(v_rol, coalesce(istatistik->'esya'->v_rol, '{}'))),
        array['esya', v_rol, v_tur], to_jsonb(v_sv)) where id = o.id;
      perform oyun.akis_ekle(k.id, v_rol, format('🎁 %s sandıktan %s çıkardı: %s Lv %s!', o.ad,
        case v_n when 3 then 'EFSANE' when 2 then 'nadir' else 'sıradan' end, v_cfg->>'ad', v_sv));
    end if;
  when 'gelistir' then
    -- İşletme gelişimi: istasyon, masa, eleman, dekor... maliyet seviyeyle katlanır
    perform oyun.rolum(o, v_rol);
    v_tur := p_arg->>'anahtar';
    select veri, seviye into v_veri, v_sv from oyun.isletmeler where kasaba_id = k.id and rol = v_rol;
    v_cfg := oyun.aj('gelisim', v_rol, case when v_tur like 'ist\_%' then 'istasyon' else v_tur end);
    if v_cfg is null then raise exception 'Böyle bir geliştirme yok.'; end if;
    v_n := coalesce((v_veri->'gelisim'->>v_tur)::int, 0);
    v_maliyet := (v_cfg->>'taban')::numeric * power((v_cfg->>'artis')::float8, v_n)::numeric;
    if v_tur like 'ist\_%' then
      v_mal := substr(v_tur, 5);
      v_tb := coalesce(oyun.aj('yemekler', v_mal), oyun.aj('urunler', v_rol, v_mal));
      if v_tb is null then raise exception 'Böyle bir istasyon yok.'; end if;
      if (v_tb->>'sv')::int > v_sv then raise exception 'Bu tarif henüz açılmadı.'; end if;
      v_maliyet := v_maliyet * greatest(1, coalesce((v_tb->>'fiyat')::numeric, 30) / 30);
    end if;
    v_maliyet := round(v_maliyet);
    if v_n >= coalesce((v_cfg->>'max')::int, (v_cfg->'max_sv'->>v_sv)::int, 0) then
      raise exception 'Bu seviyede daha fazla olmaz. İşletmeyi büyüt.'; end if;
    perform oyun.harca(k.id, v_rol, v_maliyet);
    update oyun.isletmeler set veri = jsonb_set(veri, '{gelisim}', coalesce(veri->'gelisim', '{}') || jsonb_build_object(v_tur, v_n + 1)),
      yatirim = yatirim + v_maliyet where kasaba_id = k.id and rol = v_rol;

  -- ---------------- SİPARİŞ
  when 'siparis_ac' then
    perform oyun.rolum(o, p_arg->>'alici');
    v_mal := p_arg->>'mal'; v_miktar := floor((p_arg->>'miktar')::numeric);
    if v_miktar < 1 or v_miktar > 2000 then raise exception 'Miktar 1 ile 2000 arasında olmalı.'; end if;
    if p_arg->>'satici' = p_arg->>'alici' then raise exception 'Kendinden sipariş veremezsin.'; end if;
    if not oyun.tedarik_gecerli(p_arg->>'alici', p_arg->>'satici', v_mal) then
      raise exception '% bu malı % işletmesinden isteyemez. Mallar üreticiden ya da Depo''dan alınır.',
        oyun.rol_ad(p_arg->>'alici'), oyun.rol_ad(p_arg->>'satici'); end if;
    v_fiyat := round(coalesce((p_arg->>'fiyat')::numeric, oyun.satis_tabani(p_arg->>'satici', v_mal)), 2);
    if v_fiyat < oyun.satis_tabani(p_arg->>'satici', v_mal) * 0.8 - 0.001 or v_fiyat > oyun.satis_tabani(p_arg->>'satici', v_mal) * 1.2 + 0.001 then
      raise exception 'Fiyat taban fiyatın ±%%20 bandında olmalı.'; end if;
    insert into oyun.siparisler (kasaba_id, alici, satici, mal, miktar, birim_fiyat, olusturma)
    values (k.id, p_arg->>'alici', p_arg->>'satici', v_mal, v_miktar, v_fiyat, v_simdi);
    perform oyun.akis_ekle(k.id, p_arg->>'alici', format('Sipariş: %s → %s, %s %s (birim %s ₺).', oyun.rol_ad(p_arg->>'satici'),
      oyun.rol_ad(p_arg->>'alici'), v_miktar, oyun.mal_ad(v_mal), v_fiyat));
  when 'siparis_kabul' then
    select * into s from oyun.siparisler where id = (p_arg->>'id')::bigint and kasaba_id = k.id for update;
    if s.durum is distinct from 'acik' then raise exception 'Sipariş artık açık değil.'; end if;
    perform oyun.rolum(o, s.satici);
    perform oyun.stok_dus(k.id, s.satici, s.mal, s.miktar);
    update oyun.siparisler set durum = 'hazir', hazir_zaman = v_simdi where id = s.id;
    perform oyun.akis_ekle(k.id, s.satici, format('%s, %s %s siparişini hazırladı. Depo''yu bekliyor.', oyun.rol_ad(s.satici), s.miktar, oyun.mal_ad(s.mal)));
  when 'siparis_reddet' then
    select * into s from oyun.siparisler where id = (p_arg->>'id')::bigint and kasaba_id = k.id for update;
    if s.durum is distinct from 'acik' then raise exception 'Sipariş artık açık değil.'; end if;
    perform oyun.rolum(o, s.satici);
    update oyun.siparisler set durum = 'iptal' where id = s.id;
    perform oyun.akis_ekle(k.id, s.satici, format('%s, %s %s siparişini reddetti.', oyun.rol_ad(s.satici), s.miktar, oyun.mal_ad(s.mal)));
  when 'siparis_iptal' then
    select * into s from oyun.siparisler where id = (p_arg->>'id')::bigint and kasaba_id = k.id for update;
    if s.durum is distinct from 'acik' then raise exception 'Sadece açık sipariş iptal edilir.'; end if;
    perform oyun.rolum(o, s.alici);
    update oyun.siparisler set durum = 'iptal' where id = s.id;

  -- ---------------- GÜMRÜK
  when 'gumruk_al' then
    v_rol := p_arg->>'alici';
    perform oyun.rolum(o, v_rol);
    select * into il from oyun.ilanlar where id = (p_arg->>'ilan')::bigint for update;
    if il.id is null or il.miktar <= 0 then raise exception 'İlan bitti.'; end if;
    if il.kasaba_id = k.id then raise exception 'Kendi ilanını alamazsın.'; end if;
    v_miktar := least(floor((p_arg->>'miktar')::numeric), il.miktar);
    if v_miktar < 1 then raise exception 'Miktar en az 1.'; end if;
    v_maliyet := v_miktar * (il.fiyat + oyun.taban(il.mal) * (1 + oyun.a('gumruk_nakliye')));
    perform oyun.harca(k.id, v_rol, v_maliyet);
    update oyun.ilanlar set miktar = miktar - v_miktar where id = il.id;
    insert into oyun.siparisler (kasaba_id, alici, satici, kaynak, mal, miktar, birim_fiyat, durum, olusturma, hazir_zaman)
    values (k.id, v_rol, null, 'gumruk', il.mal, v_miktar, round(v_maliyet / v_miktar, 2), 'hazir', v_simdi, v_simdi);
    perform oyun.sayac(k.id, 'ithalat', v_miktar);
    perform oyun.akis_ekle(k.id, v_rol, format('%s Gümrük''ten %s %s aldı (%s kasabasından). Depo''yu bekliyor.', oyun.rol_ad(v_rol), v_miktar, oyun.mal_ad(il.mal), il.bot_ad));
  when 'acil_ithalat' then
    v_rol := p_arg->>'alici'; v_mal := p_arg->>'mal';
    perform oyun.rolum(o, v_rol);
    if exists (select 1 from oyun.ilanlar where bolge = 'ic-anadolu' and mal = v_mal and miktar > 0 and kasaba_id is distinct from k.id) then
      raise exception 'Gümrükte ilan varken acil ithalat yapılamaz.'; end if;
    v_miktar := floor((p_arg->>'miktar')::numeric);
    select coalesce(sum(miktar), 0) into v_top from oyun.siparisler where kasaba_id = k.id and kaynak = 'acil' and mal = v_mal and olusturma > v_simdi - interval '1 day';
    if v_miktar < 1 or v_top + v_miktar > floor(k.nufus * oyun.a('acil_limit')) then
      raise exception 'Acil ithalat günde en fazla % adet (kalan %).', floor(k.nufus * oyun.a('acil_limit')), greatest(0, floor(k.nufus * oyun.a('acil_limit')) - v_top); end if;
    v_maliyet := v_miktar * oyun.taban(v_mal) * oyun.a('acil_carpan');
    perform oyun.harca(k.id, v_rol, v_maliyet);
    insert into oyun.siparisler (kasaba_id, alici, kaynak, mal, miktar, birim_fiyat, durum, olusturma, teslim_zaman, nakliye)
    values (k.id, v_rol, 'acil', v_mal, v_miktar, oyun.taban(v_mal) * oyun.a('acil_carpan'), 'yolda', v_simdi, v_simdi + oyun.sure(k, 360), 'dis');
    perform oyun.akis_ekle(k.id, v_rol, format('%s acil ithalatla %s %s getirtiyor (6 saat).', oyun.rol_ad(v_rol), v_miktar, oyun.mal_ad(v_mal)));
  when 'gumruk_sat' then
    perform oyun.rolum(o, v_rol);
    v_mal := p_arg->>'mal'; v_miktar := floor((p_arg->>'miktar')::numeric); v_fiyat := round(coalesce((p_arg->>'fiyat')::numeric, oyun.taban(v_mal) * 0.9), 2);
    if oyun.taban(v_mal) is null then raise exception 'Bilinmeyen mal.'; end if;
    if v_fiyat < oyun.taban(v_mal) * 0.5 or v_fiyat > oyun.taban(v_mal) then raise exception 'İlan fiyatı taban fiyatın %%50 ile %%100 arasında olmalı.'; end if;
    if v_miktar < 1 then raise exception 'Miktar en az 1.'; end if;
    perform oyun.stok_dus(k.id, v_rol, v_mal, v_miktar);
    -- Mal önce kasabanın giriş kapısındaki Gümrük'e taşınır (Depo kamyonu ya da dış nakliye); varınca ilan açılır
    insert into oyun.siparisler (kasaba_id, alici, satici, kaynak, mal, miktar, birim_fiyat, durum, olusturma, hazir_zaman)
    values (k.id, 'gumruk', v_rol, 'gumruk', v_mal, v_miktar, v_fiyat, 'hazir', v_simdi, v_simdi);
    perform oyun.akis_ekle(k.id, v_rol, format('%s %s %s''ı bölge pazarında satmak için kapıya yolluyor (%s ₺). Kamyon kapıya varınca satışa çıkar.', oyun.rol_ad(v_rol), v_miktar, oyun.mal_ad(v_mal), v_fiyat));
  when 'ilan_geri' then
    select * into il from oyun.ilanlar where id = (p_arg->>'ilan')::bigint and kasaba_id = k.id for update;
    if il.id is null then raise exception 'İlan bulunamadı.'; end if;
    perform oyun.rolum(o, il.satici_rol);
    perform oyun.stok_ekle(k.id, il.satici_rol, il.mal, il.miktar);
    update oyun.ilanlar set miktar = 0 where id = il.id;

  -- ---------------- OTOMATİK KURALLAR (vardiya müdürü)
  when 'kurallar' then
    perform oyun.rolum(o, v_rol);
    if jsonb_array_length(coalesce(p_arg->'kurallar', '[]')) > 8 + 2 * oyun.seviye(k.id, v_rol) then
      raise exception 'Bu seviyede en fazla % kural.', 8 + 2 * oyun.seviye(k.id, v_rol); end if;
    if exists (select 1 from jsonb_array_elements(coalesce(p_arg->'kurallar', '[]')) x
               where not oyun.tedarik_gecerli(v_rol, x->>'satici', x->>'mal')) then
      raise exception 'Kurallarda olmayacak bir tedarik var (ör. Market''ten süt). Üreticiyi ya da Depo''yu seç.'; end if;
    if coalesce((p_arg->>'oto')::boolean, false) then
      update oyun.isletmeler set veri = veri || '{"kural_oto": true}' where kasaba_id = k.id and rol = v_rol;
    else
      update oyun.isletmeler set veri = jsonb_set(veri, '{kurallar}', coalesce(p_arg->'kurallar', '[]')) || '{"kural_oto": false}' where kasaba_id = k.id and rol = v_rol;
    end if;

  -- ---------------- ÇİFTLİK
  when 'ek' then
    perform oyun.rolum(o, 'ciftlik');
    v_n := (p_arg->>'yuva')::int; v_mal := p_arg->>'urun';
    v_cfg := oyun.aj('tarla', v_mal);
    if v_cfg is null then raise exception 'Bu ürün ekilmez.'; end if;
    if oyun.seviye(k.id, 'ciftlik') < (v_cfg->>'sv')::int then raise exception '% ekmek için çiftlik % seviye olmalı.', v_cfg->>'ad', v_cfg->>'sv'; end if;
    if v_n < 0 or v_n >= least(18, oyun.tarla_sayi(k.id)) then raise exception 'Böyle bir tarla yok.'; end if;
    if exists (select 1 from oyun.isler where kasaba_id = k.id and rol = 'ciftlik' and tur = 'tarla' and yuva = v_n and not toplandi) then
      raise exception 'Bu tarla dolu.'; end if;
    perform oyun.harca(k.id, 'ciftlik', (v_cfg->>'tohum')::numeric);
    -- bazı tarlalarda büyürken yabani ot / zararlı çıkar (temizlenmezse verim düşer)
    insert into oyun.isler (kasaba_id, rol, tur, yuva, mal, miktar, bitis, ot)
    values (k.id, 'ciftlik', 'tarla', v_n, v_mal, round((v_cfg->>'verim')::numeric * oyun.altyapi(k) * (1 + 0.1 * oyun.gelisim(k.id, 'ciftlik', 'traktor')) * oyun.ms(k.gun, 'tarla_verim')
        * oyun.kademe_verim(oyun.kademe(k.id, 'ciftlik', 'tarla')) * (1 + oyun.esya(k.id, 'ciftlik', 'gubre')), 2),
      v_simdi + oyun.sure(k, (v_cfg->>'dk')::numeric / oyun.ms(k.gun, 'tarla_hiz') / (1 + 0.01 * (oyun.kademe(k.id, 'ciftlik', 'tarla') - 1))), case when random() < oyun.a('ot_olasilik') then 1 else 0 end);
  when 'hasat' then
    perform oyun.rolum(o, 'ciftlik');
    select * into j from oyun.isler where id = (p_arg->>'id')::bigint and kasaba_id = k.id and not toplandi for update;
    if j.id is null then raise exception 'Hasat edilecek bir şey yok.'; end if;
    if j.bitis > v_simdi then raise exception 'Henüz olmadı.'; end if;
    update oyun.isler set toplandi = true where id = j.id;
    if oyun.olay_var(k, 'kuraklik') then j.miktar := round(j.miktar * 0.7, 2); end if;
    if j.tur = 'tarla' then
      -- bakımlı tarla (iki kez sulanmış, otu temiz): kaliteli hasat +%15; ot temizlenmemişse -%25
      if j.ot = 1 then j.miktar := round(j.miktar * 0.75, 2);
      elsif j.sulama >= 2 then j.miktar := round(j.miktar * 1.15, 2); perform oyun.sayac(k.id, 'kaliteli_hasat', 1); end if;
      perform oyun.xp_ekle(o.id, case when j.sulama >= 2 and j.ot <> 1 then 6 else 3 end);
    end if;
    perform oyun.stok_ekle(k.id, j.rol, j.mal, j.miktar);
    perform oyun.sayac(k.id, 'uretim_' || j.mal, j.miktar);
  when 'sula' then
    -- Susayan tarlayı sulamak: kalan süreyi kısaltır, verimi biraz artırır (ekim başına 2 kez)
    perform oyun.rolum(o, 'ciftlik');
    select * into j from oyun.isler where id = (p_arg->>'id')::bigint and kasaba_id = k.id and tur = 'tarla' and not toplandi for update;
    if j.id is null then raise exception 'Böyle bir tarla yok.'; end if;
    if j.bitis <= v_simdi then raise exception 'Ürün olgun, hasat et.'; end if;
    if j.sulama >= 2 then raise exception 'Bu ekim yeterince sulandı.'; end if;
    v_cfg := oyun.aj('tarla', j.mal);
    -- ilerleme: susama anı %25 ve %75'ten sonra gelir
    v_saat := 1 - extract(epoch from (j.bitis - v_simdi)) / extract(epoch from oyun.sure(k, (v_cfg->>'dk')::numeric));
    if v_saat < 0.25 + j.sulama * 0.5 - 0.02 then raise exception 'Toprak daha nemli, biraz sonra.'; end if;
    update oyun.isler set sulama = sulama + 1,
      bitis = v_simdi + (bitis - v_simdi) * (1 - oyun.a('sulama_hizlanma')),
      miktar = round(miktar * (1 + oyun.a('sulama_verim')), 2)
      where id = j.id;
  when 'ot_temizle' then
    perform oyun.rolum(o, 'ciftlik');
    update oyun.isler set ot = 2 where id = (p_arg->>'id')::bigint and kasaba_id = k.id and ot = 1 and not toplandi;
    if not found then raise exception 'Burada ot yok.'; end if;
    perform oyun.xp_ekle(o.id, 1);
  when 'sev' then
    -- Hayvanları sevmek: 2 saatte bir, sonraki toplamada o hayvandan +%15
    perform oyun.rolum(o, 'ciftlik');
    v_tur := p_arg->>'tur';
    if oyun.aj('hayvan', v_tur) is null then raise exception 'Böyle bir hayvan yok.'; end if;
    select veri into v_veri from oyun.isletmeler where kasaba_id = k.id and rol = 'ciftlik';
    if coalesce((v_veri->'hayvan'->>v_tur)::int, 0) < 1 then raise exception 'Bu hayvandan yok.'; end if;
    if (v_veri->'sevgi'->>v_tur)::timestamptz > v_simdi - interval '2 hours' then raise exception 'Hayvanlar zaten keyifli 💕'; end if;
    update oyun.isletmeler set veri = jsonb_set(veri, '{sevgi}', coalesce(veri->'sevgi', '{}') || jsonb_build_object(v_tur, v_simdi)) where kasaba_id = k.id and rol = 'ciftlik';
    perform oyun.xp_ekle(o.id, 1);
  when 'pazar_teslim' then
    -- Pazar tahtası: kasabalıların özel siparişi (günde 3), ödülü taban değerin üstünde
    perform oyun.rolum(o, v_rol);
    select veri into v_veri from oyun.isletmeler where kasaba_id = k.id and rol = v_rol;
    v_n := (p_arg->>'i')::int;
    v_cfg := v_veri->'pazar'->v_n;
    if v_cfg is null or coalesce((v_cfg->>'tamam')::boolean, false) then raise exception 'Bu sipariş yok.'; end if;
    for v_mal, v_miktar in select key, value::numeric from jsonb_each_text(v_cfg->'mallar') loop
      perform oyun.stok_dus(k.id, v_rol, v_mal, v_miktar);
    end loop;
    perform oyun.gelir(k.id, v_rol, (v_cfg->>'odul')::numeric * (1 + oyun.esya(k.id, v_rol, 'sepet')));
    update oyun.isletmeler set veri = jsonb_set(veri, array['pazar', v_n::text, 'tamam'], 'true') where kasaba_id = k.id and rol = v_rol;
    perform oyun.xp_ekle(o.id, 15);
    perform oyun.akis_ekle(k.id, v_rol, format('🧺 %s siparişi teslim edildi, %s ₺ kazanıldı.', v_cfg->>'kim', round((v_cfg->>'odul')::numeric)));
  when 'hayvan_topla' then
    perform oyun.rolum(o, 'ciftlik');
    select veri into v_veri from oyun.isletmeler where kasaba_id = k.id and rol = 'ciftlik';
    v_saat := least(oyun.a('birikim_saat') + 2 * oyun.gelisim(k.id, 'ciftlik', 'coban'), extract(epoch from (v_simdi - (v_veri->>'hayvan_son')::timestamptz)) / 3600 * k.hiz);
    v_top := 0; v_kova := 0; -- toplam yem ihtiyacı ve ambardan karşılanamayan kısım (kalite için)
    for v_tur in select jsonb_object_keys(oyun.aj('hayvan')) loop
      v_miktar := floor(v_saat * coalesce((v_veri->'hayvan'->>v_tur)::numeric, 0) * (oyun.aj('hayvan', v_tur, 'saatlik'))::numeric * oyun.altyapi(k)
                  * (1 + 0.15 * case v_tur when 'inek' then oyun.gelisim(k.id, 'ciftlik', 'sagim') when 'tavuk' then oyun.gelisim(k.id, 'ciftlik', 'kumes') else 0 end)
                  * case when (v_veri->'sevgi'->>v_tur)::timestamptz > v_simdi - interval '8 hours' then 1.15 else 1 end
                  * oyun.kademe_verim(oyun.kademe(k.id, 'ciftlik', case v_tur when 'inek' then 'ahir' when 'tavuk' then 'kumes' else 'kovan' end))
                  * (1 + oyun.esya(k.id, 'ciftlik', 'can')));
      if v_miktar > 0 then
        v_mal := oyun.aj('hayvan', v_tur, 'urun') #>> '{}';
        perform oyun.stok_ekle(k.id, 'ciftlik', v_mal, v_miktar);
        -- Yem: inek ve tavuk ambardaki mısır/buğdayı yer; ambar boşsa yem parası ödenir (yem bayisinden)
        v_yem := ceil(v_saat * coalesce((v_veri->'hayvan'->>v_tur)::numeric, 0) * coalesce((oyun.aj('hayvan', v_tur, 'yem'))::numeric, 0));
        if v_yem > 0 then
          v_n := least(v_yem, floor(oyun.stok(k.id, 'ciftlik', 'misir')));
          if v_n > 0 then perform oyun.stok_ekle(k.id, 'ciftlik', 'misir', -v_n); end if;
          v_kalan := least(v_yem - v_n, floor(oyun.stok(k.id, 'ciftlik', 'bugday')));
          if v_kalan > 0 then perform oyun.stok_ekle(k.id, 'ciftlik', 'bugday', -v_kalan); end if;
          v_kalan := v_yem - v_n - v_kalan; -- ambarda olmayan yem
          v_top := v_top + v_yem; v_kova := v_kova + v_kalan;
          if v_kalan > 0 then
            perform oyun.para(k.id, 'ciftlik', -v_miktar * oyun.taban(v_mal) * oyun.a('yem_orani') * v_kalan / v_yem);
            perform oyun.akis_ekle(k.id, 'ciftlik', format('Ambarda yem yetmedi: %s hayvan yemi parayla alındı. Mısır ya da buğday ekersen yem bedava.', v_kalan));
          end if;
        elsif v_tur = 'ari' then null;
        else perform oyun.para(k.id, 'ciftlik', -v_miktar * oyun.taban(v_mal) * oyun.a('yem_orani'));
        end if;
        perform oyun.sayac(k.id, 'uretim_' || v_mal, v_miktar);
      end if;
    end loop;
    update oyun.isletmeler set veri = jsonb_set(veri, '{hayvan_son}', to_jsonb(v_simdi)) - 'sevgi' where kasaba_id = k.id and rol = 'ciftlik';
    perform oyun.xp_ekle(o.id, 3);
    -- Kalite: kendi tahılıyla iyi beslenen, sağım makinesi ve geniş ahırı olan hayvan kaliteli süt verir
    if v_top > 0 then
      v_maliyet := 100 * (1 - v_kova / v_top) * (0.75 + 0.05 * least(5, oyun.gelisim(k.id, 'ciftlik', 'sagim') + oyun.gelisim(k.id, 'ciftlik', 'ahir')));
      update oyun.isletmeler set veri = jsonb_set(veri, '{kalite}', to_jsonb(round(0.6 * coalesce((veri->>'kalite')::numeric, 60) + 0.4 * least(100, v_maliyet))))
        where kasaba_id = k.id and rol = 'ciftlik';
    end if;
  when 'hayvan_al' then
    perform oyun.rolum(o, 'ciftlik');
    v_tur := p_arg->>'tur';
    if oyun.aj('hayvan', v_tur) is null then raise exception 'Böyle bir hayvan yok.'; end if;
    select veri, seviye into v_veri, v_sv from oyun.isletmeler where kasaba_id = k.id and rol = 'ciftlik';
    if v_sv < (oyun.aj('hayvan', v_tur, 'sv') #>> '{}')::int then raise exception 'Bunun için çiftlik % seviye olmalı.', oyun.aj('hayvan', v_tur, 'sv') #>> '{}'; end if;
    if coalesce((v_veri->'hayvan'->>v_tur)::int, 0) >= (oyun.aj('hayvan', v_tur, 'max_sv'))::int * v_sv
       + (coalesce((v_veri->'gelisim'->>'ahir')::int, 0) + oyun.kademe_goz(oyun.kademe(k.id, 'ciftlik', case v_tur when 'inek' then 'ahir' when 'tavuk' then 'kumes' else 'kovan' end)) - 1)
         * (case v_tur when 'tavuk' then 3 else 1 end) then
      raise exception 'Bu seviyede daha fazla yer yok. Çiftliği yükselt.'; end if;
    perform oyun.harca(k.id, 'ciftlik', (oyun.aj('hayvan', v_tur, 'fiyat'))::numeric);
    update oyun.isletmeler set veri = jsonb_set(veri, array['hayvan', v_tur], to_jsonb(coalesce((veri->'hayvan'->>v_tur)::int, 0) + 1))
      where kasaba_id = k.id and rol = 'ciftlik';
  when 'tezgah_sat' then
    perform oyun.rolum(o, 'ciftlik');
    v_mal := p_arg->>'mal'; v_miktar := floor((p_arg->>'miktar')::numeric);
    if v_mal not in ('sut', 'yumurta', 'domates', 'patates', 'bal', 'peynir', 'yogurt') then raise exception 'Bu ürün pazar tezgahında satılmaz.'; end if;
    v_top := coalesce((k.gunluk->>('tezgah_' || v_mal))::numeric, 0);
    if v_miktar < 1 or v_top + v_miktar > oyun.a('tezgah_gunluk') * oyun.seviye(k.id, 'ciftlik') then
      raise exception 'Tezgahta bugün en fazla % % satabilirsin (kalan %).', oyun.a('tezgah_gunluk') * oyun.seviye(k.id, 'ciftlik'), oyun.mal_ad(v_mal),
        oyun.a('tezgah_gunluk') * oyun.seviye(k.id, 'ciftlik') - v_top; end if;
    perform oyun.stok_dus(k.id, 'ciftlik', v_mal, v_miktar);
    perform oyun.gelir(k.id, 'ciftlik', v_miktar * oyun.taban(v_mal) * oyun.a('tezgah_fiyat'));
    perform oyun.sayac(k.id, 'tezgah_' || v_mal, v_miktar);
    perform oyun.sayac(k.id, 'tezgah_bekleyen', v_miktar);

  -- ---------------- DEPO
  when 'gonder' then
    perform oyun.rolum(o, 'depo');
    select veri, seviye into v_veri, v_sv from oyun.isletmeler where kasaba_id = k.id and rol = 'depo';
    -- boş kamyon say
    select count(*) into v_n from jsonb_array_elements_text(coalesce(v_veri->'kamyonlar', '[]')) t where t::timestamptz > v_simdi;
    if v_n >= oyun.kamyon_sayi(k.id) then raise exception 'Tüm kamyonlar yolda.'; end if;
    v_kap := oyun.kamyon_kap(k.id);
    -- motor kademesi ve kestirme haritası seferi kısaltır
    v_dk := oyun.a('kamyon_dk') * (1 - 0.1 * oyun.gelisim(k.id, 'depo', 'forklift')) / (1 + 0.01 * (oyun.kademe(k.id, 'depo', 'kamyon') - 1)) * (1 - oyun.esya(k.id, 'depo', 'harita'));
    select array_agg(x::bigint) into v_ids from jsonb_array_elements_text(p_arg->'siparisler') x;
    select coalesce(sum(miktar), 0), count(*) into v_top, v_n from oyun.siparisler where id = any(v_ids) and kasaba_id = k.id and durum = 'hazir';
    if v_n = 0 then raise exception 'Gönderilecek hazır sipariş seç.'; end if;
    -- kasadan büyük tek sipariş: kamyon birkaç sefer yapar (süre katlanır)
    if v_top > v_kap and v_n > 1 then raise exception 'Kamyon kapasitesi % adet, seçilen %.', v_kap, v_top; end if;
    -- yıpranmış kamyon yavaş gider (bakım yap)
    v_oran := coalesce((v_veri->>'yipranma')::numeric, 0);
    v_dk := (v_dk + 5 * (v_n - 1)) * oyun.yol_carpan(k) * ceil(v_top / v_kap::numeric) * case when v_oran >= oyun.a('yipranma_sinir') then 1.3 else 1 end;
    -- ekspres (hazırlandıktan sonra hemen yola çıkan) ve geciken siparişler
    select coalesce(sum(miktar * oyun.taban(mal)) filter (where coalesce(hazir_zaman, olusturma) > v_simdi - oyun.sure(k, oyun.a('ekspres_dk'))), 0),
           count(*) filter (where coalesce(hazir_zaman, olusturma) > v_simdi - oyun.sure(k, oyun.a('ekspres_dk'))),
           count(*) filter (where coalesce(hazir_zaman, olusturma) < v_simdi - oyun.sure(k, oyun.a('gec_dk'))),
           count(distinct alici), coalesce(sum(miktar * oyun.taban(mal)), 0)
      into v_canli, v_bos, v_id, v_saat, v_yem
      from oyun.siparisler where id = any(v_ids) and kasaba_id = k.id and durum = 'hazir';
    update oyun.siparisler set durum = 'yolda', nakliye = 'depo', teslim_zaman = v_simdi + oyun.sure(k, v_dk)
      where id = any(v_ids) and kasaba_id = k.id and durum = 'hazir';
    v_kamyon := coalesce((select jsonb_agg(t) from jsonb_array_elements_text(coalesce(v_veri->'kamyonlar', '[]')) t where t::timestamptz > v_simdi), '[]'::jsonb)
                || jsonb_build_array(v_simdi + oyun.sure(k, v_dk));
    update oyun.isletmeler set veri = jsonb_set(veri, '{kamyonlar}', v_kamyon)
      || jsonb_build_object('yipranma', round(least(100, v_oran + oyun.a('yipranma_sefer') * (0.6 + 0.4 * least(1, v_top / v_kap)) * (1 - 0.15 * oyun.gelisim(k.id, 'depo', 'forklift'))
        * (1 - 0.004 * (oyun.kademe(k.id, 'depo', 'garaj') - 1)) * (1 - oyun.esya(k.id, 'depo', 'termos'))), 1))
      where kasaba_id = k.id and rol = 'depo';
    perform oyun.sayac(k.id, 'sefer', 1);
    perform oyun.akis_ekle(k.id, 'depo', format('Depo kamyonu %s durakla yola çıktı (%s adet).', v_n, v_top));
    -- primler: ekspres teslim, tek rota, tam/mükemmel yük; hepsi itibarla çarpılır
    v_kazanc := v_canli * oyun.a('depo_ucret') * oyun.a('ekspres_prim');
    if v_n >= 2 and v_saat <= 2 then v_kazanc := v_kazanc + v_yem * oyun.a('depo_ucret') * oyun.a('rota_prim'); end if;
    if v_top >= 0.8 * v_kap then
      v_kazanc := v_kazanc + v_top * 1.2 * oyun.a('tam_sefer_bonus') * (1 + 0.2 * oyun.gelisim(k.id, 'depo', 'rota')) * case when v_top >= 0.95 * v_kap then 1.5 else 1 end;
      perform oyun.akis_ekle(k.id, 'depo', 'Kamyon dolu gitti, verimlilik primi kazandı.');
    end if;
    -- sevkiyat ofisi kademesi ve usta eldiveni primleri büyütür
    v_kazanc := v_kazanc * oyun.kademe_carpan(oyun.kademe(k.id, 'depo', 'ofis')) * (1 + oyun.esya(k.id, 'depo', 'eldiven'));
    if v_kazanc > 0 then perform oyun.para(k.id, 'depo', round(v_kazanc * oyun.itibar_c(k.id, 'depo'), 2)); end if;
    -- itibar: ekspres ve mükemmel yük yükseltir, bekletilen sipariş düşürür
    perform oyun.vardiya_beceri(o.id, k.id, 'depo', jsonb_build_object('m', v_bos * 2 + case when v_top >= 0.95 * v_kap then 3 else 0 end, 'kizgin', v_id));
    perform oyun.xp_ekle(o.id, 2 + v_n + 2 * v_bos + case when v_top >= 0.95 * v_kap then 4 else 0 end + least(5, coalesce((p_arg->>'kombo')::int, 0)));
  when 'kamyon_bakim' then
    perform oyun.rolum(o, 'depo');
    select veri, seviye into v_veri, v_sv from oyun.isletmeler where kasaba_id = k.id and rol = 'depo';
    if coalesce((v_veri->>'yipranma')::numeric, 0) < 20 then raise exception 'Kamyonlar bakımlı, gerek yok.'; end if;
    perform oyun.para(k.id, 'depo', -round(oyun.a('bakim_ucret') * v_sv * (v_veri->>'yipranma')::numeric / 100));
    update oyun.isletmeler set veri = veri || '{"yipranma": 0}' where kasaba_id = k.id and rol = 'depo';
    perform oyun.xp_ekle(o.id, 4);
  when 'ihale_al' then
    perform oyun.rolum(o, 'depo');
    select veri, seviye into v_veri, v_sv from oyun.isletmeler where kasaba_id = k.id and rol = 'depo';
    v_n := (p_arg->>'i')::int;
    v_cfg := v_veri->'ihale'->v_n;
    if v_cfg is null or coalesce((v_cfg->>'tamam')::boolean, false) then raise exception 'Bu ihale yok.'; end if;
    select count(*) into v_bos from jsonb_array_elements_text(coalesce(v_veri->'kamyonlar', '[]')) t where t::timestamptz > v_simdi;
    if v_bos >= oyun.kamyon_sayi(k.id) then raise exception 'Boş kamyon yok.'; end if;
    v_kamyon := coalesce((select jsonb_agg(t) from jsonb_array_elements_text(coalesce(v_veri->'kamyonlar', '[]')) t where t::timestamptz > v_simdi), '[]'::jsonb)
                || jsonb_build_array(v_simdi + oyun.sure(k, (v_cfg->>'dk')::numeric));
    update oyun.isletmeler set veri = jsonb_set(jsonb_set(veri, '{kamyonlar}', v_kamyon), array['ihale', v_n::text, 'tamam'], 'true')
      || jsonb_build_object('yipranma', least(100, coalesce((veri->>'yipranma')::numeric, 0) + oyun.a('yipranma_sefer')))
      where kasaba_id = k.id and rol = 'depo';
    v_kazanc := round((v_cfg->>'odul')::numeric * oyun.itibar_c(k.id, 'depo') * (1 + 0.5 * (oyun.kademe_carpan(oyun.kademe(k.id, 'depo', 'ofis')) - 1)) * (1 + oyun.esya(k.id, 'depo', 'telsiz')));
    perform oyun.gelir(k.id, 'depo', v_kazanc);
    perform oyun.sayac(k.id, 'ihale', 1);
    perform oyun.xp_ekle(o.id, 10);
    perform oyun.akis_ekle(k.id, 'depo', format('📋 Depo ihaleyi aldı: %s → %s (%s ₺).', v_cfg->>'yuk', v_cfg->>'yer', v_kazanc));

  -- ---------------- MARKET
  when 'fiyat' then
    perform oyun.rolum(o, 'market');
    v_fiyat := round((p_arg->>'carpan')::numeric, 2);
    if v_fiyat < 0.8 or v_fiyat > 1.2 then raise exception 'Fiyat çarpanı 0,8 ile 1,2 arasında olmalı.'; end if;
    update oyun.isletmeler set veri = jsonb_set(veri, array['fiyat', p_arg->>'mal'], to_jsonb(v_fiyat), true)
      where kasaba_id = k.id and rol = 'market';
  when 'kasa' then
    -- Market canlı kasa mini oyunu: oyuncunun kendi okuttuğu sepet
    perform oyun.rolum(o, 'market');
    select veri, seviye into v_veri, v_sv from oyun.isletmeler where kasaba_id = k.id and rol = 'market';
    select coalesce(sum(value::numeric), 0) into v_top from jsonb_each_text(coalesce(p_arg->'sepet', '{}'));
    if v_top < 1 or v_top > 10 then raise exception 'Geçersiz sepet.'; end if;
    v_n := oyun.gelisim(k.id, 'market', 'bant');
    v_sv := oyun.kademe(k.id, 'market', 'kasa');
    v_kova := least(4 + v_n + 2 * (oyun.kademe_goz(v_sv) - 1), coalesce((v_veri->>'kova')::numeric, 4)
              + extract(epoch from (v_simdi - coalesce((v_veri->>'kova_t')::timestamptz, v_simdi))) / (4.0 / (1 + 0.3 * v_n) / oyun.kademe_hiz(v_sv)));
    if v_kova < 1 then raise exception 'Kasa yetişemiyor, biraz yavaş!'; end if;
    perform oyun.enerji_harca(o.id, (oyun.aj('enerji_maliyet', 'market') #>> '{}')::numeric, v_simdi);
    for v_mal, v_miktar in select key, floor(value::numeric) from jsonb_each_text(p_arg->'sepet') loop
      if v_miktar < 0 or coalesce((select sepet from oyun.mallar where mal = v_mal), 0) <= 0 then raise exception 'Bu mal markette satılmaz.'; end if;
      continue when v_miktar = 0;
      perform oyun.stok_dus(k.id, 'market', v_mal, v_miktar);
      v_kazanc := v_kazanc + v_miktar * oyun.taban(v_mal) * oyun.a('kar_markup') * coalesce((v_veri->'fiyat'->>v_mal)::numeric, 1)
                 * (1 + 0.02 * coalesce((v_veri->'gelisim'->>'vitrin')::int, 0))
                 -- reyon kademesi ve fiyat etiket makinesi
                 * oyun.kademe_carpan(oyun.reyon_lv(k.id, v_mal)) * (1 + oyun.esya(k.id, 'market', 'etiket'));
      perform oyun.sayac(k.id, 'satis_' || v_mal, v_miktar);
    end loop;
    -- reyon kombosu: sepette 3+ farklı reyondan mal varsa (dolu alışveriş) ×1,15, 2 reyon ×1,05
    select count(distinct x.key) into v_n from jsonb_each(oyun.aj('kademe', 'market')) x, jsonb_each_text(p_arg->'sepet') y
      where x.value->'mallar' ? y.key and y.value::numeric >= 1;
    v_kazanc := v_kazanc * case when v_n >= 3 then 1.15 when v_n = 2 then 1.05 else 1 end;
    -- para üstünü yanlış verirsen kasa açığı; hızlı ve doğru kasa (mükemmel) ×1,05, kasa serisi (kombo) ≤×1,2, toplu alım/turist ≤×1,2
    if coalesce((p_arg->>'yanlis')::boolean, false) then v_kazanc := v_kazanc * 0.9; end if;
    v_kazanc := v_kazanc * case when coalesce((p_arg->>'m')::boolean, false) then 1.05 else 1 end
      * (1 + (least(1.2, greatest(1, coalesce((p_arg->>'k')::numeric, 1))) - 1) * (1 + oyun.esya(k.id, 'market', 'kart'))) * least(1.2, greatest(1, coalesce((p_arg->>'b')::numeric, 1)));
    perform oyun.gelir(k.id, 'market', v_kazanc);
    perform oyun.vardiya_ekle(o.id, 'market', v_kazanc, 1);
    perform oyun.vardiya_beceri(o.id, k.id, 'market', p_arg || jsonb_build_object('m', case when coalesce((p_arg->>'m')::boolean, false) then 1 else 0 end));
    perform oyun.sayac(k.id, 'canli_musteri', 1);
    update oyun.isletmeler set veri = veri || jsonb_build_object('kova', v_kova - 1, 'kova_t', v_simdi)
      where kasaba_id = k.id and rol = 'market';
  when 'kasaya_gec', 'servise_gir' then
    v_rol := case when p_eylem = 'kasaya_gec' then 'market' else 'restoran' end;
    perform oyun.rolum(o, v_rol);
    if (select (veri->>'hizli_bitis')::timestamptz from oyun.isletmeler where kasaba_id = k.id and rol = v_rol) > v_simdi - oyun.sure(k, 90) then
      raise exception 'Biraz dinlen; 2 saatte bir yapılabilir.'; end if;
    update oyun.isletmeler set veri = jsonb_set(veri, '{hizli_bitis}', to_jsonb(v_simdi + oyun.sure(k, 30))) where kasaba_id = k.id and rol = v_rol;

  -- ---------------- RESTORAN
  when 'atolye' then
    -- Atölyeler: Çiftlik değirmeni ve mandırası, Market fırını
    v_mal := p_arg->>'urun'; v_cfg := oyun.aj('atolye', v_mal);
    if v_cfg is null then raise exception 'Atölyede bu yapılmaz.'; end if;
    v_rol := v_cfg->>'rol';
    perform oyun.rolum(o, v_rol);
    v_sv := oyun.seviye(k.id, v_rol);
    if v_sv < (v_cfg->>'sv')::int then raise exception 'Bunun için % seviye olmalı.', v_cfg->>'sv'; end if;
    -- atölye kademesi: değirmen/mandıra (Çiftlik), ekmek reyonu (Market) gözleri ek tezgah açar
    v_kd := case v_rol when 'ciftlik' then case when v_mal = 'un' then 'degirmen' else 'mandira' end else 'firin' end;
    v_bos := 1 + v_sv + case when v_rol = 'ciftlik' then oyun.kademe_goz(oyun.kademe(k.id, 'ciftlik', 'degirmen')) + oyun.kademe_goz(oyun.kademe(k.id, 'ciftlik', 'mandira')) - 2
                             else oyun.kademe_goz(oyun.kademe(k.id, 'market', 'firin')) - 1 end;
    if (select count(*) from oyun.isler where kasaba_id = k.id and rol = v_rol and tur = 'atolye' and not toplandi) >= v_bos then
      raise exception 'Tüm tezgahlar dolu (% tezgah).', v_bos; end if;
    v_miktar := floor((p_arg->>'miktar')::numeric);
    if v_miktar < 1 or v_miktar > (v_cfg->>'parti')::numeric * v_sv then raise exception 'Bir partide en fazla % adet.', (v_cfg->>'parti')::numeric * v_sv; end if;
    perform oyun.stok_dus(k.id, v_rol, x.key, v_miktar * (x.value)::numeric) from jsonb_each_text(v_cfg->'girdi') x;
    insert into oyun.isler (kasaba_id, rol, tur, mal, miktar, bitis)
    values (k.id, v_rol, 'atolye', v_mal,
      -- kaliteli sütten (kalite 80+) mandırada %10 fazla ürün çıkar
      round(v_miktar * (case when v_rol = 'ciftlik' and v_mal in ('peynir', 'yogurt', 'tereyag') and oyun.kalite_carpan(k.id) >= 1.1 then 1.1 else 1 end)
        * case when v_rol = 'ciftlik' then oyun.kademe_verim(oyun.kademe(k.id, 'ciftlik', v_kd)) * (1 + oyun.esya(k.id, 'ciftlik', 'elek')) else 1 end, 1),
      v_simdi + oyun.sure(k, (v_cfg->>'dk')::numeric
      * (1 - 0.08 * oyun.gelisim(k.id, v_rol, case v_rol when 'ciftlik' then 'mandira' else 'firin' end)) / oyun.kademe_hiz(oyun.kademe(k.id, v_rol, v_kd))));
  when 'atolye_topla' then
    select * into j from oyun.isler where id = (p_arg->>'id')::bigint and kasaba_id = k.id and tur = 'atolye' and not toplandi for update;
    if j.id is null then raise exception 'Toplanacak bir şey yok.'; end if;
    perform oyun.rolum(o, j.rol);
    if j.bitis > v_simdi then raise exception 'Henüz hazır değil.'; end if;
    update oyun.isler set toplandi = true where id = j.id;
    perform oyun.stok_ekle(k.id, j.rol, j.mal, j.miktar);
    perform oyun.sayac(k.id, 'uretim_' || j.mal, j.miktar);
  when 'menu' then
    perform oyun.rolum(o, 'restoran');
    if jsonb_array_length(p_arg->'menu') < 1 or jsonb_array_length(p_arg->'menu') > 2 + 2 * oyun.seviye(k.id, 'restoran') then
      raise exception 'Menüde 1 ile % yemek olabilir.', 2 + 2 * oyun.seviye(k.id, 'restoran'); end if;
    if exists (select 1 from jsonb_array_elements_text(p_arg->'menu') y
               where oyun.aj('yemekler', y) is null or (oyun.aj('yemekler', y, 'sv') #>> '{}')::int > oyun.seviye(k.id, 'restoran')) then
      raise exception 'Bu yemeğin tarifi henüz açılmadı.'; end if;
    update oyun.isletmeler set veri = jsonb_set(veri, '{menu}', p_arg->'menu') where kasaba_id = k.id and rol = 'restoran';

  when 'servis' then
    -- Canlı servis mini oyunu: oyuncunun pişirip götürdüğü tabaklar.
    -- Tabak başına: bahşiş (dekora göre tavan), mükemmel pişirme ×1,15, kombo ≤×1,5, sürpriz bonusu (turist, günün yemeği, toplu) ≤×1,3
    perform oyun.rolum(o, 'restoran');
    select veri, seviye into v_veri, v_sv from oyun.isletmeler where kasaba_id = k.id and rol = 'restoran';
    v_n := jsonb_array_length(coalesce(p_arg->'tabaklar', '[]')) + jsonb_array_length(coalesce(p_arg->'yanik', '[]'));
    if v_n > 12 or (v_n < 1 and coalesce((p_arg->>'kizgin')::int, 0) = 0 and p_arg->'elestirmen' is null) then raise exception 'Geçersiz servis.'; end if;
    -- hız sınırı: aşçı, garson ve ocak gözleri arttıkça mutfak hızlanır
    select coalesce(sum(oyun.kademe_goz(oyun.kademe(k.id, 'restoran', x)) - 1), 0) into v_top from jsonb_object_keys(oyun.aj('kademe', 'restoran')) x;
    v_kova := least(10 + 2 * oyun.gelisim(k.id, 'restoran', 'garson') + v_top, coalesce((v_veri->>'kova')::numeric, 10)
              + extract(epoch from (v_simdi - coalesce((v_veri->>'kova_t')::timestamptz, v_simdi)))
                / (3.2 / (1 + 0.5 * oyun.gelisim(k.id, 'restoran', 'asci') + 0.3 * oyun.gelisim(k.id, 'restoran', 'garson') + 0.25 * v_top)));
    if v_kova < v_n then raise exception 'Mutfak yetişemiyor, biraz yavaş!'; end if;
    if v_n > 0 then perform oyun.enerji_harca(o.id, v_n * (oyun.aj('enerji_maliyet', 'restoran') #>> '{}')::numeric, v_simdi); end if;
    v_miktar := 0; -- mükemmel sayısı
    v_fiyat := 1;  -- en yüksek kombo
    for v_tb in select x from jsonb_array_elements(coalesce(p_arg->'tabaklar', '[]')) x loop
      if not coalesce(v_veri->'menu', '[]') ? (v_tb->>'yemek') then raise exception 'Bu yemek menüde yok.'; end if;
      perform oyun.stok_dus(k.id, 'restoran', x.key, (x.value)::numeric)
        from jsonb_each_text(oyun.aj('yemekler', v_tb->>'yemek', 'malzeme')) x;
      v_bahsis := greatest(0, least(0.3 + 0.02 * oyun.gelisim(k.id, 'restoran', 'dekor'), coalesce((v_tb->>'bahsis')::numeric, 0))) * (1 + oyun.esya(k.id, 'restoran', 'kavanoz'));
      v_fiyat := greatest(v_fiyat, least(1.5, greatest(1, coalesce((v_tb->>'k')::numeric, 1))));
      if coalesce((v_tb->>'m')::boolean, false) then v_miktar := v_miktar + 1; end if;
      v_kazanc := v_kazanc + (oyun.aj('yemekler', v_tb->>'yemek', 'fiyat') #>> '{}')::numeric * oyun.yemek_carpan(k.id, v_tb->>'yemek') * (1 + v_bahsis) * (1 + oyun.esya(k.id, 'restoran', 'kepce'))
        * case when coalesce((v_tb->>'m')::boolean, false) then 1.15 else 1 end
        * least(1.5, greatest(1, coalesce((v_tb->>'k')::numeric, 1)))
        * least(1.3, greatest(1, coalesce((v_tb->>'b')::numeric, 1)));
    end loop;
    for v_tb in select x from jsonb_array_elements(coalesce(p_arg->'yanik', '[]')) x loop
      if oyun.aj('yemekler', v_tb #>> '{}') is null then raise exception 'Bilinmeyen yemek.'; end if;
      perform oyun.stok_dus(k.id, 'restoran', x.key, (x.value)::numeric)
        from jsonb_each_text(oyun.aj('yemekler', v_tb #>> '{}', 'malzeme')) x;
    end loop;
    update oyun.isletmeler set veri = veri || jsonb_build_object('kova', v_kova - v_n, 'kova_t', v_simdi)
      where kasaba_id = k.id and rol = 'restoran';
    if v_kazanc > 0 then perform oyun.gelir(k.id, 'restoran', v_kazanc); end if;
    perform oyun.vardiya_ekle(o.id, 'restoran', v_kazanc, jsonb_array_length(coalesce(p_arg->'tabaklar', '[]')));
    perform oyun.vardiya_beceri(o.id, k.id, 'restoran', p_arg || jsonb_build_object('m', v_miktar));
    perform oyun.sayac(k.id, 'porsiyon', jsonb_array_length(coalesce(p_arg->'tabaklar', '[]')));
    perform oyun.sayac(k.id, 'canli_porsiyon', v_n);

  -- ---------------- EĞLENCE
  when 'mekan_sec' then
    perform oyun.rolum(o, 'eglence');
    if oyun.aj('mekanlar', p_arg->>'mekan') is null then raise exception 'Böyle bir mekan yok.'; end if;
    if (select veri ? 'mekan' from oyun.isletmeler where kasaba_id = k.id and rol = 'eglence') then raise exception 'Mekan bu sezon için seçildi.'; end if;
    update oyun.isletmeler set veri = jsonb_set(veri, '{mekan}', to_jsonb(p_arg->>'mekan')) where kasaba_id = k.id and rol = 'eglence';
    perform oyun.akis_ekle(k.id, 'eglence', format('Kasabaya %s açıldı!', oyun.aj('mekanlar', p_arg->>'mekan', 'ad') #>> '{}'));
  when 'tamir' then
    perform oyun.rolum(o, 'eglence');
    select veri, seviye into v_veri, v_sv from oyun.isletmeler where kasaba_id = k.id and rol = 'eglence';
    v_maliyet := round((100 - coalesce((v_veri->>'durum')::numeric, 100)) * 4 * v_sv);
    if v_maliyet <= 0 then raise exception 'Her şey yolunda.'; end if;
    perform oyun.harca(k.id, 'eglence', v_maliyet);
    update oyun.isletmeler set veri = jsonb_set(veri, '{durum}', '100') where kasaba_id = k.id and rol = 'eglence';
  when 'bilet' then
    perform oyun.rolum(o, 'eglence');
    v_fiyat := round((p_arg->>'carpan')::numeric, 2);
    if v_fiyat < 0.6 or v_fiyat > 1.5 then raise exception 'Bilet çarpanı 0,6 ile 1,5 arasında olmalı.'; end if;
    update oyun.isletmeler set veri = jsonb_set(veri, '{bilet}', to_jsonb(v_fiyat)) where kasaba_id = k.id and rol = 'eglence';

  when 'etkinlik' then
    -- Eğlence canlı mini oyunu: oyuncunun kendi bindirdiği/oturttuğu ziyaretçiler ve büfe satışı
    perform oyun.rolum(o, 'eglence');
    select veri, seviye into v_veri, v_sv from oyun.isletmeler where kasaba_id = k.id and rol = 'eglence';
    if not v_veri ? 'mekan' then raise exception 'Önce mekanını seç.'; end if;
    v_n := floor(coalesce((p_arg->>'kisi')::numeric, 0)); v_top := floor(coalesce((p_arg->>'bufe')::numeric, 0));
    if v_n < 0 or v_n > 14 or v_top < 0 or v_top > v_n + 4 or (v_n + v_top = 0 and coalesce((p_arg->>'kizgin')::int, 0) = 0 and coalesce((p_arg->>'m')::int, 0) = 0) then raise exception 'Geçersiz etkinlik.'; end if;
    -- hız sınırı: 1,5 saniyede 1 kişi, en fazla 16 birikir
    v_kova := least(16 + 4 * oyun.gelisim(k.id, 'eglence', 'gorevli'), coalesce((v_veri->>'kova')::numeric, 16)
              + extract(epoch from (v_simdi - coalesce((v_veri->>'kova_t')::timestamptz, v_simdi))) / (1.5 / (1 + 0.25 * oyun.gelisim(k.id, 'eglence', 'gorevli'))));
    if v_kova < v_n then raise exception 'Mekan yetişemiyor, biraz yavaş!'; end if;
    if v_n > 0 then perform oyun.enerji_harca(o.id, v_n * (oyun.aj('enerji_maliyet', 'eglence') #>> '{}')::numeric, v_simdi); end if;
    v_tur := coalesce(p_arg->>'urun', 'tost');
    if oyun.aj('bufe', v_tur) is null then raise exception 'Büfede bu yok.'; end if;
    if v_top > 0 then
      perform oyun.stok_dus(k.id, 'eglence', x.key, v_top * (x.value)::numeric) from jsonb_each_text(oyun.aj('bufe', v_tur, 'malzeme')) x;
      -- canlı büfe de halkın eğlence ihtiyacını karşılar (göstergede sayılır)
      update oyun.isletmeler set veri = veri || jsonb_build_object('bufe_canli', v_simdi) where kasaba_id = k.id and rol = 'eglence';
    end if;
    -- bonus: dolu tur %25, fotoğraf anı %15, VIP misafir payı (×1,5); kombo ≤×1,3
    v_bahsis := greatest(0, least(0.25, coalesce((p_arg->>'bonus')::numeric, 0)))
      + case when coalesce((p_arg->>'foto')::boolean, false) then 0.15 else 0 end
      + case when v_n > 0 then 0.5 * least(v_n, greatest(0, coalesce((p_arg->>'vip')::int, 0))) / v_n else 0 end;
    v_bahsis := v_bahsis * (1 + oyun.esya(k.id, 'eglence', 'kumbara'));
    -- oyuncağın/salonun kademesi bileti büyütür (c: 1-5)
    v_kd := 'c' || least(5, greatest(1, coalesce((p_arg->>'c')::int, 1)));
    v_kazanc := v_n * (oyun.aj('mekanlar', v_veri->>'mekan', 'bilet') #>> '{}')::numeric * oyun.kademe_carpan(oyun.kademe(k.id, 'eglence', v_kd)) * (1 + oyun.esya(k.id, 'eglence', 'zimba'))
      * coalesce((v_veri->>'bilet')::numeric, 1) * (1 + v_bahsis) * least(1.3, greatest(1, coalesce((p_arg->>'k')::numeric, 1)))
      + v_top * (oyun.aj('bufe', v_tur, 'fiyat') #>> '{}')::numeric;
    perform oyun.gelir(k.id, 'eglence', v_kazanc);
    perform oyun.vardiya_ekle(o.id, 'eglence', v_kazanc, v_n);
    perform oyun.vardiya_beceri(o.id, k.id, 'eglence', p_arg);
    perform oyun.sayac(k.id, 'ziyaretci', v_n);
    perform oyun.sayac(k.id, 'canli_ziyaretci', v_n);
    -- her tur mekanı biraz yıpratır
    update oyun.isletmeler set veri = veri || jsonb_build_object('kova', v_kova - v_n, 'kova_t', v_simdi,
      'durum', greatest(0, coalesce((veri->>'durum')::numeric, 100) - v_n * 0.05 * (oyun.aj('mekanlar', v_veri->>'mekan', 'yipranma') #>> '{}')::numeric * (1 - 0.12 * oyun.gelisim(k.id, 'eglence', 'bakim'))))
      where kasaba_id = k.id and rol = 'eglence';

  -- ---------------- BELEDİYE
  when 'konut' then
    perform oyun.rolum(o, 'belediye');
    v_maliyet := round(oyun.konut_maliyet(k.konut) * (1 - 0.04 * oyun.gelisim(k.id, 'belediye', 'imar')) * (1 - oyun.esya(k.id, 'belediye', 'muhur')));
    perform oyun.harca(k.id, 'belediye', v_maliyet);
    update oyun.kasabalar set konut = konut + 1 where id = k.id;
    perform oyun.harita_koy(k.id, 'konut', p_arg);
    perform oyun.xp_ekle(o.id, 6);
    perform oyun.akis_ekle(k.id, 'belediye', format('Belediye yeni konut bloğu yaptı. Kapasite %s kişi.', (k.konut + 1) * oyun.a('konut_kisi')));
  when 'hizmet' then
    perform oyun.rolum(o, 'belediye');
    perform oyun.harca(k.id, 'belediye', round(oyun.a('hizmet_maliyet') * (1 - 0.04 * oyun.gelisim(k.id, 'belediye', 'imar')) * (1 - oyun.esya(k.id, 'belediye', 'muhur'))));
    update oyun.kasabalar set hizmet = hizmet + 1 where id = k.id;
    perform oyun.harita_koy(k.id, coalesce(nullif(p_arg->>'bina', ''), 'okul'), p_arg);
    perform oyun.xp_ekle(o.id, 6);
    perform oyun.akis_ekle(k.id, 'belediye', 'Belediye yeni bir hizmet binası açtı (elektrik, su, okul).');
  when 'sikayet' then
    -- Vatandaş şikayetini yerinde çöz: küçük masraf, biraz mutluluk (günlük sınırlı)
    perform oyun.rolum(o, 'belediye');
    -- her ekibin açılan gözleri (yeni araç) günlük sınırı 2 artırır
    select coalesce(sum(oyun.kademe_goz(oyun.kademe(k.id, 'belediye', x)) - 1), 0) into v_bos from jsonb_object_keys(oyun.aj('kademe', 'belediye')) x;
    if coalesce((k.gunluk->>'sikayet')::numeric, 0) >= oyun.a('sikayet_gunluk') + 4 * oyun.gelisim(k.id, 'belediye', 'zabita') + 2 * v_bos then
      raise exception 'Bugünlük ekipler yoruldu, yarın devam.'; end if;
    select veri into v_veri from oyun.isletmeler where kasaba_id = k.id and rol = 'belediye';
    if (v_veri->>'sikayet_t')::timestamptz > v_simdi - interval '5 seconds' then raise exception 'Ekip yolda, biraz bekle.'; end if;
    perform oyun.harca(k.id, 'belediye', oyun.a('sikayet_maliyet'));
    -- doğru ekip hızlı giderse (m) tam etki; vali ziyareti gibi anlarda b ≤ ×1,5; kaçan şikayetler halkın güvenini düşürür
    update oyun.kasabalar set mutluluk = least(100, mutluluk + oyun.a('sikayet_mutluluk')
      * case when coalesce((p_arg->>'m')::boolean, false) then 1.25 else 1 end * least(1.5, greatest(1, coalesce((p_arg->>'b')::numeric, 1)))
      -- giden ekibin kademesi (her seviye %0,5) ve başkan rozeti
      * (1 + 0.005 * (oyun.kademe(k.id, 'belediye', coalesce(nullif(p_arg->>'ekip', ''), 'fen')) - 1)) * (1 + oyun.esya(k.id, 'belediye', 'rozet'))) where id = k.id;
    perform oyun.vardiya_beceri(o.id, k.id, 'belediye', jsonb_build_object('m', case when coalesce((p_arg->>'m')::boolean, false) then 2 else 0 end, 'kizgin', least(3, coalesce((p_arg->>'kacan')::int, 0))));
    perform oyun.xp_ekle(o.id, 2 + case when coalesce((p_arg->>'m')::boolean, false) then 1 else 0 end + least(3, coalesce((p_arg->>'kombo')::int, 0) / 2));
    perform oyun.sayac(k.id, 'sikayet', 1);
    update oyun.isletmeler set veri = veri || jsonb_build_object('sikayet_t', v_simdi) where kasaba_id = k.id and rol = 'belediye';
  when 'vergi' then
    perform oyun.rolum(o, 'belediye');
    v_fiyat := round((p_arg->>'oran')::numeric, 2);
    if v_fiyat < 0.05 or v_fiyat > 0.25 then raise exception 'Vergi %%5 ile %%25 arasında olmalı.'; end if;
    update oyun.kasabalar set vergi = v_fiyat where id = k.id;
    perform oyun.akis_ekle(k.id, 'belediye', format('Belediye vergiyi %%%s yaptı.', round(v_fiyat * 100)));
  when 'kart' then
    perform oyun.rolum(o, 'belediye');
    select * into v_kart from oyun.kartlar where id = (p_arg->>'id')::bigint and kasaba_id = k.id for update;
    if v_kart.id is null or v_kart.secilen is not null then raise exception 'Bu kart zaten karara bağlandı.'; end if;
    v_n := (p_arg->>'secim')::int;
    v_cfg := v_kart.secenekler->v_n;
    if (v_cfg->>'para')::numeric < 0 then perform oyun.harca(k.id, 'belediye', -(v_cfg->>'para')::numeric);
    else perform oyun.para(k.id, 'belediye', (v_cfg->>'para')::numeric); end if;
    update oyun.kasabalar set mutluluk = greatest(0, least(100, mutluluk + (v_cfg->>'mutluluk')::numeric)) where id = k.id;
    update oyun.kartlar set secilen = v_n where id = v_kart.id;
    perform oyun.sayac(k.id, 'kart', 1);
    perform oyun.akis_ekle(k.id, 'belediye', format('Başkan kararı: %s → %s', v_kart.baslik, v_cfg->>'etiket'));
  when 'gorev_al' then
    -- Günlük görev ödülü: bugünkü sayaç hedefi geçtiyse bir kez alınır; üçü de alınınca bonus
    perform oyun.rolum(o, v_rol);
    select veri, seviye into v_veri, v_sv from oyun.isletmeler where kasaba_id = k.id and rol = v_rol;
    select x into v_cfg from jsonb_array_elements(oyun.aj('gorevler', v_rol)) x where x->>'id' = p_arg->>'id';
    if v_cfg is null then raise exception 'Böyle bir görev yok.'; end if;
    if coalesce((v_veri->'gorev'->>'gun')::int, 0) <> k.gun then v_veri := jsonb_set(v_veri, '{gorev}', jsonb_build_object('gun', k.gun, 'alinan', '[]'::jsonb)); end if;
    if v_veri->'gorev'->'alinan' ? (v_cfg->>'id') then raise exception 'Bu ödülü bugün aldın.'; end if;
    if coalesce((k.gunluk->>(v_cfg->>'anahtar'))::numeric, 0) < (v_cfg->>'hedef')::numeric * (case when (v_cfg->>'sabit')::boolean then 1 else v_sv end) then
      raise exception 'Görev henüz tamamlanmadı.'; end if;
    v_veri := jsonb_set(v_veri, '{gorev,alinan}', (v_veri->'gorev'->'alinan') || to_jsonb(v_cfg->>'id'));
    v_kazanc := oyun.a('gorev_odul') * v_sv;
    if jsonb_array_length(v_veri->'gorev'->'alinan') = jsonb_array_length(oyun.aj('gorevler', v_rol)) then v_kazanc := v_kazanc + oyun.a('gorev_bonus') * v_sv; end if;
    perform oyun.para(k.id, v_rol, v_kazanc);
    update oyun.isletmeler set veri = v_veri where kasaba_id = k.id and rol = v_rol;
    -- vardiyası olmayan rollerde (Çiftlik, Depo, Belediye) yıldız görevlerden gelir: görev başı 3, hepsi bitince +3
    if v_rol in ('ciftlik', 'depo', 'belediye') then
      v_n := 3 + case when jsonb_array_length(v_veri->'gorev'->'alinan') = jsonb_array_length(oyun.aj('gorevler', v_rol)) then 3 else 0 end;
      update oyun.oyuncular set istatistik = istatistik || jsonb_build_object('yildiz_gorev_' || v_rol, coalesce((istatistik->>('yildiz_gorev_' || v_rol))::int, 0) + v_n) where id = o.id;
    end if;
    perform oyun.akis_ekle(k.id, v_rol, format('%s günlük görev ödülü aldı: %s ₺.', oyun.rol_ad(v_rol), round(v_kazanc)));
  when 'hibe' then
    perform oyun.rolum(o, 'belediye');
    v_miktar := floor((p_arg->>'miktar')::numeric);
    if v_rol = 'belediye' or exists (select 1 from oyun.isletmeler where kasaba_id = k.id and rol = v_rol and oyuncu_id = o.id) then
      raise exception 'Kendine hibe veremezsin.'; end if;
    if v_miktar < 1 or coalesce((k.gunluk->>'hibe')::numeric, 0) + v_miktar > k.kasa * 0.1 then
      raise exception 'Günde en fazla kasanın %%10''u kadar hibe verilir.'; end if;
    perform oyun.harca(k.id, 'belediye', v_miktar);
    perform oyun.para(k.id, v_rol, v_miktar);
    perform oyun.sayac(k.id, 'hibe', v_miktar);
    perform oyun.akis_ekle(k.id, 'belediye', format('Belediye hibesi: %s ₺ → %s.', v_miktar, oyun.rol_ad(v_rol)));

  -- ---------------- TEST
  when 'hiz' then
    if v_simdi - k.olusturma > interval '1 hour' and k.hiz = (p_arg->>'hiz')::numeric then null; end if;
    if (p_arg->>'hiz')::numeric not in (1, 2, 4, 8) then raise exception 'Hız 1, 2, 4 veya 8 olabilir.'; end if;
    -- hız değişiminde gün sayacı bozulmasın diye kuruluş zamanını kaydır
    update oyun.kasabalar set
      olusturma = v_simdi - (v_simdi - olusturma) * hiz / (p_arg->>'hiz')::numeric,
      hiz = (p_arg->>'hiz')::numeric where id = k.id;
    perform oyun.akis_ekle(k.id, null, format('%s zaman hızını %sx yaptı.', o.ad, p_arg->>'hiz'));
  -- ---------------- KASABA PROJESİ
  when 'proje_sec' then
    perform oyun.rolum(o, 'belediye');
    if k.proje->>'tur' is not null then raise exception 'Önce süren projeyi bitirin.'; end if;
    if oyun.aj('projeler', p_arg->>'tur') is null then raise exception 'Böyle bir proje yok.'; end if;
    if coalesce(k.proje->'biten', '{}') ? (p_arg->>'tur') then raise exception 'Bu proje zaten yapıldı.'; end if;
    update oyun.kasabalar set proje = coalesce(proje, '{}') || jsonb_build_object('tur', p_arg->>'tur', 'asama', 0, 'para', 0, 'mallar', '{}'::jsonb, 'baslangic', v_simdi) where id = k.id;
    perform oyun.akis_ekle(k.id, 'belediye', format('🏗️ Belediye kasaba projesini açıkladı: %s %s! Herkes para ve malla katkı verebilir.',
      oyun.aj('projeler', p_arg->>'tur', 'emoji') #>> '{}', oyun.aj('projeler', p_arg->>'tur', 'ad') #>> '{}'));
  when 'proje_bagis' then
    perform oyun.rolum(o, v_rol);
    v_cfg := oyun.proje_asama(k);
    if v_cfg is null then raise exception 'Şu an süren bir proje yok.'; end if;
    v_miktar := least(floor((p_arg->>'miktar')::numeric), (v_cfg->>'para')::numeric - coalesce((k.proje->>'para')::numeric, 0));
    if v_miktar < 1 then raise exception 'Bu aşamanın parası tamamlandı.'; end if;
    perform oyun.harca(k.id, v_rol, v_miktar);
    update oyun.kasabalar set proje = jsonb_set(proje, '{para}', to_jsonb(coalesce((proje->>'para')::numeric, 0) + v_miktar)) where id = k.id;
    perform oyun.sayac(k.id, 'proje_bagis', v_miktar);
    perform oyun.akis_ekle(k.id, v_rol, format('%s projeye %s ₺ bağışladı.', oyun.rol_ad(v_rol), v_miktar));
    perform oyun.proje_kontrol(k.id, v_simdi);
  when 'proje_mal' then
    perform oyun.rolum(o, v_rol);
    if oyun.proje_asama(k) is null then raise exception 'Şu an süren bir proje yok.'; end if;
    v_mal := p_arg->>'mal';
    v_miktar := least(floor((p_arg->>'miktar')::numeric), oyun.proje_kalan(k, v_mal));
    if v_miktar < 1 then raise exception 'Şantiyenin bu mala şu an ihtiyacı yok.'; end if;
    perform oyun.stok_dus(k.id, v_rol, v_mal, v_miktar);
    insert into oyun.siparisler (kasaba_id, alici, satici, kaynak, mal, miktar, birim_fiyat, durum, olusturma, hazir_zaman)
    values (k.id, 'proje', v_rol, 'kasaba', v_mal, v_miktar, 0, 'hazir', v_simdi, v_simdi);
    perform oyun.akis_ekle(k.id, v_rol, format('%s şantiyeye %s %s gönderdi, Depo''yu bekliyor.', oyun.rol_ad(v_rol), v_miktar, oyun.mal_ad(v_mal)));
  -- ---------------- MARKET KAMPANYASI
  when 'vardiya_baslat' then
    perform oyun.rolum(o, v_rol);
    -- vardiya hedefleri (ustalık yıldızları): seviye ve ustalıkla büyür
    v_n := oyun.usta_sv((o.istatistik->>'xp')::numeric);
    v_miktar := round((oyun.aj('vardiya_hedef', v_rol) #>> '{}')::numeric * (1 + 0.15 * (oyun.seviye(k.id, v_rol) - 1)) * (1 + 0.05 * (v_n - 1)));
    update oyun.oyuncular set vardiya = jsonb_build_object('rol', v_rol, 'kazanc', 0, 'n', 0, 'bas', now(), 'kat', false,
      'hedef', case when v_rol in ('restoran', 'eglence', 'market') then jsonb_build_array(
          jsonb_build_object('tur', 'n', 'hedef', v_miktar),
          jsonb_build_object('tur', 'kombo', 'hedef', least(12, case when v_rol = 'eglence' then 2 + v_n / 2 else 4 + v_n end)),
          jsonb_build_object('tur', 'mukemmel', 'hedef', least(15, 2 + v_n)))
        else jsonb_build_array(jsonb_build_object('tur', 'n', 'hedef', v_miktar), jsonb_build_object('tur', 'n', 'hedef', round(v_miktar * 1.7)),
          jsonb_build_object('tur', 'n', 'hedef', round(v_miktar * 2.5))) end) where id = o.id;
  when 'vardiya_bitir' then
    -- yıldızlar ve XP (vardiya başına bir kez)
    if o.vardiya->'hedef' is null or coalesce((o.vardiya->>'bitti')::boolean, false) then raise exception 'Bitecek bir vardiya yok.'; end if;
    select count(*) into v_n from jsonb_array_elements(o.vardiya->'hedef') h
      where coalesce((o.vardiya->>(h->>'tur'))::numeric, 0) >= (h->>'hedef')::numeric;
    v_miktar := least(400, round(coalesce((o.vardiya->>'n')::numeric, 0) + 25 * v_n));
    update oyun.oyuncular set vardiya = vardiya || jsonb_build_object('bitti', true, 'yildiz', v_n, 'xp', v_miktar,
        'usta_once', oyun.usta_sv((istatistik->>'xp')::numeric), 'usta', oyun.usta_sv(coalesce((istatistik->>'xp')::numeric, 0) + v_miktar)),
      istatistik = istatistik || jsonb_build_object('xp', coalesce((istatistik->>'xp')::numeric, 0) + v_miktar,
        'yildiz_' || (o.vardiya->>'rol'), coalesce((istatistik->>('yildiz_' || (o.vardiya->>'rol')))::int, 0) + v_n,
        'yildiz3', coalesce((istatistik->>'yildiz3')::int, 0) + case when v_n >= 3 then 1 else 0 end)
      where id = o.id;
  when 'uzmanlik' then
    perform oyun.rolum(o, v_rol);
    if oyun.aj('uzmanlik', v_rol, p_arg->>'secim') is null then raise exception 'Böyle bir uzmanlık yok.'; end if;
    if oyun.seviye(k.id, v_rol) < oyun.a('uzmanlik_sv') then raise exception 'Uzmanlık %. seviyede seçilir.', oyun.a('uzmanlik_sv'); end if;
    if (select veri ? 'uzmanlik' from oyun.isletmeler where kasaba_id = k.id and rol = v_rol) then raise exception 'Uzmanlık bu sezon için seçildi.'; end if;
    update oyun.isletmeler set veri = veri || jsonb_build_object('uzmanlik', p_arg->>'secim') where kasaba_id = k.id and rol = v_rol;
    perform oyun.akis_ekle(k.id, v_rol, format('%s artık bir %s!', oyun.rol_ad(v_rol), oyun.aj('uzmanlik', v_rol, p_arg->>'secim', 'ad') #>> '{}'));
  when 'reklam' then
    -- Vardiya bitince kısa bir reklam izleyip o vardiyanın kazancını ikiye katlamak (günde sınırlı)
    v_n := case when (o.reklam->>'gun')::int = k.gun then (o.reklam->>'n')::int else 0 end;
    if v_n >= oyun.a('reklam_gunluk') then raise exception 'Bugünkü reklam hakkın bitti.'; end if;
    if (o.reklam->>'t')::timestamptz > now() - interval '10 seconds' then raise exception 'Reklam daha bitmedi.'; end if;
    if coalesce((o.vardiya->>'kazanc')::numeric, 0) <= 0 or coalesce((o.vardiya->>'kat')::boolean, false) then
      raise exception 'İkiye katlanacak bir vardiya kazancı yok.'; end if;
    v_kazanc := least(oyun.a('reklam_tavan'), (o.vardiya->>'kazanc')::numeric * oyun.a('reklam_kat'));
    perform oyun.gelir(k.id, o.vardiya->>'rol', v_kazanc);
    update oyun.oyuncular set vardiya = vardiya || jsonb_build_object('kat', true, 'ek', round(v_kazanc)),
      reklam = jsonb_build_object('gun', k.gun, 'n', v_n + 1, 't', now()) where id = o.id;
  when 'festival' then
    perform oyun.rolum(o, 'belediye');
    if oyun.festival_hazir(k) > v_simdi then raise exception 'Yeni festival için biraz beklemek gerek.'; end if;
    if k.kasa < oyun.festival_ucret(k) then raise exception 'Kasada festival için yeterli para yok.'; end if;
    perform oyun.festival_yap(k, v_simdi, 'Belediye');
  when 'kampanya' then
    perform oyun.rolum(o, 'market');
    v_mal := p_arg->>'mal';
    if coalesce((select sepet from oyun.mallar where mal = v_mal), 0) <= 0 then raise exception 'Bu mal markette satılmaz.'; end if;
    if coalesce((k.gunluk->>'kampanya')::numeric, 0) >= 1 then raise exception 'Bugün kampanya yaptın, yarın yine yapabilirsin.'; end if;
    update oyun.isletmeler set veri = veri || jsonb_build_object('kampanya', jsonb_build_object('mal', v_mal, 'bitis', v_simdi + oyun.sure(k, oyun.a('kampanya_dk'))))
      where kasaba_id = k.id and rol = 'market';
    perform oyun.sayac(k.id, 'kampanya', 1);
    perform oyun.akis_ekle(k.id, 'market', format('📣 Market kampanyası: %s %%%s indirimli! Komşu kasabalardan da müşteri geliyor.', oyun.mal_ad(v_mal), round(oyun.a('kampanya_indirim') * 100)));
  when 'mesaj' then
    -- Kasaba sohbeti: kısa mesaj ya da hazır istek ("Süt lazım!")
    v_tur := btrim(coalesce(p_arg->>'metin', ''));
    if length(v_tur) < 1 or length(v_tur) > 200 then raise exception 'Mesaj 1-200 harf olmalı.'; end if;
    if (select count(*) from oyun.mesajlar where oyuncu_id = o.id and zaman > v_simdi - interval '20 seconds') >= 3 then
      raise exception 'Biraz yavaş, mesajlar çok sık.'; end if;
    insert into oyun.mesajlar (kasaba_id, oyuncu_id, ad, rol, metin, zaman)
    values (k.id, o.id, o.ad, (select rol from oyun.isletmeler where kasaba_id = k.id and oyuncu_id = o.id order by rol limit 1), v_tur, v_simdi);
    delete from oyun.mesajlar where kasaba_id = k.id and id < (select min(id) from (select id from oyun.mesajlar where kasaba_id = k.id order by id desc limit 200) t);
  else
    raise exception 'Bilinmeyen eylem: %', p_eylem;
  end case;

  -- rozetler için oyuncunun yaptığı işleri say
  update oyun.oyuncular set istatistik = jsonb_set(istatistik, array[p_eylem], to_jsonb(coalesce((istatistik->>p_eylem)::int, 0) + 1)) where id = o.id;
  return oyun.durum_json(o);
end $$;

-- =====================================================================
-- YETKİLER: sadece bu 4 fonksiyon dışarıdan çağrılabilir
-- =====================================================================
revoke all on function public.kasaba_kur(text, text) from public;
revoke all on function public.kasabaya_katil(text, text) from public;
revoke all on function public.durum(uuid) from public;
revoke all on function public.eylem(uuid, text, jsonb) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.kasaba_kur(text, text) to anon, authenticated';
    execute 'grant execute on function public.kasabaya_katil(text, text) to anon, authenticated';
    execute 'grant execute on function public.durum(uuid) to anon, authenticated';
    execute 'grant execute on function public.eylem(uuid, text, jsonb) to anon, authenticated';
    execute 'revoke all on all functions in schema oyun from anon, authenticated';
  end if;
end $$;
-- Veri geçişleri (tekrar çalıştırılabilir).
-- Tedarik zinciri: geçersiz otomatik kuralları temizle, geçersiz açık siparişleri iptal et.
update oyun.isletmeler i set veri = jsonb_set(i.veri, '{kurallar}', coalesce((
    select jsonb_agg(x) from jsonb_array_elements(i.veri->'kurallar') x
    where oyun.tedarik_gecerli(i.rol, x->>'satici', x->>'mal')), '[]'::jsonb))
  where i.veri ? 'kurallar';
update oyun.siparisler set durum = 'iptal'
  where durum = 'acik' and kaynak = 'kasaba' and satici is not null and not oyun.tedarik_gecerli(alici, satici, mal);
-- Restoranlara bir kereye mahsus başlangıç sütü ve balı (Muhallebi için); hiç süt kaydı olmayanlara
insert into oyun.stok (kasaba_id, rol, mal, miktar)
select k.id, 'restoran', x.mal, x.n from oyun.kasabalar k, (values ('sut', 15), ('bal', 3)) x(mal, n)
where not exists (select 1 from oyun.stok s where s.kasaba_id = k.id and s.rol = 'restoran' and s.mal = x.mal);

-- Otomatik sipariş kuralları nüfusa göre kendini ayarlasın (oyuncu elle kaydedince kapanır)
update oyun.isletmeler set veri = veri || '{"kural_oto": true}' where rol in ('market', 'restoran', 'eglence') and not veri ? 'kural_oto';

-- Vardiya müdürü artık işe alınan bir çalışan: zaten kural kullanan oyuncuların işletmelerinde müdür işe alınmış sayılır
update oyun.isletmeler set veri = jsonb_set(veri, '{gelisim}', coalesce(veri->'gelisim', '{}') || '{"mudur": 1}')
  where rol in ('market', 'restoran', 'eglence') and oyuncu_id is not null and not coalesce(veri->'gelisim', '{}') ? 'mudur';

-- Pazar tahtası boş olan çiftliklere ilk siparişler
select oyun.pazar_yenile(i.kasaba_id) from oyun.isletmeler i where i.rol = 'ciftlik' and not i.veri ? 'pazar';

-- Nakliye ihalesi olmayan depolara ilk işler
select oyun.ihale_yenile(i.kasaba_id) from oyun.isletmeler i where i.rol = 'depo' and not i.veri ? 'ihale';
update oyun.isletmeler set veri = veri || jsonb_build_object('komsuluk', oyun.komsuluk(coalesce(veri->'harita', '[]'))) where rol = 'belediye';

-- Restoran istasyonları kademe merdivenine geçti: eski göz yatırımı seviyeye çevrilir (1 → 10, 2 → 25, 3 → 30)
update oyun.isletmeler set veri = veri || jsonb_build_object('kademe', (select jsonb_object_agg(x, case coalesce((veri->'gelisim'->>x)::int, 0) when 0 then 1 when 1 then 10 when 2 then 25 else 30 end)
  from unnest(array['ocak', 'firin', 'izgara', 'tezgah', 'icecek']) x))
  where rol = 'restoran' and not veri ? 'kademe';

-- Kademe merdiveni (Dec 8): Eğlence, Market, Çiftlik, Depo, Belediye istasyonları mevcut evreye göre başlar
update oyun.isletmeler i set veri = jsonb_set(i.veri, '{kademe}', coalesce(i.veri->'kademe', '{}') || (
    select coalesce(jsonb_object_agg(x.key, greatest(coalesce((i.veri->'kademe'->>x.key)::int, 1), (oyun.aj('evre_kademe')->>i.seviye)::int, 1)), '{}')
    from jsonb_each(oyun.aj('kademe', i.rol)) x where coalesce((x.value->>'sv')::int, 1) <= i.seviye))
  where i.rol in ('eglence', 'market', 'ciftlik', 'depo', 'belediye') and not (i.veri ? 'kademe');
