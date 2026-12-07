import { useEffect, useRef, useState } from "preact/hooks";
import type { Ctx } from "../app";
import { tl } from "../ui";

// Belediye'nin kasaba haritası: boş arsaya dokunup konut ya da hizmet binası kur.
// Vatandaşlar haritada şikayet balonu çıkarır (çukur, lamba, çöp, su). Dokunup ekip gönder: küçük masraf, mutluluk artar.

const EN = 6, BOY = 8;
const BINA: Record<string, { emoji: string; ad: string }> = {
  konut: { emoji: "🏘️", ad: "Konut bloğu" },
  okul: { emoji: "🏫", ad: "Okul" },
  saglik: { emoji: "🏥", ad: "Sağlık ocağı" },
  enerji: { emoji: "⚡", ad: "Trafo ve su" },
  park: { emoji: "🌳", ad: "Park" },
};
const SIKAYETLER = [
  { emoji: "🕳️", yazi: "Yolda çukur var!" },
  { emoji: "💡", yazi: "Sokak lambası yanmıyor" },
  { emoji: "🗑️", yazi: "Çöpler toplanmadı" },
  { emoji: "🚰", yazi: "Su borusu patladı" },
  { emoji: "🐕", yazi: "Sokak köpekleri aç" },
];
const SIKAYET_SN = 25;

type Hucre = { x: number; y: number; tur: string };

export function BelediyeHarita({ c }: { c: Ctx }) {
  const { d, e } = c;
  const k = d.kasaba;
  const kayitli: Hucre[] = d.isletmeler.belediye.veri.harita ?? [];
  // Konumu kaydedilmemiş eski binaları boş arsalara yerleştir (sadece görünüm)
  const binalar: Hucre[] = [...kayitli];
  const dolu = (x: number, y: number) => binalar.some((b) => b.x === x && b.y === y);
  const bosYer = () => { for (let y = 0; y < BOY; y++) for (let x = 0; x < EN; x++) if (!dolu(x, y)) return { x, y }; return null; };
  const ekle = (tur: string, n: number) => { for (let i = 0; i < n; i++) { const p = bosYer(); if (p) binalar.push({ ...p, tur }); } };
  ekle("konut", Math.max(0, k.konut - kayitli.filter((b) => b.tur === "konut").length));
  ekle("okul", Math.max(0, k.hizmet - kayitli.filter((b) => b.tur !== "konut").length));

  const [secili, setSecili] = useState<{ x: number; y: number } | null>(null);
  const [, ciz] = useState(0);
  const sikayet = useRef<{ x: number; y: number; tur: number; t: number }[]>([]);
  const sonraki = useRef(performance.now() + 3000);
  const kalanSikayet = Math.max(0, (d.ayar.sikayet_gunluk ?? 12) - (k.gunluk?.sikayet ?? 0));

  useEffect(() => {
    const id = setInterval(() => {
      const an = performance.now();
      sikayet.current = sikayet.current.filter((s) => an - s.t < SIKAYET_SN * 1000);
      if (an > sonraki.current && sikayet.current.length < 3 && kalanSikayet - sikayet.current.length > 0 && binalar.length) {
        const b = binalar[Math.floor(Math.random() * binalar.length)];
        if (!sikayet.current.some((s) => s.x === b.x && s.y === b.y)) sikayet.current.push({ x: b.x, y: b.y, tur: Math.floor(Math.random() * SIKAYETLER.length), t: an });
        sonraki.current = an + 6000 + Math.random() * 8000;
      }
      ciz((x) => x + 1);
    }, 500);
    return () => clearInterval(id);
  }, [kalanSikayet, binalar.length]);

  const hucreDokun = async (x: number, y: number) => {
    const s = sikayet.current.find((q) => q.x === x && q.y === y);
    if (s) {
      if (await e("sikayet", {}, `Ekip gönderildi: ${SIKAYETLER[s.tur].yazi.toLowerCase()} çözüldü 👍`)) sikayet.current = sikayet.current.filter((q) => q !== s);
      return;
    }
    if (!dolu(x, y)) setSecili({ x, y });
  };
  const insa = async (tur: string) => {
    if (!secili) return;
    const ok = tur === "konut"
      ? await e("konut", { ...secili }, `Konut yapıldı (+${d.ayar.konut_kisi ?? 70} kişi)`)
      : await e("hizmet", { ...secili, bina: tur }, `${BINA[tur].ad} açıldı`);
    if (ok) setSecili(null);
  };

  return (
    <div class="harita-kutu">
      <div class="harita" style={{ gridTemplateColumns: `repeat(${EN}, 1fr)` }}>
        {Array.from({ length: EN * BOY }, (_, n) => {
          const x = n % EN, y = Math.floor(n / EN);
          const b = binalar.find((q) => q.x === x && q.y === y);
          const s = sikayet.current.find((q) => q.x === x && q.y === y);
          const sec = secili?.x === x && secili?.y === y;
          return (
            <button key={n} class={"arsa" + (b ? " yapili" : "") + (sec ? " secili" : "") + (s ? " sikayetli" : "")} onClick={() => hucreDokun(x, y)}>
              {b ? BINA[b.tur]?.emoji ?? "🏢" : sec ? "📍" : ""}
              {s && <span class="sikayet-balon">{SIKAYETLER[s.tur].emoji}</span>}
            </button>
          );
        })}
      </div>
      {sikayet.current.length > 0 && <p class="kucuk-yazi"><b>📣 {SIKAYETLER[sikayet.current[0].tur].yazi}</b> · balona dokun, ekip gitsin ({tl(d.ayar.sikayet_maliyet ?? 25)}).</p>}
      {secili ? (
        <div class="insa-menu">
          <b>Bu arsaya ne yapalım?</b>
          <button disabled={k.kasa < k.konut_maliyet} onClick={() => insa("konut")}>🏘️ Konut · +{d.ayar.konut_kisi ?? 70} kişi · {tl(k.konut_maliyet)}</button>
          {(["okul", "saglik", "enerji", "park"] as const).map((t) => (
            <button key={t} class="ikincil" disabled={k.kasa < k.hizmet_maliyet} onClick={() => insa(t)}>{BINA[t].emoji} {BINA[t].ad} · +30 kişiye hizmet · {tl(k.hizmet_maliyet)}</button>
          ))}
          <button class="kucuk ikincil" onClick={() => setSecili(null)}>Vazgeç</button>
        </div>
      ) : <small class="soluk">Boş arsaya dokunup inşa et. Bugün {kalanSikayet} şikayete daha ekip gönderebilirsin.</small>}
    </div>
  );
}
