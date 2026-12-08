import { useState } from "preact/hooks";
import type { Ctx } from "../app";
import type { Mal, Rol, Siparis } from "../api";
import { Adet, Kutu, ROLLER, ROL_EMOJI, ROL_KISA, TABAN, kalanYazi, mal, oncekiZaman, sayi, tl, useSaniye } from "../ui";

const DURUM: Record<Siparis["durum"], string> = { acik: "Satıcı bekleniyor", hazir: "Depo bekleniyor", yolda: "Yolda", teslim: "Teslim edildi", iptal: "İptal" };
const kaynakAd = (s: Siparis) =>
  s.satici ? `${ROL_EMOJI[s.satici]} ${ROL_KISA[s.satici]}` : s.kaynak === "gumruk" ? "🛃 Bölge pazarı (kapıdan)" : "✈️ Acil ithalat";
const hedefAd = (s: Siparis) => (s.alici === "gumruk" ? "🛃 kapıya, bölge pazarında satışa" : `${ROL_EMOJI[s.alici]} ${ROL_KISA[s.alici]}`);

// Kim kimden ne alabilir (sunucudaki oyun.tedarik_gecerli ile aynı):
// mallar üreticisinden (Çiftlik: tarla, ahır, mandıra, değirmen; Market fırını: ekmek, simit) ya da toptancı Depo'dan alınır.
const CIFTLIK: Mal[] = ["bugday", "misir", "domates", "patates", "sut", "yumurta", "bal", "un", "peynir", "yogurt", "tereyag"];
const HEPSI: Mal[] = [...CIFTLIK, "ekmek", "simit"];
export const SATAR: Partial<Record<Rol, Mal[]>> = { ciftlik: CIFTLIK, market: ["ekmek", "simit"], depo: HEPSI };
export const SATICILAR: Record<Rol, Rol[]> = {
  market: ["depo", "ciftlik"],
  restoran: ["depo", "ciftlik", "market"],
  eglence: ["depo", "ciftlik", "market"],
  depo: ["ciftlik", "market"],
  ciftlik: [],
  belediye: [],
};
export const IHTIYAC: Record<Rol, Mal[]> = {
  market: ["domates", "patates", "sut", "yumurta", "bal", "un", "peynir", "yogurt", "tereyag", "ekmek", "simit"],
  restoran: ["domates", "patates", "sut", "yumurta", "peynir", "yogurt", "tereyag", "bal", "un", "ekmek"],
  eglence: ["misir", "ekmek", "peynir", "yogurt"],
  depo: HEPSI, ciftlik: [], belediye: [],
};
export const alinabilir = (alici: Rol, satici: Rol): Mal[] => IHTIYAC[alici].filter((m) => SATAR[satici]?.includes(m));
const satisTabani = (satici: Rol, m: Mal, markup: number, depoMarkup = 1.2) =>
  TABAN[m] * (satici === "market" ? markup : satici === "depo" ? depoMarkup : 1);

export function SiparisSatiri({ s, c }: { s: Siparis; c: Ctx }) {
  const benim = c.d.ben.roller;
  const saticiyim = s.satici && benim.includes(s.satici);
  const aliciyim = benim.includes(s.alici as Rol);
  const stok = s.satici ? c.d.isletmeler[s.satici]?.stok[s.mal] ?? 0 : 0;
  return (
    <div class={"siparis d-" + s.durum}>
      <div class="satir">
        <b>{mal(s.mal)} × {s.miktar}</b>
        <small>{s.kaynak === "kasaba" ? `${tl(s.birim_fiyat)}/adet` : ""}</small>
      </div>
      <div class="satir">
        <small>{kaynakAd(s)} → {hedefAd(s)}</small>
        <small class="soluk">
          {DURUM[s.durum]}
          {s.durum === "yolda" && s.teslim_zaman ? ` · ${kalanYazi(s.teslim_zaman)}` : ""}
          {s.durum === "acik" || s.durum === "hazir" ? ` · ${oncekiZaman(s.olusturma)}` : ""}
        </small>
      </div>
      {s.durum === "acik" && saticiyim && (
        <div class="dugmeler">
          <button class="kucuk" disabled={stok < s.miktar} onClick={() => c.e("siparis_kabul", { id: s.id }, "Sipariş hazırlandı, Depo'ya haber gitti")}>
            {stok < s.miktar ? `Stok yetmiyor (${sayi(stok)})` : "Kabul et ve hazırla"}
          </button>
          <button class="kucuk ikincil" onClick={() => c.e("siparis_reddet", { id: s.id }, "Reddedildi")}>Reddet</button>
        </div>
      )}
      {s.durum === "acik" && aliciyim && !saticiyim && (
        <div class="dugmeler"><button class="kucuk ikincil" onClick={() => c.e("siparis_iptal", { id: s.id }, "İptal edildi")}>İptal et</button></div>
      )}
    </div>
  );
}

