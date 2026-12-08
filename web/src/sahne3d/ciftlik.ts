// Çiftlik 3D oyunu: tarlaları ek, sula, hasat et; ahırda inek, kümeste tavuk, kovanda arı;
// mandırada peynir/yoğurt/tereyağı, değirmende un. Çiftçin dokunduğun yere yürüyüp işi yapar.
import * as THREE from "three";
import type { Ctx } from "../app";
import type { Is, Mal } from "../api";
import { MAL_AD, MAL_EMOJI, hazirMi, kalanYazi, simdi, tl } from "../ui";
import { gelisimSeviye } from "../ekranlar/gelisim";
import { Balon, Karakter, Sahne3D, V, model, onyukle, rastgele, miktarSor } from "./motor";
import type { RolOyunu } from "./OyunEkrani";
import { kademeEtiketi, kademeGoz } from "../ekranlar/kademe";

const TARLA_YER: [number, number][] = [];
for (const z of [-5.4, -3.2, -1.0, 1.2, 3.4, 5.6]) for (const x of [-3.7, -1.5, 0.7]) TARLA_YER.push([x, z]);
const AGIL: [number, number, number, number] = [2.4, -3.6, 5.0, -0.2]; // x1 z1 x2 z2
const KOVAN: [number, number] = [4.3, 1.4];
const MANDIRA: [number, number] = [3.4, 3.7];
const DEGIRMEN: [number, number] = [3.6, 6.3];
const AHIR: [number, number] = [3.7, -5.4];
const BITKI: Record<string, [string, string, number]> = { // genç, olgun, boy
  bugday: [V.doga("crops_wheatStageA"), V.doga("crops_wheatStageB"), 0.62],
  misir: [V.doga("crops_cornStageB"), V.doga("crops_cornStageD"), 1.0],
  domates: [V.doga("crops_leafsStageA"), V.ciftlik("tomato"), 0.45],
  patates: [V.doga("crops_leafsStageA"), V.doga("crops_leafsStageB"), 0.55],
};
const HAYVAN_EMOJI: Record<string, string> = { tavuk: "🐔", inek: "🐄", ari: "🐝" };

interface Tarla { n: number; kok: THREE.Group; bitkiler: THREE.Group; balon: Balon; anahtar: string; kilit: THREE.Object3D }
interface Hayvan { tur: string; obj: THREE.Object3D; mixer: THREE.AnimationMixer; hedef: THREE.Vector3; bekle: number }

