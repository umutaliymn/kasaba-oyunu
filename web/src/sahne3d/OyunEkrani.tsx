import { useEffect, useRef, useState } from "preact/hooks";
import type { Ctx } from "../app";
import { Sahne3D, type SahneAyar } from "./motor";

/** Bir rol oyununun ortak yaşam döngüsü: sahneyi kurar, oyun durumunu (Ctx) her yoklamada iletir. */
export interface RolOyunu {
  guncelle(c: Ctx): void;
  dur(): void;
  hud(): { rozetler: string[]; mesaj?: string; dugmeler?: { yazi: string; fn: () => void; kapali?: boolean }[] };
}

export function OyunEkrani({ c, kur, ayar, yukseklik }: {
  c: Ctx;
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
  const cRef = useRef(c);
  cRef.current = c;

  useEffect(() => {
    let s: Sahne3D | null = null, bitti = false;
    let uyariZaman: any;
    const uyar = (m: string) => { setUyari(m); clearTimeout(uyariZaman); uyariZaman = setTimeout(() => setUyari(""), 3500); };
    try {
      s = new Sahne3D(kanvas.current!, katman.current!, ayar);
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

  useEffect(() => { oyun.current?.guncelle(c); }, [c.d]);

  const h = oyun.current?.hud();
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
      {(uyari || h?.mesaj) && <div class="s3-mesaj">{uyari || h?.mesaj}</div>}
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
