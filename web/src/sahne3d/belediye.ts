// Belediye 3D oyunu: kasabanın imar haritası. Boş arsaya dokun → konut ya da hizmet binası kur.
// Vatandaşlar sokakta şikayet balonu çıkarır (çukur, lamba, çöp, su, köpek). Dokun → ekip aracı yola çıkar,
// gidip sorunu çözer, mutluluk artar. Zabıta, temizlik, sağlık, park geliştirmeleri sahnede görünür.
import * as THREE from "three";
import type { Ctx } from "../app";
import { tl } from "../ui";
import { gelisimSeviye } from "../ekranlar/gelisim";
import { Balon, Karakter, Sahne3D, V, model, onyukle, rastgele } from "./motor";
import { Gonderici, type RolOyunu } from "./OyunEkrani";

const EN = 6, BOY = 8, ARA = 2.4;
const px = (i: number) => (i - 2.5) * ARA, pz = (j: number) => (j - 3.5) * ARA;
const GARAJ: [number, number] = [0, 9.9];
const BINA: Record<string, { emoji: string; ad: string; yol: string; h: number }> = {
  konut: { emoji: "🏘️", ad: "Konut bloğu", yol: "", h: 0 },
  okul: { emoji: "🏫", ad: "Okul", yol: V.sehir("building_E"), h: 1.6 },
  saglik: { emoji: "🏥", ad: "Sağlık ocağı", yol: V.sehir("building_F"), h: 1.6 },
  enerji: { emoji: "⚡", ad: "Trafo ve su", yol: V.sehir("watertower"), h: 1.9 },
  park: { emoji: "🌳", ad: "Park", yol: V.sehir("park_base_decorated_trees"), h: 0.9 },
};
const KONUT = ["building_A", "building_B", "building_C", "building_D", "building_G", "building_H"];
const SIKAYET: { emoji: string; yazi: string; arac: string }[] = [
  { emoji: "🕳️", yazi: "Yolda çukur!", arac: "truck-flat" },
  { emoji: "💡", yazi: "Lamba yanmıyor", arac: "van" },
  { emoji: "🗑️", yazi: "Çöp toplanmadı", arac: "garbage-truck" },
  { emoji: "🚰", yazi: "Boru patladı", arac: "van" },
  { emoji: "🐕", yazi: "Sokak köpekleri aç", arac: "police" },
  { emoji: "🔥", yazi: "Çöp konteyneri yanıyor", arac: "firetruck" },
  { emoji: "🤒", yazi: "Yaşlı komşu hasta", arac: "ambulance" },
];
type Hucre = { x: number; y: number; tur: string };
interface Sikayet { i: number; j: number; tur: number; k: Karakter; balon: Balon; sure: number; durum: "bekliyor" | "ekip" | "bitti"; kaldir: () => void }
interface Arac { obj: THREE.Object3D; yol: THREE.Vector3[]; hiz: number; bitti?: () => void }

