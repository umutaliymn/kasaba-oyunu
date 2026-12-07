import { useState } from "preact/hooks";
import type { Ctx } from "../app";
import { Kutu, MAL_EMOJI, ROL_EMOJI, ROL_KISA, Stok, TABAN, kalanYazi, mal, oncekiZaman, simdi, tl, useSaniye } from "../ui";
import { GelenSiparisler, Kurallar, Yukselt } from "./siparisler";

export function Depo({ c }: { c: Ctx }) {
  useSaniye();
  const { d, e } = c;
  const i = d.isletmeler.depo;
  const [secili, setSecili] = useState<number[]>([]);
  const hazir = d.siparisler.filter((s) => s.durum === "hazir");
  const yolda = d.siparisler.filter((s) => s.durum === "yolda" && s.nakliye === "depo");
  const kap: number = d.ayar.kamyon_kapasite;
  const kamyonlar: string[] = (i.veri.kamyonlar ?? []).filter((t: string) => new Date(t).getTime() > simdi());
  const bos = d.ayar.kamyon_sayi - kamyonlar.length;
  const yuk = hazir.filter((s) => secili.includes(s.id)).reduce((t, s) => t + s.miktar, 0);
  const kazanc = hazir.filter((s) => secili.includes(s.id)).reduce((t, s) => t + s.miktar * TABAN[s.mal] * (s.kaynak === "kasaba" ? d.ayar.depo_ucret : 0.08), 0);
  const tamDolu = yuk >= 0.8 * kap && yuk <= kap;
  const prim = yuk * 1.2 * (d.ayar.tam_sefer_bonus ?? 0.3);
  const seciliSip = hazir.filter((s) => secili.includes(s.id));
  const duraklar = [...new Set([...seciliSip.map((s) => (s.kaynak === "kasaba" ? ROL_KISA[s.satici!] : "Gümrük kapısı")), ...seciliSip.map((s) => ROL_KISA[s.alici])])];
  const sec = (id: number) => setSecili(secili.includes(id) ? secili.filter((x) => x !== id) : [...secili, id]);

  return (
    <div class="sayfa">
      <Kutu baslik="🚚 Depo ve Nakliye" sag={<b>{tl(i.para)}</b>}>
        <div class="kamyonlar">
          {Array.from({ length: d.ayar.kamyon_sayi }, (_, n) => (
            <span key={n} class="rozet">{n < bos ? "🚚 Hazır" : `🛣️ ${kalanYazi(kamyonlar[n - bos])}`}</span>
          ))}
        </div>
        <small class="soluk">Kamyon kapasitesi {kap} adet · Bir sefer {d.ayar.kamyon_dk} dk (+5 dk her ek durak)</small>
      </Kutu>

      <Kutu baslik={`📦 Yükleme alanı (${hazir.length} sandık)`}>
        {hazir.length === 0 && <p class="soluk">Şu an taşınacak sipariş yok. Hazırlanan siparişler burada sandık olarak birikir.</p>}
        <div class="sandiklar">
          {hazir.map((s) => {
            const bekleme = (simdi() - new Date(s.hazir_zaman ?? s.olusturma).getTime()) / 60000;
            const yuklu = secili.includes(s.id);
            const sigmaz = !yuklu && yuk + s.miktar > kap;
            return (
              <button key={s.id} class={"sandik" + (yuklu ? " yuklu" : "") + (bekleme > 30 ? " acil" : "") + (sigmaz ? " sigmaz" : "")} onClick={() => sec(s.id)}>
                <span class="sandik-mal">{MAL_EMOJI[s.mal]} ×{s.miktar}</span>
                <small>{s.kaynak === "kasaba" ? ROL_EMOJI[s.satici!] : "🛃"} → {ROL_EMOJI[s.alici]} {ROL_KISA[s.alici]}</small>
                <small class="soluk">{bekleme > 30 ? "⏰ acele!" : oncekiZaman(s.hazir_zaman ?? s.olusturma)}</small>
              </button>
            );
          })}
        </div>
        {hazir.length > 0 && (
          <>
            <div class="kasa-kamyon">
              <span class="kamyon-burun">🚚</span>
              <div class="kamyon-kasa">
                {Array.from({ length: 10 }, (_, n) => <i key={n} class={(n + 1) * kap / 10 <= yuk + 0.001 ? "dolu" : (n * kap / 10 < yuk ? "yarim" : "")} />)}
              </div>
            </div>
            <p class={yuk > kap ? "hata-yazi" : "soluk"}>
              Yük {yuk}/{kap} · Taşıma ücreti {tl(kazanc)}{tamDolu ? ` · 🏅 Dolu sefer primi +${tl(prim)}` : yuk ? ` · %80 doldurursan prim alırsın` : ""}
            </p>
            {duraklar.length > 0 && <p class="kucuk-yazi">🗺️ Rota: {["Depo", ...duraklar, "Depo"].filter((x, n, a) => n === 0 || x !== a[n - 1]).join(" → ")}</p>}
            <button class="ana" disabled={!secili.length || yuk > kap || bos < 1} onClick={async () => { if (await e("gonder", { siparisler: secili }, tamDolu ? "Dolu kamyon yola çıktı, prim kazandın! 🏅" : "Kamyon yola çıktı!")) setSecili([]); }}>
              {bos < 1 ? "Tüm kamyonlar yolda" : `Yola çık (${secili.length} sandık)`}
            </button>
          </>
        )}
      </Kutu>

      {yolda.length > 0 && (
        <Kutu baslik="🛣️ Yolda">
          {yolda.map((s) => <div key={s.id} class="satir"><span>{mal(s.mal)} × {s.miktar} → {ROL_KISA[s.alici]}</span><small>{kalanYazi(s.teslim_zaman!)}</small></div>)}
        </Kutu>
      )}

      <Kutu baslik="🏬 Depo stoğu">
        <Stok stok={i.stok} bos="Depon boş. Gümrük'ten ucuz mal alıp kasabaya satabilirsin." />
        <button class="ikincil tam" onClick={() => c.git("gumruk")}>Gümrük fiyatlarına bak</button>
      </Kutu>

      <GelenSiparisler c={c} rol="depo" />
      <Kurallar c={c} rol="depo" />
      <Yukselt c={c} rol="depo" aciklama="Her seviye bir kamyon daha ve +40 adet kapasite verir." />
    </div>
  );
}
