import { useEffect, useRef, useState } from "preact/hooks";
import { durumAl, eylemYap, jetonAl, jetonKaydet, jetonSil, kasabaKur, kasabayaKatil, type Durum, type Rol } from "./api";
import { ROL_EMOJI, ROL_KISA, saatAyarla, tl } from "./ui";
import { Giris, RolSecimi } from "./ekranlar/giris";
import { KasabaEkrani } from "./ekranlar/kasaba";
import { Siparisler } from "./ekranlar/siparisler";
import { Gumruk } from "./ekranlar/gumruk";
import { Ciftlik } from "./ekranlar/ciftlik";
import { Depo } from "./ekranlar/depo";
import { Market } from "./ekranlar/market";
import { Restoran } from "./ekranlar/restoran";
import { Eglence } from "./ekranlar/eglence";
import { Belediye } from "./ekranlar/belediye";
import { Egitim } from "./ekranlar/egitim";
import { HAVA, OlayBandi, okunmamis } from "./ekranlar/topluluk";
import { cal, muzikBaslat, sesAyar } from "./ses";
import { bildirimAcik, bildirimKontrol, swKaydet } from "./bildirim";

export interface Ctx {
  d: Durum;
  e: (eylem: string, arg?: Record<string, unknown>, basari?: string) => Promise<boolean>;
  git: (sekme: string) => void;
  /** Mini oyunlar için: meşgul kilidine takılmadan, hata mesajı göstermeden eylem yapar (hata fırlatır). */
  sessiz: (eylem: string, arg?: Record<string, unknown>) => Promise<void>;
}

const ROL_EKRAN: Record<Rol, (p: { c: Ctx }) => any> = {
  ciftlik: Ciftlik, depo: Depo, market: Market, restoran: Restoran, eglence: Eglence, belediye: Belediye,
};

