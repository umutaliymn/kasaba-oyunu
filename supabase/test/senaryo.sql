-- Yerel test: 4 oyuncu, 3 gün. psql -d kasaba -f test/senaryo.sql
\set ON_ERROR_STOP 1
do $$
declare
  t0 timestamptz := '2026-12-07 08:00+03';
  r jsonb; ja uuid; jb uuid; jc uuid; jd uuid; kod text; d jsonb; s jsonb; i int; h int; v_id bigint;
  procedure_t timestamptz;
begin
  perform set_config('kasaba.simdi', t0::text, false);
  r := public.kasaba_kur('Test Kasabası', 'Umut'); ja := (r->>'jeton')::uuid; kod := r->>'kod';
  jb := (public.kasabaya_katil(kod, 'Ali')->>'jeton')::uuid;
  jc := (public.kasabaya_katil(kod, 'Ayşe')->>'jeton')::uuid;
  jd := (public.kasabaya_katil(kod, 'Can')->>'jeton')::uuid;
  perform public.eylem(ja, 'rol_al', '{"rol":"ciftlik"}');
  perform public.eylem(ja, 'rol_al', '{"rol":"belediye"}');
  perform public.eylem(jb, 'rol_al', '{"rol":"depo"}');
  perform public.eylem(jb, 'rol_al', '{"rol":"eglence"}');
  perform public.eylem(jc, 'rol_al', '{"rol":"market"}');
  perform public.eylem(jd, 'rol_al', '{"rol":"restoran"}');
  perform public.eylem(jb, 'mekan_sec', '{"mekan":"lunapark"}');

  -- 3 gün boyunca her 4 saatte bir herkes "oynar"
  for h in 0..(3*24/4) loop
    perform set_config('kasaba.simdi', (t0 + make_interval(hours => h*4))::text, false);
    -- Çiftlik: hasat, hayvan, ek, siparişleri kabul
    d := public.durum(ja);
    for s in select * from jsonb_array_elements(d->'isler') loop
      if (s->>'rol') = 'ciftlik' and (s->>'bitis')::timestamptz <= oyun.simdi() then perform public.eylem(ja, 'hasat', jsonb_build_object('id', s->'id')); end if;
    end loop;
    perform public.eylem(ja, 'hayvan_topla');
    begin perform public.eylem(ja, 'hayvan_al', '{"tur":"inek"}'); exception when others then null; end;
    for i in 0..2 loop
      begin perform public.eylem(ja, 'ek', jsonb_build_object('yuva', i, 'urun', case when i = 0 then 'sebze' else case when h % 2 = 0 then 'bugday' else 'sebze' end end));
      exception when others then null; end;
    end loop;
    d := public.durum(ja);
    for s in select * from jsonb_array_elements(d->'siparisler') loop
      if s->>'durum' = 'acik' and s->>'satici' = 'ciftlik' then
        begin perform public.eylem(ja, 'siparis_kabul', jsonb_build_object('id', s->'id')); exception when others then raise notice 'kabul: %', sqlerrm; end;
      end if;
    end loop;
    begin perform public.eylem(ja, 'tezgah_sat', '{"mal":"yumurta","miktar":5}'); exception when others then null; end;
    -- Belediye: kart + konut
    d := public.durum(ja);
    for s in select * from jsonb_array_elements(d->'kartlar') loop
      if s->'secilen' = 'null'::jsonb then perform public.eylem(ja, 'kart', jsonb_build_object('id', s->'id', 'secim', 0)); end if;
    end loop;
    if (d->'kasaba'->>'nufus')::numeric > (d->'kasaba'->>'konut_kap')::numeric * 0.75 then
      begin perform public.eylem(ja, 'konut'); exception when others then raise notice 'konut: %', sqlerrm; end;
    end if;
    if (d->'kasaba'->'gosterge'->>'hizmet')::numeric < 1 then
      begin perform public.eylem(ja, 'hizmet'); exception when others then null; end;
    end if;
    -- Restoran: atölye topla/başlat
    d := public.durum(jd);
    for s in select * from jsonb_array_elements(d->'isler') loop
      if (s->>'rol') = 'restoran' and (s->>'bitis')::timestamptz <= oyun.simdi() then perform public.eylem(jd, 'atolye_topla', jsonb_build_object('id', s->'id')); end if;
    end loop;
    begin perform public.eylem(jd, 'atolye', '{"urun":"ekmek","miktar":20}'); exception when others then raise notice 'atolye ekmek: %', sqlerrm; end;
    begin perform public.eylem(jd, 'atolye', '{"urun":"peynir","miktar":5}'); exception when others then raise notice 'atolye peynir: %', sqlerrm; end;
    d := public.durum(jd);
    for s in select * from jsonb_array_elements(d->'siparisler') loop
      if s->>'durum' = 'acik' and s->>'satici' = 'restoran' then
        begin perform public.eylem(jd, 'siparis_kabul', jsonb_build_object('id', s->'id')); exception when others then raise notice 'rest kabul: %', sqlerrm; end;
      end if;
    end loop;
    -- Depo: hazır siparişleri gönder
    d := public.durum(jb);
    begin
      if exists (select 1 from jsonb_array_elements(d->'siparisler') x where x->>'durum' = 'hazir') then
      perform public.eylem(jb, 'gonder', jsonb_build_object('siparisler',
        (select jsonb_agg(x->'id') from (select x from jsonb_array_elements(d->'siparisler') x where x->>'durum' = 'hazir' order by (x->>'miktar')::int limit 2) q)));
      end if;
    exception when others then raise notice 'gonder: %', sqlerrm; end;
    -- Market: kasaya geç
    begin perform public.eylem(jc, 'kasaya_gec'); exception when others then null; end;
    -- Eğlence: tamir
    begin perform public.eylem(jb, 'tamir'); exception when others then null; end;
    -- Yükseltmeler
    for s in select to_jsonb(x) from unnest(array['ciftlik','depo','market','restoran','eglence']) x loop
      d := public.durum(ja);
      if (d->'isletmeler'->(s#>>'{}')->>'para')::numeric > coalesce((d->'isletmeler'->(s#>>'{}')->>'yukseltme')::numeric, 1e9) * 1.5 then
        begin
          perform public.eylem(case s#>>'{}' when 'ciftlik' then ja when 'depo' then jb when 'eglence' then jb when 'market' then jc else jd end, 'yukselt', jsonb_build_object('rol', s#>>'{}'));
        exception when others then raise notice 'yukselt: %', sqlerrm; end;
      end if;
    end loop;
  end loop;

  d := public.durum(ja);
  raise notice 'KASABA: %', (d->'kasaba') - 'gunluk'::text - 'dun'::text;
  raise notice 'GUNLER: %', d->'gunler';
  raise notice 'DUN: %', d->'kasaba'->'dun';
  for s in select value from jsonb_each(d->'isletmeler') loop raise notice 'ISLETME: % para=% sv=% stok=%', s->>'oyuncu', s->>'para', s->>'seviye', s->'stok'; end loop;
  raise notice 'SIPARIS DURUMLARI: %', (select jsonb_object_agg(durum, n) from (select durum, count(*) n from oyun.siparisler group by durum) q);
  raise notice 'AKIS: %', (select jsonb_agg(x->>'metin') from (select x from jsonb_array_elements(d->'akis') x limit 12) q);
end $$;
