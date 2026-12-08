// Kriz olayları, hava, bölge ligi, kasaba sohbeti, rozetler ve sezon özeti
import { useEffect, useRef, useState } from "preact/hooks";
import type { Ctx } from "../app";
import type { Durum, Hava, Olay } from "../api";
import { Cubuk, Kutu, ROL_EMOJI, kalanYazi, oncekiZaman, sayi, simdi } from "../ui";

export const HAVA: Record<Hava, { emoji: string; ad: string; etki: string }> = {
  gunes: { emoji: "☀️", ad: "Güneşli", etki: "Eğlenceye %10 fazla kişi gelir." },
  bulut: { emoji: "⛅", ad: "Bulutlu", etki: "Sıradan bir gün." },
  yagmur: { emoji: "🌧️", ad: "Yağmurlu", etki: "Tarlalar kendiliğinden sulanır, eğlence biraz boş." },
  kar: { emoji: "❄️", ad: "Karlı", etki: "Kamyonlar %30 yavaş, eğlenceye daha az kişi gelir." },
};

export function aktifOlay(d: Durum): Olay | null {
  const o = d.kasaba.olay as Olay;
  if (!o?.tur || o.bitti || new Date(o.bitis).getTime() <= simdi()) return null;
  return o;
}

/** Her ekranın üstünde: süren kriz ve herkesin katkısı */
export function OlayBandi({ d }: { d: Durum }) {
  const o = aktifOlay(d);
  const [acik, setAcik] = useState(false);
  if (!o) return null;
  return (
    <div class="olay-bandi" onClick={() => setAcik(!acik)}>
      <div class="satir"><b>⚠️ {o.ad}</b><small>{sayi(o.ilerleme)}/{sayi(o.hedef)} · {kalanYazi(o.bitis)}</small></div>
      <Cubuk deger={o.ilerleme / o.hedef} renk="#e0a530" />
      {acik && <p>{o.metin} Hedef: <b>{sayi(o.hedef)} {o.hedef_ad}</b>. Tutarsa kasabaya yardım parası ve mutluluk gelir; tutmazsa halk kırılır.</p>}
    </div>
  );
}

export function Lig({ d }: { d: Durum }) {
  const sira = d.lig.findIndex((x) => x.ben) + 1;
  return (
    <Kutu baslik="🏆 Bölge ligi" sag={sira ? <small class="soluk">{sira}. sıradasınız</small> : undefined}>
      {d.lig.slice(0, 10).map((x, i) => (
        <div key={x.ad + i} class={"satir lig-satir" + (x.ben ? " ben" : "")}>
          <span>{i < 3 ? ["🥇", "🥈", "🥉"][i] : `${i + 1}.`} {x.ad}{x.bot ? <small class="soluk"> (bölge)</small> : null}</span>
          <span class="sag-yazi">⭐ {sayi(x.puan)} <small class="soluk">· 👥 {sayi(x.nufus)}</small></span>
        </div>
      ))}
      <p class="soluk kucuk-yazi">Puan = nüfus × mutluluk ÷ 10 + servet ÷ 50. Sezon sonunda ilk üç kasaba altın, gümüş ve bronz kupa alır.</p>
    </Kutu>
  );
}

const HAZIR: Record<string, string[]> = {
  genel: ["👍 Tamam, hallediyorum", "🙏 Teşekkürler!", "🎉 Harika iş!", "⏳ Birazdan bakarım"],
  ciftlik: ["🌾 Un hazır, isteyen?", "🥛 Bol süt var"],
  depo: ["🚚 Kamyon yola çıkıyor", "📦 Yük bekleyen var mı?"],
  market: ["🍞 Un lazım!", "🥛 Süt lazım!", "🥚 Yumurta lazım!"],
  restoran: ["🍅 Domates lazım!", "🧀 Peynir lazım!", "🍞 Ekmek lazım!"],
  eglence: ["🌽 Mısır lazım!", "🍞 Ekmek lazım!"],
  belediye: ["🏠 Yeni konut yapıyorum", "📣 Şikayetlere bakıyorum"],
};

export const okunmamis = (d: Durum) => {
  const son = Number(localStorage.getItem("kasaba_sohbet_son") ?? 0);
  return d.mesajlar.filter((m) => !m.ben && m.id > son).length;
};