export async function ciftlikKur(s: Sahne3D, c0: Ctx, uyar: (m: string) => void): Promise<RolOyunu> {
  let c = c0;
  const isl = () => c.d.isletmeler.ciftlik;
  const gv = (a: string) => gelisimSeviye(c, "ciftlik", a);
  const kd = (a: string) => (c.d.isletmeler.ciftlik.veri.kademe?.[a] as number) ?? 1;
  const tarlaCfg = () => c.d.ayar.tarla as Record<string, { ad: string; dk: number; verim: number; tohum: number; sv: number }>;
  await onyukle([...Object.values(BITKI).flatMap((b) => [b[0], b[1]]), V.doga("crops_dirtDoubleRow"), V.hayvan("cow"), V.hayvan("chick"), V.kisi[5]]);

  // ---------- Zemin
  const cim = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x86c060 }));
  cim.rotation.x = -Math.PI / 2; cim.receiveShadow = true; s.scene.add(cim);
  const yolMat = new THREE.MeshStandardMaterial({ color: 0xc9b48a });
  const yol1 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.02, 16), yolMat); yol1.position.set(1.95, 0.01, 0.2); yol1.receiveShadow = true; s.scene.add(yol1);
  const yol2 = new THREE.Mesh(new THREE.BoxGeometry(8, 0.02, 0.9), yolMat); yol2.position.set(-1.4, 0.01, 7.2); s.scene.add(yol2);
  // çit çevresi
  for (let z = -6.6; z <= 7.0; z += 1) { const f = await model(V.doga("fence_simple"), 0.42); f.rotation.y = Math.PI / 2; f.position.set(-5.0, 0, z); s.scene.add(f); }
  // ağaçlar
  for (const [x, z, t] of [[-5.8, -4, "tree_oak"], [-6, 1, "tree_default"], [-5.7, 5.5, "tree_fat"], [5.6, -2, "tree_oak"], [5.8, 5.2, "tree_default"]] as [number, number, string][]) {
    const a = await model(V.doga(t), 2.2); a.position.set(x, 0, z); s.scene.add(a);
  }

  // ---------- Tarlalar
  const tarlalar: Tarla[] = [];
  for (let n = 0; n < TARLA_YER.length; n++) {
    const [x, z] = TARLA_YER[n];
    const kok = new THREE.Group(); kok.position.set(x, 0, z); s.scene.add(kok);
    const toprak = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 1.9), new THREE.MeshStandardMaterial({ color: 0x7a5636, roughness: 1 }));
    toprak.position.y = 0.04; toprak.receiveShadow = true; kok.add(toprak);
    for (let r = 0; r < 3; r++) {
      const sira = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.32), new THREE.MeshStandardMaterial({ color: 0x5e3f24, roughness: 1 }));
      sira.position.set(0, 0.1, -0.6 + r * 0.6); sira.receiveShadow = true; kok.add(sira);
    }
    const bitkiler = new THREE.Group(); kok.add(bitkiler);
    const kilit = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.09, 1.9), new THREE.MeshStandardMaterial({ color: 0x9cc77a, transparent: true, opacity: 0.85 }));
    kilit.position.y = 0.05; kok.add(kilit);
    const t: Tarla = { n, kok, bitkiler, balon: s.balon(kok, "", 0.9, "s3-balon s3-kucuk", () => tarlaTik(t)), anahtar: "", kilit };
    s.tikla(kok, () => tarlaTik(t));
    tarlalar.push(t);
  }
  const tarlaIs = (n: number) => c.d.isler.find((x) => x.rol === "ciftlik" && x.tur === "tarla" && x.yuva === n);
  const ilerleme = (j: Is) => {
    const toplam = (tarlaCfg()[j.mal]?.dk ?? 120) * 60000 / c.d.kasaba.hiz / (1 + 0.01 * (kd("tarla") - 1));
    return Math.max(0, Math.min(1, 1 - (new Date(j.bitis).getTime() - simdi()) / toplam));
  };
  // yabani ot: ekimin üçte biri geçince görünür, dokunup temizle (temizlenmezse hasat -%25)
  const otVar = (j: Is) => j.ot === 1 && ilerleme(j) >= 0.3;
  const kaliteli = (j: Is) => (j.sulama ?? 0) >= 2 && j.ot !== 1;
  const susadi = (j: Is) => !hazirMi(j.bitis) && (j.sulama ?? 0) < 2 && ilerleme(j) >= 0.25 + (j.sulama ?? 0) * 0.5;

  async function bitkiKur(t: Tarla, j: Is | undefined) {
    const evre = !j ? "bos" : hazirMi(j.bitis) ? "olgun" : ilerleme(j) < 0.35 ? "filiz" : "genc";
    const anahtar = `${j?.mal}-${evre}-${j && otVar(j) ? "ot" : ""}`;
    if (anahtar === t.anahtar) return;
    t.anahtar = anahtar;
    t.bitkiler.clear();
    if (!j) return;
    const [genc, olgun, boy] = BITKI[j.mal] ?? BITKI.bugday;
    const yol = evre === "olgun" ? olgun : genc;
    const h = evre === "filiz" ? boy * 0.35 : evre === "genc" ? boy * 0.7 : boy;
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) {
      const b = await model(yol, j.mal === "domates" && evre === "olgun" ? 0.3 : h);
      b.position.set(-0.6 + k * 0.6, 0.1, -0.6 + r * 0.6); b.rotation.y = (r * 3 + k) * 1.3;
      t.bitkiler.add(b);
    }
    if (otVar(j)) for (const [ox, oz] of [[-0.75, 0.3], [0.45, -0.75], [0.7, 0.7]]) {
      const o = await model(V.doga("plant_bush"), 0.28); o.position.set(ox, 0.08, oz);
      o.traverse((x) => { const me = x as THREE.Mesh; if (me.isMesh) { const m = (me.material as THREE.MeshStandardMaterial).clone(); m.color.setHex(0x6b7d2a); me.material = m; } });
      t.bitkiler.add(o);
    }
    if (j.mal === "domates" && evre === "olgun") for (const ch of [...t.bitkiler.children]) { const yap = await model(genc, 0.5); yap.position.copy(ch.position); t.bitkiler.add(yap); }
  }

  // ---------- Çiftçi
  const ciftci = await Karakter.yap(s, V.kisi[5], 1);
  ciftci.obj.position.set(1.95, 0, 0); ciftci.hiz = 3.6;
  s.balon(ciftci.obj, "Sen", 1.15, "s3-etiket");
  const isKuyrugu: { x: number; z: number; fn: () => void }[] = [];
  // Yürüme rotası: tarlaların arasındaki ince yollardan en kısa yoldan gider; sağdaki ahır/atölyelere ana yoldan geçer
  const ARA_Z = [-6.5, -4.3, -2.1, 0.1, 2.3, 4.5, 6.7];
  const YOL_X = 1.95;
  function rota(p: { x: number; z: number }, t: { x: number; z: number }): [number, number][] {
    const sagP = p.x > 1.5, sagT = t.x > 1.5;
    const ara = (x1: number, z1: number, x2: number, z2: number) =>
      ARA_Z.reduce((en, z) => Math.abs(z1 - z) + Math.abs(z - z2) < Math.abs(z1 - en) + Math.abs(en - z2) ? z : en, ARA_Z[0]);
    if (sagP && sagT) return [[YOL_X, p.z], [YOL_X, t.z], [t.x, t.z]];
    if (!sagP && !sagT) {
      if (Math.abs(p.x - t.x) < 0.05) return [[t.x, t.z]];
      const zh = ara(p.x, p.z, t.x, t.z);
      return [[p.x, zh], [t.x, zh], [t.x, t.z]];
    }
    if (sagP) { const zh = ara(YOL_X, p.z, t.x, t.z); return [[YOL_X, p.z], [YOL_X, zh], [t.x, zh], [t.x, t.z]]; }
    const zh = ara(p.x, p.z, YOL_X, t.z);
    return [[p.x, zh], [YOL_X, zh], [YOL_X, t.z], [t.x, t.z]];
  }
  const isYap = (x: number, z: number, fn: () => void) => { isKuyrugu.push({ x, z, fn }); if (isKuyrugu.length === 1) siradaki(); };
  function siradaki() {
    const i = isKuyrugu[0];
    if (!i) return;
    ciftci.git(rota(ciftci.obj.position, i), () => {
      ciftci.oynat("interact-right", false);
      i.fn();
      setTimeout(() => { isKuyrugu.shift(); ciftci.oynat("idle"); siradaki(); }, 500);
    });
  }

  // ---------- Tohum seçimi
  let secim: HTMLDivElement | null = null;
  const secimKapat = () => { secim?.remove(); secim = null; };
  function tarlaTik(t: Tarla) {
    secimKapat();
    if (t.n >= c.d.ayar.tarla_sayi) return uyar("Bu arazi henüz senin değil. Yeni tarla geliştirmesi ya da çiftlik seviyesi aç.");
    const j = tarlaIs(t.n);
    const [x, z] = TARLA_YER[t.n];
    if (j && hazirMi(j.bitis)) {
      const n = Math.floor(j.miktar * (j.ot === 1 ? 0.75 : kaliteli(j) ? 1.15 : 1));
      isYap(x + 1.1, z, () => c.e("hasat", { id: j.id }).then((ok) => {
        if (!ok) return;
        s.ucanYazi(t.kok.position.clone().setY(1), `+${n} ${MAL_EMOJI[j.mal as Mal]}${kaliteli(j) ? " ⭐ Kaliteli hasat!" : j.ot === 1 ? " (ot verimi düşürdü)" : ""}`, kaliteli(j) ? "s3-ucan altin" : "s3-ucan");
      }));
      return;
    }
    if (j && otVar(j)) { isYap(x + 1.1, z, () => c.e("ot_temizle", { id: j.id }).then((ok) => ok && s.ucanYazi(t.kok.position.clone().setY(1), "🌿 Ot temizlendi"))); return; }
    if (j && susadi(j)) { isYap(x + 1.1, z, () => c.e("sula", { id: j.id }).then((ok) => ok && s.ucanYazi(t.kok.position.clone().setY(1), "💧 Hızlandı"))); return; }
    if (j) return uyar(`${MAL_AD[j.mal as Mal]} büyüyor: ${kalanYazi(j.bitis)}`);
    secim = document.createElement("div");
    secim.className = "s3-secim";
    secim.innerHTML = `<b>Ne ekelim?</b>` + Object.entries(tarlaCfg()).map(([u, cf]) => {
      const kilit = isl().seviye < (cf.sv ?? 1);
      return `<button data-u="${u}" ${kilit || isl().para < cf.tohum ? "disabled" : ""}>${MAL_EMOJI[u as Mal]} ${cf.ad}<small>${kilit ? `${cf.sv}. seviye` : `${tl(cf.tohum)} · ${cf.dk / 60} sa · ${Math.round(cf.verim * (1 + 0.1 * gv("traktor")))} adet`}</small></button>`;
    }).join("") + `<button data-u="" class="iptal">Vazgeç</button>`;
    secim.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
      if (!b) return;
      const u = b.dataset.u;
      secimKapat();
      if (u) isYap(x + 1.1, z, () => c.e("ek", { yuva: t.n, urun: u }).then((ok) => ok && s.ucanYazi(t.kok.position.clone().setY(1), "🌱")));
    });
    s.katman.appendChild(secim);
  }

  // ---------- Ahır, ağıl, hayvanlar
  const ahirKok = new THREE.Group(); ahirKok.position.set(AHIR[0], 0, AHIR[1]); s.scene.add(ahirKok);
  let ahirSv = 0;
  const ahirKur = async () => {
    const sv = Math.min(3, Math.max(1, Math.ceil(isl().seviye / 2)));
    if (sv === ahirSv) return; ahirSv = sv;
    ahirKok.clear();
    const a = await model(V.ciftlik(`barnlvl${sv}`), 2.3, 2.8); a.rotation.y = Math.PI; ahirKok.add(a);
  };
  await ahirKur();
  for (let x = AGIL[0]; x <= AGIL[2]; x += 0.85) for (const z of [AGIL[1], AGIL[3]]) { const f = await model(V.doga("fence_simple"), 0.42, 0.85); f.position.set(x + 0.42, 0, z); s.scene.add(f); }
  for (let z = AGIL[1]; z < AGIL[3]; z += 0.85) { const f = await model(V.doga("fence_simple"), 0.42, 0.85); f.rotation.y = Math.PI / 2; f.position.set(AGIL[2] + 0.42, 0, z + 0.42); s.scene.add(f); }
  const saman = await model(V.ciftlik("haystackround"), 0.6); saman.position.set(4.6, 0, -3.1); s.scene.add(saman);
  const kova = await model(V.ciftlik("bucketwooden"), 0.25); kova.position.set(2.8, 0, -0.6); s.scene.add(kova);
  const agilMerkez = new THREE.Object3D(); agilMerkez.position.set((AGIL[0] + AGIL[2]) / 2, 0, (AGIL[1] + AGIL[3]) / 2); s.scene.add(agilMerkez);
  const agilTik = new THREE.Mesh(new THREE.BoxGeometry(AGIL[2] - AGIL[0], 0.05, AGIL[3] - AGIL[1]), new THREE.MeshStandardMaterial({ color: 0xa8c46a }));
  agilTik.position.set(agilMerkez.position.x + 0.4, 0.02, agilMerkez.position.z); agilTik.receiveShadow = true; s.scene.add(agilTik);
  const agilBalon = s.balon(agilMerkez, "", 1.4, "s3-balon s3-kucuk", () => toplaTik());
  s.tikla(agilTik, () => toplaTik());
  const kovanKok = new THREE.Group(); kovanKok.position.set(KOVAN[0], 0, KOVAN[1]); s.scene.add(kovanKok);
  s.tikla(kovanKok, () => toplaTik());
  const satinYer = new THREE.Object3D(); satinYer.position.set(2.2, 0, AGIL[3] + 0.3); s.scene.add(satinYer);
  const satinBalon = s.balon(satinYer, "", 0, "s3-satin s3-alta s3-hayvan-al");
  satinBalon.el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
    if (b?.dataset.t) c.e("hayvan_al", { tur: b.dataset.t }, `Yeni ${c.d.ayar.hayvan[b.dataset.t].ad}!`);
  });
  satinBalon.el.style.pointerEvents = "auto";

  const hayvanlar: Hayvan[] = [];
  const hayvanSayi = () => (isl().veri.hayvan ?? {}) as Record<string, number>;
  const rastNokta = (tur: string) => tur === "ari"
    ? new THREE.Vector3(KOVAN[0] + (Math.random() - 0.5) * 1.6, 0.6 + Math.random() * 0.5, KOVAN[1] + (Math.random() - 0.5) * 1.6)
    : new THREE.Vector3(AGIL[0] + 0.4 + Math.random() * (AGIL[2] - AGIL[0] - 0.4) + (tur === "tavuk" ? 0 : 0), 0, AGIL[1] + 0.4 + Math.random() * (AGIL[3] - AGIL[1] - 0.8));
  const hayvanKur = async () => {
    for (const tur of ["inek", "tavuk", "ari"]) {
      const ist = Math.min(tur === "tavuk" ? 12 : 8, hayvanSayi()[tur] ?? 0);
      const var_ = hayvanlar.filter((h) => h.tur === tur);
      for (let n = var_.length; n < ist; n++) {
        const o = await model(V.hayvan(tur === "inek" ? "cow" : tur === "tavuk" ? "chick" : "bee"), tur === "inek" ? 0.75 : tur === "tavuk" ? 0.32 : 0.22);
        const mixer = new THREE.AnimationMixer(o.children[0]);
        const klip = (o.userData.animasyonlar as THREE.AnimationClip[]).find((a) => a.name === "walk");
        if (klip) mixer.clipAction(klip).play();
        const p = rastNokta(tur); o.position.copy(p);
        s.scene.add(o);
        hayvanlar.push({ tur, obj: o, mixer, hedef: rastNokta(tur), bekle: Math.random() * 3 });
      }
    }
    // kovanlar
    const ari = hayvanSayi().ari ?? 0;
    while (kovanKok.children.length < ari) { const k = await model(V.ciftlik("woodenbox"), 0.4); k.position.set((kovanKok.children.length % 2) * 0.6 - 0.3, 0, Math.floor(kovanKok.children.length / 2) * 0.6 - 0.3); kovanKok.add(k); }
  };
  await hayvanKur();
  const birikmis = (tur: string) => {
    const saat = Math.min(c.d.ayar.birikim_saat + 2 * gv("coban"), ((simdi() - new Date(isl().veri.hayvan_son).getTime()) / 3600000) * c.d.kasaba.hiz);
    const bonus = 1 + 0.15 * (tur === "inek" ? gv("sagim") : tur === "tavuk" ? gv("kumes") : 0);
    return Math.floor(saat * (hayvanSayi()[tur] ?? 0) * c.d.ayar.hayvan[tur].saatlik * bonus);
  };
  const sevilebilir = () => Object.keys(c.d.ayar.hayvan).filter((tur) => (hayvanSayi()[tur] ?? 0) > 0
    && !(isl().veri.sevgi?.[tur] && simdi() - new Date(isl().veri.sevgi[tur]).getTime() < 2 * 3600000));
  const sevYer = new THREE.Object3D(); sevYer.position.set(agilMerkez.position.x + 1.2, 0, agilMerkez.position.z - 0.8); s.scene.add(sevYer);
  const sevBalon = s.balon(sevYer, "", 1.0, "s3-balon s3-kucuk", () => sevTik());
  function sevTik() {
    const liste = sevilebilir();
    if (!liste.length) return uyar("Hayvanlar zaten keyifli 💕");
    isYap(AGIL[0] - 0.4, (AGIL[1] + AGIL[3]) / 2, async () => {
      for (const tur of liste) await c.sessiz("sev", { tur }).catch(() => {});
      for (const h of hayvanlar) if (liste.includes(h.tur)) s.ucanYazi(h.obj.position.clone().setY(0.9), "💕");
      s.ucanYazi(agilMerkez.position.clone().setY(1.6), "Hayvanlar mutlu! Sonraki toplamada +%15", "s3-ucan altin");
    });
  }
  function toplaTik() {
    const yazi = Object.keys(c.d.ayar.hayvan).filter((t) => birikmis(t) > 0).map((t) => `+${birikmis(t)} ${MAL_EMOJI[c.d.ayar.hayvan[t].urun as Mal]}`).join(" ");
    if (!yazi) return uyar("Hayvanlar ürün veriyor, biraz sonra topla.");
    isYap(AGIL[0] - 0.4, (AGIL[1] + AGIL[3]) / 2, () => c.e("hayvan_topla", {}).then((ok) => ok && s.ucanYazi(agilMerkez.position.clone().setY(1.2), yazi)));
  }

  // ---------- Mandıra ve değirmen
  const atolyeBina = async (yer: string, [x, z]: [number, number], yol: string, h: number) => {
    const kok = new THREE.Group(); kok.position.set(x, 0, z); s.scene.add(kok);
    const m = await model(yol, h, 2.2); m.rotation.y = -Math.PI / 2; kok.add(m);
    const b = s.balon(kok, "", h + 0.2, "s3-balon s3-kucuk", () => atolyeTik(yer, kok));
    s.tikla(kok, () => atolyeTik(yer, kok));
    return { yer, kok, b };
  };
  const binalar = [await atolyeBina("Mandıra", MANDIRA, V.sehir("building_B"), 1.5), await atolyeBina("Değirmen", DEGIRMEN, V.ciftlik("towerlvl1"), 2.2)];
  const yayik = await model(V.ciftlik("woodenmixer"), 0.6); yayik.position.set(MANDIRA[0] - 1.3, 0, MANDIRA[1] + 0.6); s.scene.add(yayik);
  const cuval = await model(V.ciftlik("woodenbox"), 0.35); cuval.position.set(DEGIRMEN[0] - 1.3, 0, DEGIRMEN[1] + 0.5); s.scene.add(cuval);
  const tarifler = (yer: string) => Object.entries(c.d.ayar.atolye as Record<string, any>).filter(([, cf]) => cf.rol === "ciftlik" && cf.yer === yer);
  const isleri = (yer: string) => c.d.isler.filter((j) => j.rol === "ciftlik" && j.tur === "atolye" && tarifler(yer).some(([u]) => u === j.mal));
  function atolyeTik(yer: string, kok: THREE.Group) {
    secimKapat();
    const hazir = isleri(yer).find((j) => hazirMi(j.bitis));
    const [x, z] = [kok.position.x - 1.3, kok.position.z];
    if (hazir) { isYap(x, z, () => c.e("atolye_topla", { id: hazir.id }).then((ok) => ok && s.ucanYazi(kok.position.clone().setY(1.8), `+${hazir.miktar} ${MAL_EMOJI[hazir.mal as Mal]}`))); return; }
    const tumIs = c.d.isler.filter((j) => j.rol === "ciftlik" && j.tur === "atolye").length;
    if (tumIs >= 1 + isl().seviye) return uyar(`Tüm tezgahlar dolu (${1 + isl().seviye}).`);
    const stok = (m: string) => (isl().stok as Record<string, number>)[m] ?? 0;
    secim = document.createElement("div");
    secim.className = "s3-secim";
    secim.innerHTML = `<b>${yer}: ne yapalım?</b>` + tarifler(yer).map(([u, cf]) => {
      const max = Math.floor(Math.min(cf.parti * isl().seviye, ...Object.entries(cf.girdi as Record<string, number>).map(([m, n]) => stok(m) / n)));
      const kilit = isl().seviye < (cf.sv ?? 1);
      const girdi = Object.entries(cf.girdi as Record<string, number>).map(([m, n]) => `${n}${MAL_EMOJI[m as Mal]}`).join("+");
      return `<button data-u="${u}" data-n="${max}" ${kilit || max < 1 ? "disabled" : ""}>${MAL_EMOJI[u as Mal]} ${max > 0 ? max + " " : ""}${MAL_AD[u as Mal]}<small>${kilit ? `${cf.sv}. seviye` : `${girdi} → 1 · ${Math.round(cf.dk * (1 - 0.08 * gv("mandira")))} dk`}</small></button>`;
    }).join("") + `<button data-u="" class="iptal">Vazgeç</button>`;
    secim.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
      if (!b) return;
      secimKapat();
      const u = b.dataset.u;
      if (!u) return;
      const cf = (c.d.ayar.atolye as Record<string, any>)[u];
      const dk = Math.round(cf.dk * (1 - 0.08 * gv("mandira")));
      miktarSor(s.katman, `${yer}: kaç ${MAL_AD[u as Mal]}?`, Number(b.dataset.n),
        (n) => `Harcanacak: ${Object.entries(cf.girdi as Record<string, number>).map(([m, k]) => `${Math.round(k * n * 10) / 10} ${MAL_EMOJI[m as Mal]}`).join(" + ")} · ${dk} dk`,
        (n) => isYap(x, z, () => c.e("atolye", { urun: u, miktar: n }, `${yer} çalışıyor`)));
    });
    s.katman.appendChild(secim);
  }

  // ---------- Geliştirme süsleri: traktör, çoban ve köpeği
  const traktor = await model(V.arac("tractor"), 1.0); traktor.position.set(-1.4, 0, 7.6); traktor.rotation.y = Math.PI / 2; traktor.visible = false; s.scene.add(traktor);
  let coban: Karakter | null = null;

  // ---------- Her kare
  let sayac = 0;
  // ---------- Kademe etiketleri (dokun → +1 seviye)
  const kdEtiket = ([["tarla", -1.5, -6.9], ["ahir", 3.7, -4.1], ["kumes", 2.3, -0.4], ["kovan", 4.3, 2.4], ["mandira", 2.2, 3.7], ["degirmen", 2.3, 6.3]] as [string, number, number][]).map(([a, x, z]) => {
    const yer = new THREE.Object3D(); yer.position.set(x, 0, z); s.scene.add(yer);
    return kademeEtiketi(s, () => c, "ciftlik", a, yer, uyar);
  });
  const sil = s.her((dt) => {
    for (const e of kdEtiket) e.guncelle(c);
    for (const h of hayvanlar) {
      h.mixer.update(dt);
      if (h.bekle > 0) { h.bekle -= dt; continue; }
      const d = h.hedef.clone().sub(h.obj.position); const boy = d.length();
      const hiz = h.tur === "inek" ? 0.35 : h.tur === "tavuk" ? 0.7 : 1.2;
      if (boy < 0.05) { h.hedef = rastNokta(h.tur); h.bekle = h.tur === "ari" ? 0 : 1 + Math.random() * 4; continue; }
      h.obj.position.addScaledVector(d.normalize(), Math.min(boy, hiz * dt));
      h.obj.rotation.y = Math.atan2(d.x, d.z);
    }
    sayac -= dt;
    if (sayac > 0) return;
    sayac = 0.5;
    const acik = c.d.ayar.tarla_sayi as number;
    for (const t of tarlalar) {
      t.kilit.visible = t.n >= acik;
      t.kok.visible = t.n < acik + 1;
      if (t.n >= acik) { t.balon.set(t.n === acik ? "🔒" : ""); t.balon.el.style.visibility = t.n === acik ? "" : "hidden"; continue; }
      const j = tarlaIs(t.n);
      bitkiKur(t, j);
      let html = "", hazir = false;
      if (!j) { html = "🌱 Ek"; hazir = true; }
      else if (hazirMi(j.bitis)) { html = `✋ ${Math.floor(j.miktar * (j.ot === 1 ? 0.75 : kaliteli(j) ? 1.15 : 1))}${MAL_EMOJI[j.mal as Mal]}${kaliteli(j) ? "⭐" : ""}`; hazir = true; }
      else if (otVar(j)) { html = "🌿 Ot! Temizle"; hazir = true; }
      else if (susadi(j)) { html = "💧 Sula"; hazir = true; }
      else html = `${MAL_EMOJI[j.mal as Mal]}<i class="s3-bar"><i style="width:${Math.round(ilerleme(j) * 100)}%;background:#7cb342"></i></i>`;
      t.balon.set(html); t.balon.el.style.visibility = ""; t.balon.el.classList.toggle("hazir", hazir);
    }
    const yazi = Object.keys(c.d.ayar.hayvan).filter((t) => birikmis(t) > 0).map((t) => `${birikmis(t)}${MAL_EMOJI[c.d.ayar.hayvan[t].urun as Mal]}`).join(" ");
    agilBalon.set(yazi ? `✋ ${yazi}` : "🐄 …");
    agilBalon.el.classList.toggle("hazir", !!yazi);
    const sevilecek = sevilebilir();
    sevBalon.set(sevilecek.length ? `💕 Sev ${sevilecek.map((x) => HAYVAN_EMOJI[x]).join("")}` : "");
    sevBalon.el.style.visibility = sevilecek.length ? "" : "hidden";
    // hayvan satın al düğmeleri
    const sv = isl().seviye;
    satinBalon.set(Object.entries(c.d.ayar.hayvan as Record<string, any>).map(([tur, cf]) => {
      const max = cf.max_sv * sv + (gv("ahir") + kademeGoz(kd(tur === "inek" ? "ahir" : tur === "tavuk" ? "kumes" : "kovan")) - 1) * (tur === "tavuk" ? 3 : 1);
      const var_ = hayvanSayi()[tur] ?? 0;
      if (sv < (cf.sv ?? 1)) return `<button disabled>${HAYVAN_EMOJI[tur]} ${cf.sv}.sv</button>`;
      return `<button data-t="${tur}" ${var_ >= max || isl().para < cf.fiyat ? "disabled" : ""}>${HAYVAN_EMOJI[tur]}${var_}/${max} +${Math.round(cf.fiyat)}₺</button>`;
    }).join(""));
    for (const b of binalar) {
      const is = isleri(b.yer);
      const hazir = is.filter((j) => hazirMi(j.bitis));
      b.b.set(hazir.length ? `✅ ${hazir.map((j) => `${j.miktar}${MAL_EMOJI[j.mal as Mal]}`).join(" ")}` : is.length ? `⚙️ ${MAL_EMOJI[is[0].mal as Mal]} ${kalanYazi(is[0].bitis)}` : `➕ ${b.yer}`);
      b.b.el.classList.toggle("hazir", hazir.length > 0);
    }
  });

  async function guncelleSahne() {
    traktor.visible = gv("traktor") > 0;
    await ahirKur();
    await hayvanKur();
    if (gv("coban") > 0 && !coban) {
      coban = await Karakter.yap(s, V.kisi[3], 1);
      coban.obj.position.set(AGIL[0] - 0.3, 0, AGIL[3] + 0.3);
      const dolas = () => { if (!coban) return; coban.git([[AGIL[0] - 0.3, rastgele([AGIL[1] + 0.5, AGIL[3] + 0.3, -1.8])]], () => setTimeout(dolas, 3000)); };
      dolas();
    }
  }
  await guncelleSahne();

  return {
    guncelle(y) { c = y; guncelleSahne(); },
    dur() { sil(); secimKapat(); },
    hud() {
      const st = isl().stok as Record<string, number>;
      const ana = (["sut", "yumurta", "bugday", "domates", "patates", "peynir", "un"] as Mal[]).filter((m) => (st[m] ?? 0) >= 1).slice(0, 4);
      return { rozetler: [`💰 ${tl(isl().para)}`, ...ana.map((m) => `${MAL_EMOJI[m]} ${Math.floor(st[m])}`)] };
    },
  };
}
