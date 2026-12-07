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

      <Kutu baslik={`🧀 Atölye (${atolye.length}/${tezgah} tezgah)`}>
        {atolye.map((j) => (
          <div key={j.id} class="satir">
            <span>{MAL_EMOJI[j.mal as Mal]} {j.miktar} {mal(j.mal as Mal).split(" ")[1]}</span>
            {hazirMi(j.bitis) ? <button class="kucuk" onClick={() => e("atolye_topla", { id: j.id }, "Toplandı")}>Topla</button> : <small>{kalanYazi(j.bitis)}</small>}
          </div>
        ))}
        {atolye.length < tezgah && Object.entries(d.ayar.atolye).map(([urun, cfg]: [string, any]) => (
          <AtolyeBaslat key={urun} c={c} urun={urun as Mal} cfg={cfg} seviye={i.seviye} elde={i.stok[cfg.girdi as Mal] ?? 0} />
        ))}
        <p class="soluk kucuk-yazi">Peynir ve ekmeği menüde kullan ya da Market'e sat.</p>
      </Kutu>

      <GelenSiparisler c={c} rol="restoran" />
      <Kutu baslik="📦 Malzeme sipariş et"><SiparisFormu c={c} alici="restoran" mal="sebze" /></Kutu>
      <Kurallar c={c} rol="restoran" />
      <Yukselt c={c} rol="restoran" aciklama="Her seviye daha çok masa, menüde 1 yemek ve atölyede 1 tezgah daha açar." />
    </div>
  );
}

function AtolyeBaslat({ c, urun, cfg, seviye, elde }: { c: Ctx; urun: Mal; cfg: any; seviye: number; elde: number }) {
  const max = Math.min(cfg.parti * seviye, Math.floor(elde / cfg.oran));
  const [n, setN] = useState(Math.max(1, max));
  return (
    <div class="satir">
      <span>{mal(urun)} <small class="soluk">({cfg.oran} {MAL_EMOJI[cfg.girdi as Mal]} → 1, {cfg.dk} dk)</small></span>
      <span class="dugmeler">
        <Adet deger={Math.min(n, Math.max(max, 1))} set={setN} max={Math.max(max, 1)} adim={5} />
        <button class="kucuk" disabled={max < 1} onClick={() => c.e("atolye", { urun, miktar: Math.min(n, max) }, "Atölye çalışıyor")}>Başlat</button>
      </span>
    </div>
  );
}
