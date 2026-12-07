import { useState } from "preact/hooks";
import type { Ctx } from "../app";
import type { Mal } from "../api";
import { Adet, Kutu, MAL_EMOJI, Stok, hazirMi, kalanYazi, mal, sayi, tl, useSaniye } from "../ui";
import { GelenSiparisler, Kurallar, SiparisFormu, Yukselt } from "./siparisler";
import { RestoranServis, YEMEK_EMOJI } from "../oyunlar/RestoranServis";

export function Restoran({ c }: { c: Ctx }) {
  useSaniye();
  const { d, e } = c;
  const i = d.isletmeler.restoran;
  const menu: string[] = i.veri.menu ?? [];
  const yemekler: Record<string, any> = d.ayar.yemekler;
  const atolye = d.isler.filter((x) => x.rol === "restoran");
  const tezgah = 1 + i.seviye;
  const [oynuyor, setOynuyor] = useState(false);
  const masa: number = d.ayar.restoran_masa[i.seviye];
  const canli = d.kasaba.gunluk?.canli_porsiyon ?? 0;
  if (oynuyor) return <div class="sayfa"><RestoranServis c={c} bitir={() => { setOynuyor(false); window.scrollTo(0, 0); }} /></div>;
  const menuDegis = (y: string) => e("menu", { menu: menu.includes(y) ? menu.filter((x) => x !== y) : [...menu, y] }, "Menü güncellendi");

  return (
    <div class="sayfa">
      <Kutu baslik="🍽️ Restoran" sag={<b>{tl(i.para)}</b>}>
        <Stok stok={i.stok} bos="Mutfak boş! Çiftlik'ten malzeme iste." />
        <p class="soluk kucuk-yazi">Sen mutfakta değilken garsonların servis yapar. Bugün {sayi(d.kasaba.gunluk?.porsiyon)} porsiyon satıldı.</p>
        <button class="ana servis-ac" disabled={canli >= masa} onClick={() => { setOynuyor(true); window.scrollTo(0, 0); }}>
          {canli >= masa ? "Bugünkü masalar doldu, yarın gel" : "👨‍🍳 Mutfağa gir, servisi aç"}
        </button>
        <small class="soluk">Kendi servisinde hızlı olursan bahşiş alırsın (%50'ye kadar). Bugün {sayi(canli)}/{masa} masaya kendin baktın.</small>
      </Kutu>

      <Kutu baslik={`📜 Menü (${menu.length}/${1 + i.seviye})`}>
        {Object.entries(yemekler).map(([k, y]) => {
          const yapilabilir = Math.floor(Math.min(...Object.entries(y.malzeme).map(([m, n]: [string, any]) => (i.stok[m as Mal] ?? 0) / n)));
          if (i.seviye < (y.sv ?? 1)) return <div key={k} class="secim kilitli"><span>🔒 <b>{y.ad}</b> · {y.sv}. seviyede tarifi açılır</span></div>;
          return (
            <label key={k} class={"secim" + (menu.includes(k) ? " secili" : "")}>
              <input type="checkbox" checked={menu.includes(k)} onChange={() => menuDegis(k)} />
              <span>
                <b>{YEMEK_EMOJI[k]} {y.ad}</b> · {tl(y.fiyat)}<br />
                <small class="soluk">{Object.entries(y.malzeme).map(([m, n]: [string, any]) => `${n} ${MAL_EMOJI[m as Mal]}`).join(" + ")} · {yapilabilir} porsiyonluk malzeme var</small>
              </span>
            </label>
          );
        })}
      </Kutu>

      <GelenSiparisler c={c} rol="restoran" />
      <Kutu baslik="📦 Malzeme sipariş et"><SiparisFormu c={c} alici="restoran" mal="domates" /></Kutu>
      <Kurallar c={c} rol="restoran" />
      <Yukselt c={c} rol="restoran" aciklama="Her seviye daha çok masa, menüde 1 yemek daha ve yeni tarifler açar." />
    </div>
  );
}
