import type { Ctx } from "../app";
import type { Mal } from "../api";
import { Kutu, MAL_EMOJI, Stok, mal, sayi, tl, useSaniye } from "../ui";
import { GelenSiparisler, Kurallar, SiparisFormu, Yukselt } from "./siparisler";
import { YEMEK_EMOJI, restoranKur } from "../sahne3d/restoran";
import { OyunEkrani } from "../sahne3d/OyunEkrani";
import { GelisimPaneli, gelisimBilgi } from "./gelisim";
import { EsyaPaneli, KademePaneli } from "./kademe";
import { GunlukGorevler } from "./gorevler";

const IST_AD: Record<string, string> = { ocak: "🔥 Ocak", firin: "🧱 Taş fırın", izgara: "🍢 Izgara", tezgah: "🔪 Tezgah", icecek: "🧊 İçecek" };

export function Restoran({ c }: { c: Ctx }) {
  useSaniye();
  const { d, e } = c;
  const i = d.isletmeler.restoran;
  const menu: string[] = i.veri.menu ?? [];
  const yemekler: Record<string, any> = d.ayar.yemekler;
  const menuMax = 2 + 2 * i.seviye;
  const menuDegis = (y: string) => e("menu", { menu: menu.includes(y) ? menu.filter((x) => x !== y) : [...menu, y] }, "Menü güncellendi");
  const itibar = Number(i.veri.itibar ?? 3);
  const uzmanliklar: Record<string, any> = d.ayar.uzmanlik?.restoran ?? {};
  const uzmanlik: string | undefined = i.veri.uzmanlik;
  const mevsim = d.kasaba.mevsim ?? "";
  const yapilabilir = (y: any) => Math.floor(Math.min(...Object.entries(y.malzeme).map(([m, n]: [string, any]) => (i.stok[m as Mal] ?? 0) / n)));
  // menüdeki yemekler için eksik malzemeler
  const eksik = [...new Set(menu.filter((k) => yemekler[k] && yapilabilir(yemekler[k]) < 3).flatMap((k) =>
    Object.entries(yemekler[k].malzeme).filter(([m, n]: [string, any]) => (i.stok[m as Mal] ?? 0) < n * 3).map(([m]) => m)))];
  const yardimIste = () => e("mesaj", { metin: `🍽️ Restoran: ${eksik.slice(0, 4).map((m) => `${MAL_EMOJI[m as Mal]} ${mal(m as Mal)}`).join(", ")} lazım! Gönderebilecek var mı? 🙏` }, "Kasaba sohbetine yazıldı");
  const yildizlar = "★★★★★".slice(0, Math.round(itibar)) + "☆☆☆☆☆".slice(0, 5 - Math.round(itibar));

  return (
    <div class="sayfa">
      <OyunEkrani c={c} vardiya="restoran" kur={restoranKur} ayar={{ boy: 10.6, merkez: [0, 1.5], aci: 0, egim: 0.98, gok: 0x9fc98a }} />
      <p class="soluk kucuk-yazi oyun-ipucu">Oturan müşteriye dokun → sipariş. İstasyona dokun → ocağı yak. Çubuk yeşilken dokun → ✨ tam kıvam. Tekrar dokun → tabağı götür. Kirli masaya dokun → sil. Sabrı azalan müşteriye dokun → 🍵 ikram.</p>
      <Kutu baslik="🍽️ Restoran" sag={<b>{tl(i.para)}</b>}>
        <p><b class="itibar">{yildizlar}</b> İtibar {itibar.toFixed(1)} · <small class="soluk">Mükemmel tabaklar ve eleştirmen yükseltir, kızgın müşteri düşürür. Yüksek itibar sen yokken daha çok müşteri getirir.</small></p>
        <Stok stok={i.stok} bos="Mutfak boş! Depo ya da Çiftlik'ten malzeme iste." />
        {eksik.length > 0 && <button class="kucuk ikincil" onClick={yardimIste}>📣 Kasabadan yardım iste ({eksik.slice(0, 4).map((m) => MAL_EMOJI[m as Mal]).join(" ")})</button>}
        <p class="soluk kucuk-yazi">Sen yokken de kasaba halkı gelir, garsonlar servis yapar. Bugün {sayi(d.kasaba.gunluk?.porsiyon)} porsiyon satıldı.</p>
      </Kutu>
      {i.seviye >= (d.ayar.uzmanlik_sv ?? 3) && !uzmanlik && (
        <Kutu baslik="🎯 Uzmanlığını seç (sezon boyu)">
          {Object.entries(uzmanliklar).map(([k, u]: [string, any]) => (
            <div key={k} class="secim">
              <span><b>{u.emoji} {u.ad}</b><br /><small class="soluk">{u.aciklama}</small></span>
              <button class="kucuk" onClick={() => e("uzmanlik", { rol: "restoran", secim: k }, `${u.ad} oldun!`)}>Seç</button>
            </div>
          ))}
        </Kutu>
      )}
      {uzmanlik && <p class="kucuk-yazi">🎯 Uzmanlık: <b>{uzmanliklar[uzmanlik]?.emoji} {uzmanliklar[uzmanlik]?.ad}</b> · <span class="soluk">{uzmanliklar[uzmanlik]?.aciklama}</span></p>}
      <GunlukGorevler c={c} rol="restoran" />
      <KademePaneli c={c} rol="restoran" baslik="🔥 Mutfak istasyonları" />
      <EsyaPaneli c={c} rol="restoran" />
      <GelisimPaneli c={c} rol="restoran" baslik="⬆️ Restoranı geliştir" />

      <Kutu baslik={`📜 Menü ve tarifler (${menu.length}/${menuMax})`}>
        <p class="soluk kucuk-yazi">Tarifini geliştirdiğin yemek daha pahalıya satılır. Mevsime uyan yemekleri müşteriler daha çok ister.</p>
        {Object.entries(yemekler).map(([k, y]) => {
          if (i.seviye < (y.sv ?? 1)) return <div key={k} class="secim kilitli"><span>🔒 {YEMEK_EMOJI[k]} <b>{y.ad}</b> · {y.sv}. seviyede tarifi açılır</span></div>;
          const b = gelisimBilgi(c, "restoran", "ist_" + k);
          const mv = y.mevsim?.[mevsim] ?? 1;
          return (
            <div key={k} class={"secim" + (menu.includes(k) ? " secili" : "")}>
              <label style={{ display: "flex", gap: "8px", flex: 1, alignItems: "center" }}>
                <input type="checkbox" checked={menu.includes(k)} onChange={() => menuDegis(k)} />
                <span>
                  <b>{YEMEK_EMOJI[k]} {y.ad}</b> · {tl(y.fiyat * (1 + 0.1 * (b?.n ?? 0) + (uzmanlik && uzmanlik === y.grup ? 0.2 : 0)))}
                  {mv > 1.1 && <small> 📈 mevsimi</small>}{mv < 0.9 && <small class="soluk"> 📉 mevsim dışı</small>}<br />
                  <small class="soluk">{IST_AD[y.ist] ?? ""} · {Object.entries(y.malzeme).map(([m, n]: [string, any]) => `${n} ${MAL_EMOJI[m as Mal]}`).join(" + ")} · {yapilabilir(y)} porsiyon</small>
                </span>
              </label>
              {b && !b.dolu && <button class="kucuk ikincil" disabled={!b.yeter} onClick={() => e("gelistir", { rol: "restoran", anahtar: "ist_" + k }, `${y.ad} tarifi gelişti`)}>⬆ Tarif {b.n + 1} · {tl(b.maliyet)}</button>}
            </div>
          );
        })}
      </Kutu>

      <GelenSiparisler c={c} rol="restoran" />
      <Kutu baslik="📦 Malzeme sipariş et"><SiparisFormu c={c} alici="restoran" mal="domates" /></Kutu>
      <Kurallar c={c} rol="restoran" />
      <Yukselt c={c} rol="restoran" aciklama="Her seviye daha çok masa, menüde 2 yemek daha ve yeni tarifler açar." />
    </div>
  );
}