export function SiparisFormu({ c, alici: sabitAlici, mal: ilkMal }: { c: Ctx; alici?: Rol; mal?: Mal }) {
  const ONCELIK: Rol[] = ["market", "restoran", "eglence", "depo", "ciftlik"];
  const alicilar = (sabitAlici ? [sabitAlici] : ONCELIK.filter((r) => c.d.ben.roller.includes(r))).filter((r) => SATICILAR[r].length);
  const [alici, setAlici] = useState<Rol | undefined>(alicilar[0]);
  const saticilar = alici ? SATICILAR[alici] : [];
  const [satici, setSatici] = useState<Rol>(saticilar[0]);
  const [m, setM] = useState<Mal>(ilkMal ?? "sut");
  const [miktar, setMiktar] = useState(30);
  const [carpan, setCarpan] = useState(1);
  if (!alici) return null;
  const s = saticilar.includes(satici) ? satici : saticilar[0];
  const mallar = alinabilir(alici, s);
  const mm: Mal = mallar.includes(m) ? m : mallar[0];
  const birim = Math.round(satisTabani(s, mm, c.d.ayar.kar_markup, c.d.ayar.depo_markup) * carpan * 100) / 100;
  const depoUcret = mm && s ? TABAN[mm] * c.d.ayar.depo_ucret * miktar : 0;
  const saticiStok = c.d.isletmeler[s]?.stok[mm] ?? 0;
  return (
    <div class="form">
      {alicilar.length > 1 && (
        <label>Kim alıyor<select value={alici} onChange={(e) => setAlici((e.target as HTMLSelectElement).value as Rol)}>
          {alicilar.map((r) => <option key={r} value={r}>{ROL_KISA[r]}</option>)}
        </select></label>
      )}
      <label>Kimden<select value={s} onChange={(e) => setSatici((e.target as HTMLSelectElement).value as Rol)}>
        {saticilar.map((r) => <option key={r} value={r}>{ROL_EMOJI[r]} {ROL_KISA[r]} {c.d.isletmeler[r].oyuncu ? `(${c.d.isletmeler[r].oyuncu})` : "(NPC)"}</option>)}
      </select></label>
      <label>Ne<select value={mm} onChange={(e) => setM((e.target as HTMLSelectElement).value as Mal)}>
        {mallar.map((x) => <option key={x} value={x}>{mal(x)}</option>)}
      </select></label>
      <small class="soluk">{s === "depo" ? "Depo toptancıdır, %20 pahalı ama stoktan hemen çıkar. " : ""}{ROL_KISA[s]} stoğunda {sayi(saticiStok)} adet var.</small>
      <label>Kaç adet<Adet deger={miktar} set={setMiktar} max={2000} /></label>
      <label>Teklif fiyatı: {tl(birim)}/adet <small class="soluk">(taban {tl(satisTabani(s, mm, c.d.ayar.kar_markup, c.d.ayar.depo_markup))})</small>
        <input type="range" min={0.8} max={1.2} step={0.05} value={carpan} onInput={(e) => setCarpan(Number((e.target as HTMLInputElement).value))} />
      </label>
      <p class="soluk kucuk-yazi">Toplam: {tl(birim * miktar)} + taşıma {tl(depoUcret)}. Para teslimde ödenir.</p>
      <button class="ana" onClick={() => c.e("siparis_ac", { alici, satici: s, mal: mm, miktar, fiyat: birim }, "Sipariş verildi")}>Sipariş ver</button>
    </div>
  );
}

