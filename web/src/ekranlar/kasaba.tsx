import type { Ctx } from "../app";
import type { Rol } from "../api";
import { Kasaba3D } from "../sahne/Kasaba3D";
import { Cubuk, Kutu, MAL_AD, MALLAR, ROLLER, ROL_AD, ROL_EMOJI, kalanYazi, oncekiZaman, sayi, tl, useSaniye } from "../ui";

export function KasabaEkrani({ c }: { c: Ctx }) {
  useSaniye();
  const { d, e, git } = c;
  const k = d.kasaba;
  const g = k.gosterge;
  const davet = `${location.origin}${location.pathname}?kod=${k.kod}`;
  const dun = k.dun ?? {};
  return (
    <div class="sayfa">
      <Kasaba3D d={d} sec={(r) => { if (d.ben.roller.includes(r)) git(r); }} />
      <Kutu baslik={`⭐ Kasaba puanı: ${k.puan.toLocaleString("tr-TR")}`} sag={<small class="soluk">Gün bitimine {kalanYazi(k.gun_bitis)}</small>}>
        <div class="izgara-2">
          <div><small class="soluk">Nüfus</small><b>{k.nufus} / {k.konut_kap}</b></div>
          <div><small class="soluk">Mutluluk</small><b>{Math.round(k.mutluluk)}</b></div>
          <div><small class="soluk">Belediye kasası</small><b>{tl(k.kasa)}</b></div>
          <div><small class="soluk">Kasaba serveti</small><b>{tl(k.servet)}</b></div>
        </div>
        <p class="soluk kucuk-yazi">Puan = nüfus × mutluluk ÷ 10 + servet ÷ 50</p>
      </Kutu>

      <Kutu baslik="Halk ne düşünüyor?">
        <Gosterge ad="🍞 Yiyecek bulabiliyor" deger={g.ihtiyac} ipucu="Market ve Restoran halkın günlük sepetini karşılıyor mu? %70'in altında nüfus büyümez." />
        <Gosterge ad="🏷️ Fiyatlar uygun" deger={g.fiyat} ipucu="Market fiyatları tabanın üstündeyse düşer." />
        <Gosterge ad="🏥 Hizmetler yeterli" deger={g.hizmet} ipucu="Belediye'nin hizmet binaları nüfusa yetiyor mu? Yetmezse işletmeler de yavaşlar." />
        <Gosterge ad="🎡 Eğlence ve yemek" deger={g.eglence} ipucu="Restoran ve Eğlence kapasitesi nüfusa göre. Eğlence'nin büfesi boşsa düşer." />
      </Kutu>

      <Kutu baslik="İşletmeler" sag={<button class="kucuk ikincil" onClick={() => git("roller")}>Roller</button>}>
        {ROLLER.map((r: Rol) => {
          const i = d.isletmeler[r];
          return (
            <div key={r} class="satir">
              <span>{ROL_EMOJI[r]} <b>{ROL_AD[r]}</b> <small class="soluk">Sv{i.seviye}</small></span>
              <span class="sag-yazi">
                <small>{i.oyuncu ? (i.aktif ? i.oyuncu : `${i.oyuncu} (uzakta, NPC)`) : "NPC"}</small><br />
                <small class="soluk">{tl(i.para)}</small>
              </span>
            </div>
          );
        })}
      </Kutu>

      {dun.gun && (
        <Kutu baslik={`📰 Dünün özeti (${dun.gun}. gün)`}>
          <div class="stok">
            {MALLAR.filter((m) => dun["satis_" + m]).map((m) => <span key={m} class="rozet">{MAL_AD[m]} satışı {sayi(dun["satis_" + m])}</span>)}
            {dun.porsiyon ? <span class="rozet">🍽️ {sayi(dun.porsiyon)} porsiyon</span> : null}
            {dun.ziyaretci ? <span class="rozet">🎡 {sayi(dun.ziyaretci)} ziyaretçi</span> : null}
            {dun.teslim ? <span class="rozet">🚚 {sayi(dun.teslim)} adet taşındı</span> : null}
            {dun.ihracat ? <span class="rozet">🛃 {sayi(dun.ihracat)} ihracat</span> : null}
            {dun.vergi ? <span class="rozet">🏛️ {tl(dun.vergi)} vergi</span> : null}
          </div>
        </Kutu>
      )}

      {d.gunler.length > 1 && (
        <Kutu baslik="📈 Puan geçmişi">
          <Grafik veriler={d.gunler.map((x) => x.puan)} />
          <small class="soluk">{d.gunler.map((x) => `${x.gun}. gün: ${x.puan}`).slice(-4).join(" · ")}</small>
        </Kutu>
      )}

      <Kutu baslik="🗞️ Kasaba gazetesi">
        <ul class="akis">
          {d.akis.map((a, i) => <li key={i}><small class="soluk">{oncekiZaman(a.zaman)}</small> {a.rol ? ROL_EMOJI[a.rol] : "📣"} {a.metin}</li>)}
        </ul>
      </Kutu>

      <Kutu baslik="👥 Oyuncular">
        {d.oyuncular.map((o) => (
          <div key={o.ad} class="satir">
            <span>{o.ad} {o.roller.map((r) => ROL_EMOJI[r]).join(" ")}</span>
            <small class="soluk">{oncekiZaman(o.son_gorulme)}</small>
          </div>
        ))}
        <p>Davet kodu: <b class="kod">{k.kod}</b></p>
        <button class="ikincil tam" onClick={async () => {
          const metin = `${k.ad} kasabasına gel! ${davet}`;
          if (navigator.share) { try { await navigator.share({ text: metin }); } catch { /* vazgeçti */ } }
          else { await navigator.clipboard.writeText(metin); alert("Davet linki kopyalandı"); }
        }}>Davet linkini paylaş</button>
      </Kutu>

      <Kutu baslik="⏩ Test hızı">
        <p class="soluk">Denemek için zamanı hızlandırabilirsiniz. Herkes için geçerlidir. Şu an: {k.hiz}x</p>
        <div class="dugmeler">
          {[1, 2, 4, 8].map((h) => <button key={h} class={"kucuk" + (k.hiz === h ? "" : " ikincil")} onClick={() => e("hiz", { hiz: h }, `Hız ${h}x`)}>{h}x</button>)}
        </div>
      </Kutu>
    </div>
  );
}

function Gosterge(p: { ad: string; deger: number; ipucu: string }) {
  return (
    <div class="gosterge">
      <div class="satir"><span>{p.ad}</span><b>%{Math.round(p.deger * 100)}</b></div>
      <Cubuk deger={p.deger} />
      <small class="soluk">{p.ipucu}</small>
    </div>
  );
}

function Grafik({ veriler }: { veriler: number[] }) {
  const max = Math.max(...veriler, 1);
  const w = 300, h = 80;
  const nok = veriler.map((v, i) => `${(i / Math.max(veriler.length - 1, 1)) * w},${h - (v / max) * (h - 6) - 3}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} class="grafik" preserveAspectRatio="none">
      <polyline points={nok} fill="none" stroke="#2f6b3a" stroke-width="3" stroke-linejoin="round" />
    </svg>
  );
}
