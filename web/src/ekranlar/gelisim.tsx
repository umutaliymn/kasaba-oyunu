import type { Ctx } from "../app";
import type { Rol } from "../api";
import { Kutu, tl } from "../ui";

// Her rolün geliştirme ağacı (sunucudaki ayar.gelisim ile aynı anahtarlar). Etki yazıları burada.
const ETKI: Record<string, Record<string, [string, (n: number) => string]>> = {
  restoran: {
    masa: ["🪑", (n) => `${3 + n} masa`],
    ocak: ["🔥", (n) => `Ocakta ${1 + n} yemek aynı anda pişer`],
    firin: ["🧱", (n) => `Taş fırında ${1 + n} yemek aynı anda pişer`],
    izgara: ["🍢", (n) => `Izgarada ${1 + n} yemek aynı anda pişer`],
    tezgah: ["🔪", (n) => `Tezgahta ${1 + n} tabak aynı anda hazırlanır`],
    icecek: ["🧊", (n) => `${1 + n} içecek aynı anda hazırlanır`],
    komi: ["🧽", (n) => n ? `${n} komi kirli masaları kendi siler` : "Komi yok: kirli masaları sen silersin"],
    asci: ["👨‍🍳", (n) => n ? `${n} aşçı ocakları kendi yakar, mutfak %${50 * n} hızlı` : "Aşçı yok: ocakları sen yakarsın"],
    garson: ["🧑‍🍳", (n) => n ? `${n} garson sipariş alır, tabak taşır` : "Garson yok: tabakları sen taşırsın"],
    dekor: ["🪴", (n) => `Bahşiş tavanı %${30 + 2 * n}${n >= 3 ? ", salonda halı" : ""}`],
    mudur: ["📋", (n) => n ? "Vardiya müdürü malzeme bitmeden sipariş verir" : "Müdür yok: siparişleri sen verirsin"],
  },
  ciftlik: {
    ek_tarla: ["🟫", (n) => `+${n} ek tarla`],
    traktor: ["🚜", (n) => `Tarla verimi +%${10 * n}`],
    sagim: ["🥛", (n) => `İnek başına süt +%${15 * n}`],
    kumes: ["🔥", (n) => `Tavuk başına yumurta +%${15 * n}`],
    ahir: ["🏚️", (n) => `Ahırda +${n} inek/arı, +${3 * n} tavuk yeri`],
    coban: ["🧑‍🌾", (n) => `Hayvan ürünü ${8 + 2 * n} saate kadar birikir`],
    mandira: ["🧀", (n) => `Mandıra ve değirmen %${8 * n} hızlı`],
  },
  market: {
    raf: ["🗄️", (n) => `Halkın alışverişi +%${8 * n}, raf başına ${6 + 2 * Math.floor(n / 3)} ürün`],
    bant: ["🛒", (n) => `Her dokunuşta ${1 + Math.floor(n / 2)} ürün okutursun, kasiyerler %${30 * n} hızlı`],
    reyoncu: ["📦", (n) => n ? `${n} reyon görevlisi boşalan rafları dizer` : "Reyon görevlisi yok: rafları sen dizersin"],
    kasiyer: ["🧑‍💼", (n) => `${n} kasiyer: sen yokken satış +%${12 * n}`],
    firin: ["🔥", (n) => `Fırın %${8 * n} hızlı`],
    sogutucu: ["🧊", (n) => `Süt ürünleri %${10 * n} geç bozulur`],
    vitrin: ["✨", (n) => `Her satış +%${2 * n} kâr`],
    mudur: ["📋", (n) => n ? "Vardiya müdürü raflar boşalmadan sipariş verir" : "Müdür yok: siparişleri sen verirsin"],
  },
  depo: {
    kasa: ["📦", (n) => `Kamyon +${20 * n} adet taşır`],
    filo: ["🚚", (n) => `+${n} kamyon`],
    sogutma: ["🧊", (n) => `Soğuk oda: bozulma %${12 * n} daha az`],
    forklift: ["🏗️", (n) => `Sefer %${10 * n} kısa`],
    rota: ["🗺️", (n) => `Dolu sefer primi +%${20 * n}`],
  },
  eglence: {
    koltuk: ["💺", (n) => `Kapasite +%${10 * n}, her oyuncakta +${Math.floor(n / 3)} koltuk`],
    bufe: ["🍿", (n) => `Büfeye uğrayan +%${10 * n}`],
    bakim: ["🔧", (n) => `Yıpranma %${12 * n} az`],
    reklam: ["📣", (n) => `Çevreden gelen +%${15 * n}`],
    bufeci: ["🍿", (n) => n ? `${n} büfeci sırayı kendisi bakar` : "Büfeci yok: büfe sırasına sen bakarsın"],
    temizlikci: ["🧹", (n) => n ? `${n} temizlikçi çöpleri kendisi toplar` : "Temizlikçi yok: çöpleri sen toplarsın"],
    gorevli: ["🎟️", (n) => n ? `${n} görevli: girişler %${25 * n} hızlı` : "Görevli yok"],
    mudur: ["📋", (n) => n ? "Vardiya müdürü büfe malzemesini sipariş eder" : "Müdür yok: siparişleri sen verirsin"],
  },
  belediye: {
    zabita: ["👮", (n) => `Günde +${4 * n} şikayet çözülür`],
    temizlik: ["🧹", (n) => `Mutluluk +${(0.6 * n).toFixed(1)}`],
    saglik: ["🏥", (n) => `Hizmet etkisi +%${5 * n}`],
    imar: ["📐", (n) => `Konut ve hizmet %${4 * n} ucuz`],
    park: ["🌳", (n) => `Mutluluk +${(0.8 * n).toFixed(1)}`],
  },
};

