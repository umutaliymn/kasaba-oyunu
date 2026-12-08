import { useState } from "preact/hooks";
import type { Ctx } from "../app";
import { Kutu, MAL_EMOJI, ROL_EMOJI, ROL_KISA, Stok, TABAN, kalanYazi, mal, oncekiZaman, simdi, tl, useSaniye } from "../ui";
import { GelenSiparisler, Kurallar, Yukselt } from "./siparisler";
import { depoKur } from "../sahne3d/depo";
import { OyunEkrani } from "../sahne3d/OyunEkrani";
import { GelisimPaneli } from "./gelisim";
import { GunlukGorevler } from "./gorevler";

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
      <OyunEkrani c={c} kur={depoKur} ayar={{ disari: true, boy: 11.6, merkez: [0, 0.4], aci: 0, egim: 0.95, gok: 0x9fd4ef }} />
      <p class="soluk kucuk-yazi oyun-ipucu">Sandığa dokun → işçin kamyona yükler (tekrar dokun → indirir). Kamyona dokun → yola çıkar. %80 dolu sefer prim kazandırır. 🛃 Gümrük kapısına giden/gelen yükler de senin kamyonlarınla taşınır.</p>
      <Kutu baslik="🚚 Depo ve Nakliye" sag={<b>{tl(i.para)}</b>}>
        <div class="kamyonlar">
          {Array.from({ length: d.ayar.kamyon_sayi }, (_, n) => (
            <span key={n} class="rozet">{n < bos ? "🚚 Hazır" : `🛣️ ${kalanYazi(kamyonlar[n - bos])}`}</span>
          ))}
        </div>
        <small class="soluk">Kamyon kapasitesi {kap} adet · Bir sefer {d.ayar.kamyon_dk} dk (+5 dk her ek durak)</small>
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

      <GunlukGorevler c={c} rol="depo" />
      <GelisimPaneli c={c} rol="depo" baslik="⬆️ Depoyu geliştir" />
      <GelenSiparisler c={c} rol="depo" />
      <Kurallar c={c} rol="depo" />
      <Yukselt c={c} rol="depo" aciklama="Her seviye bir kamyon daha ve +40 adet kapasite verir." />
    </div>
  );
}