export function Siparisler({ c }: { c: Ctx }) {
  useSaniye();
  const [filtre, setFiltre] = useState<"benim" | "hepsi">("benim");
  const benim = new Set(c.d.ben.roller);
  const liste = c.d.siparisler.filter((s) => filtre === "hepsi" || benim.has(s.alici as Rol) || (s.satici && benim.has(s.satici)) || (benim.has("depo") && s.durum === "hazir"));
  const acik = liste.filter((s) => ["acik", "hazir", "yolda"].includes(s.durum));
  const biten = liste.filter((s) => !["acik", "hazir", "yolda"].includes(s.durum));
  return (
    <div class="sayfa">
      <Kutu baslik="📦 Yeni sipariş"><SiparisFormu c={c} /></Kutu>
      <div class="sekmeler">
        <button class={filtre === "benim" ? "secili" : ""} onClick={() => setFiltre("benim")}>Benimkiler</button>
        <button class={filtre === "hepsi" ? "secili" : ""} onClick={() => setFiltre("hepsi")}>Tüm kasaba</button>
      </div>
      <Kutu baslik={`Süren siparişler (${acik.length})`}>
        {acik.length ? acik.map((s) => <SiparisSatiri key={s.id} s={s} c={c} />) : <p class="soluk">Süren sipariş yok.</p>}
      </Kutu>
      <Kutu baslik="Son 24 saat">
        {biten.length ? biten.slice(0, 25).map((s) => <SiparisSatiri key={s.id} s={s} c={c} />) : <p class="soluk">Henüz yok.</p>}
      </Kutu>
      <p class="soluk kucuk-yazi">Satıcı 1 saat içinde cevap vermezse ve stoğu varsa sipariş otomatik kabul edilir. Depo 45 dakika içinde taşımazsa dış nakliyeci daha yavaş taşır.</p>
    </div>
  );
}

export function GelenSiparisler({ c, rol }: { c: Ctx; rol: Rol }) {
  const gelen = c.d.siparisler.filter((s) => s.satici === rol && s.durum === "acik");
  const giden = c.d.siparisler.filter((s) => s.alici === rol && ["acik", "hazir", "yolda"].includes(s.durum));
  return (
    <>
      {gelen.length > 0 && <Kutu baslik={`🔔 Senden istenenler (${gelen.length})`}>{gelen.map((s) => <SiparisSatiri key={s.id} s={s} c={c} />)}</Kutu>}
      {giden.length > 0 && <Kutu baslik={`🚚 Beklediğin mallar (${giden.length})`}>{giden.map((s) => <SiparisSatiri key={s.id} s={s} c={c} />)}</Kutu>}
    </>
  );
}

