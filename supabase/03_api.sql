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
