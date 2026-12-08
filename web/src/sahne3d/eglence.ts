import { enerjiBirim } from "../enerji";
// Eğlence 3D oyunu (lunapark / sinema işletme türü):
// Ziyaretçiler (çocuk, genç, aile, VIP, yaşlı) gişeden girer, istedikleri oyuncağın/salonun sırasına geçer.
// Oyuncağa dokun → tur başlar; tam dolu tur %25 fazla kazandırır ve kombo yapar (×1,3'e kadar).
// Tur sırasında 📸 fotoğraf anı çıkar: zamanında dokun, hatıra fotoğrafı satılır.
// Çıkanların bir kısmı büfe sırasına girer: büfeye dokunup servis et (büfeci tutarsan kendisi yapar).
// Yere çöp atılır: dokunup topla (temizlikçi tutarsan kendisi toplar); çöp çoğaldıkça sabır azalır.
// Lunaparkta oyuncaklar ara sıra bozulur: üç kez dokunup tamir et. Sürprizler: havai fişek / gala, kayıp çocuk, ünlü ziyareti.
import * as THREE from "three";
import type { Ctx } from "../app";
import { tl } from "../ui";
import { gelisimSeviye } from "../ekranlar/gelisim";
import { esyaEtki, kademeCarpan, kademeEtiketi, kademeGoz, kademeHiz } from "../ekranlar/kademe";
import { Balon, Karakter, Sahne3D, V, model, onyukle, rastgele } from "./motor";
import { Gonderici, type RolOyunu } from "./OyunEkrani";

interface Cazibe {
  ad: string; emoji: string; kap: number; sn: number; x: number; z: number; sv: number; tur: string[];
  kok: THREE.Group; capa: THREE.Object3D; donen?: THREE.Object3D; kabinler?: THREE.Object3D[]; koltuklar?: [number, number][]; perde?: THREE.Mesh; arabalar?: THREE.Object3D[];
  sira: Ziyaretci[]; binen: Ziyaretci[]; kalan: number; sure: number; kd: string; etiket?: ReturnType<typeof kademeEtiketi>; bozuk: number; bekleme: number; balon: Balon; gorevli?: Karakter;
  foto: { an: number; acik: boolean; alindi: boolean } | null;
}
interface Ziyaretci { k: Karakter; c: Cazibe; balon: Balon; durum: "geliyor" | "sirada" | "biniyor" | "cikiyor" | "bufede"; sabir: number; sabirMax: number; tip: string; kisi: number }
interface Tip { emoji: string; sabir: number; bufe: number; w: number; sever: string[]; vip?: boolean }
const TIPLER: Record<string, Tip> = {
  cocuk: { emoji: "🧒", sabir: 0.8, bufe: 0.75, w: 22, sever: ["cocuk"] },
  genc: { emoji: "😎", sabir: 0.75, bufe: 0.45, w: 26, sever: ["heyecan"] },
  aile: { emoji: "👨‍👩‍👧", sabir: 1.1, bufe: 0.6, w: 16, sever: ["cocuk", "sakin"] },
  yasli: { emoji: "👴", sabir: 1.5, bufe: 0.3, w: 12, sever: ["sakin"] },
  sirali: { emoji: "", sabir: 1, bufe: 0.4, w: 30, sever: [] },
  vip: { emoji: "⭐", sabir: 0.6, bufe: 0.8, w: 4, sever: ["heyecan", "sakin"], vip: true },
};
const KAPI: [number, number] = [3.6, 7.6];
const BUFE: [number, number] = [-3.0, 5.0];
const SABIR = 35;

