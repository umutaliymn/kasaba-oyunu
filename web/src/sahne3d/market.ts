import { enerjiBirim } from "../enerji";
// Market 3D işletme oyunu: müşteriler raflardan sepete ürün alır, kasada sıraya girer.
// Kasaya sen bakarsın (dokun → okut), kasiyer tutarsan diğer kasalar kendi çalışır.
// Fırında ekmek ve simit pişer. Raflar, kasa bandı, soğutucu, vitrin geliştirilir.
import * as THREE from "three";
import type { Ctx } from "../app";
import type { Mal } from "../api";
import { MAL_AD, MAL_EMOJI, TABAN, kalanYazi, hazirMi, tl } from "../ui";
import { gelisimSeviye } from "../ekranlar/gelisim";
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

interface Musteri { k: Karakter; sepet: Partial<Record<Mal, number>>; durum: "geziyor" | "sirada" | "okunuyor" | "gidiyor"; sabir: number; balon: Balon; kasa?: number; }
interface Kasa { i: number; kok: THREE.Group; sira: Musteri[]; okunan: { m: Musteri; kalan: number; toplam: number } | null; balon: Balon; kasiyer?: Karakter; oyuncu: boolean }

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
  const raflar: { mal: Mal; kok: THREE.Group; x: number; z: number; urunler: THREE.Object3D[]; etiket: Balon }[] = [];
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
    raflar.push({ mal: m, kok, x, z, urunler, etiket: s.balon(ey, "", 0, "s3-etiket s3-ist-etiket s3-alta") });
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
  let kazanc = 0, musteriSay = 0, kizgin = 0, bulamayan = 0;
  const birak = (sp: Partial<Record<Mal, number>>) => { for (const [m, n] of Object.entries(sp)) rez(m as Mal, -(n ?? 0)); };
  const gonderici = new Gonderici<Partial<Record<Mal, number>>>(async (sp) => { await c.sessiz("kasa", { sepet: sp }); birak(sp); },
    /yetişemiyor/, (m, sp) => { birak(sp); uyar(m); }, 2500);
  let yolda = 0;
  const kalanBugun = () => enerjiBirim(c, "market", yolda + gonderici.bekleyen);
  const fiyat = (m: Mal) => TABAN[m] * c.d.ayar.kar_markup * (isl().veri.fiyat?.[m] ?? 1) * (1 + 0.02 * gv("vitrin"));
  const okumaSn = (m: Musteri) => (0.9 + 0.45 * Object.values(m.sepet).reduce((a, b) => a + (b ?? 0), 0)) / (1 + 0.3 * gv("bant"));

  function kasaTik(k: Kasa) {
    if (!k.oyuncu) return uyar(k.kasiyer ? "Bu kasaya kasiyerin bakıyor." : "Bu kasaya kasiyer tut (Kasiyer geliştirmesi).");
    if (k.okunan) return;
    const m = k.sira[0];
    if (!m || m.durum !== "sirada" || m.k.yuruyor) return;
    okumaBasla(k);
  }
  function okumaBasla(k: Kasa) {
    const m = k.sira[0];
    m.durum = "okunuyor";
    k.okunan = { m, kalan: okumaSn(m), toplam: okumaSn(m) };
    k.kasiyer?.oynat("interact-right");
  }
  function odeme(k: Kasa, m: Musteri) {
    k.okunan = null; k.sira.shift();
    k.kasiyer?.oynat("idle");
    const tutar = Object.entries(m.sepet).reduce((t, [mm, n]) => t + fiyat(mm as Mal) * (n ?? 0), 0);
    kazanc += tutar; musteriSay++;
    gonderici.ekle(m.sepet);
    yolda--;
    s.ucanYazi(m.k.obj.position.clone().setY(1.3), `+${tl(tutar)}`);
    cik(m, "🙂");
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

  async function musteriGelsin() {
    if (!s.acik || kalanBugun() <= 0) return;
    const mevcut = (Object.keys(sepetOran) as Mal[]).filter((m) => stok(m) >= 1);
    if (!mevcut.length) return;
    yolda++;
    const k = await Karakter.yap(s, rastgele(V.kisi), 1);
    k.obj.position.set(KAPI[0], 0, 9); k.hiz = 2.3;
    const m: Musteri = { k, sepet: {}, durum: "geziyor", sabir: SABIR, balon: s.balon(k.obj, "🛒", 1.2, "s3-balon s3-kucuk") };
    // alışveriş listesi: sepet oranlarına göre 1-3 farklı ürün
    const tum = Object.keys(sepetOran) as Mal[];
    const liste: Mal[] = [];
    const say = 1 + Math.floor(Math.random() * 3);
    while (liste.length < say) {
      const top = tum.reduce((t, x) => t + (sepetOran[x] ?? 0), 0);
      let r = Math.random() * top;
      const sec = tum.find((x) => (r -= sepetOran[x] ?? 0) <= 0) ?? tum[0];
      if (!liste.includes(sec)) liste.push(sec);
    }
    const yol: [number, number][] = [KAPI, [1.9, 5.4]];
    const ziyaret = (n: number) => {
      if (n >= liste.length) return kasayaGit();
      const mal = liste[n];
      const raf = raflar.find((r) => r.mal === mal)!;
      m.balon.set(`${MAL_EMOJI[mal]}?`);
      const onu: [number, number] = [raf.x, raf.z + 0.95];
      m.k.git([[1.9, m.k.obj.position.z], [1.9, onu[1]], onu], () => {
        m.k.bak(raf.x, raf.z);
        if (stok(mal) >= 1) {
          const adet = Math.max(1, Math.min(stok(mal), Math.round(1 + Math.random() * 2)));
          m.sepet[mal] = adet; rez(mal, adet);
          m.k.oynat("pick-up", false);
          if (!m.k.elde) model(V.market("shopping-basket"), 0.3).then((b) => { if (m.durum !== "gidiyor") m.k.tasi(b); });
          m.balon.set(`${MAL_EMOJI[mal]}✔`);
        } else {
          bulamayan++;
          m.balon.set(`${MAL_EMOJI[mal]}😕`);
          s.ucanYazi(raf.kok.position.clone().setY(1.5), `${MAL_AD[mal]} bitti!`, "s3-ucan kirmizi");
        }
        setTimeout(() => ziyaret(n + 1), 900);
      });
    };
    const kasayaGit = () => {
      if (!Object.keys(m.sepet).length) { yolda--; return cik(m, "😞"); }
      const acik = kasalar.filter((k) => k.oyuncu || k.kasiyer);
      const k = acik.sort((a, b) => a.sira.length - b.sira.length)[0];
      m.kasa = k.i; m.durum = "sirada"; k.sira.push(m);
      m.balon.set(Object.entries(m.sepet).map(([mm, n]) => `${MAL_EMOJI[mm as Mal]}${n}`).join(" "));
      const z = k.kok.position.z;
      m.k.git([[1.9, m.k.obj.position.z], [1.9, z], [2.15 - (k.sira.length - 1) * 0.75, z]], () => m.k.bak(3, z));
    };
    m.k.git(yol, () => ziyaret(0));
  }

  // ---------- Her kare
  let sonraki = 1;
  let hudYazi = "";
  const sil = s.her((dt) => {
    sonraki -= dt;
    if (sonraki <= 0) { sonraki = (3.6 - Math.min(1.6, gv("raf") * 0.12)) * (0.6 + Math.random() * 0.8); musteriGelsin(); }
    for (const k of kasalar) {
      const aktif = k.oyuncu || !!k.kasiyer;
      k.kok.visible = aktif || k.i === kasalar.findIndex((x) => !x.oyuncu && !x.kasiyer);
      if (k.okunan) {
        k.okunan.kalan -= dt;
        if (k.okunan.kalan <= 0) odeme(k, k.okunan.m);
      } else if (k.sira[0] && !k.sira[0].k.yuruyor && k.sira[0].durum === "sirada" && !k.oyuncu && k.kasiyer) okumaBasla(k);
      // sabır
      for (const m of [...k.sira]) {
        if (m.durum !== "sirada") continue;
        m.sabir -= dt;
        if (m.sabir <= 0) {
          kizgin++; k.sira = k.sira.filter((x) => x !== m); birak(m.sepet); yolda--; cik(m, "😠"); siraDiz(k);
        }
      }
      let html = "";
      if (k.okunan) html = `🧾<i class="s3-bar"><i style="width:${Math.round((1 - k.okunan.kalan / k.okunan.toplam) * 100)}%;background:#3aa655"></i></i>`;
      else if (k.sira[0]?.durum === "sirada" && !k.sira[0].k.yuruyor) {
        const o = Math.max(0, k.sira[0].sabir / SABIR);
        html = (k.oyuncu ? "👆🧾" : "⏳") + `<i class="s3-bar"><i style="width:${Math.round(o * 100)}%;background:${o > 0.4 ? "#3aa655" : "#d9534f"}"></i></i>`;
      } else if (!aktif) html = "🔒 Kasiyer";
      k.balon.set(html);
      k.balon.el.style.visibility = html ? "" : "hidden";
      k.balon.el.classList.toggle("hazir", k.oyuncu && !k.okunan && !!k.sira[0] && k.sira[0].durum === "sirada" && !k.sira[0].k.yuruyor);
    }
    for (const r of raflar) {
      const st = stok(r.mal), gunluk = c.d.kasaba.nufus * (sepetOran[r.mal] ?? 0);
      const dolu = Math.min(1, st / Math.max(gunluk * 0.5, 1));
      r.urunler.forEach((u, n) => (u.visible = st > 0 && n < Math.ceil(dolu * 4)));
      r.etiket.set(`${MAL_EMOJI[r.mal]} ${Math.floor(st)}`);
      r.etiket.el.classList.toggle("bitti", st < 1);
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
      return {
        rozetler: [`💰 ${tl(isl().para)}`, `⚡ ${kalanBugun()} müşterilik enerji`, `🧾 ${musteriSay} müşteri · ${tl(kazanc)}`,
          ...(bulamayan ? [`😕 ${bulamayan} ürün bulunamadı`] : []), ...(kizgin ? [`😠 ${kizgin}`] : [])],
        mesaj: hudYazi,
      };
    },
  };
}
