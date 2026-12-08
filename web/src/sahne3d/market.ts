import { enerjiBirim } from "../enerji";
// Market 3D işletme oyunu: müşteriler raflardan sepete ürün alır, kasada sıraya girer.
// Kasaya sen bakarsın (dokun → okut), kasiyer tutarsan diğer kasalar kendi çalışır.
// Fırında ekmek ve simit pişer. Raflar, kasa bandı, soğutucu, vitrin geliştirilir.
import * as THREE from "three";
import type { Ctx } from "../app";
import type { Mal } from "../api";
import { MAL_AD, MAL_EMOJI, TABAN, kalanYazi, hazirMi, tl } from "../ui";
import { gelisimSeviye } from "../ekranlar/gelisim";
import { esyaEtki, kademeCarpan, kademeEtiketi, kademeGoz, kademeHiz } from "../ekranlar/kademe";
import { Balon, Karakter, Sahne3D, V, model, onyukle, rastgele, simitModel, miktarSor } from "./motor";
import { Gonderici, type RolOyunu } from "./OyunEkrani";

const MS = 1.4; // Kenney mini market ölçeği
const KAPI: [number, number] = [3.3, 6.2];
const SABIR = 40;
// Raflar: mal, model, x, z, yön
const RAFLAR: [Mal, string, number, number, number][] = [
  ["sut", "freezers-standing", -3.5, -4.9, 0], ["yogurt", "freezers-standing", -2.1, -4.9, 0], ["peynir", "freezers-standing", -0.7, -4.9, 0], ["tereyag", "freezers-standing", 0.7, -4.9, 0],
  ["un", "shelf-boxes", -3.2, -2.3, 0], ["bal", "shelf-boxes", -1.8, -2.3, 0], ["yumurta", "shelf-boxes", -0.4, -2.3, 0],
  ["domates", "display-fruit", -3.2, 0.3, 0], ["patates", "display-fruit", -1.9, 0.3, 0], ["ekmek", "display-bread", -0.6, 0.3, 0], ["simit", "display-bread", 0.7, 0.3, 0],
];
const URUN_MODEL: Partial<Record<Mal, [string, number]>> = {
  sut: [V.yemek("carton"), 0.3], yogurt: [V.ciftlik("yaourt"), 0.2], peynir: [V.yemek("cheese"), 0.12], tereyag: [V.yemek("cheese"), 0.1],
  un: [V.ciftlik("woodenbox"), 0.22], bal: [V.yemek("honey"), 0.2], yumurta: [V.yemek("egg"), 0.12], domates: [V.yemek("tomato"), 0.14],
  patates: [V.r("crate_potatoes"), 0.2], ekmek: [V.yemek("loaf"), 0.16], simit: [V.yemek("pancakes"), 0.08],
};
const KASA_YER: [number, number][] = [[2.9, 1.0], [2.9, 2.7], [2.9, 4.4]];

interface Musteri { k: Karakter; sepet: Partial<Record<Mal, number>>; durum: "geziyor" | "sirada" | "okunuyor" | "gidiyor"; sabir: number; sabirMax: number; balon: Balon; kasa?: number; tip: string }
interface Kasa { i: number; kok: THREE.Group; sira: Musteri[]; okunan: { m: Musteri; kalan: number; toplam: number; bas?: number } | null; balon: Balon; kasiyer?: Karakter; oyuncu: boolean; odeme?: boolean }
interface Tip { emoji: string; sabir: number; adet: [number, number]; w: number; hiz: number; bonus?: number; nakit?: boolean; sever?: Mal[] }
const TIPLER: Record<string, Tip> = {
  siradan: { emoji: "", sabir: 1, adet: [1, 3], w: 40, hiz: 2.3 },
  aceleci: { emoji: "⏱️", sabir: 0.6, adet: [1, 2], w: 14, hiz: 3.2 },
  yasli: { emoji: "👵", sabir: 1.5, adet: [1, 3], w: 12, hiz: 1.5, nakit: true },
  aile: { emoji: "👨‍👩‍👧", sabir: 1.2, adet: [3, 5], w: 12, hiz: 2.1 },
  ogrenci: { emoji: "🎒", sabir: 0.8, adet: [1, 2], w: 12, hiz: 2.8, sever: ["simit", "ekmek", "yogurt", "sut"] },
  turist: { emoji: "📸", sabir: 1, adet: [2, 3], w: 6, hiz: 2.1, bonus: 1.2 },
  muhtar: { emoji: "🎩", sabir: 0.9, adet: [2, 3], w: 0, hiz: 1.9 },
  kantin: { emoji: "🏫", sabir: 1.8, adet: [5, 6], w: 0, hiz: 2.4, bonus: 1.2 },
};

