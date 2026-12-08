// Kasabanın low-poly 3D görünümü. Oyun durumuna göre binalar, evler, tarlalar ve kamyonlar değişir.
import * as THREE from "three";
import type { Durum, Rol, Siparis } from "../api";

/** Kamyona dokununca gösterilen bilgi */
export type SeferBilgi = { depo: boolean; teslim: number; donus: number; siparisler: Siparis[] };
import { simdi } from "../ui";
import * as M from "./modeller";
import { gorselKalite, model, V } from "../sahne3d/motor";
import { clone as iskeletKlonla } from "three/examples/jsm/utils/SkeletonUtils.js";

// Hazır CC0 modeller (Kenney City Kit, KayKit City Builder, Cozy Farm, Car Kit, Nature Kit)
const SUB = (c: string) => `kenney-city-kit-suburban/building-type-${c}.glb`;
const TIC = (c: string) => `kenney-city-kit-commercial/building-${c}.glb`;
const SAN = (c: string) => `kenney-city-kit-industrial/building-${c}.glb`;
const EVLER = "abcdefghijklmnorstu".split("").map(SUB);
const APARTLAR = [V.sehir("building_C"), V.sehir("building_D"), V.sehir("building_G"), V.sehir("building_H"), TIC("f"), TIC("g")];
const AGACLAR = [V.doga("tree_oak"), V.doga("tree_default"), V.doga("tree_fat"), V.sehir("tree_A"), V.sehir("tree_B")];
// [yol, yükseklik, genişlik] — hepsi kasaba ölçeğine (ev ≈ 2 birim) normalize edilir
const SABLON: Record<string, [string, number | undefined, number | undefined]> = {
  ...Object.fromEntries(EVLER.map((y) => [y, [y, undefined, 2.0]])),
  ...Object.fromEntries(APARTLAR.map((y) => [y, [y, undefined, 2.1]])),
  ...Object.fromEntries(AGACLAR.map((y) => [y, [y, 1.5, undefined]])),
  ahir1: [V.ciftlik("barnlvl1"), undefined, 3.2], ahir2: [V.ciftlik("barnlvl2"), undefined, 3.4], ahir3: [V.ciftlik("barnlvl3"), undefined, 3.6],
  kule: [V.ciftlik("towerlvl1"), 2.2, undefined], saman: [V.ciftlik("haystackround"), 0.6, undefined], samanK: [V.ciftlik("haystackcube"), 0.5, undefined],
  traktor: [V.arac("tractor"), undefined, 1.2], inek: [V.hayvan("cow"), 0.55, undefined], tavuk: [V.hayvan("chick"), 0.28, undefined],
  depo: [SAN("s"), undefined, 4.8], depo2: [SAN("h"), undefined, 3.0], tank: ["kenney-city-kit-industrial/detail-tank.glb", undefined, 1.4],
  market: [V.sehir("building_A"), undefined, 4.4], restoran: [V.sehir("building_E"), undefined, 4.3], semsiye: ["kenney-city-kit-commercial/detail-parasol-a.glb", 0.9, undefined],
  belediye: [V.sehir("building_B"), undefined, 4.6], sinema: [TIC("c"), undefined, 4.8],
  park: [V.sehir("park_base_decorated_trees"), undefined, 1.8], sutKulesi: [V.sehir("watertower"), 2.4, undefined],
  hiz1: [TIC("d"), undefined, 1.7], hiz2: [TIC("m"), undefined, 1.2], hiz3: [TIC("b"), undefined, 1.7],
  lamba: [V.sehir("streetlight"), 1.3, undefined], fener: [V.bayram("lantern"), 0.6, undefined], bank: [V.sehir("bench"), undefined, 0.8], cali: [V.sehir("bush_A"), 0.6, undefined],
  kamyon: [V.arac("truck"), undefined, 1.7], disKamyon: [V.arac("delivery"), undefined, 1.6],
  araba1: [V.arac("sedan"), undefined, 1.3], araba2: [V.arac("taxi"), undefined, 1.3], araba3: [V.arac("van"), undefined, 1.4],
  ...Object.fromEntries(V.kisi.map((y) => [y, [y, 0.55, undefined]])),
};

// İşletme arsaları (x, z merkezleri) — yollar x=0 ve z=0 boyunca
const ARSA: Record<Rol, [number, number]> = {
  ciftlik: [-9, -9], belediye: [6, -6], depo: [-7, 6], market: [-7, 12], restoran: [6, 6], eglence: [13.5, 13.5],
};
// Ev konmayacak alanlar (x1, z1, x2, z2): parseller, yollar, dönüş cepleri, kasaba kapısı (aşağıda hesaplanır)
const DOLU: [number, number, number, number][] = [
  [-1.6, -20, 1.6, 20], [-20, -1.6, 20, 1.6], [-20, -6.5, -14, 6.5], [-2.8, 10.8, 2.8, 16.4], [-2.8, -15.4, 2.8, -9.8], [11.8, -2.8, 17.4, 2.8],
];

// Her işletmenin ana yola bağlanan yan yolu: kapı noktası ve ana yoldaki kavşak.
// Ana yollar: x=0 (kuzey-güney) ve z=0 (doğu-batı).
const YAN_YOL: Record<Rol, { kapi: [number, number]; kavsak: [number, number] }> = {
  ciftlik: { kapi: [-9, -6.2], kavsak: [-9, 0] },
  belediye: { kapi: [6, -3.4], kavsak: [6, 0] },
  depo: { kapi: [-4.6, 6], kavsak: [0, 6] },
  market: { kapi: [-4.4, 12], kavsak: [0, 12] },
  restoran: { kapi: [3.4, 6], kavsak: [0, 6] },
  eglence: { kapi: [10.5, 6.6], kavsak: [10.5, 0] },
};
type Nokta = [number, number];
const KENAR: { kapi: Nokta; kavsak: Nokta } = { kapi: [-17.5, 0], kavsak: [-17.5, 0] }; // kasaba kapısındaki Gümrük
const SANTIYE: { kapi: Nokta; kavsak: Nokta } = { kapi: [9.6, -12.5], kavsak: [0, -12.5] }; // kasaba projesi şantiyesi
const SANTIYE_MERKEZ: Nokta = [12.6, -15];

// İşletme parselleri: her işletmenin çitle/çitle çevrili kendi alanı. kose = dik köşeli çokgen (saat yönünde),
// zemin = zemin dikdörtgenleri [x1, z1, x2, z2], sinir = çit türü.
type Parsel = { kose: Nokta[]; zemin: [number, number, number, number][]; renk: number; sinir: "cit" | "tel" | "cali" | "duvar" };
const PARSEL: Record<Rol | "santiye", Parsel> = {
  ciftlik: { kose: [[-17.8, -18.3], [-2.6, -18.3], [-2.6, -2.6], [-14.4, -2.6], [-14.4, -6.6], [-17.8, -6.6]],
    zemin: [[-17.8, -18.3, -2.6, -6.6], [-14.4, -6.6, -2.6, -2.6]], renk: 0x9cc870, sinir: "cit" },
  belediye: { kose: [[2.4, -10.4], [10, -10.4], [10, -2.6], [2.4, -2.6]], zemin: [[2.4, -10.4, 10, -2.6]], renk: 0xd9d2c3, sinir: "cali" },
  depo: { kose: [[-11.5, 2.6], [-2.6, 2.6], [-2.6, 9.0], [-11.5, 9.0]], zemin: [[-11.5, 2.6, -2.6, 9.0]], renk: 0x9b968c, sinir: "tel" },
  market: { kose: [[-11.5, 9.4], [-2.6, 9.4], [-2.6, 16.6], [-11.5, 16.6]], zemin: [[-11.5, 9.4, -2.6, 16.6]], renk: 0xd8cfbd, sinir: "duvar" },
  restoran: { kose: [[2.6, 2.6], [8.6, 2.6], [8.6, 10.4], [2.6, 10.4]], zemin: [[2.6, 2.6, 8.6, 10.4]], renk: 0xe2d3b4, sinir: "cali" },
  eglence: { kose: [[9.2, 4.0], [18.2, 4.0], [18.2, 18.4], [9.2, 18.4]], zemin: [[9.2, 4.0, 18.2, 18.4]], renk: 0xead8b8, sinir: "duvar" },
  santiye: { kose: [[8.6, -19.2], [17.8, -19.2], [17.8, -11.0], [8.6, -11.0]], zemin: [[8.6, -19.2, 17.8, -11.0]], renk: 0xb59a74, sinir: "tel" },
};
for (const p of Object.values(PARSEL)) for (const z of p.zemin) DOLU.push(z);
for (const { kapi, kavsak } of [...Object.values(YAN_YOL), SANTIYE])
  DOLU.push([Math.min(kapi[0], kavsak[0]) - 1.9, Math.min(kapi[1], kavsak[1]) - 1.9, Math.max(kapi[0], kavsak[0]) + 1.9, Math.max(kapi[1], kavsak[1]) + 1.9]);

/** İki nokta arasında sadece yolları kullanan güzergah */
function guzergah(a: { kapi: Nokta; kavsak: Nokta }, b: { kapi: Nokta; kavsak: Nokta }): Nokta[] {
  const yol: Nokta[] = [a.kapi, a.kavsak];
  const ayniDikey = a.kavsak[0] === 0 && b.kavsak[0] === 0; // ikisi de x=0 yolunda
  const ayniYatay = a.kavsak[1] === 0 && b.kavsak[1] === 0; // ikisi de z=0 yolunda
  if (!ayniDikey && !ayniYatay) yol.push([0, 0]);
  yol.push(b.kavsak, b.kapi);
  return yol.filter((n, i) => i === 0 || n[0] !== yol[i - 1][0] || n[1] !== yol[i - 1][1]);
}

/** Yolun orta çizgisinden sağ şeride kaydırılmış rota. Geri dönüşlerde (çıkmaz uç, kapı önü) şerit değiştirmek için
 *  yarım daire çizerek döner; böylece araç diğer şeride ışınlanmaz. `durak[j]` = j. köşeye kadar alınan yol. */
