import type { Ctx } from "../app";
import { eglenceKur } from "../sahne3d/eglence";
import { OyunEkrani } from "../sahne3d/OyunEkrani";
import { GelisimPaneli } from "./gelisim";
import { EsyaPaneli, KademePaneli } from "./kademe";
import { GunlukGorevler } from "./gorevler";
import { Cubuk, Kutu, Stok, sayi, tl } from "../ui";
import { GelenSiparisler, Kurallar, SiparisFormu, Yukselt } from "./siparisler";

// kademe anahtarları (c1..c5) sahnedeki oyuncak/salon sırasıyla aynı
const CAZIBE_ADLARI: Record<string, Record<string, { ad: string; emoji: string }>> = {
  lunapark: { c1: { ad: "Atlıkarınca", emoji: "🎠" }, c2: { ad: "Neşeli tren", emoji: "🚂" }, c3: { ad: "Dönme dolap", emoji: "🎡" }, c4: { ad: "Çarpışan arabalar", emoji: "🚗" }, c5: { ad: "Hız treni", emoji: "🎢" } },
  sinema: { c1: { ad: "Aksiyon salonu", emoji: "🦸" }, c2: { ad: "Komedi salonu", emoji: "😂" }, c3: { ad: "Korku salonu", emoji: "👻" }, c4: { ad: "Animasyon salonu", emoji: "🧸" }, c5: { ad: "Bilim kurgu salonu", emoji: "🚀" } },
};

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
  const kapasite = d.ayar.eglence_canli ?? Math.floor(m.kapasite * d.ayar.eglence_sv[i.seviye]);
  const canli = d.kasaba.gunluk?.canli_ziyaretci ?? 0;
  const durum = i.veri.durum ?? 100;
  const bilet = i.veri.bilet ?? 1;
  const tamir = Math.round((100 - durum) * 4 * i.seviye);
  return (
    <div class="sayfa">
      <OyunEkrani c={c} vardiya="eglence" kur={eglenceKur} ayar={{ disari: true, boy: 11.2, merkez: [0, 1.0], aci: 0, egim: 0.95, gok: 0x9fd4ef }} />
      <p class="soluk kucuk-yazi oyun-ipucu">Ziyaretçiler istedikleri {i.veri.mekan === "sinema" ? "salonun" : "oyuncağın"} sırasına girer. Dokun → tur başlar; tam dolu tur %25 fazla kazandırır ve kombo yapar. Tur sırasında 📸 çıkınca dokun → hatıra fotoğrafı. Büfe sırasına dokun → servis. Yerdeki çöpe dokun → topla. Bozulan oyuncağa üç kez dokun → tamir. Yeni {i.veri.mekan === "sinema" ? "salonlar" : "oyuncaklar"} seviye atladıkça açılır.</p>
      <Kutu baslik={`${i.veri.mekan === "sinema" ? "🎬" : "🎢"} ${m.ad}`} sag={<b>{tl(i.para)}</b>}>
        <p>Bugün {sayi(d.kasaba.gunluk?.ziyaretci)} ziyaretçi geldi, {sayi(canli)}/{kapasite} misafiri sen ağırladın. Sen yokken görevliler idare ediyor.</p>
        <p><b class="itibar">{"★★★★★".slice(0, Math.round(Number(i.veri.itibar ?? 3)))}{"☆☆☆☆☆".slice(0, 5 - Math.round(Number(i.veri.itibar ?? 3)))}</b> İtibar {Number(i.veri.itibar ?? 3).toFixed(1)} <small class="soluk">· dolu turlar, fotoğraflar, sürprizler yükseltir; kızgın misafir düşürür. Yüksek itibar sen yokken daha çok ziyaretçi getirir.</small></p>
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
        <p class="soluk kucuk-yazi">Ziyaretçilerin %{Math.round(d.ayar.bufe_oran * 100 || 40)}'ı büfeden bir şey alır: {Object.values(d.ayar.bufe ?? {}).map((b: any) => `${b.ad} ${tl(b.fiyat)}`).join(", ")}. Büfe boşsa ziyaretçiler mutsuz ayrılır. Gelen turistler Restoran'da yer, Market'ten alışveriş yapar.</p>
        <Stok stok={i.stok} bos="Büfe boş! Market'ten ekmek, Restoran'dan peynir iste." />
      </Kutu>

      <KademePaneli c={c} rol="eglence" baslik={i.veri.mekan === "sinema" ? "🎬 Salonlar" : "🎢 Oyuncaklar"} adlar={CAZIBE_ADLARI[i.veri.mekan]}
        aciklama={`Her seviye o ${i.veri.mekan === "sinema" ? "salonun" : "oyuncağın"} biletini %1 artırır, turu %2 kısaltır. ⭐ 10, 50, 100: 2 koltuk daha. ⭐ 25, 75: bilet ×1,25. Sahnede etikete dokunarak da yükseltebilirsin.`} />
      <EsyaPaneli c={c} rol="eglence" />
      <GunlukGorevler c={c} rol="eglence" />
      <GelisimPaneli c={c} rol="eglence" baslik="⬆️ Mekanı geliştir" />
      <GelenSiparisler c={c} rol="eglence" />
      <Kutu baslik="📦 Büfe malı sipariş et"><SiparisFormu c={c} alici="eglence" mal="misir" /></Kutu>
      <Kurallar c={c} rol="eglence" />
      <Yukselt c={c} rol="eglence" aciklama="Her seviye mekanın kapasitesini büyütür." />
    </div>
  );
}