export async function marketKur(s: Sahne3D, c0: Ctx, uyar: (m: string) => void): Promise<RolOyunu> {
  let c = c0;
  const isl = () => c.d.isletmeler.market;
  const gv = (a: string) => gelisimSeviye(c, "market", a);
  const sepetOran: Partial<Record<Mal, number>> = Object.fromEntries((c.d.ayar.mallar ?? []).filter((m: any) => m.sepet > 0).map((m: any) => [m.mal, Number(m.sepet)]));
  await onyukle([...new Set(RAFLAR.map((r) => V.market(r[1])))].concat([V.market("cash-register"), V.market("wall"), V.calisan, ...V.kisi.slice(0, 4)]));

  // ---------- Bina
  const kat = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.1, 11.6), new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.7 }));
  kat.position.set(0, -0.05, 0.3); kat.receiveShadow = true; s.scene.add(kat);
  const cizgi = new THREE.MeshStandardMaterial({ color: 0xcfc8b8 });
  for (let x = -4.2; x <= 4.3; x += 1.4) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.006, 11.6), cizgi); m.position.set(x, 0.003, 0.3); s.scene.add(m); }
  for (let z = -5.5; z <= 6.1; z += 1.4) { const m = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.006, 0.02), cizgi); m.position.set(0, 0.003, z); s.scene.add(m); }
  const disari = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x8cc66d }));
  disari.rotation.x = -Math.PI / 2; disari.position.y = -0.11; disari.receiveShadow = true; s.scene.add(disari);
  const kaldirim = new THREE.Mesh(new THREE.BoxGeometry(12, 0.06, 3), new THREE.MeshStandardMaterial({ color: 0xb9ad98 }));
  kaldirim.position.set(0, -0.08, 7.7); s.scene.add(kaldirim);
  for (let i = 0; i < 6; i++) {
    const w = await model(V.market(i === 3 ? "wall-window" : "wall")); w.scale.setScalar(MS); w.rotation.y = Math.PI; w.position.set(-3.5 + i * 1.4, 0, -5.9); s.scene.add(w);
  }
  for (let i = 0; i < 8; i++) {
    const w = await model(V.market(i % 3 === 2 ? "wall-window" : "wall")); w.scale.setScalar(MS); w.rotation.y = -Math.PI / 2; w.position.set(-4.35, 0, -5.1 + i * 1.4); s.scene.add(w);
  }

  // ---------- Raflar
  const raflar: { mal: Mal; kok: THREE.Group; x: number; z: number; urunler: THREE.Object3D[]; etiket: Balon; dolu: number }[] = [];
  for (const [m, yol, x, z, r] of RAFLAR) {
    const kok = new THREE.Group(); kok.position.set(x, 0, z); kok.rotation.y = r; s.scene.add(kok);
    const raf = await model(V.market(yol)); raf.scale.setScalar(MS); kok.add(raf);
    const urunler: THREE.Object3D[] = [];
    const um = URUN_MODEL[m];
    if (um) {
      const tepe = yol === "freezers-standing" ? 1.28 : yol === "shelf-boxes" ? 1.22 : 0.72;
      for (let n = 0; n < 4; n++) {
        const u = m === "simit" ? simitModel() : await model(um[0], um[1], 0.32);
        u.position.set(-0.36 + n * 0.24, tepe, yol.startsWith("display") ? 0 : 0.05); u.rotation.y = n * 0.7;
        kok.add(u); urunler.push(u);
      }
    }
    const ey = new THREE.Object3D(); ey.position.set(0, 0, 0.65); kok.add(ey);
    const rf: typeof raflar[number] = { mal: m, kok, x, z, urunler, dolu: -1, etiket: s.balon(ey, "", 0, "s3-etiket s3-ist-etiket s3-alta", () => rafDiz(rf, true)) };
    raflar.push(rf);
    s.tikla(kok, () => rafDiz(rf, true));
  }
  // ---------- Reyon kademeleri: reyonun üstünde etiket, dokun → +1 seviye
  const reyonEtiket: ReturnType<typeof kademeEtiketi>[] = [];
  for (const [anahtar, t] of Object.entries(c.d.ayar.kademe?.market ?? {}) as [string, any][]) {
    const yer = new THREE.Object3D();
    const rr = RAFLAR.filter((x) => t.mallar?.includes(x[0]));
    if (rr.length) yer.position.set(rr.reduce((a, x) => a + x[2], 0) / rr.length, 0, rr[0][3]);
    else yer.position.set(KASA_YER[0][0] + 0.2, 0, KASA_YER[0][1] - 1.0);
    s.scene.add(yer);
    reyonEtiket.push(kademeEtiketi(s, () => c, "market", anahtar, yer, uyar, "", 2.1));
  }
  // gelişimle görünen ek süsler: raf seviyesi → ek raflar, vitrin → bitki/ışık, soğutucu → dondurucu
  const ekler: { tur: string; n: number; obj: THREE.Object3D }[] = [];
  const ekle = async (tur: string, n: number, yol: string, x: number, z: number, h?: number, r = 0, sc?: number) => {
    const o = await model(yol, h); if (sc) o.scale.multiplyScalar(sc); o.position.set(x, yol.includes("lights") ? 1.3 : 0, z); o.rotation.y = r; o.visible = false; s.scene.add(o); ekler.push({ tur, n, obj: o });
  };
  for (let n = 0; n < 5; n++) await ekle("raf", n * 3 + 1, V.market(n % 2 ? "shelf-bags" : "shelf-end"), -3.6 + n * 0.0, 2.2 + n * 0.9, undefined, Math.PI / 2, MS);
  await ekle("sogutucu", 1, V.market("freezer"), 1.2, -2.3, undefined, 0, MS);
  await ekle("sogutucu", 3, V.market("freezer"), 1.2, -1.3, undefined, 0, MS);
  for (let n = 0; n < 6; n++) await ekle("vitrin", n * 2 + 1, n % 2 ? V.bayram("lights-colored") : V.doga("plant_bushLarge"), n % 2 ? -2.0 + n * 0.5 : -4.0 + (n % 3) * 0.05, n % 2 ? -5.75 : 5.6 - n * 0.5, n % 2 ? 0.25 : 0.6);
  await ekle("hep", 0, V.market("bottle-return"), -3.9, 5.6, undefined, Math.PI / 2, MS);
  await ekle("hep", 0, V.market("shopping-cart"), 1.8, 5.6, undefined, 0, MS);

  // ---------- Fırın (atölye)
  const firin = new THREE.Group(); firin.position.set(2.9, 0, -4.9); s.scene.add(firin);
  const f1 = await model(V.r("oven")); f1.scale.setScalar(0.45); firin.add(f1);
  const f2 = await model(V.market("display-bread")); f2.scale.setScalar(MS); f2.position.set(-1.1, 0, 0.2); firin.add(f2);
  const firinBalon = s.balon(firin, "", 1.3, "s3-balon s3-kucuk", () => firinTik());
  s.tikla(firin, () => firinTik());
  const firinIsler = () => c.d.isler.filter((j) => j.rol === "market" && j.tur === "atolye");
  function firinTik() {
    const hazir = firinIsler().find((j) => hazirMi(j.bitis));
    if (hazir) { c.e("atolye_topla", { id: hazir.id }).then((ok) => ok && s.ucanYazi(firin.position.clone().setY(1.6), `+${hazir.miktar} ${MAL_EMOJI[hazir.mal as Mal]}`)); return; }
    const tezgah = 1 + isl().seviye;
    if (firinIsler().length >= tezgah) return uyar("Fırın dolu, pişenler bitsin.");
    // ne ve kaç tane pişirileceğini oyuncu seçer
    const tarifler = Object.entries(c.d.ayar.atolye as Record<string, any>).filter(([, cf]) => cf.rol === "market" && isl().seviye >= (cf.sv ?? 1));
    const stok = (m: string) => (isl().stok as Record<string, number>)[m] ?? 0;
    const secenek = tarifler.map(([u, cf]) => ({ u, cf, max: Math.floor(Math.min(cf.parti * isl().seviye, ...Object.entries(cf.girdi as Record<string, number>).map(([m, n]) => stok(m) / n))) }))
      .filter((x) => x.max >= 1);
    if (!secenek.length) return uyar("Fırın için un yok. Depo ya da Çiftlik'ten un iste.");
    const miktarIste = (x: typeof secenek[number]) => miktarSor(s.katman, `Fırın: kaç ${MAL_AD[x.u as Mal]}?`, x.max,
      (n) => `Harcanacak: ${Object.entries(x.cf.girdi as Record<string, number>).map(([m, k]) => `${Math.round(k * n * 10) / 10} ${MAL_EMOJI[m as Mal]}`).join(" + ")} · ${Math.round(x.cf.dk * (1 - 0.08 * gv("firin")))} dk`,
      (n) => c.e("atolye", { urun: x.u, miktar: n }, `${n} ${MAL_AD[x.u as Mal]} fırına girdi`));
    if (secenek.length === 1) { miktarIste(secenek[0]); return; }
    s.katman.querySelectorAll(".s3-secim").forEach((x) => x.remove());
    const el = document.createElement("div");
    el.className = "s3-secim";
    el.innerHTML = `<b>Fırın: ne pişirelim?</b>` + secenek.map((x, i) => `<button data-i="${i}">${MAL_EMOJI[x.u as Mal]} ${MAL_AD[x.u as Mal]}<small>en fazla ${x.max} · rafta ${Math.floor(stok(x.u))}</small></button>`).join("") + `<button class="iptal" data-i="-1">Vazgeç</button>`;
    el.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
      if (!b) return;
      el.remove();
      const i = Number(b.dataset.i);
      if (i >= 0) miktarIste(secenek[i]);
    });
    el.addEventListener("pointerup", (e) => e.stopPropagation());
    s.katman.appendChild(el);
  }

  // ---------- Kasalar
  const kasalar: Kasa[] = [];
  for (let n = 0; n < KASA_YER.length; n++) {
    const [x, z] = KASA_YER[n];
    const kok = new THREE.Group(); kok.position.set(x, 0, z); kok.rotation.y = -Math.PI / 2; s.scene.add(kok);
    const km = await model(V.market("cash-register")); km.scale.setScalar(MS); kok.add(km);
    const k: Kasa = { i: n, kok, sira: [], okunan: null, oyuncu: n === 0, balon: s.balon(kok, "", 1.35, "s3-balon s3-kucuk", () => kasaTik(k)) };
    s.tikla(kok, () => kasaTik(k));
    kasalar.push(k);
  }
  const oyuncu = await Karakter.yap(s, V.kisi[6], 1);
  oyuncu.obj.position.set(KASA_YER[0][0] + 0.85, 0, KASA_YER[0][1]); oyuncu.bak(0, KASA_YER[0][1]);
  s.balon(oyuncu.obj, "Sen", 1.15, "s3-etiket");
  kasalar[0].kasiyer = oyuncu;

  // ---------- Sunucu ve stok
  const rezerve: Partial<Record<Mal, number>> = {};
  const rez = (m: Mal, n: number) => { rezerve[m] = Math.max(0, (rezerve[m] ?? 0) + n); };
  const stok = (m: Mal) => Math.max(0, ((isl().stok as Record<string, number>)[m] ?? 0) - (rezerve[m] ?? 0));
  let muhtarBekleyen: boolean | undefined;
  let kazanc = 0, musteriSay = 0, kizgin = 0, kizginBekleyen = 0, bulamayan = 0, kombo = 0, enIyiKombo = 0, mukemmelSay = 0;
  const birak = (sp: Partial<Record<Mal, number>>) => { for (const [m, n] of Object.entries(sp)) rez(m as Mal, -(n ?? 0)); };
  type Satis = { sepet: Partial<Record<Mal, number>>; m?: boolean; k?: number; b?: number; yanlis?: boolean; kombo?: number; kizgin?: number; elestirmen?: boolean };
  const gonderici = new Gonderici<Satis>(async (x) => { await c.sessiz("kasa", x); birak(x.sepet); },
    /yetişemiyor/, (m, x) => { birak(x.sepet); uyar(m); }, 2500);
  const usta = () => c.d.ben.enerji?.usta ?? 1;
  const komboCarpan = () => 1 + Math.min(0.2, 0.02 * kombo);
  const rafKap = () => 6 + 2 * Math.floor(gv("raf") / 3);
  function rafDiz(r: typeof raflar[number], oyuncuMu: boolean) {
    const st = Math.floor(stok(r.mal));
    const yeni = Math.min(rafKap(), st);
    if (yeni <= r.dolu) { if (oyuncuMu) uyar(st <= r.dolu ? `${MAL_AD[r.mal]} depoda kalmadı. Depo'dan iste.` : "Raf zaten dolu."); return; }
    r.dolu = yeni;
    s.ucanYazi(r.kok.position.clone().setY(1.6), oyuncuMu ? `📦 ${MAL_EMOJI[r.mal]} dizildi` : "📦");
  }
  let yolda = 0;
  const kalanBugun = () => enerjiBirim(c, "market", yolda + gonderici.bekleyen);
  // reyon kademesi (sunucudaki oyun.reyon_lv): malın reyonunun seviyesi fiyatı büyütür
  const kd = (a: string) => (isl().veri.kademe?.[a] as number) ?? 1;
  const reyonu = (m: Mal) => Object.entries(c.d.ayar.kademe?.market ?? {}).find(([, t]: [string, any]) => t.mallar?.includes(m))?.[0];
  const fiyat = (m: Mal) => TABAN[m] * c.d.ayar.kar_markup * (isl().veri.fiyat?.[m] ?? 1) * (1 + 0.02 * gv("vitrin"))
    * kademeCarpan(reyonu(m) ? kd(reyonu(m)!) : 1) * (1 + esyaEtki(c, "market", "etiket"));
  const kasaHiz = () => kademeHiz(kd("kasa")) * (1 + esyaEtki(c, "market", "barkod"));
  const okumaSn = (m: Musteri) => (0.9 + 0.45 * Object.values(m.sepet).reduce((a, b) => a + (b ?? 0), 0)) / (1 + 0.3 * gv("bant")) / kasaHiz();
  const urunSay = (m: Musteri) => Object.values(m.sepet).reduce((a, b) => a + (b ?? 0), 0);
  let zaman = 0;

  function kasaTik(k: Kasa) {
    if (!k.oyuncu) return uyar(k.kasiyer ? "Bu kasaya kasiyerin bakıyor." : "Bu kasaya kasiyer tut (Kasiyer geliştirmesi).");
    if (k.odeme) return;
    if (k.okunan) {
      // her dokunuş bir ürün okutur (bant geliştirmesi aynı anda daha çok)
      const n = 1 + Math.floor(gv("bant") / 2) + kademeGoz(kd("kasa")) - 1;
      k.okunan.kalan = Math.max(0, k.okunan.kalan - n);
      s.ucanYazi(k.kok.position.clone().setY(1.2), "bip!", "s3-ucan mor");
      if (k.okunan.kalan <= 0) paraUstu(k);
      return;
    }
    const m = k.sira[0];
    if (!m || m.durum !== "sirada" || m.k.yuruyor) return;
    okumaBasla(k);
    kasaTik(k);
  }
  function okumaBasla(k: Kasa) {
    const m = k.sira[0];
    m.durum = "okunuyor";
    k.okunan = k.oyuncu ? { m, kalan: urunSay(m), toplam: urunSay(m), bas: zaman } : { m, kalan: okumaSn(m), toplam: okumaSn(m) };
    k.kasiyer?.oynat("interact-right");
  }
  /** Para üstü: müşteri nakit verirse doğru para üstünü seç (kartla öderse doğrudan geçer) */
  function paraUstu(k: Kasa) {
    const m = k.okunan!.m;
    const tutar = Math.round(Object.entries(m.sepet).reduce((t, [mm, n]) => t + fiyat(mm as Mal) * (n ?? 0), 0) * tipBonus(m));
    const sure = zaman - (k.okunan!.bas ?? zaman);
    const hizli = sure <= (1.0 + 0.6 * urunSay(m)) * kasaHiz();
    const nakit = TIPLER[m.tip].nakit || Math.random() < 0.6;
    if (!nakit) { s.ucanYazi(m.k.obj.position.clone().setY(1.6), "💳 Kartla ödedi"); return odeme(k, m, hizli, false); }
    const verilen = [10, 20, 50, 100, 200, 500, 1000].find((x) => x > tutar) ?? Math.ceil((tutar + 1) / 100) * 100;
    const dogru = verilen - tutar;
    const yanlislar = [dogru + 10, Math.max(1, dogru - 10), dogru + 5, Math.max(1, dogru - 5)].filter((x) => x !== dogru);
    const secenek = [dogru, ...yanlislar.sort(() => Math.random() - 0.5).slice(0, 2)].sort(() => Math.random() - 0.5);
    k.odeme = true;
    s.katman.querySelectorAll(".s3-secim").forEach((x) => x.remove());
    const el = document.createElement("div");
    el.className = "s3-secim";
    const bas = zaman;
    el.innerHTML = `<b>🧾 Tutar ${tutar} ₺ · 💵 ${verilen} ₺ verdi</b><small>Para üstü ne kadar?</small>` + secenek.map((x) => `<button data-v="${x}">${x} ₺</button>`).join("");
    el.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
      if (!b) return;
      el.remove(); k.odeme = false;
      const ok = Number(b.dataset.v) === dogru;
      if (!ok) s.ucanYazi(m.k.obj.position.clone().setY(1.6), "❌ Yanlış para üstü! Kasa açığı", "s3-ucan kirmizi");
      odeme(k, m, ok && hizli && zaman - bas < 5, !ok);
    });
    el.addEventListener("pointerup", (e) => e.stopPropagation());
    s.katman.appendChild(el);
  }
  const tipBonus = (m: Musteri) => TIPLER[m.tip].bonus ?? 1;
  function odeme(k: Kasa, m: Musteri, mukemmel = false, yanlis = false) {
    k.okunan = null; k.sira.shift();
    k.kasiyer?.oynat("idle");
    if (k.oyuncu) {
      if (mukemmel) { kombo++; mukemmelSay++; enIyiKombo = Math.max(enIyiKombo, kombo); }
      else if (yanlis) { if (kombo >= 2) s.ucanYazi(k.kok.position.clone().setY(2), "💔 Kombo bitti", "s3-ucan kirmizi"); kombo = 0; }
    }
    const kk = k.oyuncu ? Math.round(komboCarpan() * 100) / 100 : 1;
    const rk = reyonKombo(m.sepet);
    const tutar = Object.entries(m.sepet).reduce((t, [mm, n]) => t + fiyat(mm as Mal) * (n ?? 0), 0) * (yanlis ? 0.9 : 1) * (mukemmel ? 1.05 : 1) * kk * tipBonus(m) * rk;
    if (rk > 1 && k.oyuncu) s.ucanYazi(k.kok.position.clone().setY(2.4), `🧺 Dolu sepet ×${rk.toFixed(2).replace(".", ",")}`, "s3-ucan mor");
    kazanc += tutar; musteriSay++;
    const x: Satis = { sepet: m.sepet, m: mukemmel, k: kk, b: tipBonus(m), yanlis, kombo: enIyiKombo, kizgin: kizginBekleyen };
    kizginBekleyen = 0;
    if (muhtarBekleyen !== undefined) { x.elestirmen = muhtarBekleyen; muhtarBekleyen = undefined; }
    if (m.tip === "muhtar") {
      x.elestirmen = mukemmel;
      s.ucanYazi(m.k.obj.position.clone().setY(2), mukemmel ? "🎩 Muhtar çok memnun! İtibar arttı" : "🎩 Muhtar pek memnun kalmadı", mukemmel ? "s3-ucan altin" : "s3-ucan kirmizi");
      if (surpriz?.tur === "muhtar") surpriz = null;
    }
    if (m.tip === "kantin" && surpriz?.tur === "toplu") { surpriz = null; s.ucanYazi(m.k.obj.position.clone().setY(2), "🏫 Kantin siparişi tamam! ×1,2", "s3-ucan altin"); }
    gonderici.ekle(x);
    yolda--;
    s.ucanYazi(m.k.obj.position.clone().setY(1.3), `+${tl(tutar)}${mukemmel ? " ✨" : ""}${k.oyuncu && kombo >= 3 ? ` 🔥${kombo}` : ""}`, mukemmel ? "s3-ucan altin" : "s3-ucan");
    cik(m, mukemmel ? "😍" : "🙂");
    siraDiz(k);
  }
  function cik(m: Musteri, yuz: string) {
    m.durum = "gidiyor"; m.balon.set(yuz);
    m.k.tasi(undefined);
    setTimeout(() => s.balonSil(m.balon), 1200);
    const p = m.k.obj.position;
    m.k.git([[1.9, p.z], [1.9, 5.4], KAPI, [KAPI[0], 9]], () => { s.scene.remove(m.k.obj); m.k.sil(); });
  }
  function siraDiz(k: Kasa) {
    k.sira.forEach((m, n) => { if (m.durum === "sirada" || m.durum === "okunuyor") m.k.git([[2.15 - n * 0.75, k.kok.position.z]], () => m.k.bak(3, k.kok.position.z)); });
  }

  function tipSec(): string {
    const l = Object.entries(TIPLER);
    let r = Math.random() * l.reduce((a, [, x]) => a + x.w, 0);
    for (const [k, x] of l) { r -= x.w; if (r <= 0) return k; }
    return "siradan";
  }
  // reyon kombosu (sunucuyla aynı): sepette 3+ reyon ×1,15, 2 reyon ×1,05
  const reyonKombo = (sepet: Partial<Record<Mal, number>>) => {
    const n = new Set((Object.keys(sepet) as Mal[]).filter((x) => (sepet[x] ?? 0) >= 1).map((x) => reyonu(x)).filter(Boolean)).size;
    return n >= 3 ? 1.15 : n === 2 ? 1.05 : 1;
  };
  let gununUrunu: Mal | null = null, gununSaat = 0;
  async function musteriGelsin(zorTip?: string) {
    if (!s.acik || kalanBugun() <= 0) return;
    const mevcut = (Object.keys(sepetOran) as Mal[]).filter((m) => stok(m) >= 1);
    if (!mevcut.length) return;
    yolda++;
    const tip = zorTip ?? tipSec();
    const t = TIPLER[tip];
    const k = await Karakter.yap(s, rastgele(V.kisi), 1);
    k.obj.position.set(KAPI[0], 0, 9); k.hiz = t.hiz;
    const sabirMax = SABIR * t.sabir * (1 + esyaEtki(c, "market", "muzik"));
    const m: Musteri = { k, sepet: {}, durum: "geziyor", sabir: sabirMax, sabirMax, tip, balon: s.balon(k.obj, `${t.emoji}🛒`, 1.2, "s3-balon s3-kucuk") };
    // alışveriş listesi: sepet oranlarına göre (tipine göre) farklı ürünler
    const tum = Object.keys(sepetOran) as Mal[];
    const liste: Mal[] = [];
    const say = Math.min(tum.length, t.adet[0] + Math.floor(Math.random() * (t.adet[1] - t.adet[0] + 1)));
    while (liste.length < say) {
      const top = tum.reduce((t2, x) => t2 + (sepetOran[x] ?? 0) * (t.sever?.includes(x) ? 4 : 1), 0);
      let r = Math.random() * top;
      const sec = tum.find((x) => (r -= (sepetOran[x] ?? 0) * (t.sever?.includes(x) ? 4 : 1)) <= 0) ?? tum[0];
      if (!liste.includes(sec)) liste.push(sec);
    }
    // 🌟 Günün ürünü: rafı doluysa müşterilerin yarısı listesine ekler (raf düzeni önemli)
    if (gununUrunu && !liste.includes(gununUrunu) && Math.random() < 0.5 && (raflar.find((x) => x.mal === gununUrunu)?.dolu ?? 0) >= 2) liste.push(gununUrunu);
    const yol: [number, number][] = [KAPI, [1.9, 5.4]];
    const ziyaret = (n: number) => {
      if (n >= liste.length) return kasayaGit();
      const mal = liste[n];
      const raf = raflar.find((r) => r.mal === mal)!;
      m.balon.set(`${MAL_EMOJI[mal]}?`);
      const onu: [number, number] = [raf.x, raf.z + 0.95];
      m.k.git([[1.9, m.k.obj.position.z], [1.9, onu[1]], onu], () => {
        m.k.bak(raf.x, raf.z);
        const toplamSimdi = urunSay(m);
        if (raf.dolu >= 1 && toplamSimdi < 10) {
          const adet = Math.max(1, Math.min(raf.dolu, 10 - toplamSimdi, Math.round(1 + Math.random() * (m.tip === "kantin" ? 2 : 1.5))));
          m.sepet[mal] = adet; rez(mal, adet); raf.dolu -= adet;
          m.k.oynat("pick-up", false);
          if (!m.k.elde) model(V.market("shopping-basket"), 0.3).then((b) => { if (m.durum !== "gidiyor") m.k.tasi(b); });
          m.balon.set(`${MAL_EMOJI[mal]}✔`);
        } else {
          bulamayan++;
          m.balon.set(`${MAL_EMOJI[mal]}😕`);
          s.ucanYazi(raf.kok.position.clone().setY(1.5), stok(mal) >= 1 ? `${MAL_AD[mal]} rafı boş! Dokun, diz` : `${MAL_AD[mal]} bitti!`, "s3-ucan kirmizi");
        }
        setTimeout(() => ziyaret(n + 1), 900);
      });
    };
    const kasayaGit = () => {
      if (!Object.keys(m.sepet).length) { yolda--; return cik(m, "😞"); }
      const acik = kasalar.filter((k) => k.oyuncu || k.kasiyer);
      const k = acik.sort((a, b) => a.sira.length - b.sira.length)[0];
      m.kasa = k.i; m.durum = "sirada"; k.sira.push(m);
      m.balon.set(TIPLER[m.tip].emoji + Object.entries(m.sepet).map(([mm, n]) => `${MAL_EMOJI[mm as Mal]}${n}`).join(" "));
      const z = k.kok.position.z;
      m.k.git([[1.9, m.k.obj.position.z], [1.9, z], [2.15 - (k.sira.length - 1) * 0.75, z]], () => m.k.bak(3, z));
    };
    m.k.git(yol, () => ziyaret(0));
  }

  // ---------- Her kare
  // ---------- Sürprizler: yoğun saat, okul kantini toplu alımı, muhtar ziyareti
  let surpriz: { tur: "yogun" | "toplu" | "muhtar"; bitis: number } | null = null;
  let surprizSaat = 45 + Math.random() * 30, reyonSaat = 0;
  function surprizBaslat() {
    const secenek: ("yogun" | "toplu" | "muhtar")[] = ["yogun", "toplu"];
    if (usta() >= 2 && !muhtarGeldi) secenek.push("muhtar", "muhtar");
    const tur = rastgele(secenek);
    if (tur === "yogun") surpriz = { tur, bitis: zaman + 25 };
    else if (tur === "toplu") { surpriz = { tur, bitis: zaman + 80 }; musteriGelsin("kantin"); }
    else { muhtarGeldi = true; surpriz = { tur, bitis: zaman + 90 }; musteriGelsin("muhtar"); uyar("🎩 Muhtar alışverişe geldi! Hızlı ve doğru kasa yap."); }
  }
  let muhtarGeldi = false;

  let sonraki = 1;
  let hudYazi = "";
  const sil = s.her((dt) => {
    zaman += dt;
    if (surpriz && zaman > surpriz.bitis) surpriz = null;
    if (s.acik && !surpriz) { surprizSaat -= dt; if (surprizSaat <= 0) { surprizSaat = 55 + Math.random() * 45; surprizBaslat(); } }
    sonraki -= dt;
    if (sonraki <= 0) { sonraki = (3.6 - Math.min(1.6, gv("raf") * 0.12)) * (0.6 + Math.random() * 0.8) * (surpriz?.tur === "yogun" ? 0.4 : 1); musteriGelsin(); }
    // reyon görevlisi boşalan rafı dizer
    if (gv("reyoncu")) { reyonSaat -= dt; if (reyonSaat <= 0) { reyonSaat = Math.max(1.2, 4 - gv("reyoncu")); const r = raflar.find((x) => x.dolu < 2 && stok(x.mal) > x.dolu); if (r) rafDiz(r, false); } }
    for (const e of reyonEtiket) e.guncelle(c);
    // her 90 sn yeni günün ürünü (stokta olanlardan)
    gununSaat -= dt;
    if (gununSaat <= 0) {
      gununSaat = 90;
      const aday = raflar.filter((x) => stok(x.mal) >= 3 && x.mal !== gununUrunu);
      if (aday.length) { gununUrunu = rastgele(aday).mal; if (s.acik) uyar(`🌟 Günün ürünü: ${MAL_AD[gununUrunu]}. Rafı dolu tut, müşteriler sepete ekler!`); }
    }
    for (const k of kasalar) {
      const aktif = k.oyuncu || !!k.kasiyer;
      k.kok.visible = aktif || k.i === kasalar.findIndex((x) => !x.oyuncu && !x.kasiyer);
      if (k.okunan && !k.oyuncu) {
        k.okunan.kalan -= dt;
        if (k.okunan.kalan <= 0) odeme(k, k.okunan.m);
      } else if (k.sira[0] && !k.sira[0].k.yuruyor && k.sira[0].durum === "sirada" && !k.oyuncu && k.kasiyer) okumaBasla(k);
      // sabır
      for (const m of [...k.sira]) {
        if (m.durum !== "sirada") continue;
        m.sabir -= dt;
        if (m.sabir <= 0) {
          kizgin++; kizginBekleyen++; k.sira = k.sira.filter((x) => x !== m); birak(m.sepet); yolda--; cik(m, "😠"); siraDiz(k);
          if (kombo >= 2) s.ucanYazi(k.kok.position.clone().setY(2), "💔 Kombo bitti", "s3-ucan kirmizi");
          kombo = 0;
          if (m.tip === "muhtar") { muhtarBekleyen = false; if (surpriz?.tur === "muhtar") surpriz = null; }
        }
      }
      let html = "";
      if (k.odeme) html = "💵 Para üstü?";
      else if (k.okunan) html = `${k.oyuncu ? "👆 bip " : "🧾"}${k.oyuncu ? `${k.okunan.toplam - k.okunan.kalan}/${k.okunan.toplam}` : ""}<i class="s3-bar"><i style="width:${Math.round((1 - k.okunan.kalan / k.okunan.toplam) * 100)}%;background:#3aa655"></i></i>`;
      else if (k.sira[0]?.durum === "sirada" && !k.sira[0].k.yuruyor) {
        const o = Math.max(0, k.sira[0].sabir / k.sira[0].sabirMax);
        html = (k.oyuncu ? "👆🧾" : "⏳") + `<i class="s3-bar"><i style="width:${Math.round(o * 100)}%;background:${o > 0.4 ? "#3aa655" : "#d9534f"}"></i></i>`;
      } else if (!aktif) html = "🔒 Kasiyer";
      k.balon.set(html);
      k.balon.el.style.visibility = html ? "" : "hidden";
      k.balon.el.classList.toggle("hazir", k.oyuncu && !k.odeme && (!!k.okunan || (!!k.sira[0] && k.sira[0].durum === "sirada" && !k.sira[0].k.yuruyor)));
    }
    for (const r of raflar) {
      const st = stok(r.mal);
      if (r.dolu < 0) r.dolu = Math.min(rafKap(), Math.floor(st));
      if (r.dolu > st) r.dolu = Math.floor(st);
      const oran = r.dolu / rafKap();
      r.urunler.forEach((u, n) => (u.visible = r.dolu > 0 && n < Math.ceil(oran * 4)));
      const dizilir = r.dolu < 2 && st > r.dolu;
      r.etiket.set((r.mal === gununUrunu ? "🌟" : "") + (dizilir ? `📦 ${MAL_EMOJI[r.mal]} Diz!` : `${MAL_EMOJI[r.mal]} ${r.dolu}/${Math.floor(st)}`));
      r.etiket.el.classList.toggle("bitti", st < 1);
      r.etiket.el.classList.toggle("hazir", dizilir);
    }
    const isler = firinIsler();
    const hazir = isler.filter((j) => hazirMi(j.bitis));
    firinBalon.set(hazir.length ? `✅ ${hazir.map((j) => `${MAL_EMOJI[j.mal as Mal]}${j.miktar}`).join(" ")}` : isler.length ? `🔥 ${kalanYazi(isler[0].bitis)}` : "➕🍞 Pişir");
    firinBalon.el.classList.toggle("hazir", hazir.length > 0);
    hudYazi = kalanBugun() <= 0 && !kasalar.some((k) => k.sira.length) ? "Enerjin bitti ⚡ Müşterilerin kendi halinde alışverişe devam ediyor." :
      !(Object.keys(sepetOran) as Mal[]).some((m) => stok(m) >= 1) ? "Raflar boş! Depo'dan mal iste." : "";
  });

  const kadro = async () => {
    for (let n = 1; n < kasalar.length; n++) {
      if (n <= gv("kasiyer") && !kasalar[n].kasiyer) {
        const k = await Karakter.yap(s, V.calisan, 1);
        k.obj.position.set(KASA_YER[n][0] + 0.85, 0, KASA_YER[n][1]); k.bak(0, KASA_YER[n][1]);
        kasalar[n].kasiyer = k;
      }
    }
    for (const e of ekler) e.obj.visible = e.tur === "hep" || gv(e.tur) >= e.n;
  };
  await kadro();

  return {
    guncelle(y) { c = y; kadro(); },
    dur() { sil(); },
    hud() {
      const afis = surpriz?.tur === "yogun" ? "🔥 Yoğun saat! Kasalar doluyor" : surpriz?.tur === "toplu" ? "🏫 Okul kantini toplu alım yapıyor ×1,2" :
        surpriz?.tur === "muhtar" ? "🎩 Muhtar markette! Hızlı ve doğru kasa" : undefined;
      return {
        rozetler: [`💰 ${tl(isl().para)}`, `⚡ ${kalanBugun()}`, `🧾 ${musteriSay} · ${tl(kazanc)}`,
          ...(kombo >= 2 ? [`🔥 Kombo ${kombo} ×${komboCarpan().toFixed(2)}`] : []),
          `⭐ İtibar ${Number(isl().veri.itibar ?? 3).toFixed(1)}`, `🎖️ Usta ${usta()}`,
          ...(bulamayan ? [`😕 ${bulamayan}`] : []), ...(kizgin ? [`😠 ${kizgin}`] : [])],
        mesaj: hudYazi,
        afis: s.acik ? afis : undefined,
        ilerleme: { n: musteriSay, kombo: enIyiKombo, mukemmel: mukemmelSay },
      };
    },
  };
}
