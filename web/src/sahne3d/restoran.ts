import { enerjiBirim } from "../enerji";
// Restoran 3D işletme oyunu (yemek pişirme / servis türü):
// Müşteriler (sıradan, aceleci, yaşlı, çocuk, aile, turist, eleştirmen) kapıdan girer, masaya oturur, sipariş verir.
// Siparişler beş istasyona düşer (ocak, taş fırın, ızgara, hazırlık tezgahı, içecek); her istasyonun gözü kadar yemek aynı anda pişer.
// Pişen yemeği "tam kıvam"da (yeşil bölge) alırsan mükemmel tabak olur, geç kalırsan yanar.
// Tabakları sen ya da garsonun götürür; müşteri yer, öder, bahşiş bırakır, masa kirlenir (komi ya da sen temizlersin).
// Kesintisiz mutlu servis kombo yapar (×1,5'e kadar). Vardiya içinde sürprizler: yoğun saat, toplu paket siparişi, eleştirmen.
import * as THREE from "three";
import type { Ctx } from "../app";
import { tl } from "../ui";
import { gelisimBilgi, gelisimSeviye } from "../ekranlar/gelisim";
import { esyaEtki, kademeBilgi, kademeGoz, kademeHiz } from "../ekranlar/kademe";
import { Balon, Karakter, Sahne3D, V, model, onyukle, rastgele } from "./motor";
import { Gonderici, type RolOyunu } from "./OyunEkrani";

export const YEMEK_EMOJI: Record<string, string> = {
  menemen: "🍳", omlet: "🥚", tost: "🥪", corba: "🥣", salata: "🥗", ayran: "🥛", ballisut: "☕", muhallebi: "🍮",
  kahvalti: "🍽️", patates: "🍟", gozleme: "🌯", pure: "🥔", misir: "🌽", pide: "🍕", borek: "🥧", kek: "🍰", balkaymak: "🍯",
};
const PISME_SN: Record<string, number> = {
  ayran: 2.5, ballisut: 3, salata: 3.5, balkaymak: 4, tost: 4, misir: 5, muhallebi: 5, omlet: 5, menemen: 6, patates: 6,
  kahvalti: 6, pure: 6, corba: 7, gozleme: 7, pide: 8, kek: 8, borek: 9,
};
const YEMEK_MODEL: Record<string, [string, number, number]> = {
  menemen: [V.yemek("egg-cooked"), 0.05, 0.42], omlet: [V.yemek("egg-half"), 0.08, 0.3], tost: [V.yemek("sandwich"), 0.14, 0.36],
  corba: [V.yemek("bowl-soup"), 0.16, 0.4], salata: [V.yemek("salad"), 0.15, 0.4], ayran: [V.yemek("glass"), 0.26, 0.2],
  ballisut: [V.yemek("cup-saucer"), 0.15, 0.3], muhallebi: [V.yemek("pudding"), 0.16, 0.3], kahvalti: [V.yemek("pancakes"), 0.1, 0.4],
  patates: [V.yemek("fries"), 0.28, 0.25], gozleme: [V.yemek("waffle"), 0.06, 0.4], pure: [V.yemek("bowl-broth"), 0.15, 0.4],
  misir: [V.yemek("corn"), 0.12, 0.42], pide: [V.yemek("pizza"), 0.04, 0.5], borek: [V.yemek("pie"), 0.1, 0.42],
  kek: [V.yemek("cake"), 0.18, 0.36], balkaymak: [V.yemek("honey"), 0.18, 0.24],
};
const KS = 0.45; // KayKit ölçeği (insan boyu 1)
const SABIR = 45;
const YEME_SN = 4;
const MASA_YER: [number, number][] = [];
for (const z of [-0.4, 1.7, 3.8, 5.9, 8.0]) for (const x of [-2.8, 0.4, 3.6]) MASA_YER.push([x, z]);
const KAPI: [number, number] = [3.9, 10.3];
const KORIDOR = 9.25; // kapıdan masalara giden koridor
const ISTASYON_Z = -4.55;
const MUTFAK_ON = -3.55;
// pişme: 0..1 pişiyor, 0.8'den itibaren alınabilir, 0.9-1.1 tam kıvam (mükemmel), 1.35'te yanar
const ALINIR = 0.8, KIVAM_A = 0.9, KIVAM_B = 1.1, YANAR = 1.35;

type IstId = "ocak" | "firin" | "izgara" | "tezgah" | "icecek";
const ISTASYONLAR: { id: IstId; ad: string; emoji: string; x: number }[] = [
  { id: "ocak", ad: "Ocak", emoji: "🔥", x: -3.5 },
  { id: "firin", ad: "Taş fırın", emoji: "🧱", x: -1.75 },
  { id: "izgara", ad: "Izgara", emoji: "🍢", x: 0 },
  { id: "tezgah", ad: "Tezgah", emoji: "🔪", x: 1.75 },
  { id: "icecek", ad: "İçecek", emoji: "🧊", x: 3.5 },
];
const GOZ_X = [-0.33, 0.33, -0.11, 0.11];

interface Tip { ad: string; emoji: string; sabir: number; bahsis: number; hiz: number; w: number; bonus?: number }
const TIPLER: Record<string, Tip> = {
  siradan: { ad: "Müşteri", emoji: "", sabir: 1, bahsis: 1, hiz: 2.4, w: 46 },
  aceleci: { ad: "Aceleci", emoji: "⏱️", sabir: 0.6, bahsis: 1.6, hiz: 3.3, w: 14 },
  yasli: { ad: "Yaşlı amca", emoji: "👴", sabir: 1.5, bahsis: 1.1, hiz: 1.4, w: 12 },
  cocuk: { ad: "Çocuk", emoji: "🧒", sabir: 0.8, bahsis: 0.7, hiz: 2.8, w: 10 },
  aile: { ad: "Aile", emoji: "👨‍👩‍👧", sabir: 1.25, bahsis: 1, hiz: 2.2, w: 11 },
  turist: { ad: "Turist", emoji: "📸", sabir: 1, bahsis: 1.3, hiz: 2.2, w: 6, bonus: 1.2 },
  elestirmen: { ad: "Eleştirmen", emoji: "🧐", sabir: 0.9, bahsis: 1.5, hiz: 2, w: 0 },
  kurye: { ad: "Kurye", emoji: "📦", sabir: 1, bahsis: 0.5, hiz: 3, w: 0, bonus: 1.3 },
};

type MDurum = "geliyor" | "siparis" | "bekliyor" | "yiyor" | "gidiyor";
type KDurum = "sira" | "pisiyor" | "hazir" | "yolda" | "masada";
interface Kalem { y: string; m: Musteri; durum: KDurum; mukemmel?: boolean; tabak?: THREE.Object3D }
interface Masa {
  kok: THREE.Group; dolu: Musteri | null; x: number; z: number; kirli: boolean; paket?: boolean;
  gir: [number, number][]; cik: [number, number][]; servis: [number, number][]; kirliObj?: THREE.Object3D; balon?: Balon;
}
interface Musteri {
  k: Karakter; ek?: Karakter; masa: Masa; tip: string; kalemler: Kalem[]; durum: MDurum; sabir: number; sabirMax: number; balon: Balon; kaldir?: () => void;
}
interface Goz { kalem: Kalem; t: number; toplam: number; obj?: THREE.Object3D; buhar: number }
interface Istasyon { id: IstId; ad: string; emoji: string; x: number; ust: number; kok: THREE.Group; sira: Kalem[]; gozler: (Goz | null)[]; hazir: Kalem[]; balon: Balon; etiket: Balon }
interface Garson { k: Karakter; oyuncu: boolean; mesgul: boolean; ev: [number, number] }
type Tabak = { yemek: string; bahsis: number; m?: boolean; k?: number; b?: number };
type Gonderi = { tabaklar?: Tabak[]; yanik?: string[]; kizgin?: number; kombo?: number; elestirmen?: boolean };
interface Yemek { ad: string; fiyat: number; sv: number; ist?: IstId; grup?: string; icecek?: boolean; tatli?: boolean; malzeme: Record<string, number>; mevsim?: Record<string, number> }

