// Restoran 3D işletme oyunu: müşteriler kapıdan girer, masaya oturur, sipariş verir.
// Sipariş ilgili istasyonda pişer (aşçın varsa kendisi yakar), tabağı sen ya da garsonun götürür,
// müşteri yer, öder, bahşiş bırakır. İstasyonlar, masalar, aşçı, garson ve dekor geliştirilir.
import * as THREE from "three";
import type { Ctx } from "../app";
import { tl } from "../ui";
import { gelisimBilgi, gelisimSeviye } from "../ekranlar/gelisim";
import { Balon, Karakter, Sahne3D, V, model, onyukle, rastgele } from "./motor";
import { Gonderici, type RolOyunu } from "./OyunEkrani";

export const YEMEK_EMOJI: Record<string, string> = { menemen: "🍳", tost: "🥪", kahvalti: "🍽️", corba: "🥣", ayran: "🥛", patates: "🍟", pide: "🫓", muhallebi: "🍮" };
const PISME_SN: Record<string, number> = { ayran: 2.5, tost: 4, menemen: 6, patates: 6, corba: 7, kahvalti: 8, pide: 9, muhallebi: 5 };
const YEMEK_MODEL: Record<string, [string, number, number]> = {
  menemen: [V.yemek("egg-cooked"), 0.05, 0.42], tost: [V.yemek("sandwich"), 0.14, 0.36], corba: [V.yemek("bowl-soup"), 0.16, 0.4],
  ayran: [V.yemek("glass"), 0.26, 0.2], kahvalti: [V.yemek("pancakes"), 0.1, 0.4], patates: [V.yemek("fries"), 0.28, 0.25], pide: [V.yemek("pizza"), 0.04, 0.5],
  muhallebi: [V.yemek("cup-tea"), 0.14, 0.3],
};
const KS = 0.45; // KayKit ölçeği (insan boyu 1)
const SABIR = 45;
const YEME_SN = 4;
const MASA_YER: [number, number][] = [];
for (const z of [-0.4, 1.7, 3.8, 5.9, 8.0]) for (const x of [-2.8, 0.4, 3.6]) MASA_YER.push([x, z]);
const KAPI: [number, number] = [3.9, 10.3];
const KORIDOR = 9.25; // kapıdan masalara giden koridor
const IST_ARA = 1.12;
const istX = (n: number) => -3.92 + n * IST_ARA;
const ISTASYON_Z = -4.55;
const MUTFAK_ON = -3.55;

type MDurum = "geliyor" | "siparis" | "bekliyor" | "yiyor" | "gidiyor";
interface Musteri { k: Karakter; masa: number; yemek: string; durum: MDurum; sabir: number; balon: Balon; tabak?: THREE.Object3D; kaldir?: () => void }
interface Istasyon {
  yemek: string; i: number; x: number; kok: THREE.Group;
  siparisler: Musteri[]; pisen: { kalan: number; toplam: number; m: Musteri } | null; hazir: Musteri[];
  balon: Balon; etiket: Balon; tabaklar: THREE.Object3D[]; asci?: Karakter;
}
interface Garson { k: Karakter; oyuncu: boolean; mesgul: boolean; ev: [number, number] }
interface Gorev { ist: Istasyon; m: Musteri }
type Gonderi = { tabaklar?: { yemek: string; bahsis: number }[]; yanik?: string[] };