export function App() {
  const [jeton, setJeton] = useState<string | null>(jetonAl());
  const [d, setD] = useState<Durum | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [sekme, setSekme] = useState<string>(localStorage.getItem("kasaba_sekme") ?? "kasaba");
  const zamanlayici = useRef<number | undefined>(undefined);
  const [yeniSurum, setYeniSurum] = useState<string | null>(null);

  // Yeni sürüm kontrolü (GitHub Pages sayfayı önbellekte tutabildiği için)
  useEffect(() => {
    const kontrol = async () => {
      try {
        const r = await fetch(`./surum.json?t=${Date.now()}`, { cache: "no-store" });
        const { surum } = await r.json();
        if (surum && surum !== __SURUM__) setYeniSurum(surum);
      } catch { /* sessiz */ }
    };
    kontrol();
    const i = setInterval(kontrol, 60000);
    return () => clearInterval(i);
  }, []);
  const surumBandi = yeniSurum && (
    <div class="surum-bandi" onClick={() => location.replace(`${location.pathname}?v=${yeniSurum}`)}>
      ✨ Oyunun yeni sürümü var. <b>Yenilemek için dokun</b>
    </div>
  );

  const goster = (m: string, tur: "hata" | "bilgi") => {
    (tur === "hata" ? setHata : setBilgi)(m);
    clearTimeout(zamanlayici.current);
    zamanlayici.current = window.setTimeout(() => { setHata(null); setBilgi(null); }, tur === "hata" ? 3500 : 1800);
  };

  const yukle = async () => {
    if (!jeton) return;
    try {
      const yeni = await durumAl(jeton);
      saatAyarla(yeni.simdi);
      setD(yeni);
      bildirimKontrol(yeni);
      // uzun aradan sonra kasaba parça parça yetişir: bitene kadar 3 sn'de bir sor
      if (yeni.kasaba.yetisiyor) window.setTimeout(() => void yukle(), 3000);
    } catch (err: any) {
      if (/Oturum bulunamadı/.test(err.message)) { jetonSil(); setJeton(null); setD(null); }
      else goster(err.message, "hata");
    }
  };

  useEffect(() => {
    yukle();
    // görünürken 15 sn'de bir; bildirim açıksa arka planda da dakikada bir bakar
    let son = 0;
    const i = setInterval(() => {
      const gorunur = document.visibilityState === "visible";
      if (gorunur || (bildirimAcik() && Date.now() - son > 60000)) { son = Date.now(); yukle(); }
    }, 15000);
    if (bildirimAcik()) void swKaydet();
    // müzik tarayıcı kuralı gereği ilk dokunuşta başlar
    const ilkDokunus = () => muzikBaslat();
    document.addEventListener("pointerdown", ilkDokunus, { once: true });
    const g = () => { if (document.visibilityState === "visible") yukle(); };
    document.addEventListener("visibilitychange", g);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", g); document.removeEventListener("pointerdown", ilkDokunus); };
  }, [jeton]);

  const e: Ctx["e"] = async (eylem, arg = {}, basari) => {
    if (!jeton || mesgul) return false;
    setMesgul(true);
    try {
      const yeni = await eylemYap(jeton, eylem, arg);
      saatAyarla(yeni.simdi);
      setD(yeni);
      cal(basari ? "basari" : "tik");
      if (basari) goster(basari, "bilgi");
      return true;
    } catch (err: any) {
      cal("hata");
      goster(err.message, "hata");
      return false;
    } finally {
      setMesgul(false);
    }
  };

  const sessiz: Ctx["sessiz"] = async (eylem, arg = {}) => {
    if (!jeton) return;
    const yeni = await eylemYap(jeton, eylem, arg);
    saatAyarla(yeni.simdi);
    setD(yeni);
    cal(/servis|kasa|sat|topla|hasat|tur|etkinlik/.test(eylem) ? "para" : eylem === "gonder" ? "kamyon" : "tik");
  };

  const git = (s: string) => { setSekme(s); localStorage.setItem("kasaba_sekme", s); window.scrollTo(0, 0); };

  if (!jeton) {
    return (
      <Giris
        hata={hata}
        kur={async (k, a) => { try { const r = await kasabaKur(k, a); jetonKaydet(r.jeton); setJeton(r.jeton); } catch (err: any) { goster(err.message, "hata"); } }}
        katil={async (k, a) => { try { const r = await kasabayaKatil(k, a); jetonKaydet(r.jeton); setJeton(r.jeton); } catch (err: any) { goster(err.message, "hata"); } }}
      />
    );
  }
  if (!d) return <div class="yukleniyor">Kasaba yükleniyor…{hata && <p class="hata-yazi">{hata}</p>}</div>;

  const c: Ctx = { d, e, git, sessiz };
  const roller = d.ben.roller;
  if (roller.length === 0 && sekme !== "kasaba-gez") return <RolSecimi c={c} gez={() => git("kasaba-gez")} />;

  const aktifSekme = sekme === "kasaba-gez" ? "kasaba" : sekme;
  const RolEkran = ROLLER_SIRALI(roller).includes(aktifSekme as Rol) ? ROL_EKRAN[aktifSekme as Rol] : null;
  const acikIs = bekleyenIs(d);

  return (
    <div class="uygulama">
      {surumBandi}
      <header class="ust">
        <div class="ust-ad">{d.kasaba.ad} <span class="soluk">· {d.kasaba.gun}. gün</span></div>
        <div class="ust-sayilar">
          <span title="Nüfus">👥 {d.kasaba.nufus}</span>
          <span title="Mutluluk">{yuz(d.kasaba.mutluluk)} {Math.round(d.kasaba.mutluluk)}</span>
          <span title="Kasaba puanı">⭐ {d.kasaba.puan.toLocaleString("tr-TR")}</span>
          {(() => {
            const r = (roller.includes(sekme as Rol) && sekme !== "belediye" ? sekme : roller.find((x) => x !== "belediye")) as Rol | undefined;
            return r ? <ParaGostergesi key={r} deger={d.isletmeler[r].para} /> : null;
          })()}
          {d.kasaba.mevsim && <span title={d.kasaba.mevsimler?.[d.kasaba.mevsim]?.ad}>{d.kasaba.mevsimler?.[d.kasaba.mevsim]?.emoji}</span>}
          <span title={HAVA[d.kasaba.hava]?.ad}>{HAVA[d.kasaba.hava]?.emoji}</span>
          <SesDugmesi />
        </div>
      </header>

      <OlayBandi d={d} />
      {d.kasaba.yetisiyor && <div class="olay-bandi">⏳ Sen yokken geçen zaman yetiştiriliyor, birkaç saniyede tamamlanır…</div>}
      <main>
        <Egitim key={aktifSekme} ekran={aktifSekme} />
        {aktifSekme === "kasaba" && <KasabaEkrani c={c} />}
        {aktifSekme === "siparis" && <Siparisler c={c} />}
        {aktifSekme === "gumruk" && <Gumruk c={c} />}
        {RolEkran && <RolEkran c={c} />}
        {aktifSekme === "roller" && <RolSecimi c={c} gez={() => git("kasaba")} />}
      </main>

      {(hata || bilgi) && <div class={hata ? "bildirim hata" : "bildirim"}>{hata ?? bilgi}</div>}

      <nav class="alt">
        <button class={aktifSekme === "kasaba" ? "secili" : ""} onClick={() => git("kasaba")}><span>🏘️</span>Kasaba{okunmamis(d) && aktifSekme !== "kasaba" ? <i class="nokta" /> : null}</button>
        {ROLLER_SIRALI(roller).map((r) => (
          <button key={r} class={aktifSekme === r ? "secili" : ""} onClick={() => git(r)}>
            <span>{ROL_EMOJI[r]}</span>{ROL_KISA[r]}{acikIs[r] ? <i class="nokta" /> : null}
          </button>
        ))}
        <button class={aktifSekme === "siparis" ? "secili" : ""} onClick={() => git("siparis")}><span>📦</span>Sipariş{acikIs.siparis ? <i class="nokta" /> : null}</button>
        <button class={aktifSekme === "gumruk" ? "secili" : ""} onClick={() => git("gumruk")}><span>🛃</span>Gümrük</button>
      </nav>
    </div>
  );
}

