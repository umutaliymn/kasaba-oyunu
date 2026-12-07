// Kasabanın low-poly 3D görünümü. Oyun durumuna göre binalar, evler, tarlalar ve kamyonlar değişir.
import * as THREE from "three";
import type { Durum, Rol } from "../api";
import { simdi } from "../ui";
import * as M from "./modeller";

// İşletme arsaları (x, z merkezleri) — yollar x=0 ve z=0 boyunca
const ARSA: Record<Rol, [number, number]> = {
  ciftlik: [-9, -9], belediye: [6, -6], depo: [-7, 6], market: [-7, 12], restoran: [6, 6], eglence: [13.5, 13.5],
};
const DOLU: [number, number, number, number][] = [ // x1, z1, x2, z2 — ev konmayacak alanlar
  [-18, -18, -2, -2], [2, -10, 10, -2], [-11, 3, -2, 16], [2, 2, 9, 10], [8, 8, 17, 17], [-1.5, -20, 1.5, 20], [-20, -1.5, 20, 1.5], [-20, -6.5, -14, 6.5],
];

// Her işletmenin ana yola bağlanan yan yolu: kapı noktası ve ana yoldaki kavşak.
// Ana yollar: x=0 (kuzey-güney) ve z=0 (doğu-batı).
const YAN_YOL: Record<Rol, { kapi: [number, number]; kavsak: [number, number] }> = {
  ciftlik: { kapi: [-9, -6.2], kavsak: [-9, 0] },
  belediye: { kapi: [6, -3.4], kavsak: [6, 0] },
  depo: { kapi: [-4.6, 6], kavsak: [0, 6] },
  market: { kapi: [-4.4, 12], kavsak: [0, 12] },
  restoran: { kapi: [3.4, 6], kavsak: [0, 6] },
  eglence: { kapi: [13.5, 10], kavsak: [13.5, 0] },
};
type Nokta = [number, number];
const KENAR: { kapi: Nokta; kavsak: Nokta } = { kapi: [-17.5, 0], kavsak: [-17.5, 0] }; // kasaba kapısındaki Gümrük

/** İki nokta arasında sadece yolları kullanan güzergah */
function guzergah(a: { kapi: Nokta; kavsak: Nokta }, b: { kapi: Nokta; kavsak: Nokta }): Nokta[] {
  const yol: Nokta[] = [a.kapi, a.kavsak];
  const ayniDikey = a.kavsak[0] === 0 && b.kavsak[0] === 0; // ikisi de x=0 yolunda
  const ayniYatay = a.kavsak[1] === 0 && b.kavsak[1] === 0; // ikisi de z=0 yolunda
  if (!ayniDikey && !ayniYatay) yol.push([0, 0]);
  yol.push(b.kavsak, b.kapi);
  return yol.filter((n, i) => i === 0 || n[0] !== yol[i - 1][0] || n[1] !== yol[i - 1][1]);
}

/** Sağ şeritte giden, uzunluğa göre eşit hızlı konum */
function yoldaKonum(yol: Nokta[], oran: number): { x: number; z: number; aci: number } {
  const boy = yol.slice(1).map((n, i) => Math.hypot(n[0] - yol[i][0], n[1] - yol[i][1]));
  let kalan = Math.max(0, Math.min(1, oran)) * boy.reduce((a, b) => a + b, 0);
  for (let i = 0; i < boy.length; i++) {
    if (kalan <= boy[i] || i === boy.length - 1) {
      const [ax, az] = yol[i], [bx, bz] = yol[i + 1];
      const f = boy[i] ? Math.min(1, kalan / boy[i]) : 1;
      const dx = (bx - ax) / (boy[i] || 1), dz = (bz - az) / (boy[i] || 1);
      return { x: ax + (bx - ax) * f - dz * 0.5, z: az + (bz - az) * f + dx * 0.5, aci: -Math.atan2(bz - az, bx - ax) };
    }
    kalan -= boy[i];
  }
  return { x: yol[0][0], z: yol[0][1], aci: 0 };
}

const TARLA_YER: [number, number][] = [
  [-16, -16.5], [-12.6, -16.5], [-9.2, -16.5], [-5.8, -16.5], [-16, -13.7], [-12.6, -13.7], [-9.2, -13.7], [-5.8, -13.7],
  [-16, -10.9], [-12.9, -10.9], [-16, -8.1], [-12.9, -8.1],
];

interface Hareketli { obj: THREE.Object3D; guncelle: (t: number) => void }

