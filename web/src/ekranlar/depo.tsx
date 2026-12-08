import { useState } from "preact/hooks";
import { EsyaPaneli, KademePaneli } from "./kademe";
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
      <p class="soluk kucuk-yazi oyun-ipucu">Sandığa dokun → forkliftin kamyona yükler (art arda hızlı yükle → kombo). Kamyona dokun → yola çıkar. ⚡ Yeni hazırlanan sandığı hemen gönder → ekspres prim. %80 dolu 🏅, %95 dolu 💎 prim; tek rotaya giden yük 🧭 prim. ⏰ Bekleyen sandık itibarını düşürür. 🔧 Yıpranan kamyona bakım yap.</p>
      <Kutu baslik="🚚 Depo ve Nakliye" sag={<b>{tl(i.para)}</b>}>
        <div class="kamyonlar">
          {Array.from({ length: d.ayar.kamyon_sayi }, (_, n) => (
            <span key={n} class="rozet">{n < bos ? "🚚 Hazır" : `🛣️ ${kalanYazi(kamyonlar[n - bos])}`}</span>
          ))}
        </div>
        <small class="soluk">Kamyon kapasitesi {kap} adet · Bir sefer {d.ayar.kamyon_dk} dk (+5 dk her ek durak)</small>
      </Kutu>

      <DepoDurum c={c} />
      <IhaleTahtasi c={c} />

      {yolda.length > 0 && (
        <Kutu baslik="🛣️ Yolda">
          {yolda.map((s) => <div key={s.id} class="satir"><span>{mal(s.mal)} × {s.miktar} → {ROL_KISA[s.alici]}</span><small>{kalanYazi(s.teslim_zaman!)}</small></div>)}
        </Kutu>
      )}

      <Kutu baslik="🏬 Depo stoğu">
        <Stok stok={i.stok} bos="Depon boş. Gümrük'ten ucuz mal alıp kasabaya satabilirsin." />
        <button class="ikincil tam" onClick={() => c.git("gumruk")}>Gümrük fiyatlarına bak</button>
      </Kutu>

      <KademePaneli c={c} rol="depo" baslik="🏭 Depo tesisleri" aciklama="Rampa kamyon kasasını, motor seferi hızlandırır, ofis primleri ve ihale ödüllerini büyütür, garaj yıpranmayı azaltır. ⭐ 10, 50, 100: rampa +20 kasa, motor 1 kamyon daha. ⭐ 25, 75: büyük artış." />
      <EsyaPaneli c={c} rol="depo" />
      <GunlukGorevler c={c} rol="depo" />
      <GelisimPaneli c={c} rol="depo" baslik="⬆️ Depoyu geliştir" />
      <GelenSiparisler c={c} rol="depo" />
      <Kurallar c={c} rol="depo" />
      <Yukselt c={c} rol="depo" aciklama="Her seviye bir kamyon daha ve +40 adet kapasite verir." />
    </div>
  );
}

function DepoDurum({ c }: { c: Ctx }) {
  const v = c.d.isletmeler.depo.veri;
  const it: number = v.itibar ?? 3;
  const yip: number = v.yipranma ?? 0;
  const sinir: number = c.d.ayar.yipranma_sinir ?? 70;
  const ucret = Math.round((c.d.ayar.bakim_ucret ?? 120) * c.d.isletmeler.depo.seviye * yip / 100);
  return (
    <Kutu baslik={`⭐ Nakliye itibarı ${it.toFixed(1)}`} sag={<small class="soluk">kazanç ×{(1 + 0.07 * (it - 3)).toFixed(2)}</small>}>
      <p class="soluk kucuk-yazi">Ekspres ve dolu seferler itibarı yükseltir, bekletilen sandıklar düşürür.</p>
      <div class="satir">
        <span>🔧 Kamyon yıpranması <b>{Math.round(yip)}%</b>{yip >= sinir ? " · yavaşladı!" : ""}</span>
        <button class="kucuk" disabled={yip < 20} onClick={() => c.e("kamyon_bakim", {}, "Kamyonlar bakımdan çıktı! 🔧")}>Bakım ({tl(ucret)})</button>
      </div>
    </Kutu>
  );
}

function IhaleTahtasi({ c }: { c: Ctx }) {
  const v = c.d.isletmeler.depo.veri;
  const liste: { yer: string; yuk: string; dk: number; odul: number; tamam: boolean }[] = v.ihale ?? [];
  if (!liste.length) return null;
  const yolda = ((v.kamyonlar ?? []) as string[]).filter((t) => new Date(t).getTime() > simdi()).length;
  const bos = c.d.ayar.kamyon_sayi - yolda;
  return (
    <Kutu baslik="📋 Nakliye ihaleleri" sag={<small class="soluk">her gün yenilenir</small>}>
      <p class="soluk kucuk-yazi">Dış firmaların taşıma işleri: ücret peşin, ama kamyon saatlerce yolda kalır. Kasabanın siparişlerine kamyon bırakmayı unutma.</p>
      {liste.map((p, n) => (
        <div key={n} class={"secim" + (p.tamam ? " kilitli" : "")}>
          <span><b>{p.yuk}</b> → {p.yer}<br /><small>🚚 {Math.round(p.dk / (c.d.kasaba.hiz ?? 1))} dk kamyon meşgul</small></span>
          {p.tamam ? <span>✅</span> : <button class="kucuk" disabled={bos < 1} onClick={() => c.e("ihale_al", { i: n }, `İhale alındı: ${p.yer} yolunda! 🚚`)}>{tl(p.odul)}</button>}
        </div>
      ))}
    </Kutu>
  );
}