export async function restoranKur(s: Sahne3D, c0: Ctx, uyar: (m: string) => void): Promise<RolOyunu> {
  let c = c0;
  const yemekler = () => c.d.ayar.yemekler as Record<string, Yemek>;
  const isl = () => c.d.isletmeler.restoran;
  const menu = () => ((isl().veri.menu ?? []) as string[]).filter((y) => yemekler()[y]);
  const gv = (a: string) => gelisimSeviye(c, "restoran", a);
  const usta = () => c.d.ben.enerji?.usta ?? 1;
  const uzman = (y: string) => !!isl().veri.uzmanlik && isl().veri.uzmanlik === yemekler()[y]?.grup;

  await onyukle([V.r("table_round_B_tablecloth_red"), V.r("chair_A"), V.r("kitchencounter_straight_A"), V.r("wall"), V.r("floor_kitchen"), V.r("plate"), ...V.kisi.slice(0, 4), V.calisan]);

  // ---------- Sabit sahne: zemin, duvarlar, kapı, süs
  const kat = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.1, 11.8), new THREE.MeshStandardMaterial({ color: 0xc8955f, roughness: 0.85 }));
  kat.position.set(0, -0.05, 3.9); kat.receiveShadow = true; s.scene.add(kat);
  const cizgiMat = new THREE.MeshStandardMaterial({ color: 0xa77544 });
  for (let z = -2; z <= 9.8; z += 0.6) {
    const ç = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.005, 0.02), cizgiMat);
    ç.position.set(0, 0.003, z); s.scene.add(ç);
  }
  // salonda sıcak bir halı yolu
  const hali = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.01, 10.5), new THREE.MeshStandardMaterial({ color: 0xb8433b, roughness: 0.95 }));
  hali.position.set(KAPI[0] - 1.7, 0.006, 4.6); hali.visible = false; s.scene.add(hali);
  const disari = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x8cc66d }));
  disari.rotation.x = -Math.PI / 2; disari.position.y = -0.11; disari.receiveShadow = true; s.scene.add(disari);
  const yolTas = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 6), new THREE.MeshStandardMaterial({ color: 0xb9ad98 }));
  yolTas.position.set(KAPI[0], -0.08, 13); s.scene.add(yolTas);
  for (let i = 0; i < 5; i++) {
    const x = -3.6 + i * 1.8;
    const t = await model(V.r("floor_kitchen")); t.scale.setScalar(KS); t.position.set(x, -0.225 + 0.01, -4.7); s.scene.add(t);
    const t2 = await model(V.r("floor_kitchen")); t2.scale.setScalar(KS); t2.position.set(x, -0.225 + 0.01, -2.9); s.scene.add(t2);
    const w = await model(V.r(i % 2 === 1 ? "wall_window_open" : "wall")); w.scale.setScalar(KS); w.position.set(x, 0, -5.75); s.scene.add(w);
  }
  for (let i = 0; i < 7; i++) {
    const w = await model(V.r(i % 3 === 1 ? "wall_window_open" : "wall")); w.scale.setScalar(KS); w.rotation.y = Math.PI / 2;
    w.position.set(-4.75, 0, -4.85 + i * 1.8); s.scene.add(w);
  }
  const kapi = await model(V.r("door_A")); kapi.scale.setScalar(KS); kapi.position.set(KAPI[0], 0, 9.8); s.scene.add(kapi);
  const menuTabela = await model(V.r("menu"), 0.9).catch(() => new THREE.Group()); menuTabela.position.set(KAPI[0] + 0.9, 0, 10.6); s.scene.add(menuTabela);
  // dekor yerleri: seviye arttıkça bitki, fener, raf belirir
  const DEKOR: [string, number, number, number, number?][] = [
    [V.doga("plant_bushLarge"), -4.2, 9.4, 0.6], [V.bayram("lantern"), -4.4, 0.7, 1.1], [V.doga("plant_bush"), 4.3, -1.7, 0.5],
    [V.r("shelf_papertowel_decorated"), -4.45, 4.8, 0.8, Math.PI / 2], [V.bayram("lantern"), -4.4, 6.9, 1.1], [V.doga("plant_bushLarge"), 4.3, 2.8, 0.6],
    [V.bayram("lights-colored"), 0, -5.45, 0.25], [V.doga("plant_bush"), -4.3, -1.7, 0.5], [V.bayram("present-a-cube"), 4.3, 7.0, 0.35],
    [V.bayram("tree"), -4.1, 2.8, 1.4], [V.doga("plant_bushLarge"), 1.8, 9.5, 0.6], [V.doga("plant_bushLarge"), -1.6, 9.5, 0.6],
    [V.bayram("lights-colored"), -2.7, -5.45, 0.25], [V.bayram("lights-colored"), 2.7, -5.45, 0.25], [V.bayram("lantern"), 4.4, 4.9, 1.1],
  ];
  const dekorlar: THREE.Object3D[] = [];
  for (const [y, x, z, h, r] of DEKOR) {
    const m = await model(y, h); m.position.set(x, y.includes("lights") ? 1.25 : 0, z); m.rotation.y = r ?? 0; m.visible = false; s.scene.add(m); dekorlar.push(m);
  }

  // ---------- Masalar (her masada iki sandalye: aileler karşılıklı oturur)
  const masalar: Masa[] = [];
  const masaModel = await model(V.r("table_round_B_tablecloth_red"), undefined, 1.15);
  const sandalye = await model(V.r("chair_A"), 0.55);
  const masaYap = (x: number, z: number, kok: THREE.Group, paket = false): Masa => {
    const serit = paket ? 2.2 : x - 1.4;
    return {
      kok, dolu: null, x, z, kirli: false, paket,
      gir: paket ? [KAPI, [x, z]] : [KAPI, [KAPI[0], KORIDOR], [serit, KORIDOR], [serit, z], [x - 0.78, z]],
      cik: paket ? [KAPI, [KAPI[0], 14]] : [[serit, z], [serit, KORIDOR], [KAPI[0], KORIDOR], KAPI, [KAPI[0], 14]],
      servis: paket ? [[serit, -2.4], [serit, KORIDOR], [x - 0.2, KORIDOR]] : [[serit, -2.4], [serit, z + 0.85], [x, z + 0.85]],
    };
  };
  for (const [x, z] of MASA_YER) {
    const g = new THREE.Group();
    g.add(masaModel.clone());
    const ch = sandalye.clone(); ch.position.set(-0.78, 0, 0); ch.rotation.y = Math.PI / 2; g.add(ch);
    const ch2 = sandalye.clone(); ch2.position.set(0.78, 0, 0); ch2.rotation.y = -Math.PI / 2; g.add(ch2);
    g.position.set(x, 0, z); g.visible = false; s.scene.add(g);
    masalar.push(masaYap(x, z, g));
  }
  const paketMasa = masaYap(3.0, 9.75, new THREE.Group(), true);
  // sıradaki masa (satın alınabilir) hayaleti
  const hayalet = masaModel.clone();
  hayalet.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) { me.material = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }); } });
  s.scene.add(hayalet);
  const masaBalon = s.balon(hayalet, "", 0.9, "s3-balon s3-satin", () => c.e("gelistir", { rol: "restoran", anahtar: "masa" }, "Yeni masa kuruldu"));

  // ---------- İstasyonlar
  const istasyonlar: Istasyon[] = [];
  for (const tanim of ISTASYONLAR) {
    const kok = new THREE.Group(); kok.position.set(tanim.x, 0, ISTASYON_Z); s.scene.add(kok);
    const ekle = async (yol: string, px = 0, py = 0, sc = KS) => { const m = await model(yol); m.scale.setScalar(sc); m.position.set(px, py, 0); kok.add(m); return m; };
    let ust = 0.47;
    if (tanim.id === "ocak") {
      await ekle(V.r("kitchencounter_straight_A"), -0.28); await ekle(V.r("kitchencounter_straight_A"), 0.28);
      await ekle(V.r("stove_multi_countertop"), 0, 0.45);
      const h = await ekle(V.r("extractorhood"), 0, 1.25).catch(() => null); void h;
    } else if (tanim.id === "firin") {
      await ekle(V.r("oven"), -0.28); await ekle(V.r("kitchencounter_straight_A"), 0.3);
      ust = 0.9;
    } else if (tanim.id === "izgara") {
      await ekle(V.r("kitchencounter_straight_A"), -0.28); await ekle(V.r("kitchencounter_straight_A"), 0.28);
      await ekle(V.r("stove_single_countertop"), -0.25, 0.45);
      const p = await model(V.yemek("frying-pan"), 0.08); p.position.set(0.3, 0.46, 0); kok.add(p);
    } else if (tanim.id === "tezgah") {
      await ekle(V.r("kitchencounter_straight_A_decorated"), -0.28); await ekle(V.r("kitchencounter_sink"), 0.28);
    } else {
      await ekle(V.r("fridge_A"), -0.3); await ekle(V.r("kitchencounter_straight_A"), 0.28);
    }
    const etiketYer = new THREE.Object3D(); etiketYer.position.set(0, 0, 0.6); kok.add(etiketYer);
    const ist: Istasyon = {
      ...tanim, ust, kok, sira: [], gozler: [], hazir: [],
      balon: s.balon(kok, "", 1.55, "s3-balon s3-kucuk", () => istasyonTik(ist)),
      etiket: s.balon(etiketYer, "", 0, "s3-etiket s3-ist-etiket s3-alta", () => istasyonEtiket(ist)),
    };
    istasyonlar.push(ist);
    s.tikla(kok, () => istasyonTik(ist));
  }
  const istasyonu = (y: string) => istasyonlar.find((x) => x.id === (yemekler()[y]?.ist ?? "ocak")) ?? istasyonlar[0];
  const kd = (id: string) => (c.d.isletmeler.restoran.veri.kademe?.[id] as number) ?? 1;
  const gozSay = (ist: Istasyon) => Math.min(4, kademeGoz(kd(ist.id)));

  // ---------- Çalışanlar
  const oyuncu = await Karakter.yap(s, V.kisi[6], 1);
  oyuncu.obj.position.set(0, 0, -2.4);
  oyuncu.hiz = 3.4 * (1 + esyaEtki(c, "restoran", "terlik"));
  s.balon(oyuncu.obj, "Sen", 1.15, "s3-etiket");
  const garsonlar: Garson[] = [{ k: oyuncu, oyuncu: true, mesgul: false, ev: [0, -2.4] }];
  const ascilar: Karakter[] = [];
  const komiler: Karakter[] = [];
  const kadroKur = async () => {
    while (garsonlar.length - 1 < gv("garson")) {
      const k = await Karakter.yap(s, V.calisan, 1);
      const ev: [number, number] = [-2 + garsonlar.length * 1.3, -2.4];
      k.obj.position.set(ev[0], 0, ev[1]); k.hiz = 2.6 * (1 + esyaEtki(c, "restoran", "terlik"));
      garsonlar.push({ k, oyuncu: false, mesgul: false, ev });
    }
    while (ascilar.length < gv("asci")) {
      const k = await Karakter.yap(s, V.calisan, 1);
      k.obj.position.set(-3 + ascilar.length * 1.6, 0, -3.7); k.bak(k.obj.position.x, -6);
      ascilar.push(k);
    }
    while (komiler.length < gv("komi")) {
      const k = await Karakter.yap(s, V.kisi[7], 0.85);
      k.obj.position.set(-4.1, 0, 9 - komiler.length); k.hiz = 2.4;
      komiler.push(k);
    }
  };
  await kadroKur();

  // ---------- Parçacıklar: buhar, duman, ışıltı
  const buharGeo = new THREE.SphereGeometry(0.07, 7, 5);
  const parcaciklar: { m: THREE.Mesh; t: number; v: number; omur: number }[] = [];
  function parcacik(x: number, y: number, z: number, renk = 0xffffff, op = 0.45, omur = 1.3) {
    if (parcaciklar.length > 90) return;
    const mat = new THREE.MeshBasicMaterial({ color: renk, transparent: true, opacity: op, depthWrite: false });
    const m = new THREE.Mesh(buharGeo, mat);
    m.position.set(x + (Math.random() - 0.5) * 0.12, y, z + (Math.random() - 0.5) * 0.12);
    s.scene.add(m);
    parcaciklar.push({ m, t: 0, v: 0.45 + Math.random() * 0.3, omur });
  }
  const isilti = (p: THREE.Vector3) => { for (let i = 0; i < 6; i++) parcacik(p.x + (Math.random() - 0.5) * 0.5, p.y, p.z + (Math.random() - 0.5) * 0.3, 0xffe066, 0.9, 0.8); };

  // ---------- Sunucu ve stok
  const rezerve: string[] = []; // pişmeye başlamış ama sunucuya henüz bildirilmemiş tabaklar
  const yollanacak: Tabak[] = [];
  let kizginBekleyen = 0, elestirmenSonuc: boolean | undefined;
  let kazanc = 0, bahsisTop = 0, servisSay = 0, yanikSay = 0, kizgin = 0, mukemmelSay = 0, kombo = 0, enIyiKombo = 0;
  let ikramKalan = 2 + Math.floor(usta() / 2);
  const rezerveBirak = (g: Gonderi) => {
    for (const t of [...(g.tabaklar ?? []).map((x) => x.yemek), ...(g.yanik ?? [])]) { const i = rezerve.indexOf(t); if (i >= 0) rezerve.splice(i, 1); }
  };
  const gonderici = new Gonderici<Gonderi>(async (g) => { await c.sessiz("servis", g); rezerveBirak(g); },
    /yetişemiyor/, (m, g) => { rezerveBirak(g); uyar(m); }, 3000);
  const paketle = (): Gonderi | null => {
    const g: Gonderi = {};
    if (yollanacak.length) g.tabaklar = yollanacak.splice(0, 10);
    if (kizginBekleyen) { g.kizgin = kizginBekleyen; kizginBekleyen = 0; }
    if (elestirmenSonuc !== undefined) { g.elestirmen = elestirmenSonuc; elestirmenSonuc = undefined; }
    if (!g.tabaklar && !g.kizgin && g.elestirmen === undefined) return null;
    g.kombo = enIyiKombo;
    return g;
  };
  const gonderZaman = setInterval(() => { const g = paketle(); if (g) gonderici.ekle(g); }, 2500);
  const yanikGonder = (y: string) => { yanikSay++; gonderici.ekle({ yanik: [y] }); };

  const stok = (m: string) => (isl().stok as Record<string, number>)[m] ?? 0;
  const ayrilan = (m: string) => rezerve.reduce((t, y) => t + (yemekler()[y]?.malzeme[m] ?? 0), 0);
  const yapilabilir = (y: string, ek = 0) => Object.entries(yemekler()[y].malzeme).every(([m, n]) => stok(m) - ayrilan(m) - ek * n >= n - 1e-4);
  const aktifKalemler = () => {
    let n = 0;
    for (const m of [...masalar, paketMasa]) if (m.dolu && m.dolu.durum !== "gidiyor") n += m.dolu.kalemler.length;
    return n;
  };
  const yoldaki = () => aktifKalemler() + yollanacak.length + gonderici.ogeler.reduce((t, g) => t + (g.tabaklar?.length ?? 0), 0);
  const kalanBugun = () => enerjiBirim(c, "restoran", yoldaki());
  const carpan = (y: string) => 1 + 0.1 * gv("ist_" + y) + (uzman(y) ? 0.2 : 0);
  const pismeSn = (y: string) => (PISME_SN[y] ?? 6) / (1 + 0.04 * gv("ist_" + y)) / kademeHiz(kd(istasyonu(y).id)) / (1 + 0.15 * gv("asci")) * (uzman(y) ? 0.85 : 1);
  const komboCarpan = () => 1 + Math.min(0.5, 0.05 * kombo);
  const gununYemegi = () => { const mn = menu().filter((y) => !yemekler()[y].icecek); return mn.length ? mn[(c.d.kasaba.gun * 7 + 3) % mn.length] : ""; };
  const komboBoz = (neden: string, p?: THREE.Vector3) => {
    if (kombo >= 3 && p) s.ucanYazi(p, `💔 Kombo bitti (${neden})`, "s3-ucan kirmizi");
    kombo = 0;
  };

  // ---------- Sürprizler (yalnız vardiya açıkken)
  let surpriz: { tur: "yogun" | "paket" | "elestirmen"; bitis: number } | null = null;
  let surprizSaat = 50 + Math.random() * 30, zaman = 0;
  let elestirmenGeldi = false, elestirmenBekliyor = false;
  function surprizBaslat() {
    const secenek: ("yogun" | "paket" | "elestirmen")[] = ["yogun"];
    if (!paketMasa.dolu && menu().length) secenek.push("paket", "paket");
    if (usta() >= 2 && !elestirmenGeldi) secenek.push("elestirmen", "elestirmen");
    const tur = rastgele(secenek);
    if (tur === "yogun") surpriz = { tur, bitis: zaman + 25 };
    else if (tur === "paket") { if (paketGelsin()) surpriz = { tur, bitis: zaman + 90 }; }
    else { elestirmenBekliyor = true; elestirmenGeldi = true; surpriz = { tur, bitis: zaman + 120 }; sonrakiMusteri = 0.3; }
  }

  // ---------- Etkileşimler
  // Etikete dokun → istasyon 1 seviye yükselir (Eatventure gibi art arda dokunarak). Eşikte yıldız ve yeni göz.
  let bekleyenKademe = 0;
  function istasyonEtiket(ist: Istasyon) {
    const b = kademeBilgi(c, "restoran", ist.id);
    if (!b) return;
    if (b.dolu) return uyar(`${ist.ad} bu evrede en üst seviyede (${b.tavan}). Restoranı büyüt.`);
    if (!b.yeter) return uyar(`${ist.ad} Lv ${b.lv + 1} için ${tl(b.maliyet)} gerekiyor.`);
    if (bekleyenKademe > 2) return;
    bekleyenKademe++;
    const eskiGoz = kademeGoz(b.lv);
    c.e("kademe", { rol: "restoran", anahtar: ist.id, adet: 1 }).then((ok) => {
      bekleyenKademe--;
      if (!ok) return;
      const y = ist.kok.position.clone().setY(1.7);
      const yeni = b.lv + 1;
      if ([10, 25, 50, 75, 100].includes(yeni)) s.ucanYazi(y, kademeGoz(yeni) > eskiGoz ? `⭐ Yıldız! Yeni göz açıldı` : `⭐ Yıldız! Fiyat ×1,25`, "s3-ucan altin");
      else s.ucanYazi(y, `Lv ${yeni}`);
    });
  }

  function bosGoz(ist: Istasyon) {
    for (let i = 0; i < gozSay(ist); i++) if (!ist.gozler[i]) return i;
    return -1;
  }

  function pisirBasla(ist: Istasyon, sessiz = false) {
    const i = bosGoz(ist);
    if (i < 0 || !ist.sira.length) return false;
    const n = ist.sira.findIndex((k) => yapilabilir(k.y));
    if (n < 0) { if (!sessiz) uyar(`${yemekler()[ist.sira[0].y].ad} için malzeme yetmiyor.`); return false; }
    const [kalem] = ist.sira.splice(n, 1);
    kalem.durum = "pisiyor";
    rezerve.push(kalem.y);
    const toplam = pismeSn(kalem.y);
    const g: Goz = { kalem, t: 0, toplam, buhar: 0 };
    ist.gozler[i] = g;
    const [yol, h, w] = YEMEK_MODEL[kalem.y] ?? YEMEK_MODEL.menemen;
    model(yol, h, w).then((f) => {
      if (ist.gozler[i] !== g) return;
      f.position.set(GOZ_X[i], ist.ust, -0.05); f.userData.olcek = f.scale.x; f.scale.setScalar(f.scale.x * 0.55);
      ist.kok.add(f); g.obj = f;
    });
    return true;
  }

  function tabakYap(y: string): THREE.Group {
    const [yol, h, w] = YEMEK_MODEL[y] ?? YEMEK_MODEL.menemen;
    const tabak = new THREE.Group();
    model(V.r("plate")).then((p) => { p.scale.setScalar(0.42); tabak.add(p); });
    model(yol, h, w).then((f) => { f.position.y = 0.04; tabak.add(f); });
    return tabak;
  }

  /** Gözden yemeği al: tam kıvamdaysa mükemmel. oyuncuMu=false ise aşçı alır (her zaman normal). */
  function gozdenAl(ist: Istasyon, i: number, oyuncuMu: boolean) {
    const g = ist.gozler[i]!;
    const p = g.t / g.toplam;
    ist.gozler[i] = null;
    if (g.obj) ist.kok.remove(g.obj);
    const kalem = g.kalem;
    kalem.mukemmel = oyuncuMu && p >= KIVAM_A && p <= KIVAM_B;
    const yer = ist.kok.position.clone().setY(1.3).add(new THREE.Vector3(GOZ_X[i], 0, 0));
    if (kalem.mukemmel) { mukemmelSay++; s.ucanYazi(yer, "✨ Tam kıvam!", "s3-ucan altin"); isilti(yer.clone().setY(ist.ust + 0.2)); }
    else if (oyuncuMu && p < KIVAM_A) s.ucanYazi(yer, "Biraz erken", "s3-ucan mor");
    else if (oyuncuMu) s.ucanYazi(yer, "Biraz geç", "s3-ucan mor");
    // müşteri gitmişse tabağı aynı yemeği bekleyen birine aktar
    if (kalem.m.durum === "gidiyor") {
      const bekleyen = ist.sira.find((k) => k.y === kalem.y);
      if (!bekleyen) { yanikGonder(kalem.y); return; }
      ist.sira.splice(ist.sira.indexOf(bekleyen), 1);
      bekleyen.mukemmel = kalem.mukemmel;
      return hazirla(ist, bekleyen);
    }
    hazirla(ist, kalem);
  }
  function hazirla(ist: Istasyon, kalem: Kalem) {
    kalem.durum = "hazir";
    const tabak = tabakYap(kalem.y);
    tabak.position.set(-0.35 + (ist.hazir.length % 4) * 0.23, ist.ust, 0.27);
    ist.kok.add(tabak); kalem.tabak = tabak;
    ist.hazir.push(kalem);
  }

  function yandi(ist: Istasyon, i: number) {
    const g = ist.gozler[i]!;
    ist.gozler[i] = null;
    if (g.obj) ist.kok.remove(g.obj);
    for (let n = 0; n < 8; n++) parcacik(ist.x + GOZ_X[i], ist.ust + 0.1, ISTASYON_Z, 0x333333, 0.6, 1.6);
    s.ucanYazi(ist.kok.position.clone().setY(1.3), `🔥 ${yemekler()[g.kalem.y].ad} yandı!`, "s3-ucan kirmizi");
    yanikGonder(g.kalem.y);
    komboBoz("yanık", ist.kok.position.clone().setY(1.9));
    // sipariş yeniden sıraya (müşteri hâlâ bekliyorsa en öne)
    if (g.kalem.m.durum !== "gidiyor") { g.kalem.durum = "sira"; ist.sira.unshift(g.kalem); }
  }

  function istasyonTik(ist: Istasyon) {
    // 1) alınabilir yemek varsa en çok pişmiş olanı al
    let en = -1, enP = 0;
    ist.gozler.forEach((g, i) => { if (g) { const p = g.t / g.toplam; if (p >= ALINIR && p > enP) { en = i; enP = p; } } });
    if (en >= 0) return gozdenAl(ist, en, true);
    // 2) hazır tabak varsa götür
    if (ist.hazir.length) {
      const g = garsonlar[0];
      if (g.mesgul) return uyar("Elin dolu, önce bu tabağı götür.");
      return tasimayaBasla(g, ist, ist.hazir.shift()!);
    }
    // 3) sırada sipariş ve boş göz varsa ocağı yak
    if (ist.sira.length) {
      if (bosGoz(ist) < 0) return uyar(`${ist.ad} dolu. Etiketinden yeni göz alabilirsin.`);
      pisirBasla(ist);
      return;
    }
    if (ist.gozler.some((g) => g)) return uyar("Pişiyor… çubuk yeşile gelince dokun: tam kıvam!");
    istasyonEtiket(ist);
  }

  function siparisAl(m: Musteri) {
    if (m.durum === "bekliyor") return ikram(m);
    if (m.durum !== "siparis") return;
    m.durum = "bekliyor";
    for (const k of m.kalemler) istasyonu(k.y).sira.push(k);
  }

  function ikram(m: Musteri) {
    const oran = m.sabir / m.sabirMax;
    if (oran > 0.5) return uyar("Müşteri şimdilik keyifli. Sabrı azalınca ikram edebilirsin 🍵");
    if (ikramKalan <= 0) return uyar("İkram hakkın bitti.");
    ikramKalan--;
    m.sabir = Math.min(m.sabirMax, m.sabir + m.sabirMax * 0.4);
    s.ucanYazi(m.k.obj.position.clone().setY(1.4), "🍵 İkram! Sabır tazelendi");
  }

  async function tasimayaBasla(g: Garson, ist: Istasyon, kalem: Kalem) {
    g.mesgul = true;
    kalem.durum = "yolda";
    const m = kalem.m, masa = m.masa;
    const al: [number, number] = [ist.x, MUTFAK_ON];
    g.k.git([[g.k.obj.position.x, -2.4], [al[0], -2.4], al], () => {
      g.k.bak(ist.x, ISTASYON_Z);
      const tb = kalem.tabak ?? tabakYap(kalem.y);
      if (kalem.tabak) ist.kok.remove(kalem.tabak);
      // kalan tabakları sıkıştır
      ist.hazir.forEach((k, n) => k.tabak?.position.setX(-0.35 + (n % 4) * 0.23));
      g.k.tasi(tb);
      g.k.git([al, ...masa.servis], () => {
        const son = masa.servis[masa.servis.length - 1];
        g.k.bak(masa.x, masa.z);
        g.k.tasi(undefined);
        if (m.durum === "gidiyor" || masa.dolu !== m) {
          // müşteri kızıp gitmiş: tabak boşa
          yanikGonder(kalem.y);
        } else {
          kalem.durum = "masada";
          if (!masa.paket) {
            const n = m.kalemler.indexOf(kalem);
            tb.position.set(-0.22 + (n % 3) * 0.22, 0.47, n >= 3 ? 0.2 : -0.05 + (n % 2) * 0.12); tb.rotation.set(0, 0, 0);
            masa.kok.add(tb); kalem.tabak = tb;
          } else kalem.tabak = undefined;
          tumuGeldiMi(m);
        }
        g.k.git([son, ...[...masa.servis].reverse().slice(1), g.ev], () => { g.mesgul = false; g.k.bak(0, 6); });
      });
    });
  }

  function tumuGeldiMi(m: Musteri) {
    if (!m.kalemler.every((k) => k.durum === "masada")) return;
    if (m.masa.paket) return ode(m);
    m.durum = "yiyor"; m.k.oynat("sit");
    m.balon.set("😋");
    setTimeout(() => ode(m), YEME_SN * (m.kalemler.length > 1 ? 1.3 : 1) * 1000);
  }

  function ode(m: Musteri) {
    if (m.durum === "gidiyor") return;
    const tip = TIPLER[m.tip];
    const oran = Math.max(0, m.sabir / m.sabirMax);
    const tavan = 0.3 + 0.02 * gv("dekor");
    const tamSofra = m.kalemler.some((k) => yemekler()[k.y]?.icecek) && m.kalemler.some((k) => !yemekler()[k.y]?.icecek);
    const mutlu = oran >= 0.35;
    let tutar = 0;
    for (const k of m.kalemler) {
      const y = yemekler()[k.y];
      const bahsis = Math.round(Math.max(0, Math.min(tavan, tavan * oran * 1.3 * tip.bahsis * (tamSofra ? 1.15 : 1))) * 100) / 100;
      const b = Math.min(1.3, (tip.bonus ?? 1) * (k.y === gununYemegi() ? 1.25 : 1));
      const kk = Math.round(komboCarpan() * 100) / 100;
      tutar += y.fiyat * carpan(k.y) * (1 + bahsis) * (k.mukemmel ? 1.15 : 1) * kk * b;
      bahsisTop += bahsis; servisSay++;
      yollanacak.push({ yemek: k.y, bahsis, m: !!k.mukemmel, k: kk, b: Math.round(b * 100) / 100 });
      if (mutlu) { kombo++; enIyiKombo = Math.max(enIyiKombo, kombo); }
    }
    kazanc += tutar;
    const p = m.k.obj.position.clone().setY(1.35);
    s.ucanYazi(p, `+${tl(tutar)}${oran > 0.6 ? " 💛" : ""}`, "s3-ucan altin");
    if (mutlu && kombo >= 3 && kombo % 3 === 0) setTimeout(() => s.ucanYazi(p.clone().setY(1.9), `🔥 Kombo ${kombo} ×${komboCarpan().toFixed(2)}`, "s3-ucan"), 350);
    if (m.tip === "elestirmen") {
      const basari = m.kalemler.every((k) => k.mukemmel) && oran >= 0.4;
      elestirmenSonuc = basari;
      setTimeout(() => s.ucanYazi(p.clone().setY(2.1), basari ? "🧐 Eleştirmen bayıldı! ⭐ İtibar arttı" : "🧐 Eleştirmen pek beğenmedi…", basari ? "s3-ucan altin" : "s3-ucan kirmizi"), 600);
      if (surpriz?.tur === "elestirmen") surpriz = null;
    }
    if (m.masa.paket) { s.ucanYazi(p.clone().setY(2.1), "📦 Toplu sipariş teslim! ×1,3", "s3-ucan altin"); if (surpriz?.tur === "paket") surpriz = null; }
    for (const k of m.kalemler) if (k.tabak) m.masa.kok.remove(k.tabak);
    if (oran > 0.6) for (let i = 0; i < 4; i++) parcacik(m.k.obj.position.x, 1.1, m.k.obj.position.z, 0xff6b9a, 0.8, 1);
    git(m, oran > 0.6 ? "😍" : "🙂");
  }

  function git(m: Musteri, yuz: string) {
    m.durum = "gidiyor";
    m.balon.set(yuz);
    m.balon.el.classList.remove("hazir", "uyari");
    const masa = m.masa;
    for (const k of [m.k, m.ek]) { if (!k) continue; k.oynat("idle"); k.obj.position.y = 0; }
    setTimeout(() => {
      masa.dolu = null;
      s.balonSil(m.balon);
      m.kaldir?.();
      if (!masa.paket) kirlet(masa);
      const bitir = (k: Karakter) => () => { s.scene.remove(k.obj); k.sil(); };
      m.k.git(masa.cik, bitir(m.k));
      if (m.ek) { const ek = m.ek; setTimeout(() => ek.git([[ek.obj.position.x, masa.z + 0.9], [masa.cik[0][0], masa.z + 0.9], ...masa.cik.slice(1)], bitir(ek)), 400); }
    }, 900);
  }

  function kizdi(m: Musteri) {
    kizgin++; kizginBekleyen++;
    komboBoz("kızgın müşteri", m.k.obj.position.clone().setY(1.9));
    for (const k of m.kalemler) {
      const ist = istasyonu(k.y);
      if (k.durum === "sira") ist.sira = ist.sira.filter((x) => x !== k);
      if (k.durum === "hazir") {
        // hazır tabağı aynı yemeği bekleyen başkasına ver, yoksa çöpe
        const bekleyen = ist.sira.find((x) => x.y === k.y);
        const hi = ist.hazir.indexOf(k);
        if (bekleyen) { ist.sira.splice(ist.sira.indexOf(bekleyen), 1); bekleyen.durum = "hazir"; bekleyen.tabak = k.tabak; bekleyen.mukemmel = k.mukemmel; ist.hazir[hi] = bekleyen; }
        else { ist.hazir.splice(hi, 1); if (k.tabak) ist.kok.remove(k.tabak); yanikGonder(k.y); }
      }
      if (k.durum === "masada" && k.tabak) { m.masa.kok.remove(k.tabak); yanikGonder(k.y); }
    }
    if (m.tip === "elestirmen") { elestirmenSonuc = false; if (surpriz?.tur === "elestirmen") surpriz = null; }
    if (m.masa.paket && surpriz?.tur === "paket") surpriz = null;
    m.k.oynat("emote-no", false);
    git(m, "😠");
  }

  // ---------- Kirli masa
  function kirlet(masa: Masa) {
    masa.kirli = true;
    const g = new THREE.Group();
    model(V.r("plate")).then((p) => { p.scale.setScalar(0.42); p.rotation.z = 0.15; g.add(p); });
    const kirinti = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 4), new THREE.MeshStandardMaterial({ color: 0x8a5a2b }));
    kirinti.position.set(0.12, 0.03, 0.05); g.add(kirinti);
    g.position.set(0.1, 0.47, 0); masa.kok.add(g); masa.kirliObj = g;
    masa.balon = s.balon(masa.kok, "🧽", 1.05, "s3-balon kirli", () => temizle(masa));
  }
  function temizle(masa: Masa) {
    if (!masa.kirli) return;
    masa.kirli = false;
    if (masa.kirliObj) masa.kok.remove(masa.kirliObj);
    if (masa.balon) s.balonSil(masa.balon);
    masa.balon = undefined;
    const p = masa.kok.position.clone().setY(0.6);
    for (let i = 0; i < 5; i++) parcacik(p.x + (Math.random() - 0.5) * 0.6, 0.55, p.z, 0xaee8ff, 0.8, 0.7);
    s.ucanYazi(p.setY(1.1), "✨");
  }
  for (const masa of masalar) s.tikla(masa.kok, () => masa.kirli ? temizle(masa) : masa.dolu ? siparisAl(masa.dolu) : undefined);

  // ---------- Müşteri gelişi
  function tipSec(): string {
    if (elestirmenBekliyor) { elestirmenBekliyor = false; return "elestirmen"; }
    const liste = Object.entries(TIPLER).map(([k, t]) => [k, t.w] as [string, number]);
    let r = Math.random() * liste.reduce((t, [, w]) => t + w, 0);
    for (const [k, w] of liste) { r -= w; if (r <= 0) return k; }
    return "siradan";
  }
  function yemekSec(tip: string, haric: string[], icecek?: boolean): string | null {
    const mevsim = c.d.kasaba.mevsim ?? "";
    const gy = gununYemegi();
    const secenek = menu().filter((y) => !haric.includes(y) && (icecek === undefined || !!yemekler()[y].icecek === icecek) && yapilabilir(y, haric.filter((h) => h === y).length));
    if (!secenek.length) return null;
    const agirlik = (y: string) => {
      const ym = yemekler()[y];
      let w = ym.mevsim?.[mevsim] ?? 1;
      if (y === gy) w *= 2.5;
      if (tip === "cocuk" && (ym.tatli || ym.icecek || y === "patates")) w *= 4;
      if (tip === "elestirmen" && ym.icecek) w *= 0.2;
      return w;
    };
    let r = Math.random() * secenek.reduce((t, y) => t + agirlik(y), 0);
    for (const y of secenek) { r -= agirlik(y); if (r <= 0) return y; }
    return secenek[0];
  }

  let sonrakiMusteri = 1.5;
  async function musteriGelsin() {
    const masaSay = 3 + gv("masa");
    const bos = masalar.filter((m, n) => n < masaSay && !m.dolu && !m.kirli);
    if (!s.acik || !bos.length || kalanBugun() <= 0) return;
    if (!menu().some((y) => yapilabilir(y))) return;
    const tip = tipSec();
    const adet = tip === "aile" ? 2 + (Math.random() < 0.4 ? 1 : 0) : tip === "elestirmen" ? 2 : 1;
    const secilen: string[] = [];
    for (let i = 0; i < adet; i++) { const y = yemekSec(tip, secilen, i === 0 ? false : undefined) ?? yemekSec(tip, secilen); if (y) secilen.push(y); }
    // yemeğin yanına içecek isteyen olur (tam sofra bahşişi)
    if (tip !== "aile" && secilen.length && Math.random() < 0.35) { const ic = yemekSec(tip, secilen, true); if (ic) secilen.push(ic); }
    if (!secilen.length || kalanBugun() < secilen.length) return;
    const masa = rastgele(bos);
    const t = TIPLER[tip];
    const k = await Karakter.yap(s, rastgele(V.kisi), tip === "cocuk" ? 0.72 : 1);
    k.obj.position.set(KAPI[0], 0, 14);
    k.hiz = t.hiz;
    const sabirMax = (SABIR * t.sabir + 12 * (secilen.length - 1)) * (1 + esyaEtki(c, "restoran", "zil"));
    const m: Musteri = { k, masa, tip, kalemler: [], durum: "geliyor", sabir: sabirMax, sabirMax, balon: s.balon(k.obj, "🚶", tip === "cocuk" ? 0.95 : 1.2, "s3-balon", () => siparisAl(m)) };
    m.kalemler = secilen.map((y) => ({ y, m, durum: "sira" as KDurum }));
    masa.dolu = m;
    k.git([[KAPI[0], 14], ...masa.gir], () => { k.bak(masa.x, masa.z); k.oynat("sit"); if (m.durum === "geliyor") m.durum = "siparis"; });
    m.kaldir = s.tikla(k.obj, () => siparisAl(m));
    if (tip === "aile") {
      const ek = await Karakter.yap(s, rastgele(V.kisi), 0.7);
      ek.obj.position.set(KAPI[0], 0, 14.8); ek.hiz = t.hiz;
      const yol = masa.gir.slice(0, -1);
      ek.git([[KAPI[0], 14.8], ...yol, [yol[yol.length - 1][0], masa.z + 0.9], [masa.x + 0.78, masa.z + 0.9], [masa.x + 0.78, masa.z]], () => { ek.bak(masa.x, masa.z); ek.oynat("sit"); });
      m.ek = ek;
    }
    if (tip === "elestirmen") uyar("🧐 Yemek eleştirmeni geldi! Tabaklarını tam kıvamda ve hızlı götür.");
  }

  /** Toplu paket siparişi: kapıda kurye bekler, 3-5 tabak, ×1,3 */
  function paketGelsin(): boolean {
    const secenek = menu().filter((y) => !yemekler()[y].icecek && yapilabilir(y, 2));
    if (!secenek.length || paketMasa.dolu) return false;
    const n = 3 + Math.floor(Math.random() * 3);
    if (kalanBugun() < n) return false;
    const a = rastgele(secenek), b = rastgele(secenek);
    const secilen = Array.from({ length: n }, (_, i) => (i % 2 ? b : a)).filter((y, i) => yapilabilir(y, i));
    if (secilen.length < 3) return false;
    Karakter.yap(s, V.kisi[5], 1).then((k) => {
      k.obj.position.set(KAPI[0], 0, 14); k.hiz = 3;
      const sabirMax = 80;
      const m: Musteri = { k, masa: paketMasa, tip: "kurye", kalemler: [], durum: "geliyor", sabir: sabirMax, sabirMax, balon: s.balon(k.obj, "📦", 1.2, "s3-balon", () => undefined) };
      m.kalemler = secilen.map((y) => ({ y, m, durum: "sira" as KDurum }));
      paketMasa.dolu = m;
      k.git([[KAPI[0], 14], ...paketMasa.gir], () => { k.bak(0, 0); });
      // kurye siparişini hemen verir
      m.durum = "bekliyor";
      for (const x of m.kalemler) istasyonu(x.y).sira.push(x);
    });
    return true;
  }

  // ---------- Her kare
  let hudYazi = "", komiSaat = 0;
  const sil = s.her((dt) => {
    zaman += dt;
    // parçacıklar
    for (let i = parcaciklar.length - 1; i >= 0; i--) {
      const p = parcaciklar[i];
      p.t += dt; p.m.position.y += p.v * dt; p.m.scale.setScalar(1 + p.t * 1.4);
      (p.m.material as THREE.MeshBasicMaterial).opacity *= 1 - dt / p.omur * 1.6;
      if (p.t > p.omur) { s.scene.remove(p.m); (p.m.material as THREE.Material).dispose(); parcaciklar.splice(i, 1); }
    }
    // sürprizler
    if (surpriz && zaman > surpriz.bitis) surpriz = null;
    if (s.acik && !surpriz) { surprizSaat -= dt; if (surprizSaat <= 0) { surprizSaat = 55 + Math.random() * 45; surprizBaslat(); } }
    sonrakiMusteri -= dt;
    if (sonrakiMusteri <= 0) {
      const masaSay = 3 + gv("masa");
      sonrakiMusteri = Math.max(2.0, 7.5 - masaSay * 0.35) * (0.7 + Math.random() * 0.6) * (surpriz?.tur === "yogun" ? 0.4 : 1);
      musteriGelsin();
    }
    // müşteriler
    for (const masa of [...masalar, paketMasa]) {
      const m = masa.dolu;
      if (!m) continue;
      if (m.durum === "siparis" || m.durum === "bekliyor") {
        m.sabir -= dt * (masa.paket && m.k.yuruyor ? 0 : 1);
        const oran = Math.max(0, m.sabir / m.sabirMax);
        const kalp = Math.ceil(oran * 3);
        const kalpler = `<span class="r-kalp">${"❤️".repeat(kalp)}${"🤍".repeat(3 - kalp)}</span>`;
        const tipE = TIPLER[m.tip].emoji ? `<span class="r-tip">${TIPLER[m.tip].emoji}</span>` : "";
        const yemekE = m.kalemler.map((k) => k.durum === "masada" ? "✅" : YEMEK_EMOJI[k.y] ?? "🍽️").join("");
        m.balon.set(m.durum === "siparis" ? `${tipE}<span class="s3-not">📝</span>${yemekE}<br>${kalpler}` : `${tipE}${yemekE}<br>${kalpler}`);
        m.balon.el.classList.toggle("hazir", m.durum === "siparis");
        m.balon.el.classList.toggle("uyari", m.durum === "bekliyor" && oran < 0.34);
        if (m.sabir <= 0) kizdi(m);
      } else if (m.durum === "geliyor") m.balon.set(`${TIPLER[m.tip].emoji}🚶`);
    }
    // otomatik garson: sipariş alır
    if (garsonlar.some((g) => !g.oyuncu && !g.mesgul)) {
      const bekleyen = masalar.find((x) => x.dolu?.durum === "siparis" && x.dolu.sabir < x.dolu.sabirMax - 1.5);
      if (bekleyen?.dolu) siparisAl(bekleyen.dolu);
    }
    // komi kirli masaları siler
    if (komiler.length) {
      komiSaat -= dt;
      const kirli = masalar.find((m) => m.kirli);
      if (kirli && komiSaat <= 0) {
        komiSaat = Math.max(1.2, 4 - komiler.length);
        const k = komiler.find((x) => !x.yuruyor) ?? komiler[0];
        k.git([[-4.1, k.obj.position.z], [-4.1, kirli.z + 0.85], [kirli.x, kirli.z + 0.85]], () => { temizle(kirli); k.git([[-4.1, kirli.z + 0.85], [-4.1, 9]]); });
      }
    }
    // istasyonlar
    for (const ist of istasyonlar) {
      for (let i = 0; i < ist.gozler.length; i++) {
        const g = ist.gozler[i];
        if (!g) continue;
        g.t += dt;
        const p = g.t / g.toplam;
        if (g.obj) g.obj.scale.setScalar((0.55 + Math.min(1, p) * 0.45) * (g.obj.userData.olcek ?? 1));
        g.buhar -= dt;
        if (g.buhar <= 0) { g.buhar = p > KIVAM_B ? 0.12 : 0.3; parcacik(ist.x + GOZ_X[i], ist.ust + 0.15, ISTASYON_Z, p > KIVAM_B ? 0x777777 : 0xffffff, 0.4); }
        if (ascilar.length && p >= 1) gozdenAl(ist, i, false);
        else if (p >= YANAR) yandi(ist, i);
      }
      if (ascilar.length) while (pisirBasla(ist, true)) { /* aşçı boş gözleri doldurur */ }
      // garsonlar hazır tabakları taşır
      while (ist.hazir.length) { const g = garsonlar.find((x) => !x.oyuncu && !x.mesgul); if (!g) break; tasimayaBasla(g, ist, ist.hazir.shift()!); }
      // balon: gözler (yeşil bölgeli çubuk), sıra, hazır tabaklar
      const n = gozSay(ist);
      let gozHtml = "", alinir = false;
      for (let i = 0; i < n; i++) {
        const g = ist.gozler[i];
        if (!g) { if (ist.gozler.some((x) => x)) gozHtml += `<span class="r-goz" style="opacity:.35">·<span class="r-cubuk"></span></span>`; continue; }
        const p = g.t / g.toplam;
        const sinif = p > KIVAM_B ? "yaniyor" : p >= KIVAM_A ? "yesil" : "";
        if (p >= ALINIR) alinir = true;
        gozHtml += `<span class="r-goz ${sinif}">${YEMEK_EMOJI[g.kalem.y] ?? "🍽️"}<span class="r-cubuk"><b style="left:${(KIVAM_A / YANAR) * 100}%;width:${((KIVAM_B - KIVAM_A) / YANAR) * 100}%"></b><i style="width:${Math.min(100, (p / YANAR) * 100)}%"></i></span></span>`;
      }
      const sira = ist.sira.length ? `<span class="r-sira">⏳${ist.sira.slice(0, 3).map((k) => YEMEK_EMOJI[k.y]).join("")}${ist.sira.length > 3 ? "+" + (ist.sira.length - 3) : ""}</span>` : "";
      const hazir = ist.hazir.length ? `<span>✅${ist.hazir.length > 1 ? ist.hazir.length : ""}</span>` : "";
      const html = gozHtml || sira || hazir ? `<span class="r-gozler">${gozHtml}${sira && !ascilar.length && bosGoz(ist) >= 0 ? "👆" : ""}${sira}${hazir}</span>` : "";
      ist.balon.set(html);
      ist.balon.el.style.visibility = html ? "" : "hidden";
      ist.balon.el.classList.toggle("hazir", alinir || (!!ist.hazir.length && !garsonlar[0].mesgul && garsonlar.length === 1) || (!ascilar.length && !!ist.sira.length && bosGoz(ist) >= 0));
      const b = kademeBilgi(c, "restoran", ist.id);
      const kullanan = menu().some((y) => istasyonu(y) === ist);
      ist.etiket.set(`${ist.emoji} Lv${b?.lv ?? 1}${b?.yildiz ? ` ⭐${b.yildiz}` : ""}<br>${n}🍳 ${b && !b.dolu ? `⬆${tl(b.maliyet)}` : "MAX"}${b ? `<i class="kd"><i style="width:${Math.round(b.ilerleme * 100)}%"></i></i>` : ""}`);
      ist.etiket.el.classList.toggle("yetmez", !!b && !b.yeter);
      ist.etiket.el.style.opacity = kullanan ? "" : "0.55";
    }
    // aşçılar pişen istasyona gider
    ascilar.forEach((a, n) => {
      const aktif = istasyonlar.filter((x) => x.gozler.some((g) => g));
      const hedef = aktif[n % Math.max(1, aktif.length)];
      if (hedef && !a.yuruyor && Math.abs(a.obj.position.x - hedef.x) > 0.1) a.git([[hedef.x, -3.75]], () => { a.bak(hedef.x, -6); a.oynat("interact-right"); });
      if (!aktif.length && !a.yuruyor) a.oynat("idle");
    });
    const kalan = kalanBugun();
    hudYazi = !menu().length ? "Menün boş: aşağıdaki menüden yemek seç." :
      kalan <= 0 ? "Enerjin bitti ⚡ Restoran kendi halinde müşteri almaya devam ediyor." :
      !menu().some((y) => yapilabilir(y)) && !masalar.some((m) => m.dolu) ? "Malzeme bitti! Depo ya da Çiftlik'ten malzeme iste." :
      masalar.slice(0, 3 + gv("masa")).every((m) => m.kirli || m.dolu) && masalar.some((m) => m.kirli) ? "Kirli masalar var 🧽 Silmek için dokun." : "";
  });

  function sahneyiGuncelle() {
    const masaSay = 3 + gv("masa");
    masalar.forEach((m, n) => (m.kok.visible = n < masaSay));
    const sonraki = MASA_YER[masaSay];
    const b = gelisimBilgi(c, "restoran", "masa");
    hayalet.visible = !!sonraki && !!b && !b.dolu;
    if (sonraki) hayalet.position.set(sonraki[0], 0, sonraki[1]);
    masaBalon.set(b && !b.dolu ? `🪑 +1 masa ${tl(b.maliyet)}` : "");
    masaBalon.el.style.visibility = hayalet.visible ? "" : "hidden";
    masaBalon.el.classList.toggle("yetmez", !!b && !b.yeter);
    const dk = gv("dekor");
    dekorlar.forEach((d, n) => (d.visible = n < dk + 2));
    hali.visible = dk >= 3;
    kadroKur();
  }
  sahneyiGuncelle();

  return {
    guncelle(yeni) { c = yeni; sahneyiGuncelle(); },
    dur() {
      clearInterval(gonderZaman); sil();
      const g = paketle();
      if (g) c.sessiz("servis", g).catch(() => {});
    },
    hud() {
      const itibar = Number(isl().veri.itibar ?? 3);
      const gy = gununYemegi();
      const afis = surpriz?.tur === "yogun" ? "🔥 Yoğun saat! Müşteriler akın ediyor" :
        surpriz?.tur === "paket" && paketMasa.dolu ? `📦 Toplu sipariş: ${paketMasa.dolu.kalemler.filter((k) => k.durum !== "masada").length} tabak kaldı · ${Math.max(0, Math.ceil(paketMasa.dolu.sabir))} sn` :
        surpriz?.tur === "elestirmen" ? "🧐 Eleştirmen salonda! Tam kıvam servis et" : undefined;
      return {
        rozetler: [`💰 ${tl(isl().para)}`, `⚡ ${kalanBugun()}`, `🍽️ ${servisSay} · ${tl(kazanc)}`,
          ...(kombo >= 2 ? [`🔥 Kombo ${kombo} ×${komboCarpan().toFixed(2)}`] : []),
          `⭐ İtibar ${itibar.toFixed(1)}`, `👨‍🍳 Usta ${usta()}`, `🍵 ${ikramKalan}`,
          ...(gy ? [`🌟 Günün yemeği ${YEMEK_EMOJI[gy] ?? ""}`] : []),
          ...(kizgin ? [`😠 ${kizgin}`] : []), ...(yanikSay ? [`🗑️ ${yanikSay}`] : [])],
        mesaj: hudYazi,
        afis: s.acik ? afis : undefined,
        ilerleme: { n: servisSay, kombo: enIyiKombo, mukemmel: mukemmelSay },
      };
    },
  };
}