export async function restoranKur(s: Sahne3D, c0: Ctx, uyar: (m: string) => void): Promise<RolOyunu> {
  let c = c0;
  const yemekler = () => c.d.ayar.yemekler as Record<string, { ad: string; fiyat: number; sv: number; malzeme: Record<string, number> }>;
  const isl = () => c.d.isletmeler.restoran;
  const menu = () => (isl().veri.menu ?? []) as string[];
  const gv = (a: string) => gelisimSeviye(c, "restoran", a);

  await onyukle([V.r("table_round_A"), V.r("chair_A"), V.r("kitchencounter_straight_A"), V.r("wall"), V.r("floor_kitchen"), ...V.kisi.slice(0, 4), V.calisan]);

  // ---------- Sabit sahne: zemin, duvarlar, kapı, süs
  const kat = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.1, 11.8), new THREE.MeshStandardMaterial({ color: 0xc8955f, roughness: 0.85 }));
  kat.position.set(0, -0.05, 3.9); kat.receiveShadow = true; s.scene.add(kat);
  // ahşap döşeme çizgileri
  const cizgiMat = new THREE.MeshStandardMaterial({ color: 0xa77544 });
  for (let z = -2; z <= 9.8; z += 0.6) {
    const ç = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.005, 0.02), cizgiMat);
    ç.position.set(0, 0.003, z); s.scene.add(ç);
  }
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
  // mutfak tezgahı ile salonu ayıran pas tezgahı yok: garson tezgah önünden alır
  const kapi = await model(V.r("door_A")); kapi.scale.setScalar(KS); kapi.position.set(KAPI[0], 0, 9.8); s.scene.add(kapi);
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
    if (!h) { dekorlar.push(new THREE.Group()); continue; }
    const m = await model(y, h); m.position.set(x, y.includes("lights") ? 1.25 : 0, z); m.rotation.y = r ?? 0; m.visible = false; s.scene.add(m); dekorlar.push(m);
  }

  // ---------- Masalar
  const masalar: { kok: THREE.Group; dolu: Musteri | null; x: number; z: number }[] = [];
  const masaModel = await model(V.r("table_round_B_tablecloth_red"), undefined, 1.15);
  const sandalye = await model(V.r("chair_A"), 0.55);
  for (const [x, z] of MASA_YER) {
    const g = new THREE.Group();
    const m = masaModel.clone(); g.add(m);
    const ch = sandalye.clone(); ch.position.set(-0.78, 0, 0); ch.rotation.y = Math.PI / 2; g.add(ch);
    g.position.set(x, 0, z); g.visible = false; s.scene.add(g);
    masalar.push({ kok: g, dolu: null, x, z });
  }
  // sıradaki masa (satın alınabilir) hayaleti
  const hayalet = masaModel.clone();
  hayalet.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) { me.material = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }); } });
  s.scene.add(hayalet);
  const masaBalon = s.balon(hayalet, "", 0.9, "s3-balon s3-satin", () => c.e("gelistir", { rol: "restoran", anahtar: "masa" }, "Yeni masa kuruldu"));

  // ---------- İstasyonlar: her yemek için bir tane
  const istasyonlar: Istasyon[] = [];
  const yList = Object.keys(yemekler());
  for (let n = 0; n < yList.length; n++) {
    const y = yList[n];
    const x = istX(n);
    const kok = new THREE.Group(); kok.position.set(x, 0, ISTASYON_Z); s.scene.add(kok);
    const ekle = async (yol: string, py = 0, sc = KS, pz = 0) => { const m = await model(yol); m.scale.setScalar(sc); m.position.set(0, py, pz); kok.add(m); return m; };
    if (y === "ayran") await ekle(V.r("fridge_A"));
    else if (y === "pide") await ekle(V.r("oven"));
    else if (y === "kahvalti") await ekle(V.r("kitchencounter_straight_A_decorated"));
    else {
      await ekle(V.r("kitchencounter_straight_A"));
      if (y === "menemen") { await ekle(V.r("stove_single_countertop"), 0.45); await ekle(V.r("pan_A"), 0.58, KS * 0.6); }
      if (y === "patates") await ekle(V.r("stove_multi_countertop"), 0.45);
      if (y === "corba") await ekle(V.r("pot_A_stew"), 0.45, KS * 0.9);
      if (y === "muhallebi") { await ekle(V.r("stove_single_countertop"), 0.45); const k = await model(V.yemek("cup-tea"), 0.14); k.position.set(0, 0.62, 0); kok.add(k); }
      if (y === "tost") { const p = await model(V.yemek("frying-pan"), 0.08); p.position.set(0, 0.46, 0); kok.add(p); }
    }
    const etiketYer = new THREE.Object3D(); etiketYer.position.set(0, 0, 0.55); kok.add(etiketYer);
    const ist: Istasyon = {
      yemek: y, i: n, x, kok, siparisler: [], pisen: null, hazir: [], tabaklar: [],
      balon: s.balon(kok, "", 1.45, "s3-balon s3-kucuk", () => istasyonTik(ist)),
      etiket: s.balon(etiketYer, "", 0, "s3-etiket s3-ist-etiket s3-alta", () => istasyonEtiket(ist)),
    };
    istasyonlar.push(ist);
    s.tikla(kok, () => istasyonTik(ist));
  }

  // ---------- Çalışanlar
  const oyuncu = await Karakter.yap(s, V.kisi[6], 1);
  oyuncu.obj.position.set(0, 0, -2.4);
  oyuncu.hiz = 3.2;
  const senBalon = s.balon(oyuncu.obj, "Sen", 1.15, "s3-etiket");
  void senBalon;
  const garsonlar: Garson[] = [{ k: oyuncu, oyuncu: true, mesgul: false, ev: [0, -2.4] }];
  const ascilar: Karakter[] = [];
  const kadroKur = async () => {
    const gs = gv("garson");
    while (garsonlar.length - 1 < gs) {
      const k = await Karakter.yap(s, V.calisan, 1);
      const ev: [number, number] = [-2 + garsonlar.length * 1.3, -2.4];
      k.obj.position.set(ev[0], 0, ev[1]); k.hiz = 2.6;
      garsonlar.push({ k, oyuncu: false, mesgul: false, ev });
    }
    const as = gv("asci");
    while (ascilar.length < as) {
      const k = await Karakter.yap(s, V.calisan, 1);
      k.obj.position.set(-3 + ascilar.length * 1.6, 0, -3.7); k.bak(k.obj.position.x, -6);
      ascilar.push(k);
    }
  };
  await kadroKur();

  // ---------- Sunucu ve stok
  const rezerve: string[] = []; // pişmeye başlamış ama sunucuya henüz bildirilmemiş tabaklar
  const yollanacak: { yemek: string; bahsis: number }[] = [];
  let kazanc = 0, bahsisTop = 0, servisSay = 0, yanikSay = 0, kizgin = 0;
  const gonderici = new Gonderici<Gonderi>(async (g) => {
    await c.sessiz("servis", g);
    for (const t of [...(g.tabaklar ?? []).map((x) => x.yemek), ...(g.yanik ?? [])]) { const i = rezerve.indexOf(t); if (i >= 0) rezerve.splice(i, 1); }
  }, /yetişemiyor/, (m, g) => {
    for (const t of [...(g.tabaklar ?? []).map((x) => x.yemek), ...(g.yanik ?? [])]) { const i = rezerve.indexOf(t); if (i >= 0) rezerve.splice(i, 1); }
    uyar(m);
  }, 3000);
  const gonderZaman = setInterval(() => {
    if (yollanacak.length) gonderici.ekle({ tabaklar: yollanacak.splice(0, 10) });
  }, 2500);

  const stok = (m: string) => (isl().stok as Record<string, number>)[m] ?? 0;
  const ayrilan = (m: string) => rezerve.reduce((t, y) => t + (yemekler()[y]?.malzeme[m] ?? 0), 0);
  const yapilabilir = (y: string) => Object.entries(yemekler()[y].malzeme).every(([m, n]) => stok(m) - ayrilan(m) >= n - 1e-4);
  const gunlukSinir = () => 12 * (3 + gv("masa"));
  const yoldaki = () => masalar.filter((m) => m.dolu && m.dolu.durum !== "gidiyor").length + yollanacak.length
    + gonderici.ogeler.reduce((t, g) => t + (g.tabaklar?.length ?? 0), 0);
  const kalanBugun = () => Math.max(0, gunlukSinir() - (c.d.kasaba.gunluk?.canli_porsiyon ?? 0) - yoldaki());
  const carpan = (y: string) => 1 + 0.1 * gv("ist_" + y);
  const pismeSn = (y: string) => PISME_SN[y] / (1 + 0.08 * gv("ist_" + y)) / (1 + 0.15 * gv("asci"));

  // ---------- Etkileşimler
  function istasyonEtiket(ist: Istasyon) {
    const y = yemekler()[ist.yemek];
    if (isl().seviye < y.sv) return uyar(`${y.ad} tarifi ${y.sv}. seviyede açılır.`);
    if (!menu().includes(ist.yemek)) {
      if (menu().length >= 1 + isl().seviye) return uyar(`Menü dolu (${1 + isl().seviye} yemek). Aşağıdan bir yemeği çıkar.`);
      return void c.e("menu", { menu: [...menu(), ist.yemek] }, `${y.ad} menüye eklendi`);
    }
    const b = gelisimBilgi(c, "restoran", "ist_" + ist.yemek);
    if (!b || b.dolu) return;
    if (!b.yeter) return uyar(`${y.ad} istasyonu için ${tl(b.maliyet)} lazım.`);
    c.e("gelistir", { rol: "restoran", anahtar: "ist_" + ist.yemek }).then((ok) => ok && s.ucanYazi(ist.kok.position.clone().setY(1.6), "⬆️ Daha lezzetli!"));
  }

  function pisirBasla(ist: Istasyon) {
    if (ist.pisen || !ist.siparisler.length) return false;
    if (!yapilabilir(ist.yemek)) { uyar(`${yemekler()[ist.yemek].ad} için malzeme yetmiyor.`); return false; }
    const m = ist.siparisler.shift()!;
    rezerve.push(ist.yemek);
    ist.pisen = { kalan: pismeSn(ist.yemek), toplam: pismeSn(ist.yemek), m };
    return true;
  }

  function istasyonTik(ist: Istasyon) {
    if (ist.hazir.length) {
      const g = garsonlar[0];
      if (g.mesgul) return uyar("Elin dolu, önce bu tabağı götür.");
      tasimayaBasla(g, ist, ist.hazir.shift()!);
      return;
    }
    if (!ist.pisen && ist.siparisler.length) { pisirBasla(ist); return; }
    istasyonEtiket(ist);
  }

  function siparisAl(m: Musteri) {
    if (m.durum !== "siparis") return;
    m.durum = "bekliyor";
    const ist = istasyonlar.find((x) => x.yemek === m.yemek)!;
    ist.siparisler.push(m);
  }

  async function tasimayaBasla(g: Garson, ist: Istasyon, m: Musteri) {
    g.mesgul = true;
    const masa = masalar[m.masa];
    const al: [number, number] = [ist.x, MUTFAK_ON];
    g.k.git([[g.k.obj.position.x, -2.4], [al[0], -2.4], al], async () => {
      g.k.bak(ist.x, ISTASYON_Z);
      const tb = ist.tabaklar.shift();
      if (tb) ist.kok.remove(tb);
      const tasinan = tb ?? new THREE.Group();
      g.k.tasi(tasinan);
      const serit = masa.x - 1.4;
      g.k.git([[al[0], -2.4], [serit, -2.4], [serit, masa.z + 0.85], [masa.x, masa.z + 0.85]], () => {
        g.k.bak(masa.x, masa.z);
        g.k.tasi(undefined);
        if (m.durum === "gidiyor" || masa.dolu !== m) {
          // müşteri kızıp gitmiş: tabak boşa
          yanikSay++; gonderici.ekle({ yanik: [m.yemek] });
        } else {
          tasinan.position.set(0.05, 0.47, 0); tasinan.rotation.set(0, 0, 0);
          masa.kok.add(tasinan); m.tabak = tasinan;
          m.durum = "yiyor"; m.k.oynat("sit");
          m.balon.set("😋");
          setTimeout(() => ode(m), YEME_SN * 1000);
        }
        g.k.git([[serit, masa.z + 0.85], [serit, -2.4], g.ev], () => { g.mesgul = false; g.k.bak(0, 6); });
      });
    });
  }

  function ode(m: Musteri) {
    if (m.durum !== "yiyor") return;
    const y = yemekler()[m.yemek];
    const tavan = 0.3 + 0.02 * gv("dekor");
    const bahsis = Math.max(0, Math.min(tavan, tavan * (m.sabir / SABIR) * 1.3));
    const tutar = y.fiyat * carpan(m.yemek) * (1 + bahsis);
    kazanc += tutar; bahsisTop += bahsis; servisSay++;
    yollanacak.push({ yemek: m.yemek, bahsis: Math.round(bahsis * 100) / 100 });
    s.ucanYazi(m.k.obj.position.clone().setY(1.3), `+${tl(tutar)}${bahsis > 0.05 ? " 💛" : ""}`);
    if (m.tabak) masalar[m.masa].kok.remove(m.tabak);
    git(m, bahsis > tavan * 0.6 ? "😍" : "🙂");
  }

  function git(m: Musteri, yuz: string) {
    m.durum = "gidiyor";
    m.balon.set(yuz);
    const masa = masalar[m.masa];
    const serit = masa.x - 1.4;
    m.k.oynat("idle");
    m.k.obj.position.y = 0;
    setTimeout(() => {
      masa.dolu = null;
      s.balonSil(m.balon);
      m.k.git([[serit, masa.z], [serit, KORIDOR], [KAPI[0], KORIDOR], KAPI, [KAPI[0], 14]], () => { s.scene.remove(m.k.obj); m.k.sil(); m.kaldir?.(); });
    }, 900);
  }

  let sonrakiMusteri = 1.5;
  async function musteriGelsin() {
    const acik = masalar.filter((m, n) => n < 3 + gv("masa") && !m.dolu);
    if (!acik.length || kalanBugun() <= 0) return;
    const secenek = menu().filter((y) => yemekler()[y] && yapilabilir(y));
    if (!secenek.length) return;
    const masa = rastgele(acik);
    const n = masalar.indexOf(masa);
    const yemek = rastgele(secenek);
    const k = await Karakter.yap(s, rastgele(V.kisi), 1);
    k.obj.position.set(KAPI[0], 0, 14);
    k.hiz = 2.4;
    const m: Musteri = { k, masa: n, yemek, durum: "geliyor", sabir: SABIR, balon: s.balon(k.obj, "🚶", 1.2, "s3-balon", () => siparisAl(m)) };
    masa.dolu = m;
    const serit = masa.x - 1.4;
    k.git([KAPI, [KAPI[0], KORIDOR], [serit, KORIDOR], [serit, masa.z], [masa.x - 0.78, masa.z]], () => {
      k.bak(masa.x, masa.z);
      k.oynat("sit");
      m.durum = "siparis";
    });
    m.kaldir = s.tikla(k.obj, () => siparisAl(m));
  }

  // ---------- Her kare
  let hudYazi = "";
  const sil = s.her((dt) => {
    sonrakiMusteri -= dt;
    if (sonrakiMusteri <= 0) {
      const masaSay = 3 + gv("masa");
      sonrakiMusteri = Math.max(2.2, 7.5 - masaSay * 0.35) * (0.7 + Math.random() * 0.6);
      musteriGelsin();
    }
    // müşteriler
    for (const masa of masalar) {
      const m = masa.dolu;
      if (!m) continue;
      if (m.durum === "siparis" || m.durum === "bekliyor") {
        m.sabir -= dt;
        const oran = Math.max(0, m.sabir / SABIR);
        const renk = oran > 0.5 ? "#3aa655" : oran > 0.25 ? "#e0a030" : "#d9534f";
        const bar = `<i class="s3-bar"><i style="width:${Math.round(oran * 100)}%;background:${renk}"></i></i>`;
        m.balon.set(m.durum === "siparis" ? `<span class="s3-not">📝</span>${YEMEK_EMOJI[m.yemek]}${bar}` : `${YEMEK_EMOJI[m.yemek]}${bar}`);
        m.balon.el.classList.toggle("hazir", m.durum === "siparis");
        if (m.sabir <= 0) {
          kizgin++;
          const ist = istasyonlar.find((x) => x.yemek === m.yemek)!;
          ist.siparisler = ist.siparisler.filter((x) => x !== m);
          // pişmiş/pişen tabağı başka bekleyen müşteriye aktar
          const bekleyen = ist.siparisler[0];
          if (ist.pisen?.m === m) { if (bekleyen) { ist.pisen.m = bekleyen; ist.siparisler.shift(); } else ist.pisen.m = { ...m, durum: "gidiyor" } as Musteri; }
          const hi = ist.hazir.indexOf(m);
          if (hi >= 0) { if (bekleyen) { ist.hazir[hi] = bekleyen; ist.siparisler.shift(); } else { ist.hazir.splice(hi, 1); const tb = ist.tabaklar.shift(); if (tb) ist.kok.remove(tb); yanikSay++; gonderici.ekle({ yanik: [m.yemek] }); } }
          m.k.oynat("emote-no", false);
          git(m, "😠");
        }
      } else if (m.durum === "geliyor") m.balon.set("🚶");
    }
    // otomatik garson: sipariş alır
    const bosGarson = garsonlar.filter((g) => !g.oyuncu && !g.mesgul);
    if (bosGarson.length) {
      const bekleyen = masalar.find((x) => x.dolu?.durum === "siparis" && x.dolu.sabir < SABIR - 1.5);
      if (bekleyen?.dolu) siparisAl(bekleyen.dolu);
    }
    // istasyonlar
    for (const ist of istasyonlar) {
      const y = yemekler()[ist.yemek];
      const kilitli = isl().seviye < y.sv, menude = menu().includes(ist.yemek);
      if (!ist.pisen && ist.siparisler.length && ascilar.length) pisirBasla(ist);
      if (ist.pisen) {
        ist.pisen.kalan -= dt;
        if (ist.pisen.kalan <= 0) {
          const m = ist.pisen.m; ist.pisen = null;
          const [yol, h, w] = YEMEK_MODEL[ist.yemek];
          const tabak = new THREE.Group();
          model(V.r("plate")).then((p) => { p.scale.setScalar(0.42); tabak.add(p); });
          model(yol, h, w).then((f) => { f.position.y = 0.04; tabak.add(f); });
          tabak.position.set(-0.25 + ist.tabaklar.length * 0.2, ist.yemek === "ayran" || ist.yemek === "pide" ? 0.9 : 0.47, 0.25);
          ist.kok.add(tabak); ist.tabaklar.push(tabak);
          if (m.durum === "gidiyor") { const bekleyen = ist.siparisler.shift(); if (bekleyen) ist.hazir.push(bekleyen); else { ist.kok.remove(tabak); ist.tabaklar.pop(); yanikSay++; gonderici.ekle({ yanik: [ist.yemek] }); } }
          else ist.hazir.push(m);
        }
      }
      // garsonlar hazır tabakları taşır
      if (ist.hazir.length) { const g = garsonlar.find((x) => !x.oyuncu && !x.mesgul); if (g) tasimayaBasla(g, ist, ist.hazir.shift()!); }
      // balon ve etiket
      let html = "";
      if (ist.hazir.length) { html = `✅${ist.hazir.length > 1 ? ist.hazir.length : ""}`; }
      else if (ist.pisen) { const o = 1 - ist.pisen.kalan / ist.pisen.toplam; html = `🔥<i class="s3-bar"><i style="width:${Math.round(o * 100)}%;background:#f08c2e"></i></i>`; }
      else if (ist.siparisler.length) html = ascilar.length ? `⏳${ist.siparisler.length}` : `👆🔥${ist.siparisler.length}`;
      ist.balon.set(html);
      ist.balon.el.style.visibility = html ? "" : "hidden";
      ist.balon.el.classList.toggle("hazir", !!ist.hazir.length || (!ist.pisen && !!ist.siparisler.length && !ascilar.length));
      const b = gelisimBilgi(c, "restoran", "ist_" + ist.yemek);
      const etk = kilitli ? `${YEMEK_EMOJI[ist.yemek]}<br>🔒Sv${y.sv}` : !menude ? `${YEMEK_EMOJI[ist.yemek]}<br>➕menü` : `${YEMEK_EMOJI[ist.yemek]} ${b?.n ?? 0}<br>${b && !b.dolu ? `⬆${Math.round(b.maliyet)}₺` : "tam"}`;
      ist.etiket.set(etk);
      ist.etiket.el.classList.toggle("yetmez", !!b && !b.yeter && menude && !kilitli);
      ist.kok.children.forEach((ch) => (ch.visible = !kilitli || ch === ist.kok.children[0]));
    }
    // aşçılar ilgili istasyona gider
    ascilar.forEach((a, n) => {
      const aktif = istasyonlar.filter((x) => x.pisen);
      const hedef = aktif[n % Math.max(1, aktif.length)];
      if (hedef && !a.yuruyor && Math.abs(a.obj.position.x - hedef.x) > 0.1) a.git([[hedef.x, -3.75]], () => { a.bak(hedef.x, -6); a.oynat("interact-right"); });
      if (!aktif.length && !a.yuruyor) a.oynat("idle");
    });
    const kalan = kalanBugun();
    hudYazi = !menu().length ? "Menün boş: bir istasyonun etiketine dokunup menüye ekle." :
      kalan <= 0 ? "Bugünkü masa kapasiten doldu. Masa ekle ya da yarın gel." :
      !menu().some((y) => yapilabilir(y)) && !masalar.some((m) => m.dolu) ? "Malzeme bitti! Depo ya da Çiftlik'ten malzeme iste." : "";
  });

  function sahneyiGuncelle() {
    const masaSay = 3 + gv("masa");
    masalar.forEach((m, n) => (m.kok.visible = n < masaSay));
    const sonraki = MASA_YER[masaSay];
    const b = gelisimBilgi(c, "restoran", "masa");
    hayalet.visible = !!sonraki && !!b && !b.dolu;
    if (sonraki) hayalet.position.set(sonraki[0], 0, sonraki[1]);
    masaBalon.set(b && !b.dolu ? `🪑 +1 masa ${tl(b.maliyet)}` : "");
    masaBalon.el.classList.toggle("yetmez", !!b && !b.yeter);
    const dk = gv("dekor");
    dekorlar.forEach((d, n) => (d.visible = n < dk + 2));
    kadroKur();
  }
  sahneyiGuncelle();

  return {
    guncelle(yeni) { c = yeni; sahneyiGuncelle(); },
    dur() {
      clearInterval(gonderZaman); sil();
      if (yollanacak.length) c.sessiz("servis", { tabaklar: yollanacak.splice(0, 10) }).catch(() => {});
    },
    hud() {
      const ort = servisSay ? Math.round((bahsisTop / servisSay) * 100) : 0;
      return {
        rozetler: [`💰 ${tl(isl().para)}`, `👥 Bugün ${kalanBugun()} müşteri daha`, `🍽️ ${servisSay} servis · ${tl(kazanc)}`, ...(ort ? [`💛 bahşiş %${ort}`] : []),
          ...(kizgin ? [`😠 ${kizgin}`] : []), ...(yanikSay ? [`🗑️ ${yanikSay}`] : [])],
        mesaj: hudYazi,
      };
    },
  };
}
