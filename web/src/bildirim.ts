// Telefona bildirim: sipariş gelince, tarla/atölye hazır olunca, haftalık hedef tutunca.
// Uygulama açıkken ya da arka planda çalışırken çalışır (sunucudan "push" yok).
import type { Durum } from "./api";
import { MAL_AD, ROL_KISA } from "./ui";

const ANAHTAR = "kasaba_bildirim";
export const bildirimDestek = () => "Notification" in window && "serviceWorker" in navigator;
export const bildirimAcik = () => bildirimDestek() && Notification.permission === "granted" && localStorage.getItem(ANAHTAR) !== "0";

let kayit: ServiceWorkerRegistration | null = null;
export async function swKaydet() {
  if (!("serviceWorker" in navigator)) return;
  try { kayit = await navigator.serviceWorker.register("./sw.js"); } catch { /* sessiz */ }
}

export async function bildirimIzni(): Promise<boolean> {
  if (!bildirimDestek()) return false;
  await swKaydet();
  const s = await Notification.requestPermission();
  localStorage.setItem(ANAHTAR, s === "granted" ? "1" : "0");
  return s === "granted";
}
export function bildirimKapat() { localStorage.setItem(ANAHTAR, "0"); }

const gorulen = new Set<string>(JSON.parse(sessionStorage.getItem("kasaba_gorulen") ?? "[]"));
function yeni(id: string) {
  if (gorulen.has(id)) return false;
  gorulen.add(id);
  sessionStorage.setItem("kasaba_gorulen", JSON.stringify([...gorulen].slice(-300)));
  return true;
}

async function goster(baslik: string, govde: string, etiket: string) {
  if (!bildirimAcik() || document.visibilityState === "visible") return;
  if (!kayit) await swKaydet();
  const ikon = import.meta.env.BASE_URL + "ikon-192.png";
  try { await kayit?.showNotification(baslik, { body: govde, tag: etiket, icon: ikon, badge: ikon }); }
  catch { try { new Notification(baslik, { body: govde, icon: ikon }); } catch { /* sessiz */ } }
}

/** Her durum yenilemesinde çağrılır; ilk çağrıda sadece mevcut olanları "görüldü" sayar */
let ilk = true;
export function bildirimKontrol(d: Durum) {
  const benim = new Set(d.ben.roller);
  const simdi = Date.now();
  const olaylar: [string, string, string][] = [];
  for (const s of d.siparisler) {
    if (s.durum === "acik" && s.satici && benim.has(s.satici) && yeni("sip" + s.id))
      olaylar.push(["📦 Yeni sipariş", `${ROL_KISA[s.alici]} senden ${s.miktar} ${MAL_AD[s.mal]} istiyor.`, "siparis"]);
    if (s.durum === "hazir" && benim.has("depo") && yeni("hzr" + s.id))
      olaylar.push(["🚚 Taşınacak yük var", `${s.miktar} ${MAL_AD[s.mal]} kamyon bekliyor.`, "depo"]);
  }
  for (const i of d.isler) if (benim.has(i.rol) && new Date(i.bitis).getTime() <= simdi && yeni("is" + i.id))
    olaylar.push([i.tur === "tarla" ? "🌾 Tarla hazır" : "🏭 Üretim bitti", i.tur === "tarla" ? "Hasat zamanı!" : `${i.miktar} ${i.mal} hazır.`, "is"]);
  if (benim.has("belediye")) for (const k of d.kartlar) if (k.secilen === null && yeni("kart" + k.id))
    olaylar.push(["🏛️ Vatandaş kapıda", k.baslik, "kart"]);
  const o = d.kasaba.olay as any;
  if (o?.tur && !o.bitti && yeni("olay" + o.baslangic)) olaylar.push([`⚠️ ${o.ad}`, `${o.metin}`, "olay"]);
  for (const m of d.mesajlar ?? []) if (!m.ben && yeni("msj" + m.id)) olaylar.push([`💬 ${m.ad}`, m.metin, "mesaj"]);
  const h = d.kasaba.hafta;
  if (h?.tamam && yeni("hafta" + h.no)) olaylar.push(["🎉 Haftalık hedef tuttu!", "Kasabada bayram var.", "hafta"]);
  if (ilk) { ilk = false; return; }
  // aynı türden çok olay varsa tek bildirim
  const tur = new Map<string, [string, string, string]>();
  for (const o of olaylar) tur.set(o[2], tur.has(o[2]) ? [o[0], "Bakman gereken birkaç şey var.", o[2]] : o);
  for (const [b, g, e] of tur.values()) void goster(b, g, e);
}