export async function eglenceKur(s: Sahne3D, c0: Ctx, uyar: (m: string) => void): Promise<RolOyunu> {
  let c = c0;
  const isl = () => c.d.isletmeler.eglence;
  const gv = (a: string) => gelisimSeviye(c, "eglence", a);
  const usta = () => c.d.ben.enerji?.usta ?? 1;
  const mekan = (isl().veri.mekan ?? "lunapark") as string;
  const sinema = mekan === "sinema";
  await onyukle([V.oyun("ticket-machine"), V.oyun("vending-machine"), V.r("chair_A"), ...V.kisi.slice(0, 4)]);

  // ---------- Zemin
  const cim = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x86c060 }));
  cim.rotation.x = -Math.PI / 2; cim.receiveShadow = true; s.scene.add(cim);
  const meydan = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.06, 13), new THREE.MeshStandardMaterial({ color: sinema ? 0x5b4a6e : 0xe6d3a8 }));
  meydan.position.set(0, 0.0, 0.8); meydan.receiveShadow = true; s.scene.add(meydan);
  if (!sinema) for (let i = 0; i < 40; i++) {
    const tas = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.01, 8), new THREE.MeshStandardMaterial({ color: 0xd4bd8c }));
    tas.position.set(-4.3 + Math.random() * 8.6, 0.035, -5.4 + Math.random() * 12.4); s.scene.add(tas);
  }
  for (let x = -4.6; x <= 4.6; x += 1) { const f = await model(V.doga("fence_simple"), 0.42, 1); f.position.set(x, 0, -5.8); s.scene.add(f); }
  for (const x of [-4.2, -1.4, 1.4]) { const l = await model(V.bayram("lantern"), 1.6); l.position.set(x, 0, 7.4); s.scene.add(l); }
  const gise = await model(V.oyun("ticket-machine"), 1.2); gise.position.set(KAPI[0] - 1.1, 0, KAPI[1] - 0.6); s.scene.add(gise);
  const tabelaKok = new THREE.Object3D(); tabelaKok.position.set(KAPI[0], 0, KAPI[1]); s.scene.add(tabelaKok);
  s.balon(tabelaKok, sinema ? "🎬 SİNEMA" : "🎡 LUNAPARK", 1.9, "s3-etiket s3-tabela");

  // ---------- Cazibeler
  const cazibeler: Cazibe[] = [];
  const yap = async (ad: string, emoji: string, kap: number, sn: number, x: number, z: number, sv: number, tur: string[]) => {
    const kok = new THREE.Group(); kok.position.set(x, 0, z); s.scene.add(kok);
    const capa = new THREE.Object3D(); capa.position.set(x, 0, z); s.scene.add(capa);
    const cz: Cazibe = { ad, emoji, kap, sn, x, z, sv, tur, kok, capa, sira: [], binen: [], kalan: 0, sure: sn, kd: `c${cazibeler.length + 1}`, bozuk: 0, bekleme: 0, foto: null,
      balon: s.balon(capa, "", 2.6, "s3-balon s3-kucuk", () => cazibeTik(cz)) };
    s.tikla(kok, () => cazibeTik(cz));
    // kademe etiketi: oyuncağın önünde, dokun → +1 seviye
    const etYer = new THREE.Object3D(); etYer.position.set(x, 0, z + 1.25); s.scene.add(etYer);
    cz.etiket = kademeEtiketi(s, () => c, "eglence", cz.kd, etYer, uyar);
    cazibeler.push(cz);
    return cz;
  };
  const renkli = (r: number) => new THREE.MeshStandardMaterial({ color: r, roughness: 0.6 });
  if (!sinema) {
    // Atlıkarınca
    const a = await yap("Atlıkarınca", "🎠", 6, 6, -2.4, -3.0, 1, ["cocuk", "sakin"]);
    const taban = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.45, 0.25, 24), renkli(0xf2c14e)); taban.position.y = 0.12; taban.castShadow = true; a.kok.add(taban);
    const don = new THREE.Group(); don.position.y = 0.25; a.kok.add(don); a.donen = don;
    const cati = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.8, 24), renkli(0xc4513b)); cati.position.y = 1.95; cati.castShadow = true; don.add(cati);
    const orta = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.6, 10), renkli(0xf4efe4)); orta.position.y = 0.8; don.add(orta);
    const hayvanlar = ["pig", "dog", "cow", "pig", "dog", "cow"];
    for (let i = 0; i < 6; i++) {
      const aci = (i / 6) * Math.PI * 2;
      const dir = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6), renkli(0xe3b23c)); dir.position.set(Math.cos(aci) * 1.0, 0.8, Math.sin(aci) * 1.0); don.add(dir);
      const h = await model(V.hayvan(hayvanlar[i]), 0.45); h.position.set(Math.cos(aci) * 1.0, 0.35, Math.sin(aci) * 1.0); h.rotation.y = -aci; don.add(h);
    }
    // Neşeli tren
    const t = await yap("Neşeli tren", "🚂", 6, 7, 0.2, 1.4, 1, ["cocuk", "sakin"]);
    const ray = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.06, 6, 48), renkli(0x6b4a2f)); ray.rotation.x = Math.PI / 2; ray.position.y = 0.06; t.kok.add(ray);
    const ray2 = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.05, 6, 48), renkli(0x6b4a2f)); ray2.rotation.x = Math.PI / 2; ray2.position.y = 0.06; t.kok.add(ray2);
    const tren = new THREE.Group(); t.kok.add(tren); t.donen = tren;
    const lok = await model(V.bayram("train-locomotive"), 0.55); lok.position.set(1.45, 0.05, 0); tren.add(lok);
    for (let i = 1; i <= 3; i++) {
      const v = await model(V.bayram("train-wagon"), 0.4); const aci = -i * 0.55;
      v.position.set(Math.cos(aci) * 1.45, 0.05, Math.sin(aci) * 1.45); v.rotation.y = -aci; tren.add(v);
    }
    // Dönme dolap
    const d = await yap("Dönme dolap", "🎡", 8, 9, 2.3, -3.4, 2, ["sakin", "heyecan"]);
    for (const sx of [-0.45, 0.45]) {
      for (const yon of [-1, 1]) { const ayak = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 0.12), renkli(0x9aa0a6)); ayak.position.set(yon * 0.7, 1.2, sx); ayak.rotation.z = yon * 0.28; d.kok.add(ayak); }
    }
    const teker = new THREE.Group(); teker.position.y = 2.35; d.kok.add(teker); d.donen = teker;
    const halka = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.06, 8, 40), renkli(0xe58fa5)); teker.add(halka);
    const halka2 = halka.clone(); halka2.position.z = 0.5; teker.add(halka2); halka.position.z = -0.5;
    d.kabinler = [];
    for (let i = 0; i < 8; i++) {
      const aci = (i / 8) * Math.PI * 2;
      const kol = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.65, 0.05), renkli(0xf4efe4)); kol.position.set(Math.cos(aci) * 0.82, Math.sin(aci) * 0.82, 0); kol.rotation.z = aci - Math.PI / 2; teker.add(kol);
      const kabin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.38, 0.5), renkli([0x4f86c6, 0xf2c14e, 0x7b5ea7, 0x2f9e6a][i % 4])); kabin.castShadow = true;
      kabin.position.set(Math.cos(aci) * 1.65, Math.sin(aci) * 1.65 - 0.2, 0); teker.add(kabin); d.kabinler.push(kabin);
    }
    // Çarpışan arabalar
    const ca = await yap("Çarpışan arabalar", "🚗", 6, 7, -3.0, 1.5, 3, ["heyecan", "cocuk"]);
    const pist = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 1.9), renkli(0x3c3f58)); pist.position.y = 0.04; ca.kok.add(pist);
    for (const [px, pz, w, dd] of [[0, -0.95, 1.95, 0.08], [0, 0.95, 1.95, 0.08], [-0.95, 0, 0.08, 1.95], [0.95, 0, 0.08, 1.95]]) {
      const k = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, dd), renkli(0xf2c14e)); k.position.set(px, 0.11, pz); ca.kok.add(k);
    }
    const cati2 = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 2.0), new THREE.MeshStandardMaterial({ color: 0xe94b3c, transparent: true, opacity: 0.55 })); cati2.position.y = 1.7; ca.kok.add(cati2);
    for (const [px, pz] of [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]]) { const dk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.7, 6), renkli(0xcccccc)); dk.position.set(px, 0.85, pz); ca.kok.add(dk); }
    ca.arabalar = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const govde = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.24), renkli([0xe94b3c, 0x3b8ed0, 0x4caf50, 0xf5c242][i])); govde.position.y = 0.16; g.add(govde);
      const tampon = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 6, 16), renkli(0x333333)); tampon.rotation.x = Math.PI / 2; tampon.position.y = 0.12; g.add(tampon);
      g.position.set(-0.5 + (i % 2) * 1, 0, -0.5 + Math.floor(i / 2)); ca.kok.add(g); ca.arabalar.push(g);
    }
    // Hız treni
    const h = await yap("Hız treni", "🎢", 8, 8, 3.3, 1.5, 4, ["heyecan"]);
    const egri = new THREE.CatmullRomCurve3(Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * 1.05, 0.4 + 0.9 * Math.max(0, Math.sin(a * 2)) + (i === 4 ? 0.6 : 0), Math.sin(a) * 1.35);
    }), true);
    const ray3 = new THREE.Mesh(new THREE.TubeGeometry(egri, 80, 0.05, 6, true), renkli(0xd9534f)); h.kok.add(ray3);
    for (let i = 0; i < 16; i += 2) { const p = egri.getPoint(i / 16); const dk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, p.y, 5), renkli(0x888888)); dk.position.set(p.x, p.y / 2, p.z); h.kok.add(dk); }
    const vagon = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.18, 0.22), renkli(0x3b8ed0)); h.kok.add(vagon);
    h.donen = vagon; h.donen.userData.egri = egri;
  } else {
    // Sinema salonları: perde + koltuk sıraları
    const salonlar: [string, string, number, number, number, string[]][] = [
      ["Aksiyon", "🦸", -2.8, -2.4, 1, ["heyecan"]], ["Komedi", "😂", 0.1, -2.4, 1, ["sakin", "cocuk"]], ["Korku", "👻", 2.9, -2.4, 2, ["heyecan"]],
      ["Animasyon", "🧸", 0.1, 2.3, 3, ["cocuk"]], ["Bilim kurgu", "🚀", 2.9, 2.3, 4, ["heyecan", "sakin"]],
    ];
    for (const [ad, em, x, z, sv, tur] of salonlar) {
      const cz = await yap(ad, em, 8, 10, x, z, sv, tur);
      const zem = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 3.8), renkli(0x8b2f3c)); zem.position.set(0, 0.05, 0); zem.receiveShadow = true; cz.kok.add(zem);
      const perde = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, 0.08), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0x000000 }));
      perde.position.set(0, 1.25, -1.8); cz.kok.add(perde); cz.perde = perde;
      const cerceve = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 0.06), renkli(0x2b2a26)); cerceve.position.set(0, 1.25, -1.86); cz.kok.add(cerceve);
      cz.koltuklar = [];
      for (const kz of [-0.2, 0.75]) for (const kx of [-0.9, -0.3, 0.3, 0.9]) {
        const k = await model(V.r("chair_A"), 0.5); k.position.set(kx, 0.09, kz); k.rotation.y = Math.PI; cz.kok.add(k);
        cz.koltuklar.push([x + kx, z + kz + 0.05]);
      }
    }
  }
  // ---------- Büfe
  const bufe = new THREE.Group(); bufe.position.set(BUFE[0], 0, BUFE[1]); s.scene.add(bufe);
  const tezgah = await model(V.oyun("cash-register"), 0.7); tezgah.rotation.y = Math.PI / 2; bufe.add(tezgah);
  const otomat = await model(V.oyun("vending-machine"), 1.1); otomat.position.set(-0.9, 0, -0.6); bufe.add(otomat);
  const bufeBalon = s.balon(bufe, "", 1.4, "s3-balon s3-kucuk", () => bufeServis(true));
  s.tikla(bufe, () => bufeServis(true));
  const bufeciler: Karakter[] = [];
  // gelişim süsleri: reklam/kapasite ile oyun makineleri ve ışıklar (arka çit boyunca)
  const susler: { tur: string; n: number; o: THREE.Object3D }[] = [];
  const makineler = ["arcade-machine", "claw-machine", "basketball-game", "pinball", "dance-machine", "air-hockey", "prize-wheel", "arcade-machine"];
  for (let i = 0; i < makineler.length; i++) {
    const o = await model(V.oyun(makineler[i]), 0.9); o.position.set(-4.0 + i * 1.15, 0, -5.15);
    o.visible = false; s.scene.add(o); susler.push({ tur: i % 2 ? "reklam" : "koltuk", n: Math.floor(i / 2) + 1, o });
  }
  for (let i = 0; i < 4; i++) { const l = await model(V.bayram("lights-colored"), 0.25, 1.4); l.position.set(-3 + i * 2, 1.6, -5.7); l.visible = false; s.scene.add(l); susler.push({ tur: "bufe", n: i + 1, o: l }); }
  const kilitBalonlar = new Map<Cazibe, Balon>();

  // ---------- Parçacıklar (havai fişek, ışıltı)
  const parcaciklar: { m: THREE.Mesh; v: THREE.Vector3; t: number; omur: number }[] = [];
  const pGeo = new THREE.SphereGeometry(0.06, 6, 4);
  function patlat(p: THREE.Vector3, renk: number, n = 18, hiz = 2.2) {
    for (let i = 0; i < n && parcaciklar.length < 160; i++) {
      const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: renk, transparent: true, opacity: 1, depthWrite: false }));
      m.position.copy(p); s.scene.add(m);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(hiz * (0.6 + Math.random() * 0.5));
      parcaciklar.push({ m, v, t: 0, omur: 1.2 });
    }
  }

  // ---------- Çöp
  const copler: THREE.Mesh[] = [];
  const copMat = [0xf4efe4, 0xe94b3c, 0x3b8ed0].map((r) => new THREE.MeshStandardMaterial({ color: r, roughness: 0.9 }));
  function copAt(x: number, z: number) {
    if (copler.length >= 12) return;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), rastgele(copMat));
    m.position.set(x + (Math.random() - 0.5) * 0.6, 0.08, z + (Math.random() - 0.5) * 0.6); m.castShadow = true;
    s.scene.add(m); copler.push(m);
    const kaldir = s.tikla(m, () => { copTopla(m); kaldir(); });
  }
  function copTopla(m: THREE.Mesh) {
    const i = copler.indexOf(m);
    if (i < 0) return;
    copler.splice(i, 1); s.scene.remove(m);
    s.ucanYazi(m.position.clone().setY(0.6), "✨");
    temizlenen++;
  }

  // ---------- Sunucu
  let kazanc = 0, misafir = 0, kizgin = 0, kizginBekleyen = 0, bonusTur = 0, kombo = 0, enIyiKombo = 0, mukemmel = 0, temizlenen = 0, bufeSatis = 0;
  let yolda = 0;
  type Etkinlik = { c?: number; kisi: number; bufe: number; urun: string; bonus: number; foto?: boolean; vip?: number; k?: number; m?: number; kombo?: number; kizgin?: number; elestirmen?: boolean };
  const gonderici = new Gonderici<Etkinlik>(async (e) => { await c.sessiz("etkinlik", e); }, /yetişemiyor/, (m) => uyar(m), 2500);
  const kalanBugun = () => enerjiBirim(c, "eglence", yolda + gonderici.ogeler.reduce((t, e) => t + e.kisi, 0));
  const bilet = () => c.d.ayar.mekanlar[mekan].bilet * (isl().veri.bilet ?? 1);
  const stok = (m: string) => ((isl().stok as Record<string, number>)[m] ?? 0);
  const komboCarpan = () => 1 + Math.min(0.3, 0.05 * kombo);
  const kdLv = (cz: Cazibe) => (isl().veri.kademe?.[cz.kd] as number) ?? 1;
  // kademe: her yeni göz (10/50/100) 2 koltuk; her seviye tur %2 kısa; düdük eşyası %5/seviye
  const kap = (cz: Cazibe) => cz.kap + Math.floor(gv("koltuk") / 3) + 2 * (kademeGoz(kdLv(cz)) - 1);
  const turSn = (cz: Cazibe) => cz.sn / kademeHiz(kdLv(cz)) * (1 - esyaEtki(c, "eglence", "duduk"));
  const acik = (cz: Cazibe) => isl().seviye >= cz.sv;
  const bufeBekleyen: Record<string, number> = {};
  const bufeUrun = () => {
    const b = c.d.ayar.bufe as Record<string, { ad: string; fiyat: number; malzeme: Record<string, number> }>;
    const ayrilan = gonderici.ogeler.reduce((t, e) => t + e.bufe, 0) + Object.values(bufeBekleyen).reduce((t, n) => t + n, 0);
    return Object.entries(b).map(([k, v]) => ({ k, v, adet: Math.floor(Math.min(...Object.entries(v.malzeme).map(([m, n]) => stok(m) / n)) - ayrilan) }))
      .filter((x) => x.adet > 0).sort((a, b) => b.adet - a.adet)[0];
  };
  // günün gözdesi: insanlar o oyuncağa/filme daha çok gider
  const gozde = () => { const a = cazibeler.filter(acik); return a.length ? a[(c.d.kasaba.gun * 3 + 1) % a.length] : null; };

  // ---------- Sürprizler
  let surpriz: { tur: "fisek" | "kayip" | "unlu"; bitis: number; obj?: THREE.Object3D; k?: Karakter } | null = null;
  let surprizSaat = 45 + Math.random() * 30, zaman = 0;
  async function surprizBaslat() {
    const tur = rastgele(["fisek", "kayip", "unlu"] as const);
    if (tur === "fisek") {
      const g = new THREE.Group();
      const kutu = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.5), renkli(0x7b5ea7)); kutu.position.y = 0.18; g.add(kutu);
      for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 6), renkli([0xe94b3c, 0xf5c242, 0x3b8ed0, 0x4caf50][i])); r.position.set(-0.12 + (i % 2) * 0.24, 0.55, -0.12 + Math.floor(i / 2) * 0.24); g.add(r); }
      g.position.set(0.2, 0, 4.4); s.scene.add(g);
      const b = s.balon(g, sinema ? "🎬 Gala! Dokun" : "🎆 Dokun!", 1.1, "s3-balon hazir", () => fisekAt());
      const kal = s.tikla(g, () => fisekAt());
      surpriz = { tur, bitis: zaman + 15, obj: g };
      g.userData.sil = () => { s.scene.remove(g); s.balonSil(b); kal(); };
    } else if (tur === "kayip") {
      const k = await Karakter.yap(s, rastgele(V.kisi), 0.62);
      k.obj.position.set(-3 + Math.random() * 6, 0, -1 + Math.random() * 5); k.hiz = 1.2;
      const b = s.balon(k.obj, "😢 Annem?", 0.9, "s3-balon uyari", () => cocukBul());
      const kal = s.tikla(k.obj, () => cocukBul());
      k.obj.userData.sil = () => { s.balonSil(b); kal(); };
      surpriz = { tur, bitis: zaman + 30, k };
      uyar("🧒 Bir çocuk kayboldu! Bulup ailesine götür.");
    } else {
      const hedef = rastgele(cazibeler.filter(acik));
      if (!hedef) return;
      surpriz = { tur, bitis: zaman + 40 };
      uyar(`⭐ Ünlü bir konuk ${hedef.ad} için geliyor, hayranları da peşinde!`);
      for (let i = 0; i < 4; i++) setTimeout(() => gelsin(hedef, i === 0 ? "vip" : "genc"), i * 600);
    }
  }
  function fisekAt() {
    if (surpriz?.tur !== "fisek") return;
    surpriz.obj?.userData.sil?.();
    for (let i = 0; i < 5; i++) setTimeout(() => patlat(new THREE.Vector3(-2 + Math.random() * 4, 4 + Math.random() * 1.5, -1 + Math.random() * 3), rastgele([0xff4d6d, 0xffd23f, 0x4dd0ff, 0x7cff6b, 0xffffff]), 24, 2.6), i * 350);
    for (const cz of cazibeler) for (const z of cz.sira) z.sabir = z.sabirMax;
    mukemmel++;
    s.ucanYazi(new THREE.Vector3(0, 3, 3), sinema ? "🎬 Gala gecesi! Herkes keyifli" : "🎆 Havai fişek! Sıradakiler keyiflendi", "s3-ucan altin");
    gonderici.ekle({ kisi: 0, bufe: 0, urun: "tost", bonus: 0, m: 1, kombo: enIyiKombo, kizgin: 0 });
    surpriz = null;
  }
  function cocukBul() {
    if (surpriz?.tur !== "kayip" || !surpriz.k) return;
    const k = surpriz.k;
    k.obj.userData.sil?.();
    s.ucanYazi(k.obj.position.clone().setY(1.2), "💖 Ailesine kavuştu!", "s3-ucan altin");
    k.git([[k.obj.position.x, 6.6], [KAPI[0], 7], [KAPI[0], 11]], () => { s.scene.remove(k.obj); k.sil(); });
    mukemmel += 2;
    gonderici.ekle({ kisi: 0, bufe: 0, urun: "tost", bonus: 0, m: 2, kombo: enIyiKombo, kizgin: 0 });
    surpriz = null;
  }
  function surprizBitir() {
    if (!surpriz) return;
    if (surpriz.tur === "fisek") surpriz.obj?.userData.sil?.();
    if (surpriz.tur === "kayip" && surpriz.k) {
      const k = surpriz.k; k.obj.userData.sil?.();
      k.git([[k.obj.position.x, 6.6], [KAPI[0], 7], [KAPI[0], 11]], () => { s.scene.remove(k.obj); k.sil(); });
    }
    surpriz = null;
  }

  // ---------- Etkileşimler
  function cazibeTik(cz: Cazibe) {
    if (!acik(cz)) return uyar(`${cz.ad} ${cz.sv}. seviyede açılır.`);
    if (cz.bozuk > 0) {
      cz.bozuk--;
      s.ucanYazi(cz.kok.position.clone().setY(2.2), cz.bozuk ? `🔧 ${3 - cz.bozuk}/3` : "🔧 Tamir edildi!");
      if (!cz.bozuk) patlat(cz.kok.position.clone().setY(1), 0xffe066, 10, 1.2);
      return;
    }
    if (cz.foto?.acik && !cz.foto.alindi) {
      cz.foto.alindi = true; mukemmel++;
      s.ucanYazi(cz.kok.position.clone().setY(2.8), "📸 Hatıra fotoğrafı satıldı!", "s3-ucan altin");
      patlat(cz.kok.position.clone().setY(2.2), 0xffffff, 8, 1.4);
      return;
    }
    if (cz.kalan > 0) return uyar(`${cz.ad} çalışıyor. 📸 çıkınca dokun!`);
    const hazir = cz.sira.filter((z) => z.durum === "sirada");
    if (!hazir.length) return uyar(`${cz.ad} için sırada kimse yok.`);
    baslat(cz);
  }

  function baslat(cz: Cazibe) {
    const binen: Ziyaretci[] = [];
    let koltuk = 0;
    for (const z of cz.sira) { if (z.durum !== "sirada") continue; if (koltuk + z.kisi > kap(cz)) continue; binen.push(z); koltuk += z.kisi; }
    cz.sira = cz.sira.filter((z) => !binen.includes(z));
    cz.sure = turSn(cz);
    cz.binen = binen; cz.kalan = cz.sure; cz.bekleme = 0;
    cz.foto = { an: cz.sure * (0.35 + Math.random() * 0.3), acik: false, alindi: false };
    binen.forEach((z, n) => {
      z.durum = "biniyor"; z.balon.el.style.visibility = "hidden";
      if (cz.koltuklar) {
        const [kx, kz] = cz.koltuklar[n % cz.koltuklar.length];
        z.k.git([[kx, kz + 0.6], [kx, kz]], () => { z.k.obj.rotation.y = Math.PI; z.k.oynat("sit"); });
      } else z.k.obj.visible = false;
    });
    siraDiz(cz);
  }

  function bitir(cz: Cazibe) {
    const koltuk = cz.binen.reduce((t, z) => t + z.kisi, 0);
    const dolu = koltuk >= kap(cz);
    if (dolu) { kombo++; enIyiKombo = Math.max(enIyiKombo, kombo); bonusTur++; mukemmel++; }
    else if (kombo >= 2) { s.ucanYazi(cz.kok.position.clone().setY(3), "Kombo bitti: tur dolu değildi", "s3-ucan kirmizi"); kombo = 0; }
    const foto = !!cz.foto?.alindi;
    const vip = cz.binen.filter((z) => TIPLER[z.tip].vip).reduce((t, z) => t + z.kisi, 0);
    const e: Etkinlik = { kisi: koltuk, bufe: 0, urun: "tost", bonus: dolu ? 0.25 : 0, foto, vip, k: Math.round(komboCarpan() * 100) / 100, m: (dolu ? 1 : 0) + (foto ? 1 : 0), kombo: enIyiKombo, kizgin: kizginBekleyen, c: +cz.kd.slice(1) };
    kizginBekleyen = 0;
    const tutar = koltuk * bilet() * kademeCarpan(kdLv(cz)) * (1 + esyaEtki(c, "eglence", "zimba")) * (1 + e.bonus + (foto ? 0.15 : 0) + (koltuk ? 0.5 * vip / koltuk : 0)) * (e.k ?? 1);
    kazanc += tutar; misafir += koltuk;
    gonderici.ekle(e); yolda -= koltuk;
    cz.foto = null;
    s.ucanYazi(cz.kok.position.clone().setY(2.4), `+${tl(tutar)}${dolu ? ` 🎉 Kombo ${kombo}` : ""}`, "s3-ucan altin");
    const urunVar = !!bufeUrun();
    cz.binen.forEach((z, n) => {
      z.k.obj.visible = true; z.k.oynat("idle"); z.k.obj.position.y = 0;
      z.balon.el.style.visibility = "";
      z.k.obj.position.set(cz.x + (Math.random() - 0.5), 0, cz.z + (sinema ? 2.2 : 1.6));
      const bufeye = urunVar && Math.random() < TIPLER[z.tip].bufe * (1 + 0.1 * gv("bufe")) && bufeSirasi.length < 7;
      if (bufeye) {
        z.durum = "bufede"; z.sabir = 22; z.sabirMax = 22; z.balon.set("🍿?");
        bufeSirasi.push(z); bufeDiz();
      } else {
        z.durum = "cikiyor"; z.balon.set(rastgele(["😄", "🤩", "😆"]));
        if (Math.random() < 0.3) setTimeout(() => copAt(z.k.obj.position.x, z.k.obj.position.z), 600 + n * 200);
        z.k.git([[cz.x, 6.6], [KAPI[0], 7.0], [KAPI[0], 11]], () => { s.scene.remove(z.k.obj); z.k.sil(); s.balonSil(z.balon); });
      }
    });
    cz.binen = [];
    // lunaparkta yıpranma: ara sıra bozulur (bakım ekibi azaltır)
    if (!sinema && Math.random() < 0.1 * (1 - 0.12 * gv("bakim"))) { cz.bozuk = 3; uyar(`🔧 ${cz.ad} bozuldu! Üç kez dokunup tamir et.`); }
  }

  // ---------- Büfe sırası
  const bufeSirasi: Ziyaretci[] = [];
  function bufeDiz() {
    bufeSirasi.forEach((z, n) => {
      z.k.git([[BUFE[0] + 0.9 + Math.floor(n / 4) * 0.6, BUFE[1] - 0.6 + (n % 4) * 0.45]], () => z.k.bak(BUFE[0], BUFE[1]));
    });
  }
  function bufeServis(oyuncu: boolean) {
    const z = bufeSirasi[0];
    if (!z) { if (oyuncu) uyar("Büfede bekleyen yok."); return; }
    const u = bufeUrun();
    if (!u) { if (oyuncu) uyar("Büfe boş! Ekmek, peynir, mısır, yoğurt iste."); return; }
    bufeSirasi.shift();
    bufeBekleyen[u.k] = (bufeBekleyen[u.k] ?? 0) + 1;
    bufeSatis++;
    kazanc += u.v.fiyat;
    const em = u.k === "patlamis" ? "🍿" : u.k === "ayran" ? "🥛" : "🥪";
    z.balon.set(`${em}😋`);
    s.ucanYazi(z.k.obj.position.clone().setY(1.3), `+${tl(u.v.fiyat)}`);
    z.durum = "cikiyor";
    if (Math.random() < 0.45) setTimeout(() => copAt(0.5 + Math.random() * 2, 5.6), 1500);
    z.k.git([[0, 6.6], [KAPI[0], 7.0], [KAPI[0], 11]], () => { s.scene.remove(z.k.obj); z.k.sil(); s.balonSil(z.balon); });
    bufeDiz();
  }
  const bufeGonder = setInterval(() => {
    for (const [urun, n] of Object.entries(bufeBekleyen)) {
      if (n <= 0) continue;
      gonderici.ekle({ kisi: 0, bufe: Math.min(n, 4), urun, bonus: 0 });
      bufeBekleyen[urun] = n - Math.min(n, 4);
    }
  }, 3000);

  function siraDiz(cz: Cazibe) {
    cz.sira.forEach((z, n) => {
      const hx = cz.x + 1.0 - (n % 4) * 0.55, hz = cz.z + (sinema ? 2.4 : 2.0) + Math.floor(n / 4) * 0.6;
      z.k.git([[hx, hz]], () => { z.k.bak(cz.x, cz.z); if (z.durum === "geliyor") z.durum = "sirada"; });
    });
  }

  function tipSec(): string {
    const l = Object.entries(TIPLER);
    let r = Math.random() * l.reduce((t, [, x]) => t + x.w, 0);
    for (const [k, x] of l) { r -= x.w; if (r <= 0) return k; }
    return "sirali";
  }
  async function gelsin(hedef?: Cazibe, zorTip?: string) {
    if (!s.acik || kalanBugun() <= 0) return;
    const tip = zorTip ?? tipSec();
    const t = TIPLER[tip];
    const g = gozde();
    let cz = hedef;
    if (!cz) {
      const sec = cazibeler.filter((x) => acik(x) && x.bozuk === 0 && x.sira.length < kap(x) * 1.5);
      if (!sec.length) return;
      const w = (x: Cazibe) => (x.tur.some((y) => t.sever.includes(y)) ? 2.5 : 1) * (x === g ? 2 : 1);
      let r = Math.random() * sec.reduce((a, x) => a + w(x), 0);
      cz = sec[sec.length - 1];
      for (const x of sec) { r -= w(x); if (r <= 0) { cz = x; break; } }
    }
    const kisi = tip === "aile" ? 3 : 1;
    if (kalanBugun() < kisi) return;
    yolda += kisi;
    const k = await Karakter.yap(s, rastgele(V.kisi), tip === "cocuk" ? 0.72 : 1);
    k.obj.position.set(KAPI[0], 0, 11); k.hiz = tip === "yasli" ? 1.6 : 2.6;
    const sabirMax = SABIR * t.sabir * (1 + esyaEtki(c, "eglence", "maskot"));
    const z: Ziyaretci = { k, c: cz, durum: "geliyor", sabir: sabirMax, sabirMax, tip, kisi, balon: s.balon(k.obj, `${t.emoji}${cz.emoji}`, tip === "cocuk" ? 0.95 : 1.2, "s3-balon s3-kucuk") };
    cz.sira.push(z);
    const hedefCz = cz;
    k.git([KAPI, [KAPI[0], 6.6], [hedefCz.x + 1.2, 6.6]], () => siraDiz(hedefCz));
  }

  function kizdi(z: Ziyaretci, liste: Ziyaretci[]) {
    kizgin++; kizginBekleyen++;
    if (z.durum !== "bufede") yolda -= z.kisi;
    const i = liste.indexOf(z); if (i >= 0) liste.splice(i, 1);
    if (kombo >= 2) s.ucanYazi(z.k.obj.position.clone().setY(1.9), "💔 Kombo bitti", "s3-ucan kirmizi");
    kombo = 0;
    z.durum = "cikiyor"; z.balon.set("😠");
    z.k.git([[z.k.obj.position.x, 6.6], [KAPI[0], 7.0], [KAPI[0], 11]], () => { s.scene.remove(z.k.obj); z.k.sil(); s.balonSil(z.balon); });
  }

  // ---------- Her kare
  let sonraki = 0.5, hud = "", copSaat = 0, bufeSaat = 0;
  const sil = s.her((dt, t) => {
    zaman += dt;
    for (let i = parcaciklar.length - 1; i >= 0; i--) {
      const p = parcaciklar[i];
      p.t += dt; p.v.y -= 2.5 * dt; p.m.position.addScaledVector(p.v, dt);
      (p.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p.t / p.omur);
      if (p.t > p.omur) { s.scene.remove(p.m); (p.m.material as THREE.Material).dispose(); parcaciklar.splice(i, 1); }
    }
    // sürprizler
    if (surpriz && zaman > surpriz.bitis) surprizBitir();
    if (s.acik && !surpriz) { surprizSaat -= dt; if (surprizSaat <= 0) { surprizSaat = 55 + Math.random() * 45; surprizBaslat(); } }
    if (surpriz?.tur === "kayip" && surpriz.k && !surpriz.k.yuruyor) surpriz.k.git([[-3.5 + Math.random() * 7, -1 + Math.random() * 6]]);
    sonraki -= dt;
    if (sonraki <= 0) { sonraki = (2.2 - Math.min(1, gv("reklam") * 0.08)) * (0.6 + Math.random() * 0.8); gelsin(); }
    // çöp sabrı kemirir, temizlikçi toplar
    const copEtki = 1 + 0.08 * copler.length;
    if (gv("temizlikci") && copler.length) { copSaat -= dt; if (copSaat <= 0) { copSaat = Math.max(1.2, 3.5 - gv("temizlikci")); copTopla(copler[0]); } }
    // büfe: büfeci otomatik servis
    if (bufeSirasi.length && gv("bufeci")) { bufeSaat -= dt; if (bufeSaat <= 0) { bufeSaat = Math.max(0.8, 2.4 - 0.5 * gv("bufeci")); bufeServis(false); } }
    for (const z of [...bufeSirasi]) { z.sabir -= dt * copEtki; if (z.sabir <= 0) kizdi(z, bufeSirasi); else z.balon.set(`🍿${z.sabir < 8 ? "😤" : ""}`); }
    const gz = gozde();
    for (const cz of cazibeler) {
      const ac = acik(cz);
      cz.kok.visible = ac;
      if (!ac) {
        cz.balon.set(""); cz.balon.el.style.visibility = "hidden"; if (cz.etiket) cz.etiket.el.el.style.visibility = "hidden";
        if (!kilitBalonlar.has(cz)) kilitBalonlar.set(cz, s.balon(cz.capa, `🔒 ${cz.emoji} ${cz.ad}<br>Sv${cz.sv}`, 0.8, "s3-etiket s3-ist-etiket"));
        continue;
      }
      const kb = kilitBalonlar.get(cz); if (kb) { s.balonSil(kb); kilitBalonlar.delete(cz); }
      cz.balon.el.style.visibility = "";
      const calisiyor = cz.kalan > 0 && cz.bozuk === 0;
      if (calisiyor) {
        cz.kalan -= dt;
        const gecen = cz.sure - cz.kalan;
        if (cz.foto && !cz.foto.alindi) cz.foto.acik = gecen >= cz.foto.an && gecen <= cz.foto.an + 1.8;
        if (cz.donen) {
          if (cz.ad === "Dönme dolap") { cz.donen.rotation.z += dt * 0.6; cz.kabinler?.forEach((k) => (k.rotation.z = -cz.donen!.rotation.z)); }
          else if (cz.ad === "Hız treni") { const e = cz.donen.userData.egri as THREE.CatmullRomCurve3; const u = (gecen / 2.2) % 1; cz.donen.position.copy(e.getPoint(u)); cz.donen.lookAt(e.getPoint((u + 0.01) % 1).add(cz.kok.position)); cz.donen.position.y += 0.08; }
          else cz.donen.rotation.y += dt * (cz.ad === "Neşeli tren" ? 1.6 : 1.2);
        }
        cz.arabalar?.forEach((a, i) => { const f = t * (0.9 + i * 0.23) + i * 2; a.position.set(Math.sin(f) * 0.6, 0, Math.cos(f * 1.3) * 0.6); a.rotation.y = f * 1.6; });
        if (cz.perde) (cz.perde.material as THREE.MeshStandardMaterial).emissive.setHSL((t * 0.15 + cz.x) % 1, 0.6, 0.35 + 0.1 * Math.sin(t * 5));
        if (cz.kalan <= 0) bitir(cz);
      } else if (cz.perde) (cz.perde.material as THREE.MeshStandardMaterial).emissive.setRGB(0.05, 0.05, 0.05);
      // sabır
      for (const z of [...cz.sira]) {
        if (z.durum !== "sirada") continue;
        z.sabir -= dt * copEtki;
        if (z.sabir <= 0) { kizdi(z, cz.sira); siraDiz(cz); }
        else {
          const kalp = Math.ceil((z.sabir / z.sabirMax) * 3);
          z.balon.set(`${TIPLER[z.tip].emoji}${z.kisi > 1 ? "×3" : ""}<span class="r-kalp">${"❤️".repeat(kalp)}${"🤍".repeat(3 - kalp)}</span>`);
        }
      }
      const bekleyen = cz.sira.filter((z) => z.durum === "sirada").reduce((t, z) => t + z.kisi, 0);
      // görevli: sıra dolunca ya da 8 sn bekleyince kendisi başlatır
      const idx = cazibeler.filter(acik).indexOf(cz);
      if (!calisiyor && cz.bozuk === 0 && bekleyen && idx < gv("gorevli")) {
        cz.bekleme += dt;
        if (bekleyen >= kap(cz) || cz.bekleme > 8) baslat(cz);
      }
      let html = "";
      const fotoAcik = !!cz.foto?.acik && !cz.foto.alindi;
      if (cz.bozuk > 0) html = `🔧 Bozuldu! ${3 - cz.bozuk}/3`;
      else if (fotoAcik) html = "📸 Dokun!";
      else if (calisiyor) html = `${cz.emoji}<i class="s3-bar"><i style="width:${Math.round((1 - cz.kalan / cz.sure) * 100)}%;background:#7b5ea7"></i></i>`;
      else if (bekleyen) html = `▶️ ${bekleyen}/${kap(cz)}${bekleyen >= kap(cz) ? " 🎉" : ""}`;
      else html = `${cz.emoji} ${cz.ad}${cz === gz ? " 🔥" : ""}`;
      cz.balon.set(html);
      cz.etiket?.guncelle(c);
      cz.balon.el.classList.toggle("hazir", cz.bozuk > 0 || fotoAcik || (!calisiyor && bekleyen > 0));
      cz.balon.el.classList.toggle("uyari", cz.bozuk > 0);
    }
    const u = bufeUrun();
    bufeBalon.set(bufeSirasi.length ? `👆 ${bufeSirasi.length} bekliyor${u ? "" : " · boş!"}` : u ? `${u.k === "patlamis" ? "🍿" : u.k === "ayran" ? "🥛" : "🥪"} ${u.adet}` : "🥪 boş!");
    bufeBalon.el.classList.toggle("hazir", bufeSirasi.length > 0 && !!u);
    bufeBalon.el.classList.toggle("uyari", !u);
    const durum = isl().veri.durum ?? 100;
    hud = kalanBugun() <= 0 && !cazibeler.some((x) => x.sira.length || x.binen.length) ? "Enerjin bitti ⚡ Mekan kendi halinde misafir almaya devam ediyor." :
      copler.length >= 5 ? `Yerler çöp doldu (${copler.length}) 🗑️ Dokunup topla, yoksa misafirlerin sabrı azalır.` :
      durum < 40 ? `Mekan yıprandı (%${Math.round(durum)}). Aşağıdan tamir ettir.` : !u ? "Büfe boş: ekmek, peynir, mısır, yoğurt iste." : "";
  });

  const guncelleSahne = async () => {
    for (const x of susler) x.o.visible = gv(x.tur) >= x.n;
    const aciklar = cazibeler.filter(acik);
    for (let i = 0; i < aciklar.length; i++) {
      if (i < gv("gorevli") && !aciklar[i].gorevli) {
        const k = await Karakter.yap(s, V.calisan, 1);
        k.obj.position.set(aciklar[i].x - 1.3, 0, aciklar[i].z + 1.6); k.bak(aciklar[i].x, aciklar[i].z + 3);
        aciklar[i].gorevli = k;
      }
    }
    while (bufeciler.length < Math.max(1, gv("bufeci"))) {
      const k = await Karakter.yap(s, V.calisan, 1); k.obj.position.set(BUFE[0] - 0.75, 0, BUFE[1] + bufeciler.length * 0.6); k.bak(BUFE[0] + 2, BUFE[1]);
      bufeciler.push(k);
    }
  };
  await guncelleSahne();
  return {
    guncelle(y) { c = y; guncelleSahne(); },
    dur() {
      sil(); clearInterval(bufeGonder);
      for (const [urun, n] of Object.entries(bufeBekleyen)) if (n > 0) c.sessiz("etkinlik", { kisi: 0, bufe: Math.min(n, 4), urun, bonus: 0 }).catch(() => {});
    },
    hud() {
      const g = gozde();
      const itibar = Number(isl().veri.itibar ?? 3);
      const afis = surpriz?.tur === "fisek" ? (sinema ? "🎬 Gala gecesi hazır! Kutuya dokun" : "🎆 Havai fişek hazır! Kutuya dokun") :
        surpriz?.tur === "kayip" ? `🧒 Kayıp çocuğu bul! ${Math.max(0, Math.ceil(surpriz.bitis - zaman))} sn` :
        surpriz?.tur === "unlu" ? "⭐ Ünlü konuk ve hayranları geldi!" : undefined;
      return {
        rozetler: [`💰 ${tl(isl().para)}`, `⚡ ${kalanBugun()}`, `😄 ${misafir} · ${tl(kazanc)}`,
          ...(kombo >= 2 ? [`🎉 Kombo ${kombo} ×${komboCarpan().toFixed(2)}`] : []),
          `⭐ İtibar ${itibar.toFixed(1)}`, `🎖️ Usta ${usta()}`,
          ...(g ? [`🔥 Gözde: ${g.emoji}`] : []), `🔧 %${Math.round(isl().veri.durum ?? 100)}`,
          ...(bufeSatis ? [`🍿 ${bufeSatis}`] : []), ...(copler.length ? [`🗑️ ${copler.length}`] : []), ...(kizgin ? [`😠 ${kizgin}`] : [])],
        mesaj: hud,
        afis: s.acik ? afis : undefined,
        ilerleme: { n: misafir, kombo: enIyiKombo, mukemmel },
      };
    },
  };
}