function seritYolu(yol: Nokta[], o = 0.5): { pts: Nokta[]; kum: number[]; durak: number[] } {
  const P = yol.filter((n, i) => i === 0 || n[0] !== yol[i - 1][0] || n[1] !== yol[i - 1][1]);
  const pts: Nokta[] = [];
  const durakIdx: number[] = [0];
  if (P.length < 2) return { pts: [P[0], P[0]], kum: [0, 0], durak: [0, 0] };
  const yon = (a: Nokta, b: Nokta): Nokta => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
  const sag = (d: Nokta): Nokta => [-d[1], d[0]];
  let d0 = yon(P[0], P[1]);
  pts.push([P[0][0] + sag(d0)[0] * o, P[0][1] + sag(d0)[1] * o]);
  for (let j = 1; j < P.length - 1; j++) {
    const d1 = yon(P[j - 1], P[j]), d2 = yon(P[j], P[j + 1]);
    const n1 = sag(d1), n2 = sag(d2);
    const dot = d1[0] * d2[0] + d1[1] * d2[1];
    if (dot < -0.9) {
      // U dönüşü: ucun etrafında yarım daire
      for (let k = 0; k <= 8; k++) {
        const t = (k / 8) * Math.PI;
        pts.push([P[j][0] + (n1[0] * Math.cos(t) + d1[0] * Math.sin(t)) * o, P[j][1] + (n1[1] * Math.cos(t) + d1[1] * Math.sin(t)) * o]);
        if (k === 4) durakIdx.push(pts.length - 1);
      }
    } else if (dot > 0.99) {
      pts.push([P[j][0] + n1[0] * o, P[j][1] + n1[1] * o]); durakIdx.push(pts.length - 1);
    } else {
      pts.push([P[j][0] + (n1[0] + n2[0]) * o, P[j][1] + (n1[1] + n2[1]) * o]); durakIdx.push(pts.length - 1);
    }
    d0 = d2;
  }
  const son = P[P.length - 1];
  pts.push([son[0] + sag(d0)[0] * o, son[1] + sag(d0)[1] * o]); durakIdx.push(pts.length - 1);
  const kum = [0];
  for (let i = 1; i < pts.length; i++) kum.push(kum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, kum, durak: durakIdx.map((x) => kum[x]) };
}

/** Şerit rotasında `m` uzunluk ilerideki konum ve yön */
function seritKonum(r: { pts: Nokta[]; kum: number[] }, m: number): { x: number; z: number; aci: number } {
  const L = r.kum[r.kum.length - 1];
  m = Math.max(0, Math.min(L, m));
  let i = 1;
  while (i < r.kum.length - 1 && r.kum[i] < m) i++;
  const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
  const seg = r.kum[i] - r.kum[i - 1] || 1;
  const f = Math.min(1, Math.max(0, (m - r.kum[i - 1]) / seg));
  return { x: ax + (bx - ax) * f, z: az + (bz - az) * f, aci: -Math.atan2(bz - az, bx - ax) };
}

// Trafik ışıklı kavşaklar: meydan (ana kavşak) ve Depo-Restoran kavşağı
const KAVSAKLAR = [{ x: 0, z: 0, yari: 2.3, faz: 0 }, { x: 0, z: 6, yari: 1.45, faz: 5000 }];
type Isik = "yesil" | "sari" | "kirmizi";
const ISIK_DONGU = 16000;
function isikDurum(k: number, eksen: "x" | "z", t: number): Isik {
  const ph = (t + KAVSAKLAR[k].faz) % ISIK_DONGU;
  if (eksen === "x") return ph < 6500 ? "yesil" : ph < 8000 ? "sari" : "kirmizi";
  return ph < 8000 ? "kirmizi" : ph < 14500 ? "yesil" : "sari";
}
interface Durak { m: number; k: number; eksen: "x" | "z"; anahtar: string }
type SeritRota = { pts: Nokta[]; kum: number[] };
/** Rotanın ışıklı kavşaklara girdiği yerler: aracın duracağı çizgi */
function duraklariBul(r: SeritRota): Durak[] {
  const L = r.kum[r.kum.length - 1];
  const out: Durak[] = [];
  let onceki = seritKonum(r, 0);
  const icinde = (p: { x: number; z: number }, K: { x: number; z: number; yari: number }) => Math.abs(p.x - K.x) < K.yari && Math.abs(p.z - K.z) < K.yari;
  const iceride = KAVSAKLAR.map((K) => icinde(onceki, K));
  for (let m = 0.15; m <= L; m += 0.15) {
    const p = seritKonum(r, m);
    KAVSAKLAR.forEach((K, k) => {
      const ic = icinde(p, K);
      if (ic && !iceride[k]) {
        const dx = p.x - onceki.x, dz = p.z - onceki.z;
        const eksen = Math.abs(dx) > Math.abs(dz) ? "x" : "z";
        out.push({ m: m - 0.45, k, eksen, anahtar: `${k}${eksen}${Math.sign(eksen === "x" ? dx : dz)}` });
      }
      iceride[k] = ic;
    });
    onceki = p;
  }
  return out;
}

const TARLA_YER: [number, number][] = [
  [-16, -16.5], [-12.6, -16.5], [-9.2, -16.5], [-5.8, -16.5], [-16, -13.7], [-12.6, -13.7], [-9.2, -13.7], [-5.8, -13.7],
  [-16, -10.9], [-12.9, -10.9], [-16, -8.1], [-12.9, -8.1],
];

interface Hareketli { obj: THREE.Object3D; guncelle: (t: number, dt: number) => void }

export class KasabaSahne {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.OrthographicCamera;
  aci = Math.PI / 4;
  zoom = 1;
  dinamik = new THREE.Group();
  hareketliler: Hareketli[] = [];
  tiklanabilir: { obj: THREE.Object3D; rol: Rol; sefer?: SeferBilgi }[] = [];
  evYerleri: [number, number][] = [];
  sonImza = "";
  calisiyor = true;
  private kare = 0;
  private tik?: (r: Rol, sefer?: SeferBilgi) => void;
  private sablonlar = new Map<string, THREE.Object3D>();
  private hazir = false;
  private sonDurum?: Durum;
  private sonT = 0;
  private hemi!: THREE.HemisphereLight;
  private gunes!: THREE.DirectionalLight;
  private lambaYer: [number, number][] = [];
  private ortamGrup = new THREE.Group();
  private ortamImza = "";
  private yagis: { geo: THREE.BufferGeometry; hiz: number; kar: boolean } | null = null;

  /** Şablonun kopyası (yüklenmediyse boş grup) */
  private k(ad: string): THREE.Object3D {
    const t = this.sablonlar.get(ad);
    if (!t) return new THREE.Group();
    const c = iskeletKlonla(t);
    c.userData.animasyonlar = t.userData.animasyonlar; // klonlama userData'yı JSON ile kopyalar, klipler bozulur
    return c;
  }
  /** Araç modelleri +z'ye bakar; kasabada araçlar +x yönünde ilerler */
  private arac(ad: string) {
    const g = new THREE.Group(); const m = this.k(ad); m.rotation.y = Math.PI / 2; g.add(m); return g;
  }
  private async yukle() {
    await Promise.all(Object.entries(SABLON).map(async ([ad, [yol, h, w]]) => {
      try { this.sablonlar.set(ad, await model(yol, h, w)); } catch (e) { console.warn("model yok", yol, e); }
    }));
    if (!this.calisiyor) return;
    this.hazir = true;
    this.sabitModeller();
    this.sonImza = "";
    if (this.sonDurum) this.guncelle(this.sonDurum);
  }

  constructor(private canvas: HTMLCanvasElement, tik?: (r: Rol, sefer?: SeferBilgi) => void) {
    this.tik = tik;
    if (import.meta.env.DEV) (window as any).__ks = this;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    gorselKalite(this.renderer, this.scene, 0.06, false);
    this.camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
    this.scene.background = new THREE.Color(0xbfe3f2);

    const hemi = this.hemi = new THREE.HemisphereLight(0xffffff, 0x8cc66d, 1.5);
    this.scene.add(hemi);
    const gunes = this.gunes = new THREE.DirectionalLight(0xfff2d6, 2.2);
    gunes.position.set(15, 25, 10);
    gunes.castShadow = true;
    gunes.shadow.mapSize.set(2048, 2048);
    gunes.shadow.bias = -0.0006; gunes.shadow.normalBias = 0.03; gunes.shadow.radius = 3;
    const sc = gunes.shadow.camera; sc.left = -25; sc.right = 25; sc.top = 25; sc.bottom = -25; sc.far = 80;
    this.scene.add(gunes);

    this.sabitleriKur();
    this.scene.add(this.dinamik);
    this.evYerleriniHesapla();
    this.boyutla();
    this.kontroller();
    this.renderer.setAnimationLoop((t) => this.ciz(t));
    void this.yukle();
  }

