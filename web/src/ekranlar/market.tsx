import { useState } from "preact/hooks";
import type { Ctx } from "../app";
import { MarketKasa } from "../oyunlar/MarketKasa";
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
  const [oynuyor, setOynuyor] = useState(false);
  const vardiya: number = d.ayar.market_canli?.[i.seviye] ?? 30;
  const canli = satis.canli_musteri ?? 0;
  if (oynuyor) return <div class="sayfa"><MarketKasa c={c} bitir={() => { setOynuyor(false); window.scrollTo(0, 0); }} /></div>;
  return (
    <div class="sayfa">
      <Kutu baslik="🛒 Market" sag={<b>{tl(i.para)}</b>}>
        <p class="soluk kucuk-yazi">Halk her gün ekmek, süt, yumurta, domates, patates, yoğurt, simit ve biraz peynir, bal, tereyağı alır. Kasan günde {sayi(kasaKap)} müşteriye yetiyor, nüfus {nufus}.</p>
        <Cubuk deger={Math.min(1, kasaKap / Math.max(nufus, 1))} />
        <button class="ana servis-ac" disabled={canli >= vardiya} onClick={() => { setOynuyor(true); window.scrollTo(0, 0); }}>
          {canli >= vardiya ? "Bugünkü kasa vardiyan bitti" : "🧾 Kasaya geç, müşterilere bak"}
        </button>
        <small class="soluk">Sen kasada değilken kasiyerin satar. Kendin baktığın müşteriler ek satış demek. Bugün {sayi(canli)}/{vardiya}.</small>
      </Kutu>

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
