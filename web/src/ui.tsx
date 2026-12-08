import { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Mal, Rol } from "./api";

export const ROLLER: Rol[] = ["ciftlik", "depo", "market", "restoran", "eglence", "belediye"];
export const ROL_AD: Record<Rol, string> = {
  ciftlik: "Çiftlik", depo: "Depo ve Nakliye", market: "Market", restoran: "Restoran", eglence: "Eğlence", belediye: "Belediye",
};
export const ROL_KISA: Record<Rol | "gumruk" | "proje", string> = {
  ciftlik: "Çiftlik", depo: "Depo", market: "Market", restoran: "Restoran", eglence: "Eğlence", belediye: "Belediye", gumruk: "Kapı (satışa)", proje: "Şantiye",
};
export const ROL_EMOJI: Record<Rol | "gumruk" | "proje", string> = {
  ciftlik: "🚜", depo: "🚚", market: "🛒", restoran: "🍽️", eglence: "🎡", belediye: "🏛️", gumruk: "🛃", proje: "🏗️",
};
export const ROL_ACIKLAMA: Record<Rol, string> = {
  ciftlik: "Tarla ek, hayvan besle; mandıra ve değirmende peynir, yoğurt, tereyağı ve un yap.",
  depo: "Siparişleri kamyonla taşı. Her taşımadan ücret al.",
  market: "Rafları doldur, fırında ekmek ve simit pişir, kasada satış yap.",
  restoran: "Mutfağı büyüt, menüye yeni yemekler ekle, müşterilere servis yap.",
  eglence: "Sinema ya da lunapark işlet, turist çek, büfe sat.",
  belediye: "Konut ve hizmet yap, vergiyi belirle, vatandaş kartlarına karar ver.",
};
export const MALLAR: Mal[] = ["bugday", "misir", "domates", "patates", "sut", "yumurta", "bal", "un", "peynir", "yogurt", "tereyag", "ekmek", "simit"];
export const MAL_AD: Record<Mal, string> = {
  bugday: "Buğday", misir: "Mısır", domates: "Domates", patates: "Patates", sut: "Süt", yumurta: "Yumurta", bal: "Bal",
  un: "Un", peynir: "Peynir", yogurt: "Yoğurt", tereyag: "Tereyağı", ekmek: "Ekmek", simit: "Simit",
};
export const MAL_EMOJI: Record<Mal, string> = {
  bugday: "🌾", misir: "🌽", domates: "🍅", patates: "🥔", sut: "🥛", yumurta: "🥚", bal: "🍯",
  un: "🌫️", peynir: "🧀", yogurt: "🥣", tereyag: "🧈", ekmek: "🍞", simit: "🥯",
};
export const TABAN: Record<Mal, number> = {
  bugday: 3, misir: 3, domates: 5, patates: 4, sut: 6, yumurta: 5, bal: 30, un: 6, peynir: 25, yogurt: 10, tereyag: 40, ekmek: 7, simit: 6,
};

export const tl = (n: number) => `${Math.round(n).toLocaleString("tr-TR")} ₺`;
export const sayi = (n: number | undefined) => Math.floor(n ?? 0).toLocaleString("tr-TR");
export const mal = (m: Mal) => `${MAL_EMOJI[m]} ${MAL_AD[m]}`;

// Sunucu saati ile telefon saati arasındaki farkı tutar
let saatFarki = 0;
export const saatAyarla = (sunucu: string) => { saatFarki = new Date(sunucu).getTime() - Date.now(); };
export const simdi = () => Date.now() + saatFarki;

export function useSaniye() {
  const [, setT] = useState(0);
  useEffect(() => { const i = setInterval(() => setT((x) => x + 1), 1000); return () => clearInterval(i); }, []);
}

export function kalanYazi(bitis: string) {
  const ms = new Date(bitis).getTime() - simdi();
  if (ms <= 0) return "hazır";
  const s = Math.ceil(ms / 1000);
  const sa = Math.floor(s / 3600), dk = Math.floor((s % 3600) / 60), sn = s % 60;
  if (sa > 0) return `${sa} sa ${dk} dk`;
  if (dk > 0) return `${dk} dk ${sn} sn`;
  return `${sn} sn`;
}
export const hazirMi = (bitis: string) => new Date(bitis).getTime() <= simdi();

export function oncekiZaman(z: string) {
  const dk = Math.floor((simdi() - new Date(z).getTime()) / 60000);
  if (dk < 1) return "az önce";
  if (dk < 60) return `${dk} dk önce`;
  const sa = Math.floor(dk / 60);
  if (sa < 24) return `${sa} sa önce`;
  return `${Math.floor(sa / 24)} gün önce`;
}

export function Kutu(p: { baslik?: ComponentChildren; children: ComponentChildren; sag?: ComponentChildren }) {
  return (
    <section class="kutu">
      {(p.baslik || p.sag) && <div class="kutu-bas"><h3>{p.baslik}</h3>{p.sag}</div>}
      {p.children}
    </section>
  );
}

export function Cubuk(p: { deger: number; renk?: string; etiket?: string }) {
  const y = Math.max(0, Math.min(1, p.deger));
  return (
    <div class="cubuk" title={p.etiket}>
      <div style={{ width: `${y * 100}%`, background: p.renk ?? (y > 0.7 ? "#3f8f4e" : y > 0.4 ? "#e0a530" : "#c4513b") }} />
    </div>
  );
}

export function Adet(p: { deger: number; set: (n: number) => void; min?: number; max?: number; adim?: number }) {
  const adim = p.adim ?? 10, min = p.min ?? 1, max = p.max ?? 9999;
  const ayar = (n: number) => p.set(Math.max(min, Math.min(max, Math.round(n))));
  return (
    <div class="adet">
      <button class="kucuk" onClick={() => ayar(p.deger - adim)}>−</button>
      <input type="number" inputMode="numeric" value={p.deger} onInput={(e) => ayar(Number((e.target as HTMLInputElement).value) || min)} />
      <button class="kucuk" onClick={() => ayar(p.deger + adim)}>+</button>
    </div>
  );
}

export function Stok(p: { stok: Partial<Record<Mal, number>>; bos?: string }) {
  const var_ = MALLAR.filter((m) => (p.stok[m] ?? 0) >= 1);
  if (!var_.length) return <p class="soluk">{p.bos ?? "Depo boş."}</p>;
  return (
    <div class="stok">
      {var_.map((m) => <span key={m} class="rozet">{MAL_EMOJI[m]} {sayi(p.stok[m])}</span>)}
    </div>
  );
}
