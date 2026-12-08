import { enerjiBirim } from "../enerji";
// Eğlence 3D oyunu: ziyaretçiler gişeden girer, istedikleri oyuncağın/salonun sırasına geçer.
// Oyuncağa dokun → tur başlar (tam dolu tur %25 bonus). Çıkanlar büfeye uğrar.
// Lunaparkta oyuncaklar ara sıra bozulur: dokun, tamir et. Görevli tutarsan turları kendileri başlatır.
import * as THREE from "three";
import type { Ctx } from "../app";
import { tl } from "../ui";
import { gelisimSeviye } from "../ekranlar/gelisim";
import { Balon, Karakter, Sahne3D, V, model, onyukle, rastgele } from "./motor";
import { Gonderici, type RolOyunu } from "./OyunEkrani";

interface Cazibe {
  ad: string; emoji: string; kap: number; sn: number; x: number; z: number;
  kok: THREE.Group; donen?: THREE.Object3D; kabinler?: THREE.Object3D[]; koltuklar?: [number, number][]; perde?: THREE.Mesh;
  sira: Ziyaretci[]; binen: Ziyaretci[]; kalan: number; bozuk: boolean; bekleme: number; balon: Balon; gorevli?: Karakter;
}
interface Ziyaretci { k: Karakter; c: Cazibe; balon: Balon; durum: "geliyor" | "sirada" | "biniyor" | "cikiyor"; sabir: number }
const KAPI: [number, number] = [3.6, 7.6];
const BUFE: [number, number] = [-3.0, 5.0];
const SABIR = 35;