  private sabitleriKur() {
    // Kasaba geniş bir arazinin ortasında: uzaklara uzanan çayır, ormanlar, tepeler, tarlalar, dağlar
    const zemin = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), this.zeminMat);
    zemin.rotation.x = -Math.PI / 2; zemin.receiveShadow = true;
    this.scene.add(zemin);
    this.araziKur();
    // yollar
    // tek giriş: doğu-batı yolu batıdaki kasaba kapısından girer; diğer uçlar kasabanın içinde biter
    for (const [w, d, x, z] of [[36.5, 2.2, -3, 0], [2.2, 27, 0, 0.5]]) {
      const y = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), M.mat(M.R.yol));
      y.position.set(x, 0.03, z); y.receiveShadow = true; this.scene.add(y);
    }
    this.kapiKur();
    // çıkmaz uçlarda dönüş cepleri (araçlar burada yarım daire çizip döner)
    for (const [x, z] of [[0, 13.6], [0, -12.6], [14.6, 0]] as Nokta[]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.06, 24), M.mat(M.R.yol));
      c.position.set(x, 0.031, z); c.receiveShadow = true; this.scene.add(c);
    }
    // işletmelere giden yan yollar
    for (const { kapi, kavsak } of [...Object.values(YAN_YOL), SANTIYE]) {
      const w = Math.abs(kapi[0] - kavsak[0]) || 1.4, dd = Math.abs(kapi[1] - kavsak[1]) || 1.4;
      const y = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.05, dd + 0.7), M.mat(M.R.yol));
      y.position.set((kapi[0] + kavsak[0]) / 2, 0.025, (kapi[1] + kavsak[1]) / 2); y.receiveShadow = true; this.scene.add(y);
    }
    for (let i = -19; i <= 19; i += 2.5) {
      if (Math.abs(i) < 2) continue;
      if (i < 14) this.scene.add(M.kutu(1, 0.01, 0.12, M.R.yolCizgi, i, 0.06, 0));
      if (Math.abs(i - 0.5) < 13) this.scene.add(M.kutu(0.12, 0.01, 1, M.R.yolCizgi, 0, 0.06, i));
    }
    this.parselleriKur();
    this.kaldirimKur();
    this.isiklariKur();
    // meydan
    const meydan = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.08, 16), M.mat(M.R.krem));
    meydan.position.y = 0.05; this.scene.add(meydan);
    this.scene.add(M.silindir(0.5, 0.5, M.R.gri, 0, 0, 0, 8));
    this.scene.add(M.silindir(0.35, 0.3, M.R.mavi, 0, 0.5, 0, 8));
  }

  /** İşletme parselleri: kendi zemini, çevresinde çit/çalı/duvar (yolun girdiği yerde kapı açıklığı), kapı önü meydanı ve süsler */
  private parselleriKur() {
    const yollar = [...Object.values(YAN_YOL), SANTIYE];
    for (const [ad, p] of Object.entries(PARSEL) as [Rol | "santiye", Parsel][]) {
      const zm = M.mat(p.renk);
      for (const [x1, z1, x2, z2] of p.zemin) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, 0.03, z2 - z1), zm);
        m.position.set((x1 + x2) / 2, 0.012, (z1 + z2) / 2); m.receiveShadow = true; this.scene.add(m);
      }
      // sınır
      const [renk, h, kal] = p.sinir === "cit" ? [M.R.ahsap, 0.45, 0.08] : p.sinir === "tel" ? [0x8a9097, 0.6, 0.05] : p.sinir === "cali" ? [M.R.agacYaprak2, 0.38, 0.32] : [M.R.krem, 0.32, 0.22];
      const seg = (ax: number, az: number, bx: number, bz: number) => {
        const L = Math.hypot(bx - ax, bz - az); if (L < 0.1) return;
        const yatay = az === bz;
        this.scene.add(M.kutu(yatay ? L : kal, h, yatay ? kal : L, renk, (ax + bx) / 2, 0, (az + bz) / 2));
        if (p.sinir === "cit" || p.sinir === "tel") for (let t = 0; t <= L; t += 1.2) {
          const x = ax + ((bx - ax) * t) / L, z = az + ((bz - az) * t) / L;
          this.scene.add(M.kutu(0.12, h + 0.15, 0.12, p.sinir === "cit" ? M.R.kahve : M.R.koyuGri, x, 0, z));
        }
      };
      p.kose.forEach((a, i) => {
        const b = p.kose[(i + 1) % p.kose.length];
        const yatay = a[1] === b[1];
        // kenarı kesen yollar → kapı açıklığı
        const bosluk: [number, number][] = [];
        for (const { kapi, kavsak } of yollar) {
          if (yatay && kapi[0] === kavsak[0] && Math.min(kapi[1], kavsak[1]) <= a[1] && Math.max(kapi[1], kavsak[1]) >= a[1] && kapi[0] > Math.min(a[0], b[0]) && kapi[0] < Math.max(a[0], b[0])) bosluk.push([kapi[0] - 1.9, kapi[0] + 1.9]);
          if (!yatay && kapi[1] === kavsak[1] && Math.min(kapi[0], kavsak[0]) <= a[0] && Math.max(kapi[0], kavsak[0]) >= a[0] && kapi[1] > Math.min(a[1], b[1]) && kapi[1] < Math.max(a[1], b[1])) bosluk.push([kapi[1] - 1.9, kapi[1] + 1.9]);
        }
        const k1 = yatay ? Math.min(a[0], b[0]) : Math.min(a[1], b[1]), k2 = yatay ? Math.max(a[0], b[0]) : Math.max(a[1], b[1]);
        let bas = k1;
        for (const [g1, g2] of bosluk.sort((x, y) => x[0] - y[0])) {
          if (g1 > bas) yatay ? seg(bas, a[1], g1, a[1]) : seg(a[0], bas, a[0], g1);
          // kapı direkleri
          for (const g of [g1, g2]) this.scene.add(yatay ? M.kutu(0.3, 0.9, 0.3, M.R.krem, g, 0, a[1]) : M.kutu(0.3, 0.9, 0.3, M.R.krem, a[0], 0, g));
          bas = Math.max(bas, g2);
        }
        if (k2 > bas) yatay ? seg(bas, a[1], k2, a[1]) : seg(a[0], bas, a[0], k2);
      });
      if (ad === "santiye") continue;
      // kapı önü meydanı: yolun bittiği yerden binaya kadar taş döşeme
      const { kapi, kavsak } = YAN_YOL[ad];
      const [bx, bz] = ARSA[ad];
      const tas = M.mat(0xe6dcc6);
      const dosem = (x1: number, z1: number, x2: number, z2: number) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x2 - x1), 0.05, Math.abs(z2 - z1)), tas);
        m.position.set((x1 + x2) / 2, 0.025, (z1 + z2) / 2); m.receiveShadow = true; this.scene.add(m);
      };
      if (kapi[0] === kavsak[0]) { const sg = Math.sign(kapi[1] - kavsak[1]); dosem(kapi[0] - 1.6, kapi[1] + sg * 0.35, kapi[0] + 1.6, kapi[1] + sg * 1.6); }
      else { const sg = Math.sign(kapi[0] - kavsak[0]); dosem(kapi[0] + sg * 0.35, kapi[1] - 1.6, kapi[0] + sg * 1.6, kapi[1] + 1.6); }
      void bx; void bz;
    }
    // süsler
    const cizgi = (x: number, z: number, w: number, d: number) => this.scene.add(M.kutu(w, 0.01, d, M.R.yolCizgi, x, 0.03, z));
    // Depo: kamyon park yerleri ve palet yığınları
    // doğu şeridi: kapının iki yanında 2'şer cep; kuzey çit boyunca 4 cep (çizgili)
    for (const z of [2.72, 3.55, 4.38, 7.42, 8.25, 8.98]) cizgi(-3.75, z, 1.5, 0.05);
    cizgi(-4.5, 3.55, 0.05, 1.7); cizgi(-4.5, 8.2, 0.05, 1.6);
    for (let i = 0; i < 5; i++) cizgi(-5.6 - i * 1.4, 3.1, 0.05, 0.85);
    cizgi(-8.4, 3.55, 5.6, 0.05);
    for (const [x, z] of [[-10.9, 8.3], [-10.0, 8.3], [-10.9, 7.4]] as Nokta[]) { this.scene.add(M.kutu(0.8, 0.12, 0.8, M.R.ahsap, x, 0, z)); this.scene.add(M.kutu(0.6, 0.5, 0.6, M.R.toprakAcik, x, 0.12, z)); }
    // Market: otopark ve alışveriş arabası durağı
    for (let i = 0; i < 4; i++) cizgi(-10.9 + i * 1.4, 15.3, 0.06, 1.8);
    this.scene.add(M.kutu(1.2, 0.5, 0.5, M.R.gri, -4.0, 0, 15.8));
    // Belediye: bayrak direği, çiçek tarhları, banklar
    this.scene.add(M.silindir(0.06, 3.2, M.R.gri, 3.6, 0, -3.6, 6));
    this.scene.add(M.kutu(0.05, 0.55, 0.85, M.R.kirmizi, 3.6, 2.6, -3.2));
    for (const [x, z] of [[8.6, -3.6], [3.6, -9.2], [8.6, -9.2]] as Nokta[]) { this.scene.add(M.kutu(1.4, 0.18, 1.0, M.R.kahve, x, 0, z)); this.scene.add(M.kutu(1.2, 0.12, 0.8, M.R.pembe, x, 0.18, z)); }
    // Restoran: saksılar
    for (const [x, z] of [[3.1, 3.2], [3.1, 9.8], [8.0, 9.8]] as Nokta[]) { this.scene.add(M.silindir(0.3, 0.4, M.R.toprak, x, 0, z, 8)); this.scene.add(M.silindir(0.32, 0.3, M.R.agacYaprak, x, 0.4, z, 8)); }
    // Eğlence: giriş meydanı ve gişe
    { const m = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.05, 2.0), M.mat(0xf0c98a)); m.position.set(13.6, 0.025, 8.2); m.receiveShadow = true; this.scene.add(m); }
    this.scene.add(M.kutu(0.9, 1.1, 0.9, M.R.kirmizi, 12.0, 0, 6.2)); this.scene.add(M.kutu(1.1, 0.15, 1.1, M.R.sari, 12.0, 1.1, 6.2));
  }

  /** Kaldırım: yolların (ana yollar, yan yollar, dönüş cepleri, meydan) çevresinde sabit genişlikte şerit.
   *  Izgara üstünde hesaplanır; böylece kavşak köşeleri, yan yol ağızları ve cepler kesintisiz döner. */
  private kaldirimKur() {
    const H = 0.1, GEN = 0.8, A = 0.15;
    type Sekil = { r: [number, number, number, number] } | { c: [number, number, number] };
    const yollar: Sekil[] = [
      { r: [-21, -1.1, 14.6, 1.1] }, { r: [-1.1, -13, 1.1, 14] },
      { c: [0, 13.6, 1.9] }, { c: [0, -12.6, 1.9] }, { c: [14.6, 0, 1.9] }, { c: [0, 0, 2.2] },
    ];
    for (const { kapi, kavsak } of [...Object.values(YAN_YOL), SANTIYE]) {
      const w = Math.abs(kapi[0] - kavsak[0]) ? Math.abs(kapi[0] - kavsak[0]) / 2 + 0.35 : 1.05;
      const d = Math.abs(kapi[1] - kavsak[1]) ? Math.abs(kapi[1] - kavsak[1]) / 2 + 0.35 : 1.05;
      const cx = (kapi[0] + kavsak[0]) / 2, cz = (kapi[1] + kavsak[1]) / 2;
      yollar.push({ r: [cx - w, cz - d, cx + w, cz + d] });
    }
    // kaldırım olmayacak yerler: kapı önü meydanları, kasaba kapısı, parsellerin içi (yan yol kenarı hariç)
    const yasak: [number, number, number, number][] = [[-30, -30, -18.2, 30]];
    for (const r of Object.keys(YAN_YOL) as Rol[]) {
      const { kapi, kavsak } = YAN_YOL[r];
      if (kapi[0] === kavsak[0]) { const sg = Math.sign(kapi[1] - kavsak[1]); yasak.push([kapi[0] - 1.9, Math.min(kapi[1], kapi[1] + sg * 2), kapi[0] + 1.9, Math.max(kapi[1], kapi[1] + sg * 2)]); }
      else { const sg = Math.sign(kapi[0] - kavsak[0]); yasak.push([Math.min(kapi[0], kapi[0] + sg * 2), kapi[1] - 1.9, Math.max(kapi[0], kapi[0] + sg * 2), kapi[1] + 1.9]); }
    }
    const uzak = (x: number, z: number) => {
      let m = Infinity;
      for (const y of yollar) {
        if ("r" in y) { const [x1, z1, x2, z2] = y.r; const dx = Math.max(x1 - x, 0, x - x2), dz = Math.max(z1 - z, 0, z - z2); m = Math.min(m, Math.hypot(dx, dz)); }
        else { const [cx, cz, rr] = y.c; m = Math.min(m, Math.max(0, Math.hypot(x - cx, z - cz) - rr)); }
        if (m === 0) return 0;
      }
      return m;
    };
    const parcalar: [number, number, number][] = []; // z, x1, x2
    for (let z = -20; z <= 20; z += A) {
      let bas: number | null = null;
      for (let x = -19; x <= 19.01; x += A) {
        const mm = uzak(x, z);
        const ok = mm > 0 && mm <= GEN && !yasak.some(([x1, z1, x2, z2]) => x > x1 && x < x2 && z > z1 && z < z2);
        if (ok && bas === null) bas = x;
        if (!ok && bas !== null) { parcalar.push([z, bas, x]); bas = null; }
      }
      if (bas !== null) parcalar.push([z, bas, 19]);
    }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, H, 1), M.mat(0xcfc8b8), parcalar.length);
    const mt = new THREE.Matrix4();
    parcalar.forEach(([z, x1, x2], i) => { mt.makeScale(x2 - x1, 1, A + 0.002); mt.setPosition((x1 + x2) / 2 - A / 2, H / 2, z); im.setMatrixAt(i, mt); });
    im.receiveShadow = true; this.scene.add(im);
    // yaya geçitleri (zebra): meydanın dört ağzında, Depo-Restoran kavşağında ve yan yol ağızlarında
    const zebra = (x: number, z: number, yatay: boolean) => {
      for (let i = -3; i <= 3; i++) {
        const c = yatay ? M.kutu(0.5, 0.01, 0.16, M.R.yolCizgi, x, 0.062, z + i * 0.3) : M.kutu(0.16, 0.01, 0.5, M.R.yolCizgi, x + i * 0.3, 0.062, z);
        this.scene.add(c);
      }
    };
    zebra(-2.75, 0, true); zebra(2.75, 0, true); zebra(0, -2.75, false); zebra(0, 2.75, false);
    zebra(0, 4.1, false); zebra(0, 7.9, false);
    for (const { kapi, kavsak } of [...Object.values(YAN_YOL), SANTIYE]) {
      if (kavsak[1] === 6 && kavsak[0] === 0) continue;
      if (Math.abs(kapi[0] - kavsak[0]) > Math.abs(kapi[1] - kavsak[1])) zebra(kavsak[0] + Math.sign(kapi[0] - kavsak[0]) * 1.6, kavsak[1], true);
      else zebra(kavsak[0], kavsak[1] + Math.sign(kapi[1] - kavsak[1]) * 1.6, false);
    }
  }

  private isikKafalari: { mat: THREE.MeshStandardMaterial[]; k: number; eksen: "x" | "z" }[] = [];
  /** Kavşak köşelerinde trafik ışıkları; her direk kendi yönündeki trafiğe bakar */
  private isiklariKur() {
    KAVSAKLAR.forEach((K, k) => {
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as Nokta[]) {
        const g = new THREE.Group();
        const a = K.yari + 0.25;
        g.position.set(K.x + sx * Math.max(a, 1.55), 0, K.z + sz * Math.max(a, 1.55));
        g.add(M.silindir(0.045, 1.45, M.R.koyuGri, 0, 0, 0, 6));
        const kafa = new THREE.Group(); kafa.position.y = 1.45;
        kafa.add(M.kutu(0.24, 0.62, 0.14, M.R.siyah, 0, 0, 0));
        const eksen: "x" | "z" = sx * sz > 0 ? "x" : "z";
        // yaklaşan araca bak: x ekseninde gelenler bu köşeye -sx yönünden gelir
        kafa.rotation.y = eksen === "x" ? (sx > 0 ? Math.PI / 2 : -Math.PI / 2) : (sz > 0 ? 0 : Math.PI);
        const matlar = [0xff3b30, 0xffc107, 0x34c759].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.1, roughness: 0.4 }));
        matlar.forEach((m, i) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), m); l.position.set(0, 0.5 - i * 0.19, 0.075); kafa.add(l); });
        g.add(kafa);
        this.scene.add(g);
        this.isikKafalari.push({ mat: matlar, k, eksen });
      }
    });
  }
  private isiklariGuncelle(t: number) {
    for (const h of this.isikKafalari) {
      const d = isikDurum(h.k, h.eksen, t);
      const i = d === "kirmizi" ? 0 : d === "sari" ? 1 : 2;
      h.mat.forEach((m, n) => { m.emissiveIntensity = n === i ? 2.2 : 0.05; m.color.setScalar(n === i ? 1 : 0.25); if (n === i) m.color.setHex([0xff3b30, 0xffc107, 0x34c759][n]); });
    }
  }

  /** Araç ilerletme: hedef konuma (zamana bağlı) yetişmeye çalışır, kırmızı ışıkta durak çizgisinde sıraya girer. */
  private kuyruk = new Map<string, Map<object, number>>();
  private trafikAdim(arac: object, duraklar: Durak[], tur: number, durum: { m: number }, hedef: number, vmax: number, dt: number, t: number) {
    if (durum.m < 0) durum.m = hedef;
    let adim = Math.max(0, Math.min(hedef - durum.m, vmax * dt));
    for (const d of duraklar) {
      const tabanlar = tur ? [Math.floor(durum.m / tur) * tur, (Math.floor(durum.m / tur) + 1) * tur] : [0];
      for (const off of tabanlar) {
        const kalan = d.m + off - durum.m;
        if (kalan < -0.01 || kalan > 7) continue;
        let q = this.kuyruk.get(d.anahtar);
        if (!q) { q = new Map(); this.kuyruk.set(d.anahtar, q); }
        const isik = isikDurum(d.k, d.eksen, t);
        if (isik === "yesil" || (isik === "sari" && kalan < 0.7)) { q.delete(arac); continue; }
        q.set(arac, kalan);
        let sira = 0;
        for (const [o, v] of q) if (o !== arac && v < kalan - 0.01) sira++;
        adim = Math.min(adim, Math.max(0, kalan - sira * 1.25));
      }
    }
    durum.m += adim;
  }

  zeminMat = new THREE.MeshStandardMaterial({ color: 0x8cc66d, roughness: 1 });
  private yaprakMat = new THREE.MeshStandardMaterial({ color: 0x5fa04a, roughness: 0.9, flatShading: true });
  private yaprakMat2 = new THREE.MeshStandardMaterial({ color: 0x77b552, roughness: 0.9, flatShading: true });
  private tepeMat = new THREE.MeshStandardMaterial({ color: 0x86bd62, roughness: 1, flatShading: true });
  private tarlaMatlar = [0xd9c06a, 0x9cc65a, 0xa47a4c, 0xc8d77a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 }));
  private agacModelleri: THREE.Object3D[] = [];
  private mevsimAd = "";

  /** Kasabanın dışındaki doğa: hep aynı görünsün diye sabit tohumlu rastgele */
  private araziKur() {
    let tohum = 7;
    const r = () => { tohum = (tohum * 16807) % 2147483647; return tohum / 2147483647; };
    const disarida = (x: number, z: number) => Math.abs(x) > 23 || Math.abs(z) > 23;
    // kasabadan dışarı uzanan batı yolu (kapıdan ufka)
    const yol = new THREE.Mesh(new THREE.BoxGeometry(140, 0.05, 2.2), M.mat(M.R.yol));
    yol.position.set(-21 - 70, 0.025, 0); yol.receiveShadow = true; this.scene.add(yol);
    // yamalı tarlalar (kuzeybatı ve güneydoğu)
    for (let i = 0; i < 26; i++) {
      const x = (r() < 0.5 ? -1 : 1) * (30 + r() * 45), z = (r() < 0.5 ? -1 : 1) * (28 + r() * 45);
      if (Math.abs(z) < 4) continue;
      const t = new THREE.Mesh(new THREE.BoxGeometry(5 + r() * 6, 0.04, 4 + r() * 5), this.tarlaMatlar[i % 4]);
      t.position.set(x, 0.02, z); t.rotation.y = Math.round(r()) * 0.05; t.receiveShadow = true; this.scene.add(t);
    }
    // ormanlar: tek çizimde yüzlerce ağaç (InstancedMesh)
    const govde = new THREE.CylinderGeometry(0.12, 0.16, 0.7, 5); govde.translate(0, 0.35, 0);
    const tac1 = new THREE.ConeGeometry(0.85, 2.0, 6); tac1.translate(0, 1.6, 0);
    const tac2 = new THREE.IcosahedronGeometry(0.9, 0); tac2.translate(0, 1.4, 0);
    const N = 420;
    const g1 = new THREE.InstancedMesh(govde, M.mat(M.R.toprak), N);
    const y1 = new THREE.InstancedMesh(tac1, this.yaprakMat, N);
    const y2 = new THREE.InstancedMesh(tac2, this.yaprakMat2, N);
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    let n1 = 0, n2 = 0, ng = 0;
    const merkezler: [number, number][] = [[-45, -40], [40, -48], [55, 30], [-38, 52], [-70, 10], [70, -5], [5, 70], [0, -72]];
    for (const [mx, mz] of merkezler) for (let i = 0; i < 52; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 16;
      const x = mx + Math.cos(a) * d, z = mz + Math.sin(a) * d;
      if (!disarida(x, z) || Math.abs(z) < 3.5) continue;
      const s0 = 0.8 + r() * 0.9;
      mtx.compose(v.set(x, 0, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6), sc.set(s0, s0, s0));
      if (ng < N) g1.setMatrixAt(ng++, mtx);
      if (r() < 0.55) { if (n1 < N) y1.setMatrixAt(n1++, mtx); } else if (n2 < N) y2.setMatrixAt(n2++, mtx);
    }
    // seyrek tek ağaçlar
    for (let i = 0; i < 160; i++) {
      const x = r() * 180 - 90, z = r() * 180 - 90;
      if (!disarida(x, z) || Math.abs(z) < 3.5) continue;
      const s0 = 0.7 + r() * 0.8;
      mtx.compose(v.set(x, 0, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6), sc.set(s0, s0, s0));
      if (ng < N) g1.setMatrixAt(ng++, mtx);
      if (r() < 0.5) { if (n1 < N) y1.setMatrixAt(n1++, mtx); } else if (n2 < N) y2.setMatrixAt(n2++, mtx);
    }
    g1.count = ng; y1.count = n1; y2.count = n2;
    for (const m of [g1, y1, y2]) { m.castShadow = true; m.receiveShadow = true; this.scene.add(m); }
    // yumuşak tepeler ve uzakta karlı dağlar
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + r() * 0.3, d = 60 + r() * 30;
      const t = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), this.tepeMat);
      t.scale.set(10 + r() * 10, 3 + r() * 4, 10 + r() * 10); t.position.set(Math.cos(a) * d, -1, Math.sin(a) * d);
      if (Math.abs(t.position.z) < 12 && t.position.x < 0) continue;
      t.receiveShadow = true; this.scene.add(t);
    }
    const dagMat = new THREE.MeshStandardMaterial({ color: 0x8f9aa6, roughness: 1, flatShading: true });
    const karMat = new THREE.MeshStandardMaterial({ color: 0xf6f8fb, roughness: 1, flatShading: true });
    for (let i = 0; i < 9; i++) {
      const a = -0.6 + i * 0.32, d = 115 + r() * 15, h = 18 + r() * 14;
      const dag = new THREE.Mesh(new THREE.ConeGeometry(14 + r() * 8, h, 6), dagMat);
      dag.position.set(Math.cos(a) * d, h / 2 - 2, Math.sin(a) * d - 40); this.scene.add(dag);
      const tepe = new THREE.Mesh(new THREE.ConeGeometry(5.5, h * 0.32, 6), karMat);
      tepe.position.set(dag.position.x, dag.position.y + h * 0.34, dag.position.z); this.scene.add(tepe);
    }
    // küçük bir göl
    const gol = new THREE.Mesh(new THREE.CircleGeometry(9, 24), new THREE.MeshStandardMaterial({ color: 0x6fb3d9, roughness: 0.3, metalness: 0.1 }));
    gol.rotation.x = -Math.PI / 2; gol.scale.set(1.4, 1, 1); gol.position.set(34, 0.03, 34); this.scene.add(gol);
  }

  /** Mevsime göre çimen, yaprak ve ağaç renkleri */
  private mevsimUygula(mevsim: string) {
    if (mevsim === this.mevsimAd) return;
    this.mevsimAd = mevsim;
    const R: Record<string, [number, number, number, number]> = { // çimen, yaprak, yaprak2, tepe
      ilkbahar: [0x8fcf6a, 0x5fae4a, 0xf2a7c3, 0x8cc866],
      yaz: [0xa9c95e, 0x4f9a3c, 0x6aab45, 0xa6c45c],
      sonbahar: [0xc2b46a, 0xd9822b, 0xe0b33a, 0xb9a85e],
      kis: [0xe9eff3, 0x4d7a5a, 0xdfe8ee, 0xe4ebf0],
    };
    const [c, y1, y2, t] = R[mevsim] ?? R.ilkbahar;
    this.zeminMat.color.setHex(c); this.yaprakMat.color.setHex(y1); this.yaprakMat2.color.setHex(y2); this.tepeMat.color.setHex(t);
    // kasabadaki ağaç modelleri: yeşil yaprakları mevsim rengine boya
    const hedef = new THREE.Color(mevsim === "sonbahar" ? 0xd98a2e : mevsim === "kis" ? 0xe6edf2 : mevsim === "yaz" ? 0x4f9a3c : 0x6fbf55);
    for (const a of this.agacModelleri) a.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!mat?.color) return;
      if (!m.userData.asilRenk) { m.userData.asilRenk = mat.color.getHex(); m.material = mat.clone(); }
      const asil = new THREE.Color(m.userData.asilRenk);
      const yeni = m.material as THREE.MeshStandardMaterial;
      yeni.color.copy(asil);
      if (yeni.map) {
        // dokulu (renk atlası) modeller: tüm modeli mevsim tonuyla çarp
        const ton = { sonbahar: 0xffb068, kis: 0xe4ecf2, yaz: 0xeef6d8, ilkbahar: 0xffffff }[mevsim] ?? 0xffffff;
        yeni.color.setHex(ton);
      } else if (asil.g > asil.r * 1.1 && asil.g > asil.b) yeni.color.lerp(hedef, mevsim === "kis" ? 0.75 : 0.7);
    });
  }

  /** Modeller yüklenince: kenar ağaçları, sokak lambaları, banklar */
  private sabitModeller() {
    const g = new THREE.Group();
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 19 + Math.random() * 1.3;
      const x = Math.max(-20.4, Math.min(20.4, Math.cos(a) * r * 1.2));
      const z = Math.max(-20.4, Math.min(20.4, Math.sin(a) * r * 1.2));
      if (x < -14 && Math.abs(z) < 6) continue; // kapı ve gümrük alanı
      const t = this.k(AGACLAR[i % AGACLAR.length]); t.position.set(x, 0, z); t.rotation.y = Math.random() * 6;
      t.scale.setScalar(0.8 + Math.random() * 0.6); g.add(t); this.agacModelleri.push(t);
    }
    // ana yol boyunca sokak lambaları
    for (let x = -13; x <= 13; x += 5.2) { const l = this.k("lamba"); l.position.set(x, 0.1, 1.8); l.rotation.y = Math.PI; g.add(l); this.lambaYer.push([x, 1.8]); }
    for (let z = -11; z <= 13; z += 5.2) { if (Math.abs(z) < 2.6) continue; const l = this.k("lamba"); l.position.set(1.8, 0.1, z); l.rotation.y = -Math.PI / 2; g.add(l); this.lambaYer.push([1.8, z]); }
    this.scene.add(this.ortamGrup);
    // meydanda banklar ve çalılar
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const b = this.k("bank"); b.position.set(Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6); b.rotation.y = -a - Math.PI / 2; g.add(b);
      const c = this.k("cali"); c.position.set(Math.cos(a) * 3.3, 0, Math.sin(a) * 3.3); g.add(c);
    }
    this.scene.add(g);
  }

  /** Kasabanın tek giriş kapısı ve yanındaki Gümrük binası (bölge pazarına giden/gelen mallar buradan geçer) */
  private kapiKur() {
    const g = new THREE.Group();
    // kemer
    g.add(M.kutu(0.7, 3.2, 0.7, M.R.krem, -19.6, 0, -1.8), M.kutu(0.7, 3.2, 0.7, M.R.krem, -19.6, 0, 1.8));
    g.add(M.kutu(0.9, 0.6, 4.4, M.R.kirmizi, -19.6, 3.1, 0));
    g.add(M.kutu(0.2, 0.5, 2.6, M.R.beyaz, -19.1, 3.15, 0));
    // bariyer
    g.add(M.kutu(0.3, 0.9, 0.3, M.R.koyuGri, -18.4, 0, 1.3));
    const bar = M.kutu(0.12, 0.12, 2.4, M.R.kirmizi, -18.4, 0.85, 0.1); g.add(bar);
    for (let i = 0; i < 4; i++) g.add(M.kutu(0.14, 0.14, 0.25, M.R.beyaz, -18.4, 0.84, -0.8 + i * 0.6));
    // Gümrük binası
    g.add(M.kutu(4, 2.2, 3, M.R.beyaz, -17.2, 0, -4.2));
    g.add(M.cati(4.4, 1.1, 3.4, M.R.lacivert, -17.2, 2.2, -4.2));
    g.add(M.kutu(1, 1.4, 0.1, M.R.kahve, -17.2, 0, -2.65));
    for (const x of [-18.5, -15.9]) g.add(M.kutu(0.8, 0.7, 0.1, M.R.cam, x, 1.0, -2.65));
    g.add(M.kutu(2.6, 0.5, 0.12, M.R.lacivert, -17.2, 2.35, -2.6));
    // bayrak direği
    g.add(M.silindir(0.06, 4, M.R.gri, -14.9, 0, -2.6, 6));
    g.add(M.kutu(0.05, 0.6, 0.9, M.R.kirmizi, -14.9, 3.3, -2.15));
    // kapı önü yük alanı ve konteynerler
    g.add(M.kutu(3.6, 0.04, 2.4, M.R.gri, -16.8, 0, 3.4));
    g.add(M.kutu(2.2, 1.1, 1, M.R.turuncu, -17.6, 0.02, 3.0), M.kutu(2.2, 1.1, 1, M.R.mavi, -17.6, 0.02, 4.1), M.kutu(2.2, 1.1, 1, M.R.yesil, -17.6, 1.12, 3.5));
    this.scene.add(g);
  }

  private evYerleriniHesapla() {
    const yerler: [number, number][] = [];
    for (let x = -17; x <= 17; x += 2.6) for (let z = -17; z <= 17; z += 2.6) {
      if (DOLU.some(([x1, z1, x2, z2]) => x > x1 - 1 && x < x2 + 1 && z > z1 - 1 && z < z2 + 1)) continue;
      yerler.push([x, z]);
    }
    // kasaba merkezden dışa doğru büyür
    yerler.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
    this.evYerleri = yerler;
  }

  boyutla() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    const oran = w / h;
    const boy = 17 / this.zoom;
    this.camera.left = -boy * oran; this.camera.right = boy * oran; this.camera.top = boy; this.camera.bottom = -boy;
    this.camera.updateProjectionMatrix();
    this.kameraYerlestir();
  }

  private kameraYerlestir() {
    const r = 40;
    this.camera.position.set(Math.cos(this.aci) * r, 30, Math.sin(this.aci) * r);
    this.camera.lookAt(0, 0, 0);
  }

  yakinlas(k: number) { this.zoom = Math.max(0.45, Math.min(3, this.zoom * k)); this.boyutla(); }

  private kontroller() {
    let basX = 0, basAci = 0, surukledi = false, aktif = false;
    let pinchBas = 0, zoomBas = 1;
    const dokunmalar = new Map<number, { x: number; y: number }>();
    this.canvas.style.touchAction = "pan-y";
    this.canvas.addEventListener("pointerdown", (e) => {
      dokunmalar.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (dokunmalar.size === 2) {
        const [a, b] = [...dokunmalar.values()];
        pinchBas = Math.hypot(a.x - b.x, a.y - b.y); zoomBas = this.zoom;
      }
      aktif = true; surukledi = false; basX = e.clientX; basAci = this.aci;
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!aktif) return;
      dokunmalar.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (dokunmalar.size === 2 && pinchBas) {
        const [a, b] = [...dokunmalar.values()];
        this.zoom = Math.max(0.45, Math.min(3, zoomBas * Math.hypot(a.x - b.x, a.y - b.y) / pinchBas));
        this.boyutla(); surukledi = true; return;
      }
      const dx = e.clientX - basX;
      if (Math.abs(dx) > 6) surukledi = true;
      this.aci = basAci + dx * 0.01;
      this.kameraYerlestir();
    });
    const bitir = (e: PointerEvent) => {
      dokunmalar.delete(e.pointerId);
      if (dokunmalar.size < 2) pinchBas = 0;
      if (aktif && !surukledi && dokunmalar.size === 0) this.tikla(e);
      if (dokunmalar.size === 0) aktif = false;
    };
    this.canvas.addEventListener("pointerup", bitir);
    this.canvas.addEventListener("pointercancel", (e) => { dokunmalar.delete(e.pointerId); aktif = false; });
    this.canvas.addEventListener("wheel", (e) => { e.preventDefault(); this.yakinlas(e.deltaY < 0 ? 1.1 : 0.9); }, { passive: false });
    window.addEventListener("resize", this.boyutlaBagli);
  }
  private boyutlaBagli = () => this.boyutla();

  private tikla(e: PointerEvent) {
    if (!this.tik) return;
    const r = this.canvas.getBoundingClientRect();
    const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(p, this.camera);
    const hit = ray.intersectObjects(this.tiklanabilir.map((t) => t.obj), true)[0];
    if (!hit) return;
    let o: THREE.Object3D | null = hit.object;
    while (o) {
      const t = this.tiklanabilir.find((x) => x.obj === o);
      if (t) { this.tik(t.rol, t.sefer); return; }
      o = o.parent;
    }
  }

  // Oyun durumu değişince dinamik nesneleri yeniden kur
  guncelle(d: Durum) {
    this.sonDurum = d;
    if (!this.hazir) return;
    this.ortam(d);
    const tarlalar = d.isler.filter((i) => i.rol === "ciftlik").map((i) => `${i.yuva}${i.mal}${new Date(i.bitis).getTime() <= simdi() ? "h" : Math.round((new Date(i.bitis).getTime() - simdi()) / 600000)}`).join(",");
    // yoldaki ve yeni teslim edilip dönen kamyonlar; kamyon varken sahne dakikada bir tazelenir (dönüşü biten park eder)
    const kamyonlu = d.siparisler.filter((s) => s.durum === "yolda" || (s.durum === "teslim" && s.teslim_zaman && simdi() - new Date(s.teslim_zaman).getTime() < 3600000));
    const yolda = kamyonlu.map((s) => s.id + s.durum).join(",") + (kamyonlu.length ? "@" + Math.floor(simdi() / 60000) : "");
    const imza = JSON.stringify([
      Object.values(d.isletmeler).map((i) => i.seviye), d.kasaba.konut, d.kasaba.hizmet, Math.round(d.kasaba.nufus / 10),
      d.isletmeler.eglence.veri.mekan, d.isletmeler.ciftlik.veri.hayvan, tarlalar, yolda, d.ayar.tarla_sayi, Math.round(d.kasaba.mutluluk / 10),
    ]);
    if (imza === this.sonImza) return;
    this.sonImza = imza;
    this.dinamik.clear();
    this.hareketliler = [];
    this.kuyruk = new Map();
    this.tiklanabilir = [];
    const I = d.isletmeler;

    const yerlestir = (rol: Rol, obj: THREE.Object3D, donus = 0) => {
      const [x, z] = ARSA[rol];
      obj.position.set(x, 0, z); obj.rotation.y = donus;
      this.dinamik.add(obj);
      this.tiklanabilir.push({ obj, rol });
      return obj;
    };

    // Çiftlik: ahır, tarlalar, hayvanlar
    const ciftlik = new THREE.Group();
    const ahir = this.k("ahir" + Math.min(3, I.ciftlik.seviye)); ciftlik.add(ahir);
    const kule = this.k("kule"); kule.position.set(2.3, 0, -0.6); ciftlik.add(kule);
    const tr = this.arac("traktor"); tr.position.set(-2.2, 0, 1.6); tr.rotation.y = 0.4; ciftlik.add(tr);
    for (let i = 0; i < Math.min(2 + I.ciftlik.seviye, 6); i++) {
      const sm = this.k(i % 2 ? "samanK" : "saman"); sm.position.set(-2.3 + (i % 3) * 0.7, 0, -1.6 - Math.floor(i / 3) * 0.7); sm.rotation.y = i; ciftlik.add(sm);
    }
    yerlestir("ciftlik", ciftlik, 0);
    const tarlaGrup = new THREE.Group();
    for (let n = 0; n < Math.min(d.ayar.tarla_sayi, TARLA_YER.length); n++) {
      const is = d.isler.find((i) => i.rol === "ciftlik" && i.tur === "tarla" && i.yuva === n);
      let durum = "bos", ilerleme = 0;
      if (is) {
        const kalan = new Date(is.bitis).getTime() - simdi();
        const top = (d.ayar.tarla[is.mal]?.dk ?? 120) * 60000 / d.kasaba.hiz;
        durum = kalan <= 0 ? "hazir" : "buyuyor"; ilerleme = Math.max(0, Math.min(1, 1 - kalan / top));
      }
      const t = M.tarla(durum, is?.mal ?? "", ilerleme);
      const [tx, tz] = TARLA_YER[n] ?? TARLA_YER[0];
      t.position.set(tx, 0, tz);
      tarlaGrup.add(t);
    }
    this.dinamik.add(tarlaGrup);
    this.tiklanabilir.push({ obj: tarlaGrup, rol: "ciftlik" });
    const hayvan = I.ciftlik.veri.hayvan ?? {};
    const agil = new THREE.Group();
    for (const [x1, z1, x2, z2] of [[-6, -6, -3, -6], [-6, -3, -3, -3], [-6, -6, -6, -3], [-3, -6, -3, -3]]) {
      const w = Math.abs(x2 - x1) || 0.08, dd = Math.abs(z2 - z1) || 0.08;
      agil.add(M.kutu(w, 0.4, dd, M.R.ahsap, (x1 + x2) / 2, 0, (z1 + z2) / 2));
    }
    this.dinamik.add(agil);
    const hayvanEkle = (obj: THREE.Object3D, i: number) => {
      const ox = -5.5 + Math.random() * 2, oz = -5.5 + Math.random() * 2, faz = i * 1.7;
      obj.position.set(ox, 0, oz);
      this.dinamik.add(obj);
      this.hareketliler.push({ obj, guncelle: (t) => { obj.position.x = ox + Math.sin(t / 3000 + faz) * 0.3; obj.rotation.y = Math.sin(t / 3000 + faz) > 0 ? 0 : Math.PI; } });
    };
    for (let i = 0; i < Math.min(hayvan.inek ?? 0, 8); i++) hayvanEkle(this.k("inek"), i);
    for (let i = 0; i < Math.min(hayvan.tavuk ?? 0, 14); i++) hayvanEkle(this.k("tavuk"), i + 10);

    // Depo ve park halindeki kamyonlar
    const depo = new THREE.Group();
    depo.add(this.k("depo"));
    if (I.depo.seviye >= 2) { const t = this.k("tank"); t.position.set(-2.3, 0, -1.9); depo.add(t); }
    if (I.depo.seviye >= 3) { const e = this.k("depo2"); e.position.set(1.0, 0, -3.2); depo.add(e); }
    yerlestir("depo", depo, Math.PI / 2);
    // Kamyonlar: aynı anda yola çıkan siparişler aynı kamyondadır (teslim zamanı aynı).
    // Depo'dan çıkar → satıcılardan malı alır → alıcılara bırakır → boş olarak Depo'ya döner. Hep yollardan.
    // Dış nakliye ve Gümrük malları kasabaya batıdaki yoldan girer, sonra geri çıkar.
    const kamyonSure = (d.ayar.kamyon_dk ?? 20) * 60000;
    const donusSure = kamyonSure * 0.5;
    const an = simdi();
    type Sefer = { depo: boolean; teslim: number; hazir: number; siparisler: Siparis[]; saticilar: Nokta[][]; alicilar: { kapi: Nokta; kavsak: Nokta }[]; kaynaklar: { kapi: Nokta; kavsak: Nokta }[] };
    const seferler = new Map<string, Sefer>();
    for (const s of d.siparisler) {
      if (!s.teslim_zaman) continue;
      const teslim = new Date(s.teslim_zaman).getTime();
      const yolda = s.durum === "yolda";
      const donuyor = s.durum === "teslim" && an - teslim < donusSure && an >= teslim;
      if (!yolda && !donuyor) continue;
      const depo = s.nakliye === "depo";
      const anahtar = (depo ? "d" : "x" + s.id) + s.teslim_zaman;
      const sf = seferler.get(anahtar) ?? { depo, teslim, hazir: new Date(s.hazir_zaman ?? s.teslim_zaman).getTime(), siparisler: [], saticilar: [], alicilar: [], kaynaklar: [] };
      const kaynak = s.satici ? YAN_YOL[s.satici] : KENAR;
      if (!sf.kaynaklar.includes(kaynak)) sf.kaynaklar.push(kaynak);
      const alici = s.alici === "gumruk" ? KENAR : s.alici === "proje" ? SANTIYE : YAN_YOL[s.alici as Rol] ?? YAN_YOL.market;
      if (!sf.alicilar.includes(alici)) sf.alicilar.push(alici);
      sf.siparisler.push(s);
      seferler.set(anahtar, sf);
    }
    let disaridaDepo = 0;
    [...seferler.values()].slice(0, 8).forEach((sf, i) => {
      const k = this.arac(sf.depo ? "kamyon" : "disKamyon");
      const baslangic = sf.depo ? YAN_YOL.depo : sf.kaynaklar[0];
      const duraklar = [baslangic, ...sf.kaynaklar.filter((x) => x !== baslangic), ...sf.alicilar];
      const gidis: Nokta[] = [duraklar[0].kapi];
      for (let n = 1; n < duraklar.length; n++) gidis.push(...guzergah(duraklar[n - 1], duraklar[n]).slice(1));
      const son = duraklar[duraklar.length - 1];
      const donus = guzergah(son, sf.depo ? YAN_YOL.depo : KENAR);
      // gidiş + dönüş tek şerit rotası: kapı önlerinde ve uçlarda yarım daireyle döner
      const tam = seritYolu([...gidis, ...donus.slice(1)]);
      const gidisBoy = tam.durak[gidis.length - 1] ?? tam.kum[tam.kum.length - 1] / 2;
      const tamBoy = tam.kum[tam.kum.length - 1];
      const toplam = sf.depo ? kamyonSure : Math.max(kamyonSure, sf.teslim - sf.hazir);
      if (sf.depo) disaridaDepo++;
      this.dinamik.add(k);
      // kamyon küçük; parmakla dokunmak kolay olsun diye görünmez büyük bir dokunma kutusu
      const kutu = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 2.2), new THREE.MeshBasicMaterial({ visible: false }));
      kutu.position.y = 0.6; k.add(kutu);
      this.tiklanabilir.push({ obj: k, rol: "depo", sefer: { depo: sf.depo, teslim: sf.teslim, donus: sf.teslim + donusSure, siparisler: sf.siparisler } });
      const isikDurak = duraklariBul(tam);
      const durum = { m: -1 };
      const vmax = Math.max(1.6, (gidisBoy / toplam) * 1000 * 2);
      this.hareketliler.push({
        obj: k,
        guncelle: (an, dt) => {
          const t = simdi();
          const hedef = t < sf.teslim
            ? Math.max(0, Math.min(1, 1 - (sf.teslim - t) / toplam - i * 0.004)) * gidisBoy
            : gidisBoy + Math.min(1, (t - sf.teslim) / donusSure) * (tamBoy - gidisBoy);
          this.trafikAdim(k, isikDurak, 0, durum, hedef, vmax, dt, an);
          const p = seritKonum(tam, durum.m);
          k.visible = t < sf.teslim + donusSure;
          k.position.set(p.x, 0, p.z);
          k.rotation.y = p.aci;
        },
      });
    });
    // rampadaki boş kamyonlar: Depo seviyesi + filo geliştirmesi kadar kamyon var
    const bosKamyon = Math.max(0, (d.ayar.kamyon_sayi ?? I.depo.seviye) - disaridaDepo);
    // park yerleri: depo binasının doğusundaki şeritte, kapının iki yanında (binayla iç içe girmesin)
    const PARK: [number, number][] = [[-3.75, 3.13], [-3.75, 3.96], [-3.75, 7.83], [-3.75, 8.6], [-6.3, 3.1], [-7.7, 3.1], [-9.1, 3.1], [-10.5, 3.1]];
    for (let i = 0; i < Math.min(bosKamyon, PARK.length); i++) {
      const k = this.arac("kamyon"); k.position.set(PARK[i][0], 0, PARK[i][1]); k.rotation.y = i < 4 ? Math.PI : 0; this.dinamik.add(k);
      this.tiklanabilir.push({ obj: k, rol: "depo", sefer: { depo: true, teslim: 0, donus: 0, siparisler: [] } });
    }

    // Market, Restoran, Eğlence
    const buyut = (o: THREE.Object3D, sv: number) => { o.scale.setScalar(0.85 + Math.min(sv, 5) * 0.06); return o; };
    yerlestir("market", buyut(this.k("market"), I.market.seviye), Math.PI / 2);
    const rest = new THREE.Group(); rest.add(buyut(this.k("restoran"), I.restoran.seviye));
    for (let i = 0; i < Math.min(1 + I.restoran.seviye, 4); i++) { const p = this.k("semsiye"); p.position.set(-1.3 + i * 0.9, 0, 2.4); rest.add(p); }
    yerlestir("restoran", rest, -Math.PI / 2);
    const mekan = I.eglence.veri.mekan;
    const eg = yerlestir("eglence", mekan === "lunapark" ? (() => { const l = M.lunapark(I.eglence.seviye); l.scale.setScalar(1.45); return l; })() : mekan === "sinema" ? buyut(this.k("sinema"), I.eglence.seviye) : M.insaat(), Math.PI);
    eg.traverse((o) => {
      if (o.userData.doner) this.hareketliler.push({ obj: o, guncelle: (t) => {
        o.rotation.z = t / 4000;
        o.children.forEach((c) => { if (c.userData.kabin) c.rotation.z = -o.rotation.z; });
      } });
      if (o.userData.atli) this.hareketliler.push({ obj: o, guncelle: (t) => { o.rotation.y = t / 1500; } });
    });

    // Kasaba projesi şantiyesi (süren proje ya da en son biten)
    const pj = d.kasaba.proje;
    const pjTur = pj?.tur ?? pj?.son;
    if (pjTur) {
      const toplam = d.kasaba.projeler?.[pjTur]?.asamalar.length ?? 3;
      const sn = M.santiye(pjTur, pj?.tur ? pj.asama ?? 0 : toplam, toplam);
      sn.position.set(SANTIYE_MERKEZ[0], 0, SANTIYE_MERKEZ[1]);
      this.dinamik.add(sn);
      sn.traverse((o) => { if (o.userData.vinc) this.hareketliler.push({ obj: o, guncelle: (t) => { o.rotation.y = Math.sin(t / 3000) * 0.6; } }); });
      this.tiklanabilir.push({ obj: sn, rol: "belediye" });
    }
    // Belediye ve hizmet binaları
    const bel = new THREE.Group(); bel.add(this.k("belediye"));
    bel.add(M.silindir(0.05, 3.4, M.R.gri, 2.3, 0, 1.8, 6), M.kutu(0.04, 0.5, 0.8, M.R.kirmizi, 2.3, 2.9, 2.2));
    yerlestir("belediye", bel, 0);
    const HIZMET = ["hiz1", "park", "hiz2", "sutKulesi", "hiz3", "park"];
    for (let i = 0; i < Math.min(d.kasaba.hizmet, 12); i++) {
      const h = this.k(HIZMET[i % HIZMET.length]);
      h.position.set(3.5 + (i % 4) * 1.9, 0, -9.5 - Math.floor(i / 4) * 2.2 + 0);
      if (i >= 4) h.position.set(12 + ((i - 4) % 4) * 1.9, 0, -4 - Math.floor((i - 4) / 4) * 2.4);
      this.dinamik.add(h);
      this.tiklanabilir.push({ obj: h, rol: "belediye" });
    }

    // Konutlar: her konut bloğu 70 kişilik; nüfus doluluğuna göre ev sayısı
    const evSayisi = Math.min(this.evYerleri.length, d.kasaba.konut * 3);
    const dolu = Math.ceil(evSayisi * Math.min(1, d.kasaba.nufus / Math.max(d.kasaba.konut_kap, 1)));
    for (let i = 0; i < evSayisi; i++) {
      const [x, z] = this.evYerleri[i];
      const e = this.k(i > 18 && i % 3 === 0 ? APARTLAR[(i * 7) % APARTLAR.length] : EVLER[(i * 5) % EVLER.length]);
      e.position.set(x, 0, z);
      e.rotation.y = Math.abs(x) > Math.abs(z) ? (x > 0 ? -Math.PI / 2 : Math.PI / 2) : z > 0 ? Math.PI : 0;
      // boş evler soluk görünür (henüz taşınan yok)
      if (i >= dolu) e.traverse((o) => {
        const me = o as THREE.Mesh;
        if (me.isMesh) { const m = (me.material as THREE.MeshStandardMaterial).clone(); m.color.setHex(0x8a8a8a); m.transparent = true; m.opacity = 0.75; me.material = m; }
      });
      this.dinamik.add(e);
      this.tiklanabilir.push({ obj: e, rol: "belediye" });
    }

    // Yürüyen vatandaşlar (kaldırımda, yürüme animasyonuyla)
    const kisi = Math.min(24, Math.round(d.kasaba.nufus / 12));
    for (let i = 0; i < kisi; i++) {
      const p = this.k(V.kisi[i % V.kisi.length]);
      const mix = new THREE.AnimationMixer(p);
      const klip = (p.userData.animasyonlar as THREE.AnimationClip[] | undefined)?.find((c) => c.name === "walk");
      if (klip) mix.clipAction(klip).play();
      const yatay = i % 2 === 0, serit = (i % 4 < 2 ? 1 : -1) * (1.42 + (i % 3) * 0.1), hiz = 0.0005 + Math.random() * 0.0004, faz = Math.random() * 1000;
      this.dinamik.add(p);
      this.hareketliler.push({
        obj: p,
        guncelle: (t, dt) => {
          mix.update(dt);
          // kaldırım boyunca gidip gelir (yatay: x -17..12.5, dikey: z -10.5..11.5)
          const [bas, boy] = yatay ? [-17, 29.5] : [-10.5, 22];
          const u = (t * hiz + faz) % (boy * 2);
          const ileri = u < boy, v = bas + (ileri ? u : boy * 2 - u);
          if (yatay) { p.position.set(v, 0.1, serit); p.rotation.y = ileri ? Math.PI / 2 : -Math.PI / 2; }
          else { p.position.set(serit, 0.1, v); p.rotation.y = ileri ? 0 : Math.PI; }
        },
      });
    }
    // Kasaba içinde dolaşan arabalar (nüfusa göre)
    const arabalar = Math.min(4, Math.floor(d.kasaba.nufus / 50));
    for (let i = 0; i < arabalar; i++) {
      const a = this.arac(["araba1", "araba2", "araba3"][i % 3]);
      // kapalı döngü: başladığı yere aynı yönde döner, uçlarda dönüş cebinde yarım daire çizer
      const yol: Nokta[] = i % 2 ? [[-8, 0], [0, 0], [0, 13.6], [0, 0], [-16.5, 0], [-8, 0]] : [[0, -6], [0, 0], [14.6, 0], [0, 0], [0, -12.6], [0, -6]];
      const sure = 50000 + i * 9000, faz = i * 7000;
      this.dinamik.add(a);
      const r = seritYolu(yol), L = r.kum[r.kum.length - 1], duraklar = duraklariBul(r), durum = { m: -1 };
      this.hareketliler.push({ obj: a, guncelle: (t, dt) => {
        this.trafikAdim(a, duraklar, L, durum, ((t + faz) / sure) * L, (L / sure) * 1000 * 1.7, dt, t);
        const q = seritKonum(r, durum.m % L); a.position.set(q.x, 0, q.z); a.rotation.y = q.aci;
      } });
    }

  }

  private ciz(t: number) {
    if (!this.calisiyor || document.visibilityState !== "visible") return;
    this.kare++;
    const dt = this.sonT ? Math.min(0.1, (t - this.sonT) / 1000) : 0; this.sonT = t;
    for (const h of this.hareketliler) h.guncelle(t, dt);
    this.isiklariGuncelle(t);
    if (this.yagis) {
      const p = this.yagis.geo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - this.yagis.hiz * dt;
        if (y < 0) y += 18;
        p.setY(i, y);
        if (this.yagis.kar) p.setX(i, p.getX(i) + Math.sin(t / 900 + i) * dt * 0.3);
      }
      p.needsUpdate = true;
    }
    this.renderer.render(this.scene, this.camera);
  }

  /** Gece/gündüz (telefonun saatine göre), bayram süsleri ve kriz havası */
  private ortam(d: Durum) {
    const saat = new Date().getHours() + new Date().getMinutes() / 60;
    const evre = saat >= 20.5 || saat < 5.5 ? "gece" : saat >= 18.5 || saat < 7 ? "aksam" : "gun";
    const bayram = !!d.kasaba.hafta?.bayram_bitis && new Date(d.kasaba.hafta.bayram_bitis).getTime() > simdi();
    const olay = d.kasaba.olay as any;
    const olayVar = !!olay?.tur && !olay.bitti && new Date(olay.bitis).getTime() > simdi();
    const kriz = olayVar || d.kasaba.gosterge.ihtiyac < 0.7 || d.kasaba.mutluluk < 40;
    const hava = d.kasaba.hava;
    const mevsim = d.kasaba.mevsim ?? "ilkbahar";
    const imza = [evre, bayram, kriz, hava, mevsim, Math.round(d.kasaba.mutluluk / 10)].join();
    if (imza === this.ortamImza) return;
    this.ortamImza = imza;
    this.mevsimUygula(mevsim);
    const m = d.kasaba.mutluluk / 100;
    const gok = this.scene.background as THREE.Color;
    if (evre === "gece") { gok.setHex(0x1d2747); this.hemi.intensity = 0.55; this.scene.environmentIntensity = 0.04; this.hemi.color.setHex(0x9fb2e8); this.gunes.intensity = 0.35; this.gunes.color.setHex(0xa8b8ff); }
    else if (evre === "aksam") { gok.setHex(0xf0b383); this.hemi.intensity = 1.0; this.scene.environmentIntensity = 0.04; this.hemi.color.setHex(0xffe2c4); this.gunes.intensity = 1.5; this.gunes.color.setHex(0xffb37a); }
    else { gok.setRGB(0.55 + 0.2 * m, 0.7 + 0.19 * m, 0.8 + 0.15 * m); this.hemi.intensity = 1.5; this.scene.environmentIntensity = 0.06; this.hemi.color.setHex(0xffffff); this.gunes.intensity = 2.2; this.gunes.color.setHex(0xfff2d6); }
    if (kriz) { gok.lerp(new THREE.Color(0x7d8589), 0.6); this.gunes.intensity *= 0.6; }
    else if (hava === "yagmur" || hava === "bulut") { gok.lerp(new THREE.Color(0x9aa6ad), hava === "yagmur" ? 0.45 : 0.25); this.gunes.intensity *= 0.8; }
    else if (hava === "kar") { gok.lerp(new THREE.Color(0xdfe7ee), 0.5); }
    this.ortamGrup.clear();
    this.yagis = null;
    // yağmur ve kar: düşen parçacıklar
    // mevsim parçacıkları: ilkbaharda çiçek yaprakları, sonbaharda dökülen yapraklar
    const parca = hava === "yagmur" || hava === "kar" ? hava : mevsim === "sonbahar" ? "yaprak" : mevsim === "ilkbahar" ? "cicek" : "";
    if (parca === "yaprak" || parca === "cicek") {
      const n = 160;
      const konum = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { konum[i * 3] = Math.random() * 44 - 22; konum[i * 3 + 1] = Math.random() * 18; konum[i * 3 + 2] = Math.random() * 44 - 22; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(konum, 3));
      this.ortamGrup.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: parca === "yaprak" ? 0xe08a2e : 0xf6b6cf, size: 0.22, transparent: true, opacity: 0.9 })));
      this.yagis = { geo, hiz: 1.3, kar: true };
    }
    if (hava === "yagmur" || hava === "kar") {
      const n = hava === "yagmur" ? 900 : 600;
      const konum = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { konum[i * 3] = Math.random() * 44 - 22; konum[i * 3 + 1] = Math.random() * 18; konum[i * 3 + 2] = Math.random() * 44 - 22; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(konum, 3));
      const nokta = new THREE.Points(geo, new THREE.PointsMaterial({ color: hava === "yagmur" ? 0x9fc3e6 : 0xffffff, size: hava === "yagmur" ? 0.09 : 0.16, transparent: true, opacity: 0.85 }));
      this.ortamGrup.add(nokta);
      this.yagis = { geo, hiz: hava === "yagmur" ? 14 : 2.2, kar: hava === "kar" };
    }
    if (hava === "kar" && mevsim !== "kis") {
      // yerde ince kar örtüsü (kışın zemin zaten karlı)
      const ort = new THREE.Mesh(new THREE.BoxGeometry(120, 0.02, 120), new THREE.MeshStandardMaterial({ color: 0xf4f8fb, transparent: true, opacity: 0.55 }));
      ort.position.y = 0.075; ort.receiveShadow = true; this.ortamGrup.add(ort);
    }
    // gece ve akşam sokak lambaları yanar
    if (evre !== "gun") {
      const isik = new THREE.MeshBasicMaterial({ color: 0xffe08a });
      for (const [x, z] of this.lambaYer) {
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), isik); k.position.set(x, 1.25, z); this.ortamGrup.add(k);
        const hale = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: evre === "gece" ? 0.28 : 0.12 }));
        hale.rotation.x = -Math.PI / 2; hale.position.set(x, 0.07, z); this.ortamGrup.add(hale);
      }
      if (evre === "gece") for (const [x, z] of [[0, 0], [-7, 9], [6, 6], [13.5, 13.5]]) {
        const p = new THREE.PointLight(0xffc870, 6, 9, 1.6); p.position.set(x, 2, z); this.ortamGrup.add(p);
      }
    }
    // bayram: ana yollar boyunca renkli bayraklar ve meydanda ışıklar
    if (bayram) {
      const renk = [0xe94b3c, 0xf5c242, 0x3b8ed0, 0x4caf50, 0xffffff];
      const ip = (a: [number, number], b: [number, number]) => {
        for (let i = 0; i <= 14; i++) {
          const t = i / 14, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, y = 1.35 - Math.sin(Math.PI * t) * 0.25;
          const bay = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 3), new THREE.MeshStandardMaterial({ color: renk[i % renk.length] }));
          bay.position.set(x, y - 0.1, z); bay.rotation.x = Math.PI; this.ortamGrup.add(bay);
        }
      };
      for (let i = 0; i < this.lambaYer.length - 1; i++) {
        const a = this.lambaYer[i], b = this.lambaYer[i + 1];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 6) ip(a, b);
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const f = this.k("fener"); f.position.set(Math.cos(a) * 2.9, 0, Math.sin(a) * 2.9); this.ortamGrup.add(f);
      }
    }
    // kriz: kasabanın üstünde kara bulutlar
    if (kriz) {
      const bm = new THREE.MeshStandardMaterial({ color: 0x5f6468, flatShading: true });
      for (let i = 0; i < 6; i++) {
        const b = new THREE.Group();
        for (let j = 0; j < 4; j++) { const kure = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 + Math.random() * 0.6, 0), bm); kure.position.set(j * 1.1 - 1.6, Math.random() * 0.4, Math.random() * 0.8); b.add(kure); }
        b.position.set(-14 + i * 5.5, 9 + (i % 2), -8 + ((i * 7) % 16)); this.ortamGrup.add(b);
      }
    }
  }

  kapat() {
    this.calisiyor = false;
    this.renderer.setAnimationLoop(null);
    window.removeEventListener("resize", this.boyutlaBagli);
    this.renderer.dispose();
  }
}
