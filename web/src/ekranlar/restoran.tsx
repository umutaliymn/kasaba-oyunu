import type { Ctx } from "../app";
import type { Mal } from "../api";
import { Adet, Kutu, MAL_EMOJI, Stok, hazirMi, kalanYazi, mal, sayi, tl, useSaniye } from "../ui";
import { GelenSiparisler, Kurallar, SiparisFormu, Yukselt } from "./siparisler";
import { YEMEK_EMOJI, restoranKur } from "../sahne3d/restoran";
import { OyunEkrani } from "../sahne3d/OyunEkrani";
import { GelisimPaneli } from "./gelisim";
import { GunlukGorevler } from "./gorevler";

export function Restoran({ c }: { c: Ctx }) {
  useSaniye();
  const { d, e } = c;
  const i = d.isletmeler.restoran;
  const menu: string[] = i.veri.menu ?? [];
  const yemekler: Record<string, any> = d.ayar.yemekler;
  const menuDegis = (y: string) => e("menu", { menu: menu.includes(y) ? menu.filter((x) => x !== y) : [...menu, y] }, "Menü güncellendi");

  return (
    <div class="sayfa">
      <OyunEkrani c={c} vardiya="restoran" kur={restoranKur} ayar={{ boy: 10.6, merkez: [0, 1.5], aci: 0, egim: 0.98, gok: 0x9fc98a }} />
      <p class="soluk kucuk-yazi oyun-ipucu">Oturan müşteriye dokun → sipariş. Pişen istasyona dokun → tabağı götür. İstasyon etiketine dokun → yükselt. Aşçı ve garson tutunca kendileri yapar.</p>
      <Kutu baslik="🍽️ Restoran" sag={<b>{tl(i.para)}</b>}>
        <Stok stok={i.stok} bos="Mutfak boş! Depo ya da Çiftlik'ten malzeme iste." />
        <p class="soluk kucuk-yazi">Sen yokken de kasaba halkı gelir, garsonlar servis yapar. Bugün {sayi(d.kasaba.gunluk?.porsiyon)} porsiyon satıldı.</p>
      </Kutu>
      <GunlukGorevler c={c} rol="restoran" />
      <GelisimPaneli c={c} rol="restoran" baslik="⬆️ Restoranı geliştir" />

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
