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