export function gelisimSeviye(c: Ctx, rol: Rol, anahtar: string): number {
  return c.d.isletmeler[rol].veri?.gelisim?.[anahtar] ?? 0;
}

export function gelisimBilgi(c: Ctx, rol: Rol, anahtar: string) {
  const i = c.d.isletmeler[rol];
  const cfgler = c.d.ayar.gelisim?.[rol] ?? {};
  const cfg = cfgler[anahtar.startsWith("ist_") ? "istasyon" : anahtar];
  if (!cfg) return null;
  const n = gelisimSeviye(c, rol, anahtar);
  const max: number = cfg.max ?? cfg.max_sv?.[i.seviye] ?? 0;
  let maliyet = cfg.taban * Math.pow(cfg.artis, n);
  if (anahtar.startsWith("ist_")) {
    const y = c.d.ayar.yemekler?.[anahtar.slice(4)];
    maliyet *= Math.max(1, (y?.fiyat ?? 30) / 30);
  }
  return { ad: cfg.ad as string, n, max, maliyet: Math.round(maliyet), yeter: i.para >= Math.round(maliyet), dolu: n >= max };
}

export function GelisimPaneli({ c, rol, baslik = "⬆️ Geliştirmeler" }: { c: Ctx; rol: Rol; baslik?: string }) {
  const cfgler: Record<string, any> = c.d.ayar.gelisim?.[rol] ?? {};
  const anahtarlar = Object.keys(cfgler).filter((k) => k !== "istasyon");
  if (!anahtarlar.length) return null;
  const maas: Record<string, number> = c.d.ayar.maas ?? {};
  const kidem = 1 + 0.25 * (c.d.isletmeler[rol].seviye - 1);
  const toplamMaas = Math.round(anahtarlar.reduce((t, k) => t + (maas[k] ?? 0) * gelisimSeviye(c, rol, k), 0) * kidem);
  return (
    <Kutu baslik={baslik} sag={toplamMaas > 0 ? <small>👥 Maaşlar: {tl(toplamMaas)}/gün</small> : undefined}>
      <div class="gelisim-liste">
        {anahtarlar.map((k) => {
          const b = gelisimBilgi(c, rol, k)!;
          const [ikon, etki] = ETKI[rol]?.[k] ?? ["⬆️", () => ""];
          return (
            <div key={k} class={"gelisim" + (b.dolu ? " dolu" : "")}>
              <span class="g-ikon">{ikon}</span>
              <span class="g-metin">
                <b>{b.ad}</b> <small class="soluk">{b.n}/{b.max || "—"}</small><br />
                <small>{etki(b.n)}</small>
                {!b.dolu && <small class="soluk"> → {etki(b.n + 1)}</small>}
                {maas[k] ? <><br /><small class="soluk">👛 Çalışan: kişi başı {tl(Math.round(maas[k] * kidem))}/gün maaş</small></> : null}
              </span>
              {b.dolu ? <small class="soluk g-bilgi">{b.max ? "Tam" : "Seviye atla"}</small> : (
                <button class={"g-al" + (b.yeter ? "" : " yetmez")} disabled={!b.yeter}
                  onClick={() => c.e("gelistir", { rol, anahtar: k }, `${b.ad} geliştirildi`)}>{tl(b.maliyet)}</button>
              )}
            </div>
          );
        })}
      </div>
    </Kutu>
  );
}
