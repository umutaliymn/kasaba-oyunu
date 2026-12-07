import type { Ctx } from "../app";
import { Cubuk, Kutu, Stok, sayi, tl } from "../ui";
import { GelenSiparisler, Kurallar, SiparisFormu, Yukselt } from "./siparisler";

export function Eglence({ c }: { c: Ctx }) {
  const { d, e } = c;
  const i = d.isletmeler.eglence;
  const mekanlar: Record<string, any> = d.ayar.mekanlar;
  if (!i.veri.mekan) {
    return (
      <div class="sayfa">
        <Kutu baslik="🎡 Mekanını seç">
          <p class="soluk">Bu sezon kasabaya hangi eğlence mekanını açacaksın? Sonradan değişmez.</p>
          {Object.entries(mekanlar).map(([k, m]) => (
            <div key={k} class="rol-kart">
              <div class="rol-emoji">{k === "sinema" ? "🎬" : "🎢"}</div>
              <div class="rol-yazi">
                <b>{m.ad}</b>
                <small>Günde {m.kapasite} kişi · bilet {tl(m.bilet)} · {k === "sinema" ? "az yıpranır, sakin ve güvenli" : "çok kazandırır ama sık bozulur"}</small>
              </div>
              <button class="kucuk" onClick={() => e("mekan_sec", { mekan: k }, `${m.ad} açıldı!`)}>Seç</button>
            </div>
          ))}
        </Kutu>
      </div>
    );
  }
  const m = mekanlar[i.veri.mekan];
  const durum = i.veri.durum ?? 100;
  const bilet = i.veri.bilet ?? 1;
  const tamir = Math.round((100 - durum) * 4 * i.seviye);
  return (
    <div class="sayfa">
      <Kutu baslik={`${i.veri.mekan === "sinema" ? "🎬" : "🎢"} ${m.ad}`} sag={<b>{tl(i.para)}</b>}>
        <p>Bugün {sayi(d.kasaba.gunluk?.ziyaretci)} ziyaretçi geldi.</p>
        <div class="satir"><span>🔧 Bakım durumu</span><b>%{Math.round(durum)}</b></div>
        <Cubuk deger={durum / 100} />
        <small class="soluk">Bakım düştükçe daha az ziyaretçi alırsın.</small>
        <button class="ana" disabled={tamir <= 0 || i.para < tamir} onClick={() => e("tamir", {}, "Tamir edildi")}>Tamir et ({tl(tamir)})</button>
      </Kutu>

      <Kutu baslik="🎟️ Bilet fiyatı">
        <div class="satir">
          <span>{tl(m.bilet * bilet)} {bilet > 1.1 ? "(pahalı, az gelir)" : bilet < 0.9 ? "(ucuz, kalabalık)" : ""}</span>
          <span class="dugmeler">
            <button class="kucuk ikincil" disabled={bilet <= 0.6} onClick={() => e("bilet", { carpan: Math.round((bilet - 0.1) * 100) / 100 })}>−</button>
            <button class="kucuk ikincil" disabled={bilet >= 1.5} onClick={() => e("bilet", { carpan: Math.round((bilet + 0.1) * 100) / 100 })}>+</button>
          </span>
        </div>
      </Kutu>

      <Kutu baslik="🥪 Büfe">
        <p class="soluk kucuk-yazi">Ziyaretçilerin %{Math.round(d.ayar.bufe_oran * 100 || 40)}'ı tost alır (1 🍞 + 0,3 🧀, {tl(30)}). Büfe boşsa ziyaretçiler mutsuz ayrılır. Gelen turistler Restoran'da yer, Market'ten alışveriş yapar.</p>
        <Stok stok={i.stok} bos="Büfe boş! Market'ten ekmek, Restoran'dan peynir iste." />
      </Kutu>

      <GelenSiparisler c={c} rol="eglence" />
      <Kutu baslik="📦 Büfe malı sipariş et"><SiparisFormu c={c} alici="eglence" mal="ekmek" /></Kutu>
      <Kurallar c={c} rol="eglence" />
      <Yukselt c={c} rol="eglence" aciklama="Her seviye mekanın kapasitesini büyütür." />
    </div>
  );
}
