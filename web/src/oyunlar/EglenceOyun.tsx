import { useEffect, useRef, useState } from "preact/hooks";
import type { Ctx } from "../app";
import { tl } from "../ui";
import { gonderKuyrugu } from "./kuyruk";

// Eğlence canlı mini oyunu.
// Kapıda sıra bekleyen ziyaretçiler hangi oyuncağa/filme gitmek istediğini gösterir.
// Ziyaretçiye dokun → istediği yere oturur. Dolunca (ya da istediğinde) "Başlat".
// Tam dolu başlatılan tur %25 bonus getirir. Çıkanların bir kısmı büfeye uğrar.
// Lunaparkta oyuncaklar ara sıra bozulur: tamir için dokun.

type Cazibe = { ad: string; emoji: string; kap: number; sn: number };
const CAZIBELER: Record<string, Cazibe[]> = {
  lunapark: [
    { ad: "Atlıkarınca", emoji: "🎠", kap: 6, sn: 6 },
    { ad: "Dönme dolap", emoji: "🎡", kap: 8, sn: 9 },
    { ad: "Hız treni", emoji: "🎢", kap: 4, sn: 5 },
  ],
  sinema: [
    { ad: "Aksiyon", emoji: "🦸", kap: 8, sn: 10 },
    { ad: "Komedi", emoji: "😂", kap: 6, sn: 8 },
    { ad: "Korku", emoji: "👻", kap: 5, sn: 7 },
  ],
};
const YUZLER = ["🧑", "👩", "👨", "👵", "👴", "🧔", "👧", "👦", "👱‍♀️", "🧕", "🧒"];
const SABIR_SN = 22;
const BUFE_SN = 12;

type Ziyaretci = { yuz: string; hedef: number; geldi: number };
type Durak = { binen: string[]; basla: number | null; bozuk: number; dolu: boolean };
type Bufeci = { yuz: string; geldi: number; urun: string };
const BUFE_EMOJI: Record<string, string> = { patlamis: "🍿", tost: "🥪", ayran: "🥛" };

