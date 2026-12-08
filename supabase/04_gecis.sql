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
