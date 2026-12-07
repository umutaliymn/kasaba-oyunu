import type { Ctx } from "../app";
import type { Mal } from "../api";
import { Kutu, MAL_EMOJI, Stok, TABAN, hazirMi, kalanYazi, mal, sayi, simdi, tl, useSaniye } from "../ui";
import { GelenSiparisler, Yukselt } from "./siparisler";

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
  const gunluk = d.kasaba.gunluk ?? {};

  return (
    <div class="sayfa">
      <Kutu baslik="🚜 Çiftlik" sag={<b>{tl(i.para)}</b>}>
        <Stok stok={i.stok} bos="Ambar boş. Tarla ek, hayvanları topla." />
      </Kutu>

      <GelenSiparisler c={c} rol="ciftlik" />

      <Kutu baslik={`🌱 Tarlalar (${tarlaSayi})`}>
        <div class="tarlalar">
          {tarlalar.map((t, n) => (
            <div key={n} class={"tarla" + (t ? (hazirMi(t.bitis) ? " hazir" : " buyuyor") : "")}>
              {!t ? (
                <>
                  <small class="soluk">Boş tarla</small>
                  {Object.entries(d.ayar.tarla).map(([urun, cfg]: [string, any]) => (
                    <button key={urun} class="kucuk" onClick={() => e("ek", { yuva: n, urun }, "Ekildi")}>
                      {MAL_EMOJI[urun as Mal]} Ek ({tl(cfg.tohum)})
                    </button>
                  ))}
                </>
              ) : hazirMi(t.bitis) ? (
                <button class="ana" onClick={() => e("hasat", { id: t.id }, `${Math.floor(t.miktar)} ${MAL_EMOJI[t.mal as Mal]} toplandı`)}>
                  {MAL_EMOJI[t.mal as Mal]} Hasat et ({Math.floor(t.miktar)})
                </button>
              ) : (
                <>
                  <div class="buyuk-emoji">{MAL_EMOJI[t.mal as Mal]}</div>
                  <small>{kalanYazi(t.bitis)}</small>
                </>
              )}
            </div>
          ))}
        </div>
        <p class="soluk kucuk-yazi">
          {Object.entries(d.ayar.tarla).map(([u, cfg]: [string, any]) => `${mal(u as Mal)}: ${cfg.dk / 60} saatte ${cfg.verim} adet`).join(" · ")}
        </p>
      </Kutu>

      <Kutu baslik="🐄 Hayvanlar">
        {Object.entries(d.ayar.hayvan).map(([tur, cfg]: [string, any]) => (
          <div key={tur} class="satir">
            <span>{tur === "tavuk" ? "🐔" : "🐄"} {hayvan[tur] ?? 0} {tur} <small class="soluk">· saatte {(hayvan[tur] ?? 0) * cfg.saatlik} {MAL_EMOJI[cfg.urun as Mal]}</small></span>
            <button class="kucuk ikincil" disabled={(hayvan[tur] ?? 0) >= cfg.max_sv * i.seviye} onClick={() => e("hayvan_al", { tur }, `Yeni ${tur}!`)}>
              + Al ({tl(cfg.fiyat)})
            </button>
          </div>
        ))}
        <button class="ana" disabled={birikmis("tavuk") + birikmis("inek") < 1} onClick={() => e("hayvan_topla", {}, "Toplandı")}>
          Topla: {birikmis("tavuk")} 🥚 {birikmis("inek")} 🥛
        </button>
        <small class="soluk">Ürün en fazla {d.ayar.birikim_saat} saat birikir, sonra hayvanlar bekler. Yem maliyeti toplarken düşülür.</small>
      </Kutu>

      <Kutu baslik="🧺 Pazar tezgahı">
        <p class="soluk kucuk-yazi">Halka doğrudan, iyi fiyata sat. Her maldan günde {tezgahLimit} adet.</p>
        {(["sut", "yumurta", "sebze"] as Mal[]).map((m) => {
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
