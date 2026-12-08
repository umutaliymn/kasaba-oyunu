import { Kampanya } from "./proje";
import { EsyaPaneli, KademePaneli } from "./kademe";
import type { Ctx } from "../app";
import { marketKur } from "../sahne3d/market";
import { OyunEkrani } from "../sahne3d/OyunEkrani";
import { GelisimPaneli } from "./gelisim";
import { GunlukGorevler } from "./gorevler";
import type { Mal } from "../api";
import { Cubuk, Kutu, MALLAR, TABAN, mal, sayi, tl, useSaniye } from "../ui";
import { GelenSiparisler, Kurallar, SiparisFormu, Yukselt } from "./siparisler";
import { Atolyeler } from "./atolye";


export function Market({ c }: { c: Ctx }) {
  useSaniye();
  const { d, e } = c;
  const i = d.isletmeler.market;
  const nufus = d.kasaba.nufus;
  const kasaKap: number = d.ayar.market_kasa[i.seviye];
  const satis = d.kasaba.gunluk ?? {};
  const SEPET: Partial<Record<Mal, number>> = Object.fromEntries((d.ayar.mallar ?? []).filter((m: any) => m.sepet > 0).map((m: any) => [m.mal, Number(m.sepet)]));
  return (
    <div class="sayfa">
      <OyunEkrani c={c} vardiya="market" kur={marketKur} ayar={{ boy: 9.6, merkez: [0, 0.4], aci: 0, egim: 0.98, gok: 0x9fc98a }} />
      <p class="soluk kucuk-yazi oyun-ipucu">Müşteriler raflardan alır, kasaya gelir. 🧺 Sepette 3 farklı reyondan mal varsa ×1,15 (rafları çeşitli tut). 🌟 Günün ürününün rafı doluysa müşteriler sepete ekler. Kasaya her dokunuş bir ürün okutur (bip!), sonra doğru para üstünü seç: hızlı ve doğru kasa ✨ kombo yapar. Boşalan rafa dokun → diz. Fırına dokun → ekmek pişir / topla. Kasiyer ve reyon görevlisi tutarsan kendileri yapar.</p>
      <Kutu baslik="🛒 Market" sag={<b>{tl(i.para)}</b>}>
        <p class="soluk kucuk-yazi">Sen yokken de halk alışverişe gelir: kasaların günde {sayi(kasaKap)} kişiye yetiyor, nüfus {nufus}.</p>
        <Cubuk deger={Math.min(1, kasaKap / Math.max(nufus, 1))} />
      </Kutu>
      <KademePaneli c={c} rol="market" baslik="🏪 Reyonlar ve kasa" aciklama="Her seviye o reyondaki malları %1 pahalı satar (kasa bankosu okutmayı %2 hızlandırır). ⭐ 10, 50, 100: kasada her dokunuşta 1 ürün daha (ekmek reyonunda fırına 1 tezgah daha). ⭐ 25, 75: fiyat ×1,25. Sahnede reyon etiketine dokunarak da yükseltebilirsin." />
      <EsyaPaneli c={c} rol="market" />
      <GunlukGorevler c={c} rol="market" />
      <Kampanya c={c} />
      <GelisimPaneli c={c} rol="market" baslik="⬆️ Marketi geliştir" />

      <Kutu baslik="🏷️ Raflar ve fiyatlar">
        {MALLAR.filter((m) => SEPET[m]).map((m) => {
          const carpan = i.veri.fiyat?.[m] ?? 1;
          const gunluk = nufus * (SEPET[m] ?? 0);
          const stok = i.stok[m] ?? 0;
          return (
            <div key={m} class="raf">
              <div class="satir">
                <span>{mal(m)} <b>{sayi(stok)}</b> <small class="soluk">/ günde ~{sayi(gunluk)} · bugün {sayi(satis["satis_" + m])} satıldı</small></span>
              </div>
              <Cubuk deger={stok / Math.max(gunluk, 1)} />
              <div class="satir">
                <small>Fiyat: <b>{tl(TABAN[m] * d.ayar.kar_markup * carpan)}</b> {carpan > 1 ? "😠 pahalı" : carpan < 1 ? "😊 kelepir" : ""}</small>
                <span class="dugmeler">
                  <button class="kucuk ikincil" disabled={carpan <= 0.8} onClick={() => e("fiyat", { mal: m, carpan: Math.round((carpan - 0.05) * 100) / 100 })}>−</button>
                  <button class="kucuk ikincil" disabled={carpan >= 1.2} onClick={() => e("fiyat", { mal: m, carpan: Math.round((carpan + 0.05) * 100) / 100 })}>+</button>
                </span>
              </div>
            </div>
          );
        })}
        <p class="soluk kucuk-yazi">Pahalı fiyat daha çok kâr getirir ama daha az satar ve kasabanın mutluluğunu düşürür.</p>
      </Kutu>

      <Atolyeler c={c} rol="market" baslik="🥖 Fırın" />
      <GelenSiparisler c={c} rol="market" />
      <Kutu baslik="📦 Mal sipariş et"><SiparisFormu c={c} alici="market" /></Kutu>
      <Kurallar c={c} rol="market" />
      <Yukselt c={c} rol="market" aciklama="Her seviye kasanın günlük müşteri kapasitesini artırır." />
    </div>
  );
}
