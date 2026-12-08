import type { Ctx } from "../app";
import { EsyaPaneli, KademePaneli } from "./kademe";
import type { Mal } from "../api";
import { Cubuk, Kutu, MAL_EMOJI, Stok, TABAN, hazirMi, kalanYazi, mal, sayi, simdi, tl, useSaniye } from "../ui";
import { GelenSiparisler, Yukselt } from "./siparisler";
import { ciftlikKur } from "../sahne3d/ciftlik";
import { OyunEkrani } from "../sahne3d/OyunEkrani";
import { GelisimPaneli } from "./gelisim";
import { GunlukGorevler } from "./gorevler";

const HAYVAN_EMOJI: Record<string, string> = { tavuk: "🐔", inek: "🐄", ari: "🐝" };

export function Ciftlik({ c }: { c: Ctx }) {
  useSaniye();
  const { d, e } = c;
  const i = d.isletmeler.ciftlik;
  const tarlaSayi: number = d.ayar.tarla_sayi;
  const tarlalar = Array.from({ length: tarlaSayi }, (_, n) => d.isler.find((x) => x.rol === "ciftlik" && x.tur === "tarla" && x.yuva === n));
  const hayvan = i.veri.hayvan ?? {};
  const saat = Math.min(d.ayar.birikim_saat, ((simdi() - new Date(i.veri.hayvan_son).getTime()) / 3600000) * d.kasaba.hiz);
  const birikmis = (tur: string) => Math.floor(saat * (hayvan[tur] ?? 0) * d.ayar.hayvan[tur].saatlik);
  const tezgahLimit = d.ayar.tezgah_gunluk;
  const turler = Object.keys(d.ayar.hayvan);
  const toplanacak = turler.reduce((t, x) => t + birikmis(x), 0);
  const toplamaYazi = turler.filter((x) => birikmis(x) > 0).map((x) => `${birikmis(x)} ${MAL_EMOJI[d.ayar.hayvan[x].urun as Mal]}`).join(" ");
  const gunluk = d.kasaba.gunluk ?? {};

  return (
    <div class="sayfa">
      <OyunEkrani c={c} kur={ciftlikKur} ayar={{ disari: true, boy: 10.6, merkez: [0.4, 0.6], aci: 0, egim: 0.98, gok: 0x9fd4ef }} yukseklik="68vh" />
      <p class="soluk kucuk-yazi oyun-ipucu">Toprağa dokun → ek. 💧 çıkınca sula, ✋ çıkınca hasat et. Ağıla dokun → süt, yumurta, bal topla (hayvanlar ambardaki mısır ve buğdayı yer, yoksa yem parası ödersin). Mandıra ve değirmene dokun → peynir, yoğurt, tereyağı, un yap.</p>
      <Kutu baslik="🚜 Çiftlik" sag={<b>{tl(i.para)}</b>}>
        <Stok stok={i.stok} bos="Ambar boş. Tarla ek, hayvanları topla." />
      </Kutu>

      <KaliteKutusu kalite={c.d.isletmeler.ciftlik.veri.kalite ?? 60} />
      <PazarTahtasi c={c} />
      <KademePaneli c={c} rol="ciftlik" baslik="🌾 Çiftlik binaları" aciklama="Her seviye o binanın ürününü artırır ve işi %1-2 hızlandırır. ⭐ 10, 50, 100: yeni tarla, yeni hayvan yeri ya da yeni atölye tezgahı. ⭐ 25, 75: verim büyük artar." />
      <EsyaPaneli c={c} rol="ciftlik" />
      <GunlukGorevler c={c} rol="ciftlik" />
      <GelisimPaneli c={c} rol="ciftlik" baslik="⬆️ Çiftliği geliştir" />
      <GelenSiparisler c={c} rol="ciftlik" />
      <Kutu baslik="🧺 Pazar tezgahı">
        <p class="soluk kucuk-yazi">Halka doğrudan, iyi fiyata sat. Her maldan günde {tezgahLimit} adet.</p>
        {(["sut", "yumurta", "domates", "patates", "peynir", "yogurt", "bal"] as Mal[]).map((m) => {
          const kalan = tezgahLimit - (gunluk["tezgah_" + m] ?? 0);
          const n = Math.min(10, kalan, Math.floor(i.stok[m] ?? 0));
          return (
            <div key={m} class="satir">
              <span>{mal(m)} <small class="soluk">kalan {sayi(kalan)}</small></span>
              <button class="kucuk" disabled={n < 1} onClick={() => e("tezgah_sat", { mal: m, miktar: n }, `+${tl(n * TABAN[m] * d.ayar.tezgah_fiyat)}`)}>
                {n} sat ({tl(n * TABAN[m] * d.ayar.tezgah_fiyat)})
              </button>
            </div>
          );
        })}
      </Kutu>

      <Yukselt c={c} rol="ciftlik" aciklama="Her seviye 2 tarla daha ve daha fazla hayvan yeri açar." />
    </div>
  );
}

/** Süt kalitesi: kendi tahılıyla beslenen, sağım makinesi ve ahırı gelişmiş hayvanlar kaliteli süt verir */
function KaliteKutusu({ kalite }: { kalite: number }) {
  const carpan = 1 + (kalite - 60) / 200;
  return (
    <Kutu baslik={`⭐ Süt kalitesi: ${Math.round(kalite)}`} sag={<small class="soluk">fiyat ×{carpan.toFixed(2)}</small>}>
      <Cubuk deger={kalite / 100} />
      <p class="soluk kucuk-yazi">
        Hayvanlar ambardaki mısır ve buğdayla doyarsa kalite artar, yemi parayla alırsan düşer. Sağım makinesi ve ahır geliştirmesi de kaliteyi yükseltir.
        Kasabadaki siparişlerde süt, peynir, yoğurt ve tereyağın bu çarpanla satılır. {kalite >= 80 ? "Kalite 80'in üstünde: mandırada %10 fazla ürün çıkıyor." : "80'i geçince mandıra %10 fazla ürün çıkarır."}
      </p>
    </Kutu>
  );
}

/** Pazar tahtası: kasabalıların günlük özel siparişleri (her gün yenilenir) */
function PazarTahtasi({ c }: { c: Ctx }) {
  const i = c.d.isletmeler.ciftlik;
  const liste: { kim: string; mallar: Record<string, number>; odul: number; tamam: boolean }[] = i.veri.pazar ?? [];
  if (!liste.length) return null;
  return (
    <Kutu baslik="🧺 Pazar tahtası" sag={<small class="soluk">her gün yenilenir</small>}>
      <p class="soluk kucuk-yazi">Kasabalıların özel siparişleri: normal fiyattan %30 fazla öder, usta XP'si verir.</p>
      {liste.map((p, n) => {
        const yeter = Object.entries(p.mallar).every(([m, k]) => (i.stok[m as Mal] ?? 0) >= k);
        return (
          <div key={n} class={"secim" + (p.tamam ? " kilitli" : "")}>
            <span><b>{p.kim}</b><br /><small>{Object.entries(p.mallar).map(([m, k]) => `${k} ${MAL_EMOJI[m as Mal]} ${mal(m as Mal)}`).join(" + ")}</small></span>
            {p.tamam ? <span>✅</span> : <button class="kucuk" disabled={!yeter} onClick={() => c.e("pazar_teslim", { rol: "ciftlik", i: n }, `${p.kim} siparişi teslim edildi!`)}>{tl(p.odul)}</button>}
          </div>
        );
      })}
    </Kutu>
  );
}