export function Kurallar({ c, rol }: { c: Ctx; rol: Rol }) {
  const i = c.d.isletmeler[rol];
  const oto: boolean = !!i.veri.kural_oto;
  const otoListe: any[] = c.d.ayar.oto_kurallar?.[rol] ?? [];
  const [kurallar, setKurallar] = useState<any[]>(oto ? otoListe : i.veri.kurallar ?? []);
  const [degisti, setDegisti] = useState(false);
  const limit = 8 + 2 * i.seviye;
  const guncelle = (n: number, alan: string, deger: any) => {
    const y = kurallar.map((k, j) => {
      if (j !== n) return k;
      const yeni = { ...k, [alan]: deger };
      if (!SATAR[yeni.satici as Rol]?.includes(yeni.mal)) yeni.satici = SATICILAR[rol].find((r) => SATAR[r]?.includes(yeni.mal));
      return yeni;
    });
    setKurallar(y); setDegisti(true);
  };
  return (
    <Kutu baslik="🤖 Vardiya müdürü (otomatik sipariş)">
      <p class="soluk kucuk-yazi">Stok eşiğin altına inince müdür kendiliğinden sipariş verir. Sen uzaktayken (8 saatten fazla) NPC yardımcı da sipariş verir.</p>
      {!(i.veri.gelisim?.mudur >= 1) && (
        <div class="uyari-kutu">
          <p class="kucuk-yazi">📋 <b>Vardiya müdürün yok.</b> Sen oyundayken siparişleri elle vermen gerekiyor. Müdür işe alırsan kuralları o uygular (maaşı {tl(c.d.ayar.maas?.mudur ?? 120)}/gün).</p>
          <button class="kucuk" disabled={i.para < (c.d.ayar.gelisim?.[rol]?.mudur?.taban ?? 600)} onClick={() => c.e("gelistir", { rol, anahtar: "mudur" }, "Vardiya müdürü işe başladı")}>Müdür işe al ({tl(c.d.ayar.gelisim?.[rol]?.mudur?.taban ?? 600)})</button>
        </div>
      )}
      {oto ? (
        <>
          <p class="kucuk-yazi">🧮 <b>Otomatik:</b> müdür miktarları kasabanın nüfusuna göre kendisi ayarlıyor.</p>
          <ul class="kucuk-yazi soluk">
            {otoListe.map((k) => <li key={k.mal}>{mal(k.mal)} {k.esik} altına inince {k.miktar} adet ({ROL_KISA[k.satici as Rol]})</li>)}
          </ul>
          <button class="kucuk ikincil" onClick={() => c.e("kurallar", { rol, kurallar: otoListe }, "Artık kuralları sen ayarlıyorsun")}>✏️ Elle ayarla</button>
        </>
      ) : <>
      {kurallar.map((k, n) => (
        <div key={n} class="kural">
          <select value={k.mal} onChange={(e) => guncelle(n, "mal", (e.target as HTMLSelectElement).value)}>
            {IHTIYAC[rol].map((x) => <option key={x} value={x}>{mal(x)}</option>)}
          </select>
          <span>{"<"}</span>
          <input type="number" value={k.esik} onInput={(e) => guncelle(n, "esik", Number((e.target as HTMLInputElement).value))} />
          <span>ise</span>
          <input type="number" value={k.miktar} onInput={(e) => guncelle(n, "miktar", Number((e.target as HTMLInputElement).value))} />
          <select value={k.satici} onChange={(e) => guncelle(n, "satici", (e.target as HTMLSelectElement).value)}>
            {SATICILAR[rol].filter((r) => SATAR[r]?.includes(k.mal)).map((r) => <option key={r} value={r}>{ROL_KISA[r]}</option>)}
          </select>
          <button class="kucuk ikincil" onClick={() => { setKurallar(kurallar.filter((_, j) => j !== n)); setDegisti(true); }}>✕</button>
        </div>
      ))}
      <div class="dugmeler">
        {kurallar.length < limit && <button class="kucuk ikincil" onClick={() => { setKurallar([...kurallar, { mal: IHTIYAC[rol][0], esik: 20, miktar: 40, satici: SATICILAR[rol].find((r) => SATAR[r]?.includes(IHTIYAC[rol][0])) }]); setDegisti(true); }}>+ Kural ekle</button>}
        {degisti && <button class="kucuk" onClick={async () => { if (await c.e("kurallar", { rol, kurallar }, "Kurallar kaydedildi")) setDegisti(false); }}>Kaydet</button>}
      </div>
      <small class="soluk">{kurallar.length}/{limit} kural · </small>
      <button class="kucuk ikincil" onClick={() => c.e("kurallar", { rol, oto: true }, "Müdür nüfusa göre kendisi ayarlayacak")}>🧮 Otomatiğe dön</button>
      </>}
    </Kutu>
  );
}

export function Yukselt({ c, rol, aciklama }: { c: Ctx; rol: Rol; aciklama: string }) {
  const i = c.d.isletmeler[rol];
  return (
    <Kutu baslik={`⬆️ Seviye ${i.seviye}`}>
      <p class="soluk">{aciklama}</p>
      {i.yukseltme ? (
        (i.yukseltme_nufus ?? 0) > c.d.kasaba.nufus ? (
          <p class="kucuk-yazi">👥 Kasaba <b>{i.yukseltme_nufus}</b> kişiye ulaşınca {i.seviye + 1}. seviye açılır (şu an {c.d.kasaba.nufus}). Kasaba birlikte büyüdükçe herkes büyür.</p>
        ) : (
          <button class="ana" disabled={(rol === "belediye" ? c.d.kasaba.kasa : i.para) < i.yukseltme} onClick={() => c.e("yukselt", { rol }, "Seviye atladın!")}>
            {i.seviye + 1}. seviyeye çık ({tl(i.yukseltme)})
          </button>
        )
      ) : <p>En üst seviyedesin.</p>}
    </Kutu>
  );
}

export const roller = ROLLER;