const ROLLER_SIRALI = (r: Rol[]) => (["ciftlik", "depo", "market", "restoran", "eglence", "belediye"] as Rol[]).filter((x) => r.includes(x));
const yuz = (m: number) => (m >= 75 ? "😄" : m >= 50 ? "🙂" : m >= 30 ? "😐" : "😟");

// Alt menüdeki kırmızı noktalar: oyuncunun bakması gereken bir şey var mı?
function bekleyenIs(d: Durum): Record<string, boolean> {
  const r: Record<string, boolean> = {};
  const benim = new Set(d.ben.roller);
  const simdi = Date.now();
  for (const s of d.siparisler) {
    if (s.durum === "acik" && s.satici && benim.has(s.satici)) { r[s.satici] = true; r.siparis = true; }
    if (s.durum === "hazir" && benim.has("depo")) { r.depo = true; }
  }
  for (const i of d.isler) if (benim.has(i.rol) && new Date(i.bitis).getTime() <= simdi) r[i.rol] = true;
  if (benim.has("belediye") && d.kartlar.some((k) => k.secilen === null)) r.belediye = true;
  return r;
}

function SesDugmesi() {
  const [acik, setAcik] = useState(sesAyar.efekt);
  return <button class="ses-dugme" title="Ses efektleri" onClick={() => { sesAyar.efekt = !acik; setAcik(!acik); if (!acik) cal("tik"); }}>{acik ? "🔊" : "🔇"}</button>;
}

/** Üst çubuktaki para: para gelince sayı tırmanır, "+X ₺" ve altınlar uçar */
function ParaGostergesi({ deger }: { deger: number }) {
  const [gosterilen, setGosterilen] = useState(deger);
  const [ucanlar, setUcanlar] = useState<{ id: number; miktar: number }[]>([]);
  const onceki = useRef(deger);
  const sayac = useRef(0);
  useEffect(() => {
    const fark = deger - onceki.current;
    const bas = onceki.current;
    onceki.current = deger;
    if (Math.abs(fark) < 1) { setGosterilen(deger); return; }
    if (fark > 0) {
      const id = ++sayac.current;
      setUcanlar((u) => [...u.slice(-3), { id, miktar: fark }]);
      setTimeout(() => setUcanlar((u) => u.filter((x) => x.id !== id)), 1600);
    }
    // sayı 0,6 saniyede yeni değere tırmanır
    const t0 = performance.now();
    let raf = 0;
    const adim = (t: number) => {
      const k = Math.min(1, (t - t0) / 600);
      setGosterilen(bas + fark * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(adim);
    };
    raf = requestAnimationFrame(adim);
    return () => cancelAnimationFrame(raf);
  }, [deger]);
  return (
    <span class="para-gosterge" title="İşletme paran">
      💰 {tl(gosterilen)}
      {ucanlar.map((u) => (
        <span key={u.id} class="para-ucan">
          +{tl(u.miktar)}
          <i class="altin a1">🪙</i><i class="altin a2">🪙</i><i class="altin a3">🪙</i>
        </span>
      ))}
    </span>
  );
}
