import { useEffect, useRef, useState } from "preact/hooks";
import type { Ctx } from "../app";
import { Sahne3D, type SahneAyar } from "./motor";
import type { Rol } from "../api";
import { enerjiBirim, enerjiSimdi, sonrakiEnerjiDk } from "../enerji";
import { tl } from "../ui";

/** Bir rol oyununun ortak yaşam döngüsü: sahneyi kurar, oyun durumunu (Ctx) her yoklamada iletir. */
export interface RolOyunu {
  guncelle(c: Ctx): void;
  dur(): void;
  hud(): { rozetler: string[]; mesaj?: string; dugmeler?: { yazi: string; fn: () => void; kapali?: boolean }[]; ilerleme?: Record<string, number>; afis?: string };
}

export function OyunEkrani({ c, kur, ayar, yukseklik, vardiya }: {
  c: Ctx;
  /** Kapasiteyle çalışan rol: oyuncu "başlat" deyince canlı müşteri gelir, enerji harcar */
  vardiya?: Rol;
  kur: (s: Sahne3D, c: Ctx, uyar: (m: string) => void) => Promise<RolOyunu>;
  ayar: SahneAyar;
  yukseklik?: string;
}) {
  const kanvas = useRef<HTMLCanvasElement>(null);
  const katman = useRef<HTMLDivElement>(null);
  const oyun = useRef<RolOyunu | null>(null);
  const [hazir, setHazir] = useState(false);
  const [hata, setHata] = useState("");
  const [uyari, setUyari] = useState("");
  const [, ciz] = useState(0);
  const sahne = useRef<Sahne3D | null>(null);
  const [acik, setAcik] = useState(!vardiya);
  const [reklam, setReklam] = useState(0);
  const cRef = useRef(c);
  cRef.current = c;

  useEffect(() => {
    let s: Sahne3D | null = null, bitti = false;
    let uyariZaman: any;
    const uyar = (m: string) => { setUyari(m); clearTimeout(uyariZaman); uyariZaman = setTimeout(() => setUyari(""), 3500); };
    try {
      s = new Sahne3D(kanvas.current!, katman.current!, ayar);
      s.acik = !vardiya;
      sahne.current = s;
    } catch {
      setHata("Bu cihazda 3D açılamadı.");
      return;
    }
    kur(s, cRef.current, uyar).then((o) => {
      if (bitti) { o.dur(); return; }
      oyun.current = o; setHazir(true);
    }).catch((e) => { console.error(e); setHata("Sahne yüklenemedi: " + e.message); });
    const hudZaman = setInterval(() => ciz((n) => n + 1), 300);
    return () => { bitti = true; clearInterval(hudZaman); oyun.current?.dur(); oyun.current = null; s?.dur(); };
  }, []);

  useEffect(() => { oyun.current?.guncelle(c); if (ayar.disari) sahne.current?.mevsim(c.d.kasaba.mevsim ?? ""); }, [c.d]);

  const h = oyun.current?.hud();
  const birim = vardiya ? enerjiBirim(c, vardiya) : 1;
  // enerji bitince vardiya kendiliğinden kapanır; içerideki müşteriler işini bitirir
  const [ozet, setOzet] = useState(false);
  const ac = (v: boolean) => { setAcik(v); if (sahne.current) sahne.current.acik = v; };
  const bitir = () => {
    ac(false); setOzet(true);
    // bekleyen tabaklar/müşteriler sunucuya ulaşsın, sonra yıldızları ve XP'yi al
    setTimeout(() => cRef.current.sessiz("vardiya_bitir", {}).catch(() => {}), 2600);
  };
  // enerji bitince vardiya kendiliğinden kapanır; içerideki müşteriler işini bitirir, özet gösterilir
  useEffect(() => { if (vardiya && acik && birim <= 0) bitir(); }, [birim <= 0, acik]);
  const baslat = () => { c.sessiz("vardiya_baslat", { rol: vardiya }).catch(() => {}); setOzet(false); ac(true); };
  const en = c.d.ben.enerji;
  const vd = en?.vardiya;
  const vKazanc = vd?.rol === vardiya ? Math.round(vd?.kazanc ?? 0) : 0;
  const reklamIzle = () => {
    setReklam(15);
    const i = setInterval(() => setReklam((n) => {
      if (n <= 1) { clearInterval(i); c.e("reklam", {}, "Vardiya kazancın ikiye katlandı! 🎉"); return 0; }
      return n - 1;
    }), 1000);
  };
  const birimAd = vardiya === "restoran" ? "tabak" : vardiya === "eglence" ? "misafir" : "müşteri";
  const HEDEF_AD: Record<string, string> = { n: birimAd, kombo: "kombo", mukemmel: "mükemmel" };
  const hedefler: { tur: string; hedef: number }[] = vd?.rol === vardiya ? vd?.hedef ?? [] : [];
  const deger = (tur: string) => Math.max(h?.ilerleme?.[tur] ?? 0, Number(vd?.[tur] ?? 0));
  return (
    <div class="s3-kap" style={yukseklik ? { height: yukseklik } : undefined}>
      <canvas ref={kanvas} />
      <div class="s3-katman" ref={katman} />
      {!hazir && !hata && <div class="s3-yukleniyor">Yükleniyor…</div>}
      {hata && <div class="s3-yukleniyor">{hata}</div>}
      {h && (
        <div class="s3-ust">
          {h.rozetler.map((r) => <span class="s3-rozet" key={r}>{r}</span>)}
        </div>
      )}
      {vardiya && hazir && acik && hedefler.length > 0 && (
        <div class="s3-hedefler">
          {hedefler.map((x, i) => {
            const v = deger(x.tur), tamam = v >= x.hedef;
            return <span key={i} class={tamam ? "tamam" : ""}>{tamam ? "⭐" : "☆"} {Math.min(v, x.hedef)}/{x.hedef} {HEDEF_AD[x.tur] ?? x.tur}</span>;
          })}
        </div>
      )}
      {h?.afis && <div class="s3-afis">{h.afis}</div>}
      {(uyari || h?.mesaj) && <div class="s3-mesaj">{uyari || h?.mesaj}</div>}
      {vardiya && hazir && acik && <button class="kucuk ikincil s3-kapat" onClick={bitir}>⏸ Vardiyayı bitir</button>}
      {vardiya && hazir && !acik && (
        <div class="s3-vardiya">
          {reklam > 0 ? (
            <div class="s3-reklam"><b>📺 Reklam</b><small>Deneme sürümü: burada kısa bir reklam oynayacak.</small><b class="buyuk">{reklam}</b></div>
          ) : ozet && (vKazanc > 0 || vd?.bitti) ? (
            <>
              <b>Vardiya bitti! 🎉</b>
              {vd?.bitti ? <div class="ozet-yildiz">{[0, 1, 2].map((i) => <span key={i} class={i < (vd.yildiz ?? 0) ? "dolu" : ""} style={{ animationDelay: `${i * 0.25}s` }}>★</span>)}</div>
                : hedefler.length > 0 && <small class="soluk">Yıldızlar hesaplanıyor…</small>}
              {hedefler.length > 0 && <div class="ozet-hedef">{hedefler.map((x, i) => <span key={i}>{Number(vd?.[x.tur] ?? 0) >= x.hedef ? "⭐" : "☆"} {x.hedef} {HEDEF_AD[x.tur] ?? x.tur}</span>)}</div>}
              <div class="ozet-satir"><span>💰 {tl(vKazanc)}</span><span>👥 {Math.round(vd?.n ?? 0)} {birimAd}</span></div>
              {vd?.bitti && <small>✨ +{vd.xp} XP · Usta {vd.usta}. seviye{(vd.usta ?? 1) > (vd.usta_once ?? 1) ? " 🎉 Seviye atladın!" : ""}</small>}
              {vd?.kat ? <small>📺 Reklamla +{tl(vd?.ek ?? 0)} kazandın.</small>
                : en && en.reklam_kalan > 0 && <button class="ana" onClick={reklamIzle}>📺 Reklam izle, kazancı ikiye katla (+{tl(Math.min(vKazanc, en.reklam_tavan))})</button>}
              <button class="kucuk ikincil" onClick={() => setOzet(false)}>Tamam</button>
            </>
          ) : (
            <>
              <b>{birim > 0 ? "Vardiyaya sen geç" : "Enerjin bitti ⚡"}</b>
              <small>{birim > 0 ? "İşletmen kendi halinde çalışıyor. Müşterilere kendin bakarsan daha çok kazanırsın, her müşteri enerji harcar." : "İşletmen kendi halinde çalışmaya devam ediyor. Enerji zamanla dolar."}</small>
              {en && <div class="enerji-cubuk"><i style={{ width: `${Math.min(100, enerjiSimdi(c) / en.max * 100)}%` }} /><span>⚡ {Math.floor(enerjiSimdi(c))}/{en.max}</span></div>}
              {birim > 0
                ? <button class="ana" onClick={baslat}>▶ Vardiyayı başlat</button>
                : <small class="soluk">Sonraki ⚡ {sonrakiEnerjiDk(c)} dk içinde</small>}
            </>
          )}
        </div>
      )}
      {h?.dugmeler?.length ? (
        <div class="s3-alt">
          {h.dugmeler.map((b) => <button key={b.yazi} class="ana kucuk" disabled={b.kapali} onClick={b.fn}>{b.yazi}</button>)}
        </div>
      ) : null}
    </div>
  );
}

/** Sunucuya giden mini-oyun olaylarını toplayıp sırayla gönderir; hız sınırına takılırsa bekler. */
export class Gonderici<T> {
  private liste: T[] = [];
  private calisiyor = false;
  constructor(private gonder: (x: T) => Promise<void>, private yavasla: RegExp, private hata: (m: string, x: T) => void, private bekleMs = 2500) {}
  ekle(x: T) { this.liste.push(x); this.isle(); }
  get bekleyen() { return this.liste.length; }
  get ogeler() { return this.liste; }
  private async isle() {
    if (this.calisiyor || !this.liste.length) return;
    this.calisiyor = true;
    try {
      await this.gonder(this.liste[0]);
      this.liste.shift();
    } catch (err: any) {
      if (this.yavasla.test(err.message)) await new Promise((r) => setTimeout(r, this.bekleMs));
      else { const x = this.liste.shift()!; this.hata(err.message, x); }
    }
    this.calisiyor = false;
    if (this.liste.length) this.isle();
  }
}
