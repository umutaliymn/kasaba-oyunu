import type { Ctx } from "../app";
import type { Mal } from "../api";
import { Kutu, MAL_EMOJI, Stok, TABAN, hazirMi, kalanYazi, mal, sayi, simdi, tl, useSaniye } from "../ui";
import { GelenSiparisler, Yukselt } from "./siparisler";
import { Atolyeler } from "./atolye";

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
      <Kutu baslik="🚜 Çiftlik" sag={<b>{tl(i.para)}</b>}>
        <Stok stok={i.stok} bos="Ambar boş. Tarla ek, hayvanları topla." />
      </Kutu>

      <GelenSiparisler c={c} rol="ciftlik" />

      <Kutu baslik={`🌱 Tarlalar (${tarlaSayi})`}>
        <div class="tarla-izgara">
          {tarlalar.map((t, n) => {
            if (!t) return (
              <div key={n} class="parsel bos">
                <small>Sürülmüş toprak</small>
                <div class="tohumlar">
                  {Object.entries(d.ayar.tarla).filter(([, cfg]: [string, any]) => i.seviye >= (cfg.sv ?? 1)).map(([urun, cfg]: [string, any]) => (
                    <button key={urun} class="kucuk" disabled={i.para < cfg.tohum} onClick={() => e("ek", { yuva: n, urun }, "Ekildi 🌱")}>
                      {MAL_EMOJI[urun as Mal]} {tl(cfg.tohum)}
                    </button>
                  ))}
                </div>
              </div>
            );
            const toplam = (d.ayar.tarla[t.mal]?.dk ?? 120) * 60000 / d.kasaba.hiz;
            const kalan = new Date(t.bitis).getTime() - simdi();
            const ilerleme = Math.max(0, Math.min(1, 1 - kalan / toplam));
            const sulama = t.sulama ?? 0;
            const susadi = kalan > 0 && sulama < 2 && ilerleme >= 0.25 + sulama * 0.5;
            const olgun = hazirMi(t.bitis);
            const evre = olgun ? (t.mal === "bugday" ? "🌾" : MAL_EMOJI[t.mal as Mal]) : ilerleme < 0.33 ? "🌱" : "🌿";
            return (
              <button key={n} class={"parsel" + (olgun ? " olgun" : susadi ? " susuz" : "")}
                onClick={() => olgun ? e("hasat", { id: t.id }, `${Math.floor(t.miktar)} ${MAL_EMOJI[t.mal as Mal]} toplandı`)
                  : susadi ? e("sula", { id: t.id }, "Sulandı 💧 daha hızlı büyüyecek") : undefined}>
                <div class="filizler">{Array.from({ length: 6 }, (_, k) => <span key={k} style={{ transform: `scale(${olgun ? 1 : 0.5 + ilerleme * 0.5})` }}>{evre}</span>)}</div>
                {susadi && <span class="balon-mini">💧</span>}
                {olgun && <span class="balon-mini">✋</span>}
                {!olgun && <i class="parsel-ilerleme" style={{ width: `${ilerleme * 100}%` }} />}
                <small>{olgun ? `Hasat et (${Math.floor(t.miktar)})` : susadi ? "Susadı, sula!" : kalanYazi(t.bitis)}</small>
              </button>
            );
          })}
        </div>
        <p class="soluk kucuk-yazi">
          Toprak kuruyunca 💧 çıkar: sularsan kalan süre %25 kısalır, ürün %5 artar (ekim başına 2 kez).{" "}
          {Object.entries(d.ayar.tarla).map(([u, cfg]: [string, any]) => `${mal(u as Mal)}: ${cfg.dk / 60} saatte ${cfg.verim} adet`).join(" · ")}
        </p>
      </Kutu>

      <Kutu baslik="🐄 Ahır ve kümes">
        <button class="agil" disabled={toplanacak < 1} onClick={() => e("hayvan_topla", {}, `Toplandı: ${toplamaYazi}`)}>
          {Object.entries(d.ayar.hayvan).flatMap(([tur]) => Array.from({ length: Math.min(hayvan[tur] ?? 0, 12) }, (_, k) => (
            <span key={tur + k} class="hayvan" style={{ animationDelay: `${(k * 0.7) % 3}s`, left: `${8 + ((k * 37 + (tur === "inek" ? 13 : 0)) % 80)}%`, top: `${tur === "inek" ? 18 + (k % 2) * 30 : tur === "ari" ? 8 : 55 + (k % 3) * 12}%` }}>
              {HAYVAN_EMOJI[tur]}
              {birikmis(tur) > 0 && <i class="urun-balon">{MAL_EMOJI[d.ayar.hayvan[tur].urun as Mal]}</i>}
            </span>
          )))}
          {Object.values(hayvan).reduce((a: number, b: any) => a + Number(b), 0) === 0 && <small class="soluk">Ağıl boş, hayvan al.</small>}
        </button>
        <small class="soluk">{toplanacak > 0 ? `Ağıla dokun, ${toplamaYazi} topla.` : "Hayvanlar ürün veriyor…"} Ürün en fazla {d.ayar.birikim_saat} saat birikir. Yem maliyeti toplarken düşülür.</small>
        {Object.entries(d.ayar.hayvan).map(([tur, cfg]: [string, any]) => (
          <div key={tur} class="satir">
            <span>{HAYVAN_EMOJI[tur]} {hayvan[tur] ?? 0} {cfg.ad ?? tur} <small class="soluk">· saatte {(hayvan[tur] ?? 0) * cfg.saatlik} {MAL_EMOJI[cfg.urun as Mal]}</small></span>
            <button class="kucuk ikincil" disabled={(hayvan[tur] ?? 0) >= cfg.max_sv * i.seviye || i.seviye < (cfg.sv ?? 1)} onClick={() => e("hayvan_al", { tur }, `Yeni ${cfg.ad ?? tur}!`)}>
              {i.seviye < (cfg.sv ?? 1) ? `${cfg.sv}. seviyede` : `+ Al (${tl(cfg.fiyat)})`}
            </button>
          </div>
        ))}
      </Kutu>

      <Atolyeler c={c} rol="ciftlik" baslik="🏭 Mandıra ve değirmen" />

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