export class KasabaSahne {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.OrthographicCamera;
  aci = Math.PI / 4;
  zoom = 1;
  dinamik = new THREE.Group();
  hareketliler: Hareketli[] = [];
  tiklanabilir: { obj: THREE.Object3D; rol: Rol }[] = [];
  evYerleri: [number, number][] = [];
  sonImza = "";
  calisiyor = true;
  private kare = 0;
  private tik?: (r: Rol) => void;

  constructor(private canvas: HTMLCanvasElement, tik?: (r: Rol) => void) {
    this.tik = tik;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
    this.scene.background = new THREE.Color(0xbfe3f2);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x8cc66d, 1.6);
    this.scene.add(hemi);
    const gunes = new THREE.DirectionalLight(0xfff2d6, 2.2);
    gunes.position.set(15, 25, 10);
    gunes.castShadow = true;
    gunes.shadow.mapSize.set(1024, 1024);
    const sc = gunes.shadow.camera; sc.left = -25; sc.right = 25; sc.top = 25; sc.bottom = -25; sc.far = 80;
    this.scene.add(gunes);

    this.sabitleriKur();
    this.scene.add(this.dinamik);
    this.evYerleriniHesapla();
    this.boyutla();
    this.kontroller();
    this.renderer.setAnimationLoop((t) => this.ciz(t));
  }

  private sabitleriKur() {
    const zemin = new THREE.Mesh(new THREE.BoxGeometry(42, 1, 42), M.mat(M.R.cimen));
    zemin.position.y = -0.5; zemin.receiveShadow = true;
    this.scene.add(zemin);
    const kenar = new THREE.Mesh(new THREE.BoxGeometry(42.4, 1.6, 42.4), M.mat(M.R.toprak));
    kenar.position.y = -1.3; this.scene.add(kenar);
    // yollar
    // tek giriş: doğu-batı yolu batıdaki kasaba kapısından girer; diğer uçlar kasabanın içinde biter
    for (const [w, d, x, z] of [[36.5, 2.2, -3, 0], [2.2, 27, 0, 0.5]]) {
      const y = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), M.mat(M.R.yol));
      y.position.set(x, 0.03, z); y.receiveShadow = true; this.scene.add(y);
    }
    this.kapiKur();
    // işletmelere giden yan yollar
    for (const { kapi, kavsak } of Object.values(YAN_YOL)) {
      const w = Math.abs(kapi[0] - kavsak[0]) || 1.4, dd = Math.abs(kapi[1] - kavsak[1]) || 1.4;
      const y = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.05, dd + 0.7), M.mat(M.R.yol));
      y.position.set((kapi[0] + kavsak[0]) / 2, 0.025, (kapi[1] + kavsak[1]) / 2); y.receiveShadow = true; this.scene.add(y);
    }
    for (let i = -19; i <= 19; i += 2.5) {
      if (Math.abs(i) < 2) continue;
      if (i < 14) this.scene.add(M.kutu(1, 0.01, 0.12, M.R.yolCizgi, i, 0.06, 0));
      if (Math.abs(i - 0.5) < 13) this.scene.add(M.kutu(0.12, 0.01, 1, M.R.yolCizgi, 0, 0.06, i));
    }
    // meydan
    const meydan = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.08, 16), M.mat(M.R.krem));
    meydan.position.y = 0.05; this.scene.add(meydan);
    this.scene.add(M.silindir(0.5, 0.5, M.R.gri, 0, 0, 0, 8));
    this.scene.add(M.silindir(0.35, 0.3, M.R.mavi, 0, 0.5, 0, 8));
    // kenardaki ağaçlar
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 19 + Math.random() * 1.2;
      const x = Math.max(-20.3, Math.min(20.3, Math.cos(a) * r * 1.2));
      const z = Math.max(-20.3, Math.min(20.3, Math.sin(a) * r * 1.2));
      if (x < -14 && Math.abs(z) < 6) continue; // kapı ve gümrük alanı
      this.scene.add(M.agac(x, z, 0.8 + Math.random() * 0.5));
    }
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

  yakinlas(k: number) { this.zoom = Math.max(0.8, Math.min(3, this.zoom * k)); this.boyutla(); }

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
        this.zoom = Math.max(0.8, Math.min(3, zoomBas * Math.hypot(a.x - b.x, a.y - b.y) / pinchBas));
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
      if (t) { this.tik(t.rol); return; }
      o = o.parent;
    }
  }

  // Oyun durumu değişince dinamik nesneleri yeniden kur
  guncelle(d: Durum) {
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
    yerlestir("ciftlik", M.ahir(I.ciftlik.seviye), 0);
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
    for (let i = 0; i < Math.min(hayvan.inek ?? 0, 8); i++) hayvanEkle(M.inek(), i);
    for (let i = 0; i < Math.min(hayvan.tavuk ?? 0, 14); i++) hayvanEkle(M.tavuk(), i + 10);

    // Depo ve park halindeki kamyonlar
    yerlestir("depo", M.depoBinasi(I.depo.seviye), Math.PI / 2);
    // Kamyonlar: aynı anda yola çıkan siparişler aynı kamyondadır (teslim zamanı aynı).
    // Depo'dan çıkar → satıcılardan malı alır → alıcılara bırakır → boş olarak Depo'ya döner. Hep yollardan.
    // Dış nakliye ve Gümrük malları kasabaya batıdaki yoldan girer, sonra geri çıkar.
    const kamyonSure = (d.ayar.kamyon_dk ?? 20) * 60000;
    const donusSure = kamyonSure * 0.5;
    const an = simdi();
    type Sefer = { depo: boolean; teslim: number; hazir: number; saticilar: Nokta[][]; alicilar: { kapi: Nokta; kavsak: Nokta }[]; kaynaklar: { kapi: Nokta; kavsak: Nokta }[] };
    const seferler = new Map<string, Sefer>();
    for (const s of d.siparisler) {
      if (!s.teslim_zaman) continue;
      const teslim = new Date(s.teslim_zaman).getTime();
      const yolda = s.durum === "yolda";
      const donuyor = s.durum === "teslim" && an - teslim < donusSure && an >= teslim;
      if (!yolda && !donuyor) continue;
      const depo = s.nakliye === "depo";
      const anahtar = (depo ? "d" : "x" + s.id) + s.teslim_zaman;
      const sf = seferler.get(anahtar) ?? { depo, teslim, hazir: new Date(s.hazir_zaman ?? s.teslim_zaman).getTime(), saticilar: [], alicilar: [], kaynaklar: [] };
      const kaynak = s.satici ? YAN_YOL[s.satici] : KENAR;
      if (!sf.kaynaklar.includes(kaynak)) sf.kaynaklar.push(kaynak);
      const alici = s.alici === "gumruk" ? KENAR : YAN_YOL[s.alici] ?? YAN_YOL.market;
      if (!sf.alicilar.includes(alici)) sf.alicilar.push(alici);
      seferler.set(anahtar, sf);
    }
    let disaridaDepo = 0;
    [...seferler.values()].slice(0, 8).forEach((sf, i) => {
      const k = M.kamyon(sf.depo ? M.R.mavi : M.R.kirmizi);
      const baslangic = sf.depo ? YAN_YOL.depo : sf.kaynaklar[0];
      const duraklar = [baslangic, ...sf.kaynaklar.filter((x) => x !== baslangic), ...sf.alicilar];
      const gidis: Nokta[] = [duraklar[0].kapi];
      for (let n = 1; n < duraklar.length; n++) gidis.push(...guzergah(duraklar[n - 1], duraklar[n]).slice(1));
      const son = duraklar[duraklar.length - 1];
      const donus = guzergah(son, sf.depo ? YAN_YOL.depo : KENAR);
      const toplam = sf.depo ? kamyonSure : Math.max(kamyonSure, sf.teslim - sf.hazir);
      if (sf.depo) disaridaDepo++;
      this.dinamik.add(k);
      this.hareketliler.push({
        obj: k,
        guncelle: () => {
          const t = simdi();
          const p = t < sf.teslim ? yoldaKonum(gidis, 1 - (sf.teslim - t) / toplam - i * 0.004) : yoldaKonum(donus, (t - sf.teslim) / donusSure);
          k.visible = t < sf.teslim + donusSure;
          k.position.set(p.x, 0, p.z);
          k.rotation.y = p.aci;
        },
      });
    });
    const bosKamyon = Math.max(0, I.depo.seviye - disaridaDepo);
    for (let i = 0; i < Math.min(bosKamyon, 5); i++) {
      const k = M.kamyon(); k.position.set(-2.4 - i * 1.3, 0, 4.3); k.rotation.y = Math.PI / 2; this.dinamik.add(k);
    }

    // Market, Restoran, Eğlence
    yerlestir("market", M.market(I.market.seviye), Math.PI / 2);
    yerlestir("restoran", M.restoran(I.restoran.seviye), -Math.PI / 2 + Math.PI);
    const mekan = I.eglence.veri.mekan;
    const eg = yerlestir("eglence", mekan === "lunapark" ? M.lunapark(I.eglence.seviye) : mekan === "sinema" ? M.sinema(I.eglence.seviye) : M.insaat(), Math.PI);
    eg.traverse((o) => {
      if (o.userData.doner) this.hareketliler.push({ obj: o, guncelle: (t) => {
        o.rotation.z = t / 4000;
        o.children.forEach((c) => { if (c.userData.kabin) c.rotation.z = -o.rotation.z; });
      } });
      if (o.userData.atli) this.hareketliler.push({ obj: o, guncelle: (t) => { o.rotation.y = t / 1500; } });
    });

    // Belediye ve hizmet binaları
    yerlestir("belediye", M.belediyeBinasi(), Math.PI);
    for (let i = 0; i < Math.min(d.kasaba.hizmet, 12); i++) {
      const h = M.hizmetBinasi(i);
      h.position.set(3.5 + (i % 4) * 1.9, 0, -9.5 - Math.floor(i / 4) * 2.2 + 0);
      if (i >= 4) h.position.set(12 + ((i - 4) % 4) * 1.9, 0, -4 - Math.floor((i - 4) / 4) * 2.4);
      this.dinamik.add(h);
      this.tiklanabilir.push({ obj: h, rol: "belediye" });
    }

    // Konutlar: her konut bloğu 70 kişilik; nüfus doluluğuna göre ev sayısı
    const evSayisi = Math.min(this.evYerleri.length, d.kasaba.konut * 3);
    const dolu = Math.ceil(evSayisi * Math.min(1, d.kasaba.nufus / Math.max(d.kasaba.konut_kap, 1)));
    const renkler = [M.R.krem, M.R.beyaz, 0xf0d9b5, 0xe8c9a8, 0xd8e2dc];
    const catilar = [M.R.kirmizi, M.R.turuncu, M.R.kahve, M.R.kirmizi];
    for (let i = 0; i < evSayisi; i++) {
      const [x, z] = this.evYerleri[i];
      const e = i > 18 && i % 3 === 0 ? M.apartman(2 + (i % 2), renkler[i % renkler.length]) : M.ev(renkler[i % renkler.length], catilar[i % catilar.length]);
      e.position.set(x, 0, z);
      e.rotation.y = Math.abs(x) > Math.abs(z) ? (x > 0 ? -Math.PI / 2 : Math.PI / 2) : z > 0 ? Math.PI : 0;
      if (i >= dolu) e.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = M.mat(0xcfc6b4); });
      this.dinamik.add(e);
      this.tiklanabilir.push({ obj: e, rol: "belediye" });
    }

    // Yürüyen vatandaşlar
    const kisi = Math.min(36, Math.round(d.kasaba.nufus / 10));
    const giysi = [M.R.kirmizi, M.R.mavi, M.R.sari, M.R.yesil, M.R.mor, M.R.turuncu, M.R.pembe];
    for (let i = 0; i < kisi; i++) {
      const p = M.insan(giysi[i % giysi.length]);
      const yatay = i % 2 === 0, serit = (i % 4 < 2 ? 1 : -1) * 1.4, hiz = 0.0006 + Math.random() * 0.0005, faz = Math.random() * 1000;
      this.dinamik.add(p);
      this.hareketliler.push({
        obj: p,
        guncelle: (t) => {
          const u = ((t * hiz + faz) % 36) - 18;
          const yon = Math.floor((t * hiz + faz) / 36) % 2 === 0 ? 1 : -1;
          const v = yon * u;
          if (yatay) { p.position.set(v, 0, serit); p.rotation.y = yon > 0 ? Math.PI / 2 : -Math.PI / 2; }
          else { p.position.set(serit, 0, v); p.rotation.y = yon > 0 ? 0 : Math.PI; }
          p.position.y = Math.abs(Math.sin(t / 120 + faz)) * 0.04;
        },
      });
    }

    // Mutluluk havayı etkiler
    const m = d.kasaba.mutluluk / 100;
    (this.scene.background as THREE.Color).setRGB(0.55 + 0.2 * m, 0.7 + 0.19 * m, 0.8 + 0.15 * m);
  }

  private ciz(t: number) {
    if (!this.calisiyor || document.visibilityState !== "visible") return;
    this.kare++;
    for (const h of this.hareketliler) h.guncelle(t);
    this.renderer.render(this.scene, this.camera);
  }

  kapat() {
    this.calisiyor = false;
    this.renderer.setAnimationLoop(null);
    window.removeEventListener("resize", this.boyutlaBagli);
    this.renderer.dispose();
  }
}