export async function eglenceKur(s: Sahne3D, c0: Ctx, uyar: (m: string) => void): Promise<RolOyunu> {
  let c = c0;
  const isl = () => c.d.isletmeler.eglence;
  const gv = (a: string) => gelisimSeviye(c, "eglence", a);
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
  // çit ve ışıklar
  for (let x = -4.6; x <= 4.6; x += 1) { const f = await model(V.doga("fence_simple"), 0.42, 1); f.position.set(x, 0, -5.8); s.scene.add(f); }
  for (const x of [-4.2, -1.4, 1.4]) { const l = await model(V.bayram("lantern"), 1.6); l.position.set(x, 0, 7.4); s.scene.add(l); }
  const gise = await model(V.oyun("ticket-machine"), 1.2); gise.position.set(KAPI[0] - 1.1, 0, KAPI[1] - 0.6); s.scene.add(gise);
  const tabelaKok = new THREE.Object3D(); tabelaKok.position.set(KAPI[0], 0, KAPI[1]); s.scene.add(tabelaKok);
  s.balon(tabelaKok, sinema ? "🎬 SİNEMA" : "🎡 LUNAPARK", 1.9, "s3-etiket s3-tabela");

  // ---------- Cazibeler
  const cazibeler: Cazibe[] = [];
  const yap = async (ad: string, emoji: string, kap: number, sn: number, x: number, z: number) => {
    const kok = new THREE.Group(); kok.position.set(x, 0, z); s.scene.add(kok);
    const cz: Cazibe = { ad, emoji, kap, sn, x, z, kok, sira: [], binen: [], kalan: 0, bozuk: false, bekleme: 0, balon: s.balon(kok, "", 2.6, "s3-balon s3-kucuk", () => cazibeTik(cz)) };
    s.tikla(kok, () => cazibeTik(cz));
    cazibeler.push(cz);
    return cz;
  };
  const renkli = (r: number) => new THREE.MeshStandardMaterial({ color: r, roughness: 0.6 });
  if (!sinema) {
    // Atlıkarınca
    const a = await yap("Atlıkarınca", "🎠", 6, 6, -2.4, -3.0);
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
    // Dönme dolap
    const d = await yap("Dönme dolap", "🎡", 8, 9, 2.3, -3.4);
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
    // Tren
    const t = await yap("Neşeli tren", "🚂", 6, 7, 0.2, 1.4);
    const ray = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.06, 6, 48), renkli(0x6b4a2f)); ray.rotation.x = Math.PI / 2; ray.position.y = 0.06; t.kok.add(ray);
    const ray2 = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.05, 6, 48), renkli(0x6b4a2f)); ray2.rotation.x = Math.PI / 2; ray2.position.y = 0.06; t.kok.add(ray2);
    const tren = new THREE.Group(); t.kok.add(tren); t.donen = tren;
    const lok = await model(V.bayram("train-locomotive"), 0.55); lok.position.set(1.45, 0.05, 0); tren.add(lok);
    for (let i = 1; i <= 3; i++) {
      const v = await model(V.bayram("train-wagon"), 0.4); const aci = -i * 0.55;
      v.position.set(Math.cos(aci) * 1.45, 0.05, Math.sin(aci) * 1.45); v.rotation.y = -aci; tren.add(v);
    }
    lok.rotation.y = 0;
  } else {
    // Sinema salonları: perde + koltuk sıraları
    const salonlar: [string, string, number, number][] = [["Aksiyon", "🦸", -2.8, -2.4], ["Komedi", "😂", 0.1, -2.4], ["Korku", "👻", 2.9, -2.4]];
    for (const [ad, em, x, z] of salonlar) {
      const cz = await yap(ad, em, 8, 10, x, z);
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
  const bufeBalon = s.balon(bufe, "", 1.3, "s3-balon s3-kucuk");
  const bufeci = await Karakter.yap(s, V.calisan, 1); bufeci.obj.position.set(BUFE[0] - 0.75, 0, BUFE[1]); bufeci.bak(BUFE[0] + 2, BUFE[1]);
  // gelişim süsleri: reklam/kapasite ile oyun makineleri ve ışıklar
  const susler: { tur: string; n: number; o: THREE.Object3D }[] = [];
  const makineler = ["arcade-machine", "claw-machine", "basketball-game", "pinball", "dance-machine", "air-hockey", "prize-wheel", "arcade-machine"];
  for (let i = 0; i < makineler.length; i++) {
    const o = await model(V.oyun(makineler[i]), 1.0); o.position.set(-4.1 + (i % 4) * 0.0, 0, 0.6 + i * 0.75); o.rotation.y = Math.PI / 2;
    if (i >= 4) { o.position.set(4.1, 0, -1.2 + (i - 4) * 0.8); o.rotation.y = -Math.PI / 2; }
    o.visible = false; s.scene.add(o); susler.push({ tur: i % 2 ? "reklam" : "koltuk", n: Math.floor(i / 2) + 1, o });
  }
  for (let i = 0; i < 4; i++) { const l = await model(V.bayram("lights-colored"), 0.25, 1.4); l.position.set(-3 + i * 2, 1.6, -5.7); l.visible = false; s.scene.add(l); susler.push({ tur: "bufe", n: i + 1, o: l }); }

  // ---------- Sunucu
  let kazanc = 0, misafir = 0, kizgin = 0, bonusTur = 0;
  let yolda = 0;
  type Etkinlik = { kisi: number; bufe: number; urun: string; bonus: number };
  const gonderici = new Gonderici<Etkinlik>((e) => c.sessiz("etkinlik", e), /yetişemiyor/, (m) => uyar(m), 2500);
  const kapasite = () => c.d.ayar.eglence_canli ?? Math.floor(c.d.ayar.mekanlar[mekan].kapasite * c.d.ayar.eglence_sv[isl().seviye] * (1 + 0.1 * gv("koltuk")));
  const kalanBugun = () => enerjiBirim(c, "eglence", yolda + gonderici.ogeler.reduce((t, e) => t + e.kisi, 0));
  const bilet = () => c.d.ayar.mekanlar[mekan].bilet * (isl().veri.bilet ?? 1);
  const stok = (m: string) => ((isl().stok as Record<string, number>)[m] ?? 0);
  const bufeUrun = () => {
    const b = c.d.ayar.bufe as Record<string, { ad: string; fiyat: number; malzeme: Record<string, number> }>;
    const ayrilan = gonderici.ogeler.reduce((t, e) => t + e.bufe, 0);
    return Object.entries(b).map(([k, v]) => ({ k, v, adet: Math.floor(Math.min(...Object.entries(v.malzeme).map(([m, n]) => stok(m) / n)) - ayrilan) }))
      .filter((x) => x.adet > 0).sort((a, b) => b.adet - a.adet)[0];
  };

  function cazibeTik(cz: Cazibe) {
    if (cz.bozuk) {
      cz.bozuk = false; s.ucanYazi(cz.kok.position.clone().setY(2), "🔧 Tamir!");
      return;
    }
    if (cz.kalan > 0) return uyar(`${cz.ad} çalışıyor.`);
    const hazir = cz.sira.filter((z) => z.durum === "sirada");
    if (!hazir.length) return uyar(`${cz.ad} için sırada kimse yok.`);
    baslat(cz);
  }

  function baslat(cz: Cazibe) {
    const binen = cz.sira.filter((z) => z.durum === "sirada").slice(0, cz.kap);
    cz.sira = cz.sira.filter((z) => !binen.includes(z));
    cz.binen = binen; cz.kalan = cz.sn; cz.bekleme = 0;
    binen.forEach((z, n) => {
      z.durum = "biniyor"; z.balon.set(cz.emoji); z.balon.el.style.visibility = "hidden";
      if (cz.koltuklar) {
        const [kx, kz] = cz.koltuklar[n % cz.koltuklar.length];
        z.k.git([[kx, kz + 0.6], [kx, kz]], () => { z.k.obj.rotation.y = Math.PI; z.k.oynat("sit"); });
      } else z.k.obj.visible = false;
    });
    siraDiz(cz);
  }

  function bitir(cz: Cazibe) {
    const dolu = cz.binen.length >= cz.kap;
    const urun = bufeUrun();
    const bufeAlan = urun ? Math.min(urun.adet, Math.round(cz.binen.length * c.d.ayar.bufe_oran * (1 + 0.1 * gv("bufe")) + Math.random())) : 0;
    const e: Etkinlik = { kisi: cz.binen.length, bufe: bufeAlan, urun: urun?.k ?? "tost", bonus: dolu ? 0.25 : 0 };
    const tutar = e.kisi * bilet() * (1 + e.bonus) + (urun ? bufeAlan * urun.v.fiyat : 0);
    kazanc += tutar; misafir += e.kisi; if (dolu) bonusTur++;
    gonderici.ekle(e); yolda -= e.kisi;
    s.ucanYazi(cz.kok.position.clone().setY(2.4), `+${tl(tutar)}${dolu ? " 🎉" : ""}`);
    cz.binen.forEach((z, n) => {
      z.k.obj.visible = true; z.k.oynat("idle"); z.durum = "cikiyor";
      z.balon.el.style.visibility = ""; z.balon.set(n < bufeAlan ? `${urun ? "🍿" : ""}😄` : "😄");
      z.k.obj.position.set(cz.x + (Math.random() - 0.5), 0, cz.z + 1.6);
      const yol: [number, number][] = n < bufeAlan ? [[BUFE[0] + 0.9, BUFE[1] + (n % 3) * 0.4 - 0.4], [0, 7.0], [KAPI[0], 7.0], [KAPI[0], 11]] : [[cz.x, 6.6], [KAPI[0], 7.0], [KAPI[0], 11]];
      z.k.git(yol, () => { s.scene.remove(z.k.obj); z.k.sil(); s.balonSil(z.balon); });
    });
    cz.binen = [];
    // lunaparkta yıpranma: ara sıra bozulur
    if (!sinema && Math.random() < 0.12 * (1 - 0.12 * gv("bakim"))) cz.bozuk = true;
  }

  function siraDiz(cz: Cazibe) {
    cz.sira.forEach((z, n) => {
      const hx = cz.x + 1.0 - (n % 4) * 0.55, hz = cz.z + (sinema ? 2.4 : 2.0) + Math.floor(n / 4) * 0.6;
      z.k.git([[hx, hz]], () => { z.k.bak(cz.x, cz.z); if (z.durum === "geliyor") z.durum = "sirada"; });
    });
  }

  async function gelsin() {
    if (!s.acik || kalanBugun() <= 0) return;
    const cz = rastgele(cazibeler);
    if (cz.sira.length >= cz.kap * 1.5) return;
    yolda++;
    const k = await Karakter.yap(s, rastgele(V.kisi), 1);
    k.obj.position.set(KAPI[0], 0, 11); k.hiz = 2.6;
    const z: Ziyaretci = { k, c: cz, durum: "geliyor", sabir: SABIR, balon: s.balon(k.obj, cz.emoji, 1.2, "s3-balon s3-kucuk") };
    cz.sira.push(z);
    k.git([KAPI, [KAPI[0], 6.6], [cz.x + 1.2, 6.6]], () => siraDiz(cz));
  }

  // ---------- Her kare
  let sonraki = 0.5, hud = "";
  const sil = s.her((dt, t) => {
    sonraki -= dt;
    if (sonraki <= 0) { sonraki = (2.2 - Math.min(1, gv("reklam") * 0.08)) * (0.6 + Math.random() * 0.8); gelsin(); }
    for (const cz of cazibeler) {
      const calisiyor = cz.kalan > 0 && !cz.bozuk;
      if (calisiyor) {
        cz.kalan -= dt;
        if (cz.donen) {
          if (cz.ad === "Dönme dolap") { cz.donen.rotation.z += dt * 0.6; cz.kabinler?.forEach((k) => (k.rotation.z = -cz.donen!.rotation.z)); }
          else cz.donen.rotation.y += dt * (cz.ad === "Neşeli tren" ? 1.6 : 1.2);
        }
        if (cz.perde) (cz.perde.material as THREE.MeshStandardMaterial).emissive.setHSL((t * 0.15 + cz.x) % 1, 0.6, 0.35 + 0.1 * Math.sin(t * 5));
        if (cz.kalan <= 0) bitir(cz);
      } else if (cz.perde) (cz.perde.material as THREE.MeshStandardMaterial).emissive.setRGB(0.05, 0.05, 0.05);
      // sabır
      for (const z of [...cz.sira]) {
        if (z.durum !== "sirada") continue;
        z.sabir -= dt;
        if (z.sabir <= 0) {
          kizgin++; yolda--; cz.sira = cz.sira.filter((x) => x !== z); z.durum = "cikiyor"; z.balon.set("😠");
          z.k.git([[z.k.obj.position.x, 6.6], [KAPI[0], 7.0], [KAPI[0], 11]], () => { s.scene.remove(z.k.obj); z.k.sil(); s.balonSil(z.balon); });
          siraDiz(cz);
        } else z.balon.set(`${cz.emoji}${z.sabir < SABIR * 0.35 ? "😤" : ""}`);
      }
      const bekleyen = cz.sira.filter((z) => z.durum === "sirada").length;
      // görevli: sıra dolunca ya da 8 sn bekleyince kendisi başlatır
      const idx = cazibeler.indexOf(cz);
      if (!calisiyor && !cz.bozuk && bekleyen && idx < gv("gorevli")) {
        cz.bekleme += dt;
        if (bekleyen >= cz.kap || cz.bekleme > 8) baslat(cz);
      }
      let html = "";
      if (cz.bozuk) html = "🔧 Bozuldu!";
      else if (calisiyor) html = `${cz.emoji}<i class="s3-bar"><i style="width:${Math.round((1 - cz.kalan / cz.sn) * 100)}%;background:#7b5ea7"></i></i>`;
      else if (bekleyen) html = `▶️ ${bekleyen}/${cz.kap}${bekleyen >= cz.kap ? " 🎉" : ""}`;
      else html = `${cz.emoji} ${cz.ad}`;
      cz.balon.set(html);
      cz.balon.el.classList.toggle("hazir", cz.bozuk || (!calisiyor && bekleyen > 0));
      cz.balon.el.classList.toggle("uyari", cz.bozuk);
    }
    const u = bufeUrun();
    bufeBalon.set(u ? `${u.k === "patlamis" ? "🍿" : u.k === "ayran" ? "🥛" : "🥪"} ${u.adet}` : "🥪 boş!");
    bufeBalon.el.classList.toggle("uyari", !u);
    const durum = isl().veri.durum ?? 100;
    hud = kalanBugun() <= 0 && !cazibeler.some((x) => x.sira.length || x.binen.length) ? "Enerjin bitti ⚡ Mekan kendi halinde misafir almaya devam ediyor." :
      durum < 40 ? `Mekan yıprandı (%${Math.round(durum)}). Aşağıdan tamir ettir.` : !u ? "Büfe boş: ekmek, peynir, mısır, yoğurt iste." : "";
  });

  const guncelleSahne = async () => {
    for (const x of susler) x.o.visible = gv(x.tur) >= x.n;
    for (let i = 0; i < cazibeler.length; i++) {
      if (i < gv("gorevli") && !cazibeler[i].gorevli) {
        const k = await Karakter.yap(s, V.calisan, 1);
        k.obj.position.set(cazibeler[i].x - 1.3, 0, cazibeler[i].z + 1.6); k.bak(cazibeler[i].x, cazibeler[i].z + 3);
        cazibeler[i].gorevli = k;
      }
    }
  };
  await guncelleSahne();
  return {
    guncelle(y) { c = y; guncelleSahne(); },
    dur() { sil(); },
    hud() {
      return {
        rozetler: [`💰 ${tl(isl().para)}`, `⚡ ${kalanBugun()} misafirlik enerji`, `😄 ${misafir} misafir · ${tl(kazanc)}`, `🔧 %${Math.round(isl().veri.durum ?? 100)}`,
          ...(bonusTur ? [`🎉 ${bonusTur} dolu tur`] : []), ...(kizgin ? [`😠 ${kizgin}`] : [])],
        mesaj: hud,
      };
    },
  };
}
