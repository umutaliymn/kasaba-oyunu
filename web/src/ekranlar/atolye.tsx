import { useState } from "preact/hooks";
import type { Ctx } from "../app";
import type { Mal, Rol } from "../api";
import { Adet, Kutu, MAL_EMOJI, hazirMi, kalanYazi, mal } from "../ui";

/** Bir rolün atölyeleri (Çiftlik: değirmen + mandıra, Market: fırın). Tezgah sayısı = 1 + seviye. */
export function Atolyeler({ c, rol, baslik }: { c: Ctx; rol: Rol; baslik: string }) {
  const { d, e } = c;
  const i = d.isletmeler[rol];
  const isler = d.isler.filter((x) => x.rol === rol && x.tur === "atolye");
  const tezgah = 1 + i.seviye;
  const tarifler = Object.entries(d.ayar.atolye as Record<string, any>).filter(([, cfg]) => cfg.rol === rol);
  return (
    <Kutu baslik={`${baslik} (${isler.length}/${tezgah} tezgah)`}>
      {isler.map((j) => (
        <div key={j.id} class="satir">
          <span>{MAL_EMOJI[j.mal as Mal]} {j.miktar} {mal(j.mal as Mal).split(" ").slice(1).join(" ")}</span>
          {hazirMi(j.bitis) ? <button class="kucuk" onClick={() => e("atolye_topla", { id: j.id }, "Toplandı")}>Topla</button> : <small>{kalanYazi(j.bitis)}</small>}
        </div>
      ))}
      {isler.length < tezgah && tarifler.map(([urun, cfg]) => <AtolyeBaslat key={urun} c={c} rol={rol} urun={urun as Mal} cfg={cfg} />)}
    </Kutu>
  );
}

function AtolyeBaslat({ c, rol, urun, cfg }: { c: Ctx; rol: Rol; urun: Mal; cfg: any }) {
  const i = c.d.isletmeler[rol];
  const kilitli = i.seviye < (cfg.sv ?? 1);
  const elde = Math.min(...Object.entries(cfg.girdi as Record<string, number>).map(([m, n]) => (i.stok[m as Mal] ?? 0) / n));
  const max = Math.floor(Math.min(cfg.parti * i.seviye, elde));
  const [n, setN] = useState(Math.max(1, max));
  const girdi = Object.entries(cfg.girdi as Record<string, number>).map(([m, k]) => `${k} ${MAL_EMOJI[m as Mal]}`).join(" + ");
  return (
    <div class="satir">
      <span>{mal(urun)} <small class="soluk">({cfg.yer}: {girdi} → 1, {cfg.dk} dk){kilitli ? ` · ${cfg.sv}. seviyede açılır` : ""}</small></span>
      {!kilitli && (
        <span class="dugmeler">
          <Adet deger={Math.min(n, Math.max(max, 1))} set={setN} max={Math.max(max, 1)} adim={5} />
          <button class="kucuk" disabled={max < 1} onClick={() => c.e("atolye", { urun, miktar: Math.min(n, max) }, "Üretim başladı")}>Başlat</button>
        </span>
      )}
    </div>
  );
}