export function Sohbet({ c }: { c: Ctx }) {
  const { d } = c;
  const [metin, setMetin] = useState("");
  const liste = useRef<HTMLDivElement>(null);
  const sonId = d.mesajlar[d.mesajlar.length - 1]?.id ?? 0;
  useEffect(() => {
    localStorage.setItem("kasaba_sohbet_son", String(sonId));
    if (liste.current) liste.current.scrollTop = liste.current.scrollHeight;
  }, [sonId]);
  const gonder = async (m: string) => { if (m.trim() && (await c.e("mesaj", { metin: m.trim() }))) setMetin(""); };
  const hazir = [...new Set([...d.ben.roller.flatMap((r) => HAZIR[r] ?? []), ...HAZIR.genel])];
  return (
    <Kutu baslik="💬 Kasaba sohbeti">
      <div class="sohbet" ref={liste}>
        {d.mesajlar.length === 0 && <p class="soluk kucuk-yazi">Henüz mesaj yok. Arkadaşlarına ne lazım olduğunu yaz.</p>}
        {d.mesajlar.map((m) => (
          <div key={m.id} class={"mesaj" + (m.ben ? " ben" : "")}>
            {!m.ben && <small><b>{m.rol ? ROL_EMOJI[m.rol] : "👤"} {m.ad}</b></small>}
            <span>{m.metin}</span>
            <small class="soluk">{oncekiZaman(m.zaman)}</small>
          </div>
        ))}
      </div>
      <div class="hazir-istek">{hazir.map((h) => <button key={h} class="kucuk ikincil" onClick={() => gonder(h)}>{h}</button>)}</div>
      <form class="sohbet-yaz" onSubmit={(e) => { e.preventDefault(); gonder(metin); }}>
        <input value={metin} maxLength={200} placeholder="Mesaj yaz…" onInput={(e) => setMetin((e.target as HTMLInputElement).value)} />
        <button class="ana kucuk" type="submit">Gönder</button>
      </form>
    </Kutu>
  );
}

// Rozetler: oyuncunun yaptığı işlerin sayısından
const ROZETLER: { emoji: string; ad: string; eylem: string[]; esik: number }[] = [
  { emoji: "🌱", ad: "İlk hasat", eylem: ["hasat"], esik: 1 },
  { emoji: "🌾", ad: "Usta çiftçi", eylem: ["hasat"], esik: 50 },
  { emoji: "🐄", ad: "Çoban", eylem: ["hayvan_topla"], esik: 40 },
  { emoji: "🧀", ad: "Usta üretici", eylem: ["atolye"], esik: 30 },
  { emoji: "🚚", ad: "Yol ustası", eylem: ["gonder"], esik: 30 },
  { emoji: "🧾", ad: "Kasa canavarı", eylem: ["kasa"], esik: 200 },
  { emoji: "🍽️", ad: "Hızlı garson", eylem: ["servis"], esik: 100 },
  { emoji: "🎡", ad: "Şovmen", eylem: ["etkinlik"], esik: 50 },
  { emoji: "📣", ad: "Halkın adamı", eylem: ["sikayet"], esik: 30 },
  { emoji: "🗳️", ad: "Başkan", eylem: ["kart"], esik: 20 },
  { emoji: "📋", ad: "Görev avcısı", eylem: ["gorev_al"], esik: 20 },
  { emoji: "🤝", ad: "Tüccar", eylem: ["siparis_kabul", "gumruk_sat", "siparis_ac"], esik: 25 },
  { emoji: "⬆️", ad: "Girişimci", eylem: ["yukselt", "gelistir"], esik: 10 },
  { emoji: "🏗️", ad: "İnşaatçı", eylem: ["proje_bagis", "proje_mal", "proje_sec"], esik: 5 },
  { emoji: "📣", ad: "Kampanyacı", eylem: ["kampanya"], esik: 3 },
  { emoji: "🎉", ad: "Festivalci", eylem: ["festival"], esik: 3 },
  { emoji: "💬", ad: "Sohbet ustası", eylem: ["mesaj"], esik: 30 },
];
export function rozetler(ist: Record<string, number> = {}) {
  return ROZETLER.map((r) => {
    const v = r.eylem.reduce((t, e) => t + (ist[e] ?? 0), 0);
    return { ...r, v, var: v >= r.esik };
  });
}