export async function belediyeKur(s: Sahne3D, c0: Ctx, uyar: (m: string) => void): Promise<RolOyunu> {
  let c = c0;
  const k = () => c.d.kasaba;
  const gv = (a: string) => gelisimSeviye(c, "belediye", a);
  await onyukle([...KONUT.map((x) => V.sehir(x)), ...Object.values(BINA).filter((b) => b.yol).map((b) => b.yol), V.sehir("tree_A"), V.arac("van"), ...V.kisi.slice(0, 4)]);

  // ---------- Zemin: asfalt + arsalar
  const cim = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: 0x86c060 }));
  cim.rotation.x = -Math.PI / 2; cim.position.y = -0.03; cim.receiveShadow = true; s.scene.add(cim);
  const asfalt = new THREE.Mesh(new THREE.BoxGeometry(EN * ARA + 0.9, 0.04, BOY * ARA + 1.6), new THREE.MeshStandardMaterial({ color: 0x5f6368 }));
  asfalt.position.set(0, 0, 0.35); asfalt.receiveShadow = true; s.scene.add(asfalt);
  const serit = new THREE.MeshStandardMaterial({ color: 0xf4efe4 });
  for (let i = 0; i <= EN; i++) for (let j = 0; j < BOY; j++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.01, 0.6), serit); m.position.set(px(i) - ARA / 2, 0.03, pz(j)); s.scene.add(m); }
  const arsalar: THREE.Mesh[][] = [];
  const bosSus = new Map<string, THREE.Object3D>();
  const arsaMat = new THREE.MeshStandardMaterial({ color: 0x9fd07a }), kaldirimMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4 });
  for (let i = 0; i < EN; i++) {
    arsalar.push([]);
    for (let j = 0; j < BOY; j++) {
      const kal = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.1, 1.85), kaldirimMat); kal.position.set(px(i), 0.05, pz(j)); kal.receiveShadow = true; s.scene.add(kal);
      const a = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.12, 1.65), arsaMat); a.position.set(px(i), 0.06, pz(j)); a.receiveShadow = true; s.scene.add(a);
      a.userData = { i, j };
      // boş arsada çalı/ağaç (bina gelince kaybolur)
      const sus = new THREE.Group(); sus.position.copy(a.position); s.scene.add(sus); bosSus.set(`${i},${j}`, sus);
      if ((i * 5 + j * 3) % 3 === 0) model(V.sehir((i + j) % 2 ? "tree_A" : "bush_A"), (i + j) % 2 ? 0.9 : 0.35).then((t) => { t.position.set(((i * 7) % 3 - 1) * 0.4, 0.12, ((j * 5) % 3 - 1) * 0.4); sus.add(t); });
      s.tikla(a, () => arsaTik(i, j));
      arsalar[i].push(a);
    }
  }
  // belediye garajı ve binası
  const garaj = new THREE.Group(); garaj.position.set(GARAJ[0] + 1.6, 0, GARAJ[1] + 0.9); s.scene.add(garaj);
  const bb = await model(V.sehir("building_H"), 2.0); garaj.add(bb);
  s.balon(garaj, "🏛️ Belediye", 2.4, "s3-etiket s3-tabela");
  // çevre ağaçları
  for (let n = 0; n < 16; n++) {
    const t = await model(V.sehir(n % 2 ? "tree_A" : "tree_B"), 1.2 + Math.random() * 0.4);
    const kenar = n % 2 ? 8.4 : -8.4;
    t.position.set(kenar + (Math.random() - 0.5) * 0.6, 0, -9 + n * 1.15); s.scene.add(t);
  }

  // ---------- Binalar (harita)
  const binaObj = new Map<string, THREE.Object3D>();
  const harita = (): Hucre[] => {
    const kayitli: Hucre[] = c.d.isletmeler.belediye.veri.harita ?? [];
    const out = [...kayitli];
    const dolu = (x: number, y: number) => out.some((b) => b.x === x && b.y === y);
    const bos = () => { for (let y = BOY - 1; y >= 0; y--) for (let x = 0; x < EN; x++) if (!dolu(x, y)) return { x, y }; return null; };
    const ekle = (tur: string, n: number) => { for (let q = 0; q < n; q++) { const p = bos(); if (p) out.push({ ...p, tur }); } };
    ekle("konut", Math.max(0, k().konut - kayitli.filter((b) => b.tur === "konut").length));
    ekle("okul", Math.max(0, k().hizmet - kayitli.filter((b) => b.tur !== "konut").length));
    return out;
  };
  async function binalariKur() {
    for (const b of harita()) {
      const ad = `${b.x},${b.y}`;
      if (binaObj.has(ad)) continue;
      binaObj.set(ad, new THREE.Group());
      const bs = bosSus.get(ad); if (bs) bs.visible = false;
      const yol = b.tur === "konut" ? V.sehir(KONUT[(b.x * 7 + b.y * 3) % KONUT.length]) : (BINA[b.tur] ?? BINA.okul).yol;
      const h = b.tur === "konut" ? 1.4 + ((b.x + b.y) % 3) * 0.35 : (BINA[b.tur] ?? BINA.okul).h;
      const m = await model(yol, h, 1.6);
      m.position.set(px(b.x), 0.12, pz(b.y)); m.rotation.y = b.tur === "konut" ? ((b.x + b.y) % 4) * Math.PI / 2 : 0;
      m.scale.multiplyScalar(0.01);
      s.scene.add(m); binaObj.set(ad, m);
      // inşaat animasyonu: büyüyerek çıkar
      const hedef = m.scale.x * 100; let t = 0;
      const sil = s.her((dt) => { t += dt; const o = Math.min(1, t / 0.8); m.scale.setScalar(hedef * (o < 1 ? 1 - Math.pow(1 - o, 3) : 1)); if (o >= 1) sil(); });
      if (b.tur !== "konut") s.balon(m, BINA[b.tur]?.emoji ?? "🏫", h + 0.3, "s3-etiket");
    }
  }
  await binalariKur();

  // ---------- Arsa: inşaat seçimi
  let secim: HTMLDivElement | null = null;
  const secimKapat = () => { secim?.remove(); secim = null; };
  const indirim = () => 1 - 0.04 * gv("imar");
  function arsaTik(i: number, j: number) {
    secimKapat();
    if (harita().some((b) => b.x === i && b.y === j)) return;
    const kasa = k().kasa;
    const konutM = Math.round(k().konut_maliyet), hizM = Math.round(k().hizmet_maliyet);
    secim = document.createElement("div");
    secim.className = "s3-secim";
    secim.innerHTML = `<b>Bu arsaya ne yapalım?</b>` +
      `<button data-t="konut" ${kasa < konutM ? "disabled" : ""}>🏘️ Konut bloğu<small>+70 kişilik yer · ${tl(konutM)}</small></button>` +
      (["okul", "saglik", "enerji", "park"] as const).map((t) => `<button data-t="${t}" ${kasa < hizM ? "disabled" : ""}>${BINA[t].emoji} ${BINA[t].ad}<small>+30 kişiye hizmet · ${tl(hizM)} · günde ${c.d.ayar.hizmet_bakim ?? 6} ₺ bakım</small></button>`).join("") +
      `<button data-t="" class="iptal">Vazgeç</button>`;
    secim.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
      if (!b) return;
      secimKapat();
      const t = b.dataset.t;
      if (!t) return;
      if (t === "konut") c.e("konut", { x: i, y: j }, "Konut yapıldı (+70 kişi)");
      else c.e("hizmet", { x: i, y: j, bina: t }, `${BINA[t].ad} açıldı`);
    });
    s.katman.appendChild(secim);
  }
  void indirim;

  // ---------- Araçlar
  const araclar: Arac[] = [];
  const aracGit = (obj: THREE.Object3D, noktalar: [number, number][], hiz: number, bitti?: () => void) => {
    const a: Arac = { obj, yol: noktalar.map(([x, z]) => new THREE.Vector3(x, 0.04, z)), hiz, bitti };
    araclar.push(a);
  };
  const yolNoktasi = (i: number, j: number): [number, number] => [px(i) + ARA / 2, pz(j)];
  const guzergah = (hedef: [number, number]): [number, number][] => [[GARAJ[0], GARAJ[1]], [hedef[0], GARAJ[1]], hedef];

  // ---------- Şikayetler
  const sikayetler: Sikayet[] = [];
  let ekipte = 0, cozulen = 0, kacan = 0;
  const gonderici = new Gonderici<number>(() => c.sessiz("sikayet", {}), /yolda, biraz bekle/, (m) => uyar(m), 5200);
  const kalanSikayet = () => Math.max(0, (c.d.ayar.sikayet_gunluk ?? 12) + 4 * gv("zabita") - (k().gunluk?.sikayet ?? 0) - gonderici.bekleyen - ekipte);
  const ekipSayi = () => 1 + Math.floor((gv("zabita") + gv("temizlik")) / 2);

  async function sikayetCikar() {
    const binalar = harita();
    if (!binalar.length || sikayetler.length >= 4 || kalanSikayet() - sikayetler.filter((x) => x.durum === "bekliyor").length <= 0) return;
    const b = rastgele(binalar);
    if (sikayetler.some((x) => x.i === b.x && x.j === b.y)) return;
    const tur = Math.floor(Math.random() * SIKAYET.length);
    const kk = await Karakter.yap(s, rastgele(V.kisi), 0.75);
    const [yx, yz] = yolNoktasi(b.x, b.y);
    kk.obj.position.set(yx - 0.45, 0.12, yz + 0.6); kk.bak(yx + 2, yz);
    kk.oynat("emote-no");
    const sk: Sikayet = { i: b.x, j: b.y, tur, k: kk, sure: 30, durum: "bekliyor", kaldir: () => {}, balon: s.balon(kk.obj, "", 0.95, "s3-balon s3-kucuk", () => ekipGonder(sk)) };
    sk.kaldir = s.tikla(kk.obj, () => ekipGonder(sk));
    sikayetler.push(sk);
  }

  async function ekipGonder(sk: Sikayet) {
    if (sk.durum !== "bekliyor") return;
    if (ekipte >= ekipSayi()) return uyar(`Tüm ekipler sahada (${ekipSayi()} ekip). Zabıta ve temizlik geliştirmesi ekip sayısını artırır.`);
    if (k().kasa < (c.d.ayar.sikayet_maliyet ?? 25)) return uyar("Kasada para yok.");
    sk.durum = "ekip"; ekipte++;
    const arac = await model(V.arac(SIKAYET[sk.tur].arac), 0.55);
    arac.position.set(GARAJ[0], 0.04, GARAJ[1]); s.scene.add(arac);
    const hedef = yolNoktasi(sk.i, sk.j);
    aracGit(arac, guzergah(hedef), 5, () => {
      sk.balon.set("🔧");
      setTimeout(() => {
        sk.durum = "bitti"; cozulen++; ekipte--;
        gonderici.ekle(1);
        s.ucanYazi(sk.k.obj.position.clone().setY(1.2), "😊 +mutluluk");
        sk.k.oynat("emote-yes", false);
        setTimeout(() => sikayetKaldir(sk), 1500);
        aracGit(arac, [...guzergah(hedef)].reverse(), 5, () => s.scene.remove(arac));
      }, 1600);
    });
  }
  function sikayetKaldir(sk: Sikayet) {
    const i = sikayetler.indexOf(sk); if (i >= 0) sikayetler.splice(i, 1);
    s.scene.remove(sk.k.obj); sk.k.sil(); s.balonSil(sk.balon); sk.kaldir();
  }

  // ---------- Gelişim araçları: temizlik ve sağlık araçları kasabada tur atar
  const devriye: { obj: THREE.Object3D; tur: string }[] = [];
  async function devriyeKur() {
    for (const [tur, arac] of [["temizlik", "garbage-truck"], ["saglik", "ambulance"], ["zabita", "police"]] as const) {
      if (gv(tur) > 0 && !devriye.some((d) => d.tur === tur)) {
        const o = await model(V.arac(arac), 0.55); s.scene.add(o);
        devriye.push({ obj: o, tur });
        const tur_ = () => {
          const i = Math.floor(Math.random() * (EN + 1)), j = Math.floor(Math.random() * BOY);
          const x = px(i) - ARA / 2; const z = pz(j);
          aracGit(o, [[o.position.x, o.position.z], [x, o.position.z], [x, z]], 2.5, () => setTimeout(tur_, 800));
        };
        o.position.set(GARAJ[0], 0.04, GARAJ[1]);
        tur_();
      }
    }
  }
  await devriyeKur();
  // parklar: park geliştirmesi kenarlara ağaç ve bank koyar
  const parkSus: THREE.Object3D[] = [];
  for (let n = 0; n < 6; n++) {
    const o = await model(V.sehir(n % 2 ? "bench" : "bush_A"), n % 2 ? 0.3 : 0.4); o.position.set(-7.6 + (n % 2) * 0.3, 0, -6 + n * 2.2); o.rotation.y = Math.PI / 2; o.visible = false; s.scene.add(o); parkSus.push(o);
  }

  // ---------- Her kare
  let sonraki = 2;
  let yuruyenler: Karakter[] = [];
  const sil = s.her((dt) => {
    for (const a of [...araclar]) {
      const h = a.yol[0];
      if (!h) { araclar.splice(araclar.indexOf(a), 1); a.bitti?.(); continue; }
      const d = h.clone().sub(a.obj.position); d.y = 0; const boy = d.length();
      if (boy < 0.05) { a.yol.shift(); continue; }
      a.obj.position.addScaledVector(d.normalize(), Math.min(boy, a.hiz * dt));
      a.obj.rotation.y = Math.atan2(d.x, d.z);
    }
    sonraki -= dt;
    if (sonraki <= 0) { sonraki = 5 + Math.random() * 6; sikayetCikar(); }
    for (const sk of [...sikayetler]) {
      if (sk.durum !== "bekliyor") continue;
      sk.sure -= dt;
      const o = Math.max(0, sk.sure / 30);
      sk.balon.set(`${SIKAYET[sk.tur].emoji}<i class="s3-bar"><i style="width:${Math.round(o * 100)}%;background:${o > 0.4 ? "#e0a030" : "#d9534f"}"></i></i>`);
      sk.balon.el.classList.add("hazir");
      if (sk.sure <= 0) { kacan++; sikayetKaldir(sk); }
    }
    // yürüyen vatandaşlar: mutluluk yüksekse daha çok kişi sokakta
    const istenen = Math.min(8, Math.round(k().nufus / 40) + 1);
    if (yuruyenler.length < istenen && Math.random() < dt) {
      Karakter.yap(s, rastgele(V.kisi), 0.6).then((kk) => {
        const x = px(Math.floor(Math.random() * (EN + 1))) - ARA / 2;
        kk.obj.position.set(x + 0.25, 0.04, -9.6); kk.hiz = 0.9;
        kk.git([[x + 0.25, 9.6]], () => { s.scene.remove(kk.obj); kk.sil(); yuruyenler = yuruyenler.filter((y) => y !== kk); });
        yuruyenler.push(kk);
      });
    }
    parkSus.forEach((o, n) => (o.visible = n < gv("park")));
  });

  return {
    guncelle(y) { c = y; binalariKur(); devriyeKur(); },
    dur() { sil(); secimKapat(); },
    hud() {
      return {
        rozetler: [`🏛️ ${tl(k().kasa)}`, `👥 ${Math.floor(k().nufus)}/${k().konut_kap}`, `🙂 ${Math.round(k().mutluluk)}`, `📣 Bugün ${kalanSikayet()} şikayet`, `🚐 ${ekipSayi() - ekipte}/${ekipSayi()} ekip`,
          ...(cozulen ? [`✅ ${cozulen} çözüldü`] : []), ...(kacan ? [`😠 ${kacan} kaçtı`] : [])],
        mesaj: k().nufus >= k().konut_kap * 0.95 ? "Konutlar doldu! Boş arsaya dokunup konut bloğu yap." : k().gosterge?.hizmet < 0.7 ? "Hizmet yetmiyor: okul, sağlık, trafo ya da park aç." : "",
      };
    },
  };
}