export function EglenceOyun({ c, bitir }: { c: Ctx; bitir: () => void }) {
  const { d } = c;
  const i = d.isletmeler.eglence;
  const mekan: string = i.veri.mekan ?? "sinema";
  const m = d.ayar.mekanlar[mekan];
  const lunapark = mekan === "lunapark";
  const cazibeler = (CAZIBELER[mekan] ?? CAZIBELER.sinema).slice(0, Math.min(3, 1 + i.seviye));
  const gunlukSinir = Math.floor(m.kapasite * d.ayar.eglence_sv[i.seviye]);
  const kalan = Math.max(0, gunlukSinir - (d.kasaba.gunluk?.canli_ziyaretci ?? 0));
  const bilet = m.bilet * (i.veri.bilet ?? 1);
  const vergi = d.kasaba.vergi;
  const bufe: Record<string, { ad: string; fiyat: number; malzeme: Record<string, number> }> = d.ayar.bufe ?? {};
  const bufeUrun = Object.keys(bufe);

  const [, ciz] = useState(0);
  const o = useRef({
    sira: [] as Ziyaretci[],
    duraklar: cazibeler.map((): Durak => ({ binen: [], basla: null, bozuk: 0, dolu: false })),
    bufe: [] as Bufeci[],
    stok: { ...i.stok } as Record<string, number>,
    kalanZiyaretci: Math.min(24 + 6 * i.seviye, kalan),
    sonraki: performance.now() + 800,
    misafir: 0, kazanc: 0, kizgin: 0, bufeSatis: 0, bufeKacan: 0,
    bitti: false, sebep: "", uyari: "", uyariT: 0,
  });
  const uyar = (mesaj: string) => { o.current.uyari = mesaj; o.current.uyariT = performance.now(); };
  const kuyruk = useRef(gonderKuyrugu(c, "etkinlik", /yetişemiyor/, uyar)).current;

  useEffect(() => {
    const id = setInterval(() => {
      const s = o.current;
      const an = performance.now();
      if (!s.bitti) {
        if (an >= s.sonraki && s.kalanZiyaretci > 0 && s.sira.length < 6) {
          s.sira.push({ yuz: YUZLER[Math.floor(Math.random() * YUZLER.length)], hedef: Math.floor(Math.random() * cazibeler.length), geldi: an });
          s.kalanZiyaretci--;
          s.sonraki = an + 1600 + Math.random() * 1600;
        }
        // sabrı biten gider
        const once = s.sira.length;
        s.sira = s.sira.filter((z) => an - z.geldi < SABIR_SN * 1000);
        s.kizgin += once - s.sira.length;
        const bOnce = s.bufe.length;
        s.bufe = s.bufe.filter((b) => an - b.geldi < BUFE_SN * 1000);
        s.bufeKacan += bOnce - s.bufe.length;
        // turlar
        s.duraklar.forEach((dr, n) => {
          if (dr.basla === null || an - dr.basla < cazibeler[n].sn * 1000) return;
          const kisi = dr.binen.length;
          const bonus = dr.dolu ? 0.25 : 0;
          s.misafir += kisi;
          s.kazanc += kisi * bilet * (1 + bonus) * (1 - vergi);
          kuyruk.ekle({ kisi, bonus });
          dr.binen.forEach((yuz) => { if (Math.random() < 0.45 && bufeUrun.length) s.bufe.push({ yuz, geldi: an, urun: bufeUrun[Math.floor(Math.random() * bufeUrun.length)] }); });
          dr.binen = []; dr.basla = null; dr.dolu = false;
          if (lunapark && Math.random() < 0.15) dr.bozuk = 3;
        });
        const mesgul = s.sira.length || s.bufe.length || s.duraklar.some((x) => x.binen.length);
        if (s.kalanZiyaretci <= 0 && !mesgul) { s.bitti = true; s.sebep = lunapark ? "Lunapark kapandı, günün turu bitti." : "Son seans bitti."; }
      }
      ciz((x) => x + 1);
    }, 150);
    return () => clearInterval(id);
  }, []);

  const s = o.current;
  const an = performance.now();

  const ziyaretciyeDokun = (n: number) => {
    const z = s.sira[n];
    const dr = s.duraklar[z.hedef];
    if (dr.bozuk) return uyar(`${cazibeler[z.hedef].ad} bozuk, önce tamir et.`);
    if (dr.basla !== null) return uyar(lunapark ? "Tur devam ediyor, bitince bindir." : "Film başladı, bir sonraki seansa.");
    if (dr.binen.length >= cazibeler[z.hedef].kap) return uyar("Yer kalmadı, başlat!");
    dr.binen.push(z.yuz);
    s.sira.splice(n, 1);
  };
  const baslat = (n: number) => {
    const dr = s.duraklar[n];
    if (!dr.binen.length || dr.basla !== null || dr.bozuk) return;
    dr.dolu = dr.binen.length >= cazibeler[n].kap;
    dr.basla = performance.now();
  };
  const tamir = (n: number) => { const dr = s.duraklar[n]; if (dr.bozuk) dr.bozuk--; };
  const bufeSat = (n: number) => {
    const b = s.bufe[n];
    const tarif = bufe[b.urun];
    if (!Object.entries(tarif.malzeme).every(([m, k]) => (s.stok[m] ?? 0) >= k)) return uyar(`${tarif.ad} için malzeme bitti!`);
    for (const [m, k] of Object.entries(tarif.malzeme)) s.stok[m] = (s.stok[m] ?? 0) - k;
    s.bufe.splice(n, 1);
    s.bufeSatis++; s.kazanc += tarif.fiyat * (1 - vergi);
    kuyruk.ekle({ kisi: 0, bufe: 1, urun: b.urun });
  };


  if (kalan <= 0 && !s.misafir) return <div class="servis-bos">Bugünkü kapasiten doldu. Yarın tekrar açabilirsin. <button class="ana" onClick={bitir}>Tamam</button></div>;

  return (
    <div class={"servis eglence-oyun " + mekan}>
      <div class="servis-ust">
        <span>🎟️ {s.misafir} misafir</span>
        <span>💰 {tl(s.kazanc)}</span>
        <span>😠 {s.kizgin}</span>
        <span>🚪 {s.kalanZiyaretci} geliyor</span>
      </div>

      <div class="duraklar">
        {cazibeler.map((cz, n) => {
          const dr = s.duraklar[n];
          const ilerleme = dr.basla !== null ? Math.min(1, (an - dr.basla) / (cz.sn * 1000)) : 0;
          return (
            <div key={n} class={"durak" + (dr.basla !== null ? " calisiyor" : "") + (dr.bozuk ? " bozuk" : "")}>
              <div class="durak-bas">
                <span class={"durak-emoji" + (dr.basla !== null ? " don" : "")}>{cz.emoji}</span>
                <b>{cz.ad}</b>
                <small>{dr.binen.length}/{cz.kap}</small>
              </div>
              <div class="koltuklar">
                {Array.from({ length: cz.kap }, (_, k) => <span key={k} class={"koltuk" + (dr.binen[k] ? " dolu" : "")}>{dr.binen[k] ?? ""}</span>)}
              </div>
              {dr.bozuk ? (
                <button class="kucuk tamir" onClick={() => tamir(n)}>🔧 Tamir et ({dr.bozuk})</button>
              ) : dr.basla !== null ? (
                <div class="durak-ilerleme"><i style={{ width: `${ilerleme * 100}%` }} /></div>
              ) : (
                <button class={"kucuk" + (dr.binen.length >= cz.kap ? " tam-dolu" : "")} disabled={!dr.binen.length} onClick={() => baslat(n)}>
                  ▶ {lunapark ? "Turu başlat" : "Filmi başlat"}{dr.binen.length >= cz.kap ? " (+%25)" : ""}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div class="kapi-baslik">🚪 Kapıda bekleyenler <small class="soluk">(dokun, istediği yere geçsin)</small></div>
      <div class="kapi-sira">
        {s.sira.length ? s.sira.map((z, n) => {
          const sabir = Math.max(0, 1 - (an - z.geldi) / (SABIR_SN * 1000));
          return (
            <button key={z.geldi} class="ziyaretci" onClick={() => ziyaretciyeDokun(n)}>
              <span class="z-yuz">{z.yuz}</span>
              <span class="z-istek">{cazibeler[z.hedef].emoji}</span>
              <i class="sabir" style={{ width: `${sabir * 100}%`, background: sabir > 0.5 ? "#4caf50" : sabir > 0.25 ? "#f2c14e" : "#c4513b" }} />
            </button>
          );
        }) : <small class="soluk">Kimse yok.</small>}
      </div>

      <div class="kapi-baslik">🥪 Büfe <small class="soluk">{Math.floor(s.stok.misir ?? 0)} 🌽 · {Math.floor(s.stok.ekmek ?? 0)} 🍞 · {Math.floor(s.stok.peynir ?? 0)} 🧀 · {Math.floor(s.stok.yogurt ?? 0)} 🥣</small></div>
      <div class="kapi-sira">
        {s.bufe.length ? s.bufe.map((b, n) => (
          <button key={b.geldi + n} class="ziyaretci" onClick={() => bufeSat(n)}>
            <span class="z-yuz">{b.yuz}</span><span class="z-istek">{BUFE_EMOJI[b.urun] ?? "🥪"}</span>
            <i class="sabir" style={{ width: `${Math.max(0, 1 - (an - b.geldi) / (BUFE_SN * 1000)) * 100}%`, background: "#f2c14e" }} />
          </button>
        )) : <small class="soluk">Büfe sakin.</small>}
      </div>

      {s.uyari && an - s.uyariT < 2500 && <div class="servis-uyari">{s.uyari}</div>}

      {s.bitti && (
        <div class="servis-son">
          <h3>{s.sebep}</h3>
          <p>{s.misafir} misafir ağırladın, büfede {s.bufeSatis} satış yaptın. Toplam {tl(s.kazanc)}.</p>
          {s.kizgin > 0 && <p class="soluk">{s.kizgin} kişi sırada beklemekten sıkılıp gitti.</p>}
          {s.bufeKacan > 0 && <p class="soluk">{s.bufeKacan} kişi büfede bekleyip vazgeçti.</p>}
          {kuyruk.bekleyen() > 0 && <p class="soluk">Kasaya işleniyor…</p>}
          <button class="ana" disabled={kuyruk.bekleyen() > 0} onClick={bitir}>Kapat</button>
        </div>
      )}
      {!s.bitti && <button class="kucuk ikincil servis-cik" onClick={() => { if (kuyruk.bekleyen() === 0) bitir(); else uyar("Kasaya işleniyor, bir saniye…"); }}>Mekanı kapat</button>}
    </div>
  );
}
