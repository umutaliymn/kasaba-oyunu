import { useEffect, useRef, useState } from "preact/hooks";
import type { Ctx } from "../app";
import type { Mal } from "../api";
import { tl } from "../ui";

// Restoran canlı servis mini oyunu.
// Müşteri masaya oturur, sipariş balonu çıkar. Yemeği ocakta pişir, tabağı al, doğru masaya götür.
// Hızlı servis = bahşiş. Sabrı biten müşteri kızıp gider. Ocakta unutulan yemek yanar.
// Para ve malzeme sunucuda işlenir (eylem "servis"); burada sadece oyunun akışı var.

export const YEMEK_EMOJI: Record<string, string> = { menemen: "🍳", tost: "🥪", kahvalti: "🍽️", corba: "🥣", ayran: "🥛", patates: "🍟", pide: "🫓" };
const PISME_SN: Record<string, number> = { ayran: 2, tost: 3, menemen: 5, patates: 5, corba: 6, kahvalti: 7, pide: 8 };
const YUZLER = ["🧑", "👩", "👨", "👵", "👴", "🧔", "👧", "👦", "👱‍♀️", "🧕"];
const SABIR_SN = 32;
const YANMA_SN = 10;

type Musteri = { yuz: string; yemek: string; geldi: number; durum: "bekliyor" | "yiyor" | "kizgin" | "mutlu"; t: number; yazi?: string };
type Ocak = { yemek: string; basla: number; durum: "pisiyor" | "hazir" | "yandi" } | null;
type Gonderi = { tabaklar?: { yemek: string; bahsis: number }[]; yanik?: string[] };

