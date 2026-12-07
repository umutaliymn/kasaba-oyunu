import { useState } from "preact/hooks";
import type { Ctx } from "../app";
import { Kutu, ROL_EMOJI, ROL_KISA, Stok, TABAN, kalanYazi, mal, oncekiZaman, simdi, tl, useSaniye } from "../ui";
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

      <Kutu baslik={`📦 Taşınmayı bekleyenler (${hazir.length})`}>
        {hazir.length === 0 && <p class="soluk">Şu an taşınacak sipariş yok.</p>}
        {hazir.map((s) => {
          const bekleme = (simdi() - new Date(s.hazir_zaman ?? s.olusturma).getTime()) / 60000;
          return (
            <label key={s.id} class={"secim" + (secili.includes(s.id) ? " secili" : "")}>
              <input type="checkbox" checked={secili.includes(s.id)} onChange={() => sec(s.id)} />
              <span>
                <b>{mal(s.mal)} × {s.miktar}</b><br />
                <small>{s.kaynak === "kasaba" ? `${ROL_EMOJI[s.satici!]} ${ROL_KISA[s.satici!]}` : "🛃 Gümrük"} → {ROL_EMOJI[s.alici]} {ROL_KISA[s.alici]}</small><br />
                <small class={bekleme > 30 ? "hata-yazi" : "soluk"}>{oncekiZaman(s.hazir_zaman ?? s.olusturma)} hazırlandı{bekleme > 30 ? " · acele et, yoksa dış nakliyeci alır!" : ""}</small>
              </span>
            </label>
          );
        })}
        {hazir.length > 0 && (
          <>
            <p class={yuk > kap ? "hata-yazi" : "soluk"}>Yük: {yuk}/{kap} · Kazanç: {tl(kazanc)}</p>
            <button class="ana" disabled={!secili.length || yuk > kap || bos < 1} onClick={async () => { if (await e("gonder", { siparisler: secili }, "Kamyon yola çıktı!")) setSecili([]); }}>
              {bos < 1 ? "Tüm kamyonlar yolda" : `Kamyonu gönder (${secili.length} durak)`}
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
