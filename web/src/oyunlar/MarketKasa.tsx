import { useEffect, useRef, useState } from "preact/hooks";
import type { Ctx } from "../app";
import type { Mal } from "../api";
import { MAL_EMOJI, TABAN, tl } from "../ui";
import { gonderKuyrugu } from "./kuyruk";

// Market kasa mini oyunu.
// Müşteri sepetini banda koyar. Her ürüne dokunup okut, sonra müşteri parayı verir:
// doğru para üstünü seç. Yanlış para üstü kasa açığı (%10) demek. Rafta olmayan ürünü isteyen müşteri üzülüp gider.

const SATILAN: Mal[] = ["ekmek", "sut", "yumurta", "domates", "patates", "yogurt", "simit", "peynir", "un", "bal", "tereyag"];
const YUZLER = ["🧑", "👩", "👨", "👵", "👴", "🧔", "👧", "👱‍♀️", "🧕", "👨‍🦳"];
const SABIR_SN = 30;

type Urun = { mal: Mal; okundu: boolean };
type Musteri = { yuz: string; urunler: Urun[]; geldi: number; odeme?: { verilen: number; secenekler: number[] }; eksik?: Mal };

export function MarketKasa({ c, bitir }: { c: Ctx; bitir: () => void }) {
  const { d } = c;
  const i = d.isletmeler.market;
  const sinir: number = d.ayar.market_canli?.[i.seviye] ?? 30;
  const kalan = Math.max(0, sinir - (d.kasaba.gunluk?.canli_musteri ?? 0));
  const vergi = d.kasaba.vergi;
  const fiyat = (m: Mal) => Math.round(TABAN[m] * d.ayar.kar_markup * (i.veri.fiyat?.[m] ?? 1) * 100) / 100;

  const [, ciz] = useState(0);
  const o = useRef({
    sira: [] as Musteri[],
    stok: { ...i.stok } as Record<string, number>,
    kalanMusteri: Math.min(10 + 2 * i.seviye, kalan),
    sonraki: performance.now() + 600,
    musteri: 0, kazanc: 0, kizgin: 0, yanlis: 0, eksik: 0,
    bitti: false, sebep: "", uyari: "", uyariT: 0, bip: 0,
  });
  const uyar = (m: string) => { o.current.uyari = m; o.current.uyariT = performance.now(); };
  const kuyruk = useRef(gonderKuyrugu(c, "kasa", /yetişemiyor/, uyar)).current;

  const yeniMusteri = (an: number): Musteri => {
    const s = o.current;
    const n = 2 + Math.floor(Math.random() * 4);
    const urunler: Urun[] = [];
    let eksik: Mal | undefined;
    for (let k = 0; k < n; k++) {
      const m = SATILAN[Math.floor(Math.random() * (Math.random() < 0.85 ? 7 : SATILAN.length))];
      const rezerve = urunler.filter((u) => u.mal === m).length + s.sira.reduce((t, x) => t + x.urunler.filter((u) => u.mal === m).length, 0);
      if ((s.stok[m] ?? 0) - rezerve < 1) { eksik = m; continue; }
      urunler.push({ mal: m, okundu: false });
    }
    return { yuz: YUZLER[Math.floor(Math.random() * YUZLER.length)], urunler, geldi: an, eksik: urunler.length ? undefined : eksik };
  };

  useEffect(() => {
    const id = setInterval(() => {
      const s = o.current;
      const an = performance.now();
      if (!s.bitti) {
        if (an >= s.sonraki && s.kalanMusteri > 0 && s.sira.length < 4) {
          s.sira.push(yeniMusteri(an));
          s.kalanMusteri--;
          s.sonraki = an + 2500 + Math.random() * 2500;
        }
        // rafta hiçbir şey bulamayan üzgün müşteri hemen gider
        const ilk = s.sira[0];
        if (ilk?.eksik && an - ilk.geldi > 2200) { s.sira.shift(); s.eksik++; }
        const once = s.sira.length;
        s.sira = s.sira.filter((m, n) => n === 0 && m.odeme ? true : an - m.geldi < SABIR_SN * 1000 + n * 6000);
        s.kizgin += once - s.sira.length;
        if (s.kalanMusteri <= 0 && !s.sira.length) {
          s.bitti = true;
          s.sebep = Object.values(s.stok).every((x) => x < 1) ? "Raflar boşaldı!" : "Vardiya bitti.";
        }
      }
      ciz((x) => x + 1);
    }, 150);
    return () => clearInterval(id);
  }, []);

  const s = o.current;
  const an = performance.now();
  const m = s.sira[0];
  const toplam = m ? Math.round(m.urunler.filter((u) => u.okundu).reduce((t, u) => t + fiyat(u.mal), 0) * 100) / 100 : 0;

  const okut = (n: number) => {
    if (!m || m.odeme) return;
    const u = m.urunler[n];
    if (u.okundu) return;
    u.okundu = true; s.bip = performance.now();
    if (m.urunler.every((x) => x.okundu)) {
      const tutar = Math.round(m.urunler.reduce((t, x) => t + fiyat(x.mal), 0) * 100) / 100;
      const banknot = [10, 20, 50, 100, 200].find((b) => b >= tutar + 0.01 && (b - tutar > 3 || b >= 200)) ?? 200;
      const dogru = Math.round((banknot - tutar) * 100) / 100;
      const yanlislar = [dogru + 10, Math.max(0, dogru - 5), dogru + 5, Math.max(0, dogru - 10)].filter((x) => x !== dogru);
      const secenekler = [dogru, yanlislar[Math.floor(Math.random() * 2)], yanlislar[2 + Math.floor(Math.random() * 2)]].sort(() => Math.random() - 0.5);
      m.odeme = { verilen: banknot, secenekler };
    }
  };
  const paraUstu = (x: number) => {
    if (!m?.odeme) return;
    const tutar = m.urunler.reduce((t, u) => t + fiyat(u.mal), 0);
    const yanlis = Math.abs(x - (m.odeme.verilen - tutar)) > 0.01;
    const sepet: Record<string, number> = {};
    m.urunler.forEach((u) => { sepet[u.mal] = (sepet[u.mal] ?? 0) + 1; s.stok[u.mal] = (s.stok[u.mal] ?? 0) - 1; });
    s.musteri++; s.kazanc += tutar * (yanlis ? 0.9 : 1) * (1 - vergi);
    if (yanlis) { s.yanlis++; uyar("Yanlış para üstü! Kasa açık verdi."); }
    kuyruk.ekle({ sepet, yanlis });
    s.sira.shift();
  };

  if (kalan <= 0 && !s.musteri) return <div class="servis-bos">Bugünkü kasa vardiyan bitti. Yarın tekrar açabilirsin. <button class="ana" onClick={bitir}>Tamam</button></div>;

  return (
    <div class="servis market-oyun">
      <div class="servis-ust">
        <span>🧾 {s.musteri} müşteri</span>
        <span>💰 {tl(s.kazanc)}</span>
        <span>😠 {s.kizgin + s.eksik}</span>
        <span>🚪 {s.kalanMusteri} geliyor</span>
      </div>

      <div class="kasa-sira">
        {s.sira.slice(1).map((x) => {
          const sabir = Math.max(0, 1 - (an - x.geldi) / (SABIR_SN * 1000 + 6000));
          return <span key={x.geldi} class="sira-kisi">{x.yuz}<i class="sabir" style={{ width: `${sabir * 100}%`, background: sabir > 0.4 ? "#4caf50" : "#c4513b" }} /></span>;
        })}
        {s.sira.length <= 1 && <small class="soluk">Sırada kimse yok</small>}
      </div>

      <div class="kasa">
        {m ? (
          <>
            <div class="kasa-musteri">
              <span class="kasa-yuz">{m.yuz}</span>
              {m.eksik ? <span class="balon-yazi">{MAL_EMOJI[m.eksik]} yok mu? 😞</span>
                : m.odeme ? <span class="balon-yazi">💵 {tl(m.odeme.verilen)} veriyor</span>
                : <span class="balon-yazi">Okutur musun?</span>}
            </div>
            <div class="bant">
              {m.urunler.map((u, n) => (
                <button key={n} class={"bant-urun" + (u.okundu ? " okundu" : "")} onClick={() => okut(n)}>
                  <span>{MAL_EMOJI[u.mal]}</span><small>{tl(fiyat(u.mal))}</small>
                </button>
              ))}
            </div>
            <div class={"ekran" + (an - s.bip < 200 ? " bip" : "")}>TOPLAM <b>{tl(toplam)}</b></div>
            {m.odeme && (
              <div class="para-ustu">
                <small>Para üstü ne kadar?</small>
                <div class="dugmeler">
                  {m.odeme.secenekler.map((x) => <button key={x} onClick={() => paraUstu(x)}>{tl(x)}</button>)}
                </div>
              </div>
            )}
          </>
        ) : <div class="kasa-bos soluk">Kasa boş, müşteri bekleniyor…</div>}
      </div>

      <div class="raflar-mini">
        {SATILAN.map((x) => <span key={x} class={(s.stok[x] ?? 0) < 3 ? "az" : ""}>{MAL_EMOJI[x]} {Math.max(0, Math.floor(s.stok[x] ?? 0))}</span>)}
      </div>

      {s.uyari && an - s.uyariT < 2500 && <div class="servis-uyari">{s.uyari}</div>}

      {s.bitti && (
        <div class="servis-son">
          <h3>{s.sebep}</h3>
          <p>{s.musteri} müşteriye baktın, {tl(s.kazanc)} kazandın.</p>
          {s.yanlis > 0 && <p class="soluk">{s.yanlis} kez yanlış para üstü verdin.</p>}
          {s.eksik > 0 && <p class="soluk">{s.eksik} müşteri aradığını rafta bulamadı. Stoğu artır!</p>}
          {s.kizgin > 0 && <p class="soluk">{s.kizgin} müşteri sırada beklemekten sıkıldı.</p>}
          {kuyruk.bekleyen() > 0 && <p class="soluk">Kasaya işleniyor…</p>}
          <button class="ana" disabled={kuyruk.bekleyen() > 0} onClick={bitir}>Kasayı kapat</button>
        </div>
      )}
      {!s.bitti && <button class="kucuk ikincil servis-cik" onClick={() => { if (kuyruk.bekleyen() === 0) bitir(); else uyar("Kasaya işleniyor, bir saniye…"); }}>Kasayı kapat</button>}
    </div>
  );
}