export function RestoranServis({ c, bitir }: { c: Ctx; bitir: () => void }) {
  const { d } = c;
  const i = d.isletmeler.restoran;
  const yemekler: Record<string, any> = d.ayar.yemekler;
  const menu: string[] = (i.veri.menu ?? []).filter((y: string) => yemekler[y]);
  const masaSay = Math.min(8, 3 + i.seviye);
  const ocakSay = Math.min(5, 2 + Math.floor(i.seviye / 2));
  const gunlukSinir: number = d.ayar.restoran_masa[i.seviye];
  const kalanCanli = Math.max(0, gunlukSinir - (d.kasaba.gunluk?.canli_porsiyon ?? 0));
  const vergi = d.kasaba.vergi;

  const [, ciz] = useState(0);
  const o = useRef({
    masalar: Array.from({ length: masaSay }, () => null as Musteri | null),
    ocaklar: Array.from({ length: ocakSay }, () => null as Ocak),
    tepsi: [] as string[],
    stok: { ...i.stok } as Record<string, number>,
    kalanMusteri: Math.min(10 + 2 * i.seviye, kalanCanli),
    sonraki: performance.now() + 1200,
    servis: 0, kazanc: 0, kizgin: 0, yanik: 0,
    bitti: false, sebep: "",
    kuyruk: [] as Gonderi[], gonderiyor: false, uyari: "", uyariT: 0,
  });

  const yapilabilir = (y: string, stok = o.current.stok) =>
    Object.entries(yemekler[y].malzeme as Record<string, number>).every(([m, n]) => (stok[m] ?? 0) >= n - 0.0001);
  const uyar = (m: string) => { o.current.uyari = m; o.current.uyariT = performance.now(); };

  // Sunucuya sırayla gönder; mutfak hız sınırına takılırsa bekleyip tekrar dene
  const gonder = (g: Gonderi) => { o.current.kuyruk.push(g); isle(); };
  const isle = async () => {
    const s = o.current;
    if (s.gonderiyor || !s.kuyruk.length) return;
    s.gonderiyor = true;
    const g = s.kuyruk[0];
    try {
      await c.sessiz("servis", g);
      s.kuyruk.shift();
    } catch (err: any) {
      if (/yetişemiyor/.test(err.message)) { await new Promise((r) => setTimeout(r, 4200)); }
      else { s.kuyruk.shift(); uyar(err.message); }
    }
    s.gonderiyor = false;
    if (s.kuyruk.length) isle();
  };

  useEffect(() => {
    const id = setInterval(() => {
      const s = o.current;
      const an = performance.now();
      if (!s.bitti) {
        // yeni müşteri
        if (an >= s.sonraki && s.kalanMusteri > 0) {
          const bos = s.masalar.map((m, n) => (m ? -1 : n)).filter((n) => n >= 0);
          // pişen ve tepsideki tabakları da hesaba katarak yapılabilecek yemekler
          const secenek = menu.filter((y) => yapilabilir(y) || s.tepsi.includes(y) || s.ocaklar.some((x) => x?.yemek === y && x.durum !== "yandi"));
          if (!secenek.length) {
            if (!s.masalar.some(Boolean)) { s.bitti = true; s.sebep = "Malzeme bitti! Çiftlik ya da Depo'dan malzeme iste."; }
          } else if (bos.length) {
            const n = bos[Math.floor(Math.random() * bos.length)];
            s.masalar[n] = { yuz: YUZLER[Math.floor(Math.random() * YUZLER.length)], yemek: secenek[Math.floor(Math.random() * secenek.length)], geldi: an, durum: "bekliyor", t: an };
            s.kalanMusteri--;
          }
          s.sonraki = an + 3500 + Math.random() * 3000 - i.seviye * 250;
        }
        // müşteriler
        s.masalar.forEach((m, n) => {
          if (!m) return;
          if (m.durum === "bekliyor" && an - m.geldi > SABIR_SN * 1000) { m.durum = "kizgin"; m.t = an; m.yazi = "😠"; s.kizgin++; }
          else if (m.durum === "yiyor" && an - m.t > 3500) { m.durum = "mutlu"; m.t = an; }
          else if ((m.durum === "kizgin" || m.durum === "mutlu") && an - m.t > 1600) s.masalar[n] = null;
        });
        // ocaklar
        s.ocaklar.forEach((x) => {
          if (!x) return;
          const sure = (PISME_SN[x.yemek] ?? 5) * 1000;
          if (x.durum === "pisiyor" && an - x.basla > sure) x.durum = "hazir";
          if (x.durum === "hazir" && an - x.basla > sure + YANMA_SN * 1000) x.durum = "yandi";
        });
        if (s.kalanMusteri <= 0 && !s.masalar.some(Boolean)) { s.bitti = true; s.sebep = "Servis bitti, salon boşaldı."; }
      }
      ciz((x) => x + 1);
    }, 150);
    return () => clearInterval(id);
  }, []);

  const s = o.current;
  const an = performance.now();

  const pisir = (y: string) => {
    const bos = s.ocaklar.findIndex((x) => !x);
    if (bos < 0) return uyar("Bütün ocaklar dolu.");
    if (!yapilabilir(y)) return uyar("Bu yemeğe malzeme kalmadı.");
    for (const [m, n] of Object.entries(yemekler[y].malzeme as Record<string, number>)) s.stok[m] = (s.stok[m] ?? 0) - n;
    s.ocaklar[bos] = { yemek: y, basla: performance.now(), durum: "pisiyor" };
  };
  const ocagaDokun = (n: number) => {
    const x = s.ocaklar[n];
    if (!x || x.durum === "pisiyor") return;
    if (x.durum === "yandi") { s.ocaklar[n] = null; s.yanik++; gonder({ yanik: [x.yemek] }); return; }
    if (s.tepsi.length >= 2) return uyar("Tepsin dolu, önce servis et.");
    s.tepsi.push(x.yemek); s.ocaklar[n] = null;
  };
  const masayaDokun = (n: number) => {
    const m = s.masalar[n];
    if (!m || m.durum !== "bekliyor") return;
    const t = s.tepsi.indexOf(m.yemek);
    if (t < 0) return uyar(s.tepsi.length ? "Bu masa başka yemek istiyor." : `Önce ${yemekler[m.yemek].ad} pişir.`);
    s.tepsi.splice(t, 1);
    const sabir = Math.max(0, 1 - (performance.now() - m.geldi) / (SABIR_SN * 1000));
    const bahsis = Math.round(Math.min(0.5, sabir * 0.6) * 100) / 100;
    const tutar = yemekler[m.yemek].fiyat * (1 + bahsis) * (1 - vergi);
    m.durum = "yiyor"; m.t = performance.now(); m.yazi = bahsis >= 0.3 ? `+${tl(tutar)} 😍` : `+${tl(tutar)}`;
    s.servis++; s.kazanc += tutar;
    gonder({ tabaklar: [{ yemek: m.yemek, bahsis }] });
  };

  if (!menu.length) return <div class="servis-bos">Önce menüye yemek ekle.</div>;
  if (kalanCanli <= 0 && !s.servis) return <div class="servis-bos">Bugünkü masa kapasiten doldu. Yarın tekrar servis açabilirsin. <button class="ana" onClick={bitir}>Tamam</button></div>;

  return (
    <div class="servis">
      <div class="servis-ust">
        <span>🧾 {s.servis} servis</span>
        <span>💰 {tl(s.kazanc)}</span>
        <span>😠 {s.kizgin}</span>
        <span>🚪 {s.kalanMusteri} sırada</span>
      </div>

      <div class="salon">
        {s.masalar.map((m, n) => {
          const sabir = m && m.durum === "bekliyor" ? Math.max(0, 1 - (an - m.geldi) / (SABIR_SN * 1000)) : 1;
          const istedigiElde = m?.durum === "bekliyor" && s.tepsi.includes(m.yemek);
          return (
            <button key={n} class={"masa" + (istedigiElde ? " hazir" : "") + (m?.durum === "kizgin" ? " kizgin" : "")} onClick={() => masayaDokun(n)}>
              {m ? (
                <>
                  <span class={"musteri " + m.durum}>{m.yuz}</span>
                  {m.durum === "bekliyor" && (
                    <span class="balon">{YEMEK_EMOJI[m.yemek] ?? "🍲"}
                      <i class="sabir" style={{ width: `${sabir * 100}%`, background: sabir > 0.5 ? "#4caf50" : sabir > 0.25 ? "#f2c14e" : "#c4513b" }} />
                    </span>
                  )}
                  {m.durum === "yiyor" && <span class="tabak">{YEMEK_EMOJI[m.yemek]}</span>}
                  {m.yazi && m.durum !== "bekliyor" && <span class="ucan">{m.yazi}</span>}
                </>
              ) : <span class="bos-masa">·</span>}
              <span class="masa-ust" />
            </button>
          );
        })}
      </div>

      <div class="tepsi">🫴 Tepsi: {s.tepsi.length ? s.tepsi.map((y, n) => <span key={n} class="tepsi-tabak">{YEMEK_EMOJI[y]}</span>) : <small class="soluk">boş</small>}</div>

      <div class="mutfak">
        <div class="ocaklar">
          {s.ocaklar.map((x, n) => {
            const sure = x ? (PISME_SN[x.yemek] ?? 5) * 1000 : 1;
            const ilerleme = x ? Math.min(1, (an - x.basla) / sure) : 0;
            return (
              <button key={n} class={"ocak " + (x?.durum ?? "bos")} onClick={() => ocagaDokun(n)}>
                {x ? <>
                  <span class="ocak-yemek">{x.durum === "yandi" ? "🔥" : YEMEK_EMOJI[x.yemek]}</span>
                  {x.durum === "pisiyor" && <i class="pisme" style={{ width: `${ilerleme * 100}%` }} />}
                  <small>{x.durum === "pisiyor" ? "pişiyor" : x.durum === "hazir" ? "AL!" : "yandı, temizle"}</small>
                </> : <small class="soluk">boş ocak</small>}
              </button>
            );
          })}
        </div>
        <div class="tarifler">
          {menu.map((y) => {
            const adet = Math.floor(Math.min(...Object.entries(yemekler[y].malzeme as Record<string, number>).map(([m, n]) => (s.stok[m as Mal] ?? 0) / n)));
            return (
              <button key={y} class="tarif" disabled={adet < 1} onClick={() => pisir(y)}>
                <span>{YEMEK_EMOJI[y]}</span>
                <small>{yemekler[y].ad}</small>
                <small class="soluk">{adet} porsiyon · {PISME_SN[y] ?? 5} sn</small>
              </button>
            );
          })}
        </div>
      </div>

      {s.uyari && an - s.uyariT < 2500 && <div class="servis-uyari">{s.uyari}</div>}

      {s.bitti && (
        <div class="servis-son">
          <h3>{s.sebep}</h3>
          <p>{s.servis} tabak servis ettin, {tl(s.kazanc)} kazandın.</p>
          {s.kizgin > 0 && <p class="soluk">{s.kizgin} müşteri beklemekten sıkılıp gitti.</p>}
          {s.yanik > 0 && <p class="soluk">{s.yanik} tabak yandı.</p>}
          {s.kuyruk.length > 0 && <p class="soluk">Kasaya işleniyor…</p>}
          <button class="ana" disabled={s.kuyruk.length > 0} onClick={bitir}>Mutfaktan çık</button>
        </div>
      )}
      {!s.bitti && <button class="kucuk ikincil servis-cik" onClick={() => { if (s.kuyruk.length === 0) bitir(); else uyar("Kasaya işleniyor, bir saniye…"); }}>Servisi kapat</button>}
    </div>
  );
}