export function Oyuncular({ d }: { d: Durum }) {
  const [secili, setSecili] = useState<string | null>(null);
  return (
    <Kutu baslik="👥 Oyuncular ve rozetler">
      {d.oyuncular.map((o) => {
        const rz = rozetler(o.istatistik);
        const kazanilan = rz.filter((r) => r.var);
        return (
          <div key={o.ad} class="oyuncu" onClick={() => setSecili(secili === o.ad ? null : o.ad)}>
            <div class="satir">
              <span><b>{o.ad}</b>{o.ben ? <small class="soluk"> (sen)</small> : null} {o.roller.map((r) => ROL_EMOJI[r]).join(" ")}</span>
              <small class="soluk">{oncekiZaman(o.son_gorulme)}</small>
            </div>
            <div class="rozetler">{kazanilan.length ? kazanilan.map((r) => <span key={r.ad} title={r.ad}>{r.emoji}</span>) : <small class="soluk">Henüz rozet yok</small>}</div>
            {secili === o.ad && (
              <div class="rozet-liste">
                {rz.map((r) => <div key={r.ad} class={"satir" + (r.var ? "" : " soluk")}><span>{r.emoji} {r.ad}</span><small>{Math.min(r.v, r.esik)}/{r.esik}</small></div>)}
              </div>
            )}
          </div>
        );
      })}
      <p class="soluk kucuk-yazi">Bir oyuncuya dokun, tüm rozetleri ve ilerlemesini gör.</p>
    </Kutu>
  );
}

/** Sezon: 28 gün. Bitince kasabanın hikayesi, sıralama ve en çok çalışan oyuncu */
export function Sezon({ d }: { d: Durum }) {
  const k = d.kasaba;
  const sezon = k.sezon_gun || 28;
  const g = d.gunler;
  if (k.gun <= sezon) {
    return <p class="soluk kucuk-yazi sezon-yazi">🗓️ Sezon: {k.gun}/{sezon}. gün · sezon sonunda kasabanın hikayesi ve lig sıralaması çıkar.</p>;
  }
  const ilk = g[0], enIyi = g.reduce((a, b) => (b.puan > a.puan ? b : a), g[0] ?? { gun: 0, puan: 0, nufus: 0 } as any);
  const enKalabalik = Math.max(...g.map((x) => x.nufus), k.nufus);
  const sira = d.lig.findIndex((x) => x.ben) + 1;
  const toplam = (o: Durum["oyuncular"][number]) => Object.values(o.istatistik ?? {}).reduce((a, b) => a + b, 0);
  const oyuncular = [...d.oyuncular].filter((o) => toplam(o) > 0).sort((a, b) => toplam(b) - toplam(a));
  return (
    <Kutu baslik="🏁 Sezon bitti!">
      <p class="sezon-baslik">{k.ad} bölgede <b>{sira}. oldu</b>{sira === 1 ? " ve altın kupayı aldı! 🏆" : sira === 2 ? " ve gümüş kupayı aldı! 🥈" : sira === 3 ? " ve bronz kupayı aldı! 🥉" : "."}</p>
      <div class="izgara-2">
        <div><small class="soluk">Son puan</small><b>⭐ {sayi(k.puan)}</b></div>
        <div><small class="soluk">En iyi gün</small><b>{enIyi?.gun}. gün · {sayi(enIyi?.puan)}</b></div>
        <div><small class="soluk">Nüfus</small><b>{ilk?.nufus ?? 50} → {sayi(enKalabalik)}</b></div>
        <div><small class="soluk">Mutluluk</small><b>{Math.round(k.mutluluk)}</b></div>
      </div>
      {oyuncular.length > 0 && <h4>Kasabanın kahramanları</h4>}
      {oyuncular.map((o, i) => (
        <div key={o.ad} class="satir"><span>{i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : "•"} {o.ad}</span>
          <small>{rozetler(o.istatistik).filter((r) => r.var).map((r) => r.emoji).join("")} · {sayi(toplam(o))} iş</small></div>
      ))}
      <p class="soluk kucuk-yazi">Kasaba oynamaya devam edebilir. Yeni sezon için yeni bir kasaba kurabilirsiniz.</p>
    </Kutu>
  );
}
