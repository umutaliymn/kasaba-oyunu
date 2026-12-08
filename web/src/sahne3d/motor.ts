// Rol oyunlarının ortak 3D motoru: hazır CC0 modeller (Kenney, KayKit, Styloo), izometrik kamera,
// yürüyen/oturan karakterler, dokunma ve modellerin üstünde HTML balonlar.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as iskeletKlonla } from "three/examples/jsm/utils/SkeletonUtils.js";

const BAZ = import.meta.env.BASE_URL + "varlik/";
const yukleyici = new GLTFLoader();
const onbellek = new Map<string, Promise<GLTF>>();

export function gltf(yol: string): Promise<GLTF> {
  let p = onbellek.get(yol);
  if (!p) {
    p = yukleyici.loadAsync(BAZ + yol);
    onbellek.set(yol, p);
  }
  return p;
}

/** Modeli yükler, kopyalar; yukseklik verilirse o boyuta ölçekler ve tabanını y=0'a oturtur */
export async function model(yol: string, yukseklik?: number, genislik?: number): Promise<THREE.Object3D> {
  const g = await gltf(yol);
  const ic = iskeletKlonla(g.scene);
  ic.traverse((m) => {
    const me = m as THREE.Mesh;
    if (me.isMesh) { me.castShadow = true; me.receiveShadow = true; }
  });
  const dis = new THREE.Group();
  dis.add(ic);
  if (yukseklik || genislik) {
    const kutu = new THREE.Box3().setFromObject(ic);
    const b = kutu.getSize(new THREE.Vector3());
    let s = 1;
    if (yukseklik) s = yukseklik / Math.max(b.y, 0.001);
    if (genislik) s = yukseklik ? Math.min(s, genislik / Math.max(b.x, b.z, 0.001)) : genislik / Math.max(b.x, b.z, 0.001);
    ic.scale.multiplyScalar(s);
    const k2 = new THREE.Box3().setFromObject(ic);
    const mrk = k2.getCenter(new THREE.Vector3());
    ic.position.set(-mrk.x, -k2.min.y, -mrk.z);
  }
  dis.userData.animasyonlar = g.animations;
  return dis;
}

/** Aynı modelden önceden yükleme (sahne açılmadan beklemek için) */
export function onyukle(yollar: string[]) { return Promise.all(yollar.map((y) => gltf(y).catch(() => null))); }

export const V = {
  // insanlar
  kisi: ["female-a", "female-b", "female-c", "female-d", "male-a", "male-b", "male-c", "male-d"].map((k) => `kenney-mini-characters/character-${k}.glb`),
  calisan: "kenney-mini-market/character-employee.glb",
  oyuncu: "kenney-mini-arcade/character-gamer.glb",
  // restoran
  r: (ad: string) => `kaykit-restaurant/${ad}.gltf`,
  yemek: (ad: string) => `kenney-food-kit/${ad}.glb`,
  market: (ad: string) => `kenney-mini-market/${ad}.glb`,
  ciftlik: (ad: string) => `cozy-farm/${ad}.glb`,
  hayvan: (ad: string) => `kenney-cube-pets/animal-${ad}.glb`,
  arac: (ad: string) => `kenney-car-kit/${ad}.glb`,
  oyun: (ad: string) => `kenney-mini-arcade/${ad}.glb`,
  doga: (ad: string) => `kenney-nature-kit/${ad}.glb`,
  bayram: (ad: string) => `kenney-holiday-kit/${ad}.glb`,
  sehir: (ad: string) => `kaykit-city-builder/${ad}.gltf`,
};

type Guncelle = (dt: number, t: number) => void;

export interface SahneAyar { merkez?: [number, number]; boy?: number; aci?: number; egim?: number; zemin?: number; gok?: number; disari?: boolean; }


/** Ortak görsel kalite: yumuşak gölge, film benzeri ton, hafif ortam yansıması (modeller daha hacimli görünür) */
export function gorselKalite(renderer: THREE.WebGLRenderer, scene: THREE.Scene, ortam = 0.12, ton = true) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // önceki renkler korunur: rol sahnelerinde eski ton ayarı, kasabada ton eşleme yok
  renderer.toneMapping = ton ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.0;
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = ortam;
    pm.dispose();
  } catch { /* eski cihaz: ortam yansıması olmadan devam */ }
}

export class Sahne3D {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.OrthographicCamera;
  katman: HTMLDivElement;
  /** Vardiya açık mı: kapalıyken yeni müşteri gelmez (kapasiteli roller) */
  acik = true;
  private guncelleyiciler = new Set<Guncelle>();
  private tiklar: { obj: THREE.Object3D; fn: () => void }[] = [];
  private balonlar = new Set<Balon>();
  private saat = new THREE.Timer();
  private calisiyor = true;
  private ray = new THREE.Raycaster();
  private boy: number;
  private merkez: THREE.Vector3;
  private yon: THREE.Vector3;
  private gozlem: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, katman: HTMLDivElement, ayar: SahneAyar = {}) {
    this.katman = katman;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    gorselKalite(this.renderer, this.scene);
    this.scene.background = new THREE.Color(ayar.gok ?? 0xbfe3f2);
    this.boy = ayar.boy ?? 12;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    const aci = ayar.aci ?? Math.PI / 4, egim = ayar.egim ?? 0.62;
    this.yon = new THREE.Vector3(Math.sin(aci) * Math.cos(egim), Math.sin(egim), Math.cos(aci) * Math.cos(egim));
    this.merkez = new THREE.Vector3(ayar.merkez?.[0] ?? 0, 0, ayar.merkez?.[1] ?? 0);
    this.kameraKoy();

    this.scene.add(new THREE.HemisphereLight(0xfff6e6, 0x8aa070, 1.4));
    const gunes = new THREE.DirectionalLight(0xffffff, 2.2);
    gunes.position.set(8, 16, 6);
    gunes.castShadow = true;
    gunes.shadow.mapSize.set(2048, 2048);
    const sk = gunes.shadow.camera as THREE.OrthographicCamera;
    sk.left = -20; sk.right = 20; sk.top = 20; sk.bottom = -20; sk.near = 1; sk.far = 60;
    gunes.shadow.bias = -0.0008;
    gunes.shadow.normalBias = 0.02;
    gunes.shadow.radius = 3;
    gunes.target.position.copy(this.merkez);
    this.scene.add(gunes, gunes.target);

    if (ayar.zemin !== undefined) {
      const z = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: ayar.zemin, roughness: 1 }));
      z.rotation.x = -Math.PI / 2; z.position.y = -0.01; z.receiveShadow = true;
      this.scene.add(z);
    }

    this.gozlem = new ResizeObserver(() => this.boyutla());
    this.gozlem.observe(canvas);
    this.boyutla();
    canvas.addEventListener("pointerup", this.dokun);
    this.renderer.setAnimationLoop(() => this.kare());
  }

  private kameraKoy() {
    this.camera.position.copy(this.merkez).addScaledVector(this.yon, 50);
    this.camera.lookAt(this.merkez);
  }

  boyutla() {
    const w = this.canvas.clientWidth || 300, h = this.canvas.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    const oran = w / h;
    // dar ekranda (telefon dik) sahneyi sığdırmak için yüksekliği arttır
    const yari = this.boy / 2 * Math.max(1, 1 / oran);
    this.camera.left = -yari * oran; this.camera.right = yari * oran; this.camera.top = yari; this.camera.bottom = -yari;
    this.camera.updateProjectionMatrix();
  }

  her(fn: Guncelle) { this.guncelleyiciler.add(fn); return () => this.guncelleyiciler.delete(fn); }

  tikla(obj: THREE.Object3D, fn: () => void) {
    this.tiklar.push({ obj, fn });
    return () => { this.tiklar = this.tiklar.filter((t) => t.obj !== obj); };
  }

  private dokun = (e: PointerEvent) => {
    const r = this.canvas.getBoundingClientRect();
    const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(p, this.camera);
    const hedefler = this.tiklar.filter((t) => t.obj.visible && t.obj.parent).map((t) => t.obj);
    const vur = this.ray.intersectObjects(hedefler, true)[0];
    if (!vur) return;
    let o: THREE.Object3D | null = vur.object;
    while (o) {
      const t = this.tiklar.find((x) => x.obj === o);
      if (t) { t.fn(); return; }
      o = o.parent;
    }
  };

  /** Dünya noktasının katman üzerindeki piksel konumu */
  ekranda(v: THREE.Vector3) {
    const p = v.clone().project(this.camera);
    return { x: (p.x + 1) / 2 * this.canvas.clientWidth, y: (1 - p.y) / 2 * this.canvas.clientHeight };
  }

  balon(hedef: THREE.Object3D, html: string, yukseklik = 1.6, sinif = "s3-balon", tik?: () => void): Balon {
    const b = new Balon(this, hedef, html, yukseklik, sinif, tik);
    this.balonlar.add(b);
    return b;
  }
  balonSil(b: Balon) { b.el.remove(); this.balonlar.delete(b); }

  /** Sahnede yükselip kaybolan yazı (+₺, ⭐ ...) */
  ucanYazi(konum: THREE.Vector3, metin: string, sinif = "s3-ucan") {
    const el = document.createElement("div");
    el.className = sinif; el.textContent = metin;
    this.katman.appendChild(el);
    const p = this.ekranda(konum);
    el.style.left = p.x + "px"; el.style.top = p.y + "px";
    setTimeout(() => el.remove(), 1300);
  }

  private mevsimNokta?: THREE.Points;
  private mevsimAd = "";
  private mevsimSil?: () => void;
  /** Açık hava sahnelerinde mevsim parçacıkları: ilkbaharda çiçek, sonbaharda yaprak, kışın kar */
  mevsim(m: string) {
    if (m === this.mevsimAd) return;
    this.mevsimAd = m;
    if (this.mevsimNokta) { this.scene.remove(this.mevsimNokta); this.mevsimNokta.geometry.dispose(); this.mevsimNokta = undefined; this.mevsimSil?.(); }
    const renk = { ilkbahar: 0xf6b6cf, sonbahar: 0xe08a2e, kis: 0xffffff }[m];
    if (!renk) return;
    const n = m === "kis" ? 260 : 90, B = this.boy * 1.3;
    const konum = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { konum[i * 3] = this.merkez.x + (Math.random() - 0.5) * B * 2; konum[i * 3 + 1] = Math.random() * 10; konum[i * 3 + 2] = this.merkez.z + (Math.random() - 0.5) * B * 2; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(konum, 3));
    const nokta = new THREE.Points(geo, new THREE.PointsMaterial({ color: renk, size: m === "kis" ? 0.12 : 0.16, transparent: true, opacity: 0.85 }));
    this.mevsimNokta = nokta; this.scene.add(nokta);
    this.mevsimSil = this.her((dt, t) => {
      const p = geo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - dt * (m === "kis" ? 1.2 : 0.9);
        if (y < 0) y += 10;
        p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t * 0.8 + i) * dt * 0.25);
      }
      p.needsUpdate = true;
    });
  }

  private kare() {
    if (!this.calisiyor) return;
    this.saat.update(); const dt = Math.min(0.1, this.saat.getDelta()), t = this.saat.getElapsed();
    for (const g of this.guncelleyiciler) g(dt, t);
    this.renderer.render(this.scene, this.camera);
    for (const b of this.balonlar) b.yerlestir();
  }

  dur() {
    this.calisiyor = false;
    this.renderer.setAnimationLoop(null);
    this.gozlem.disconnect();
    this.canvas.removeEventListener("pointerup", this.dokun);
    for (const b of this.balonlar) b.el.remove();
    this.balonlar.clear();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry && !m.userData.paylasimli) m.geometry.dispose();
    });
    this.renderer.dispose();
  }
}

export class Balon {
  el: HTMLDivElement;
  alta: boolean;
  private v = new THREE.Vector3();
  constructor(private s: Sahne3D, public hedef: THREE.Object3D, html: string, public yukseklik: number, sinif: string, tik?: () => void) {
    this.el = document.createElement("div");
    this.el.className = sinif;
    this.alta = sinif.includes("s3-alta");
    this.el.innerHTML = html;
    if (tik) { this.el.addEventListener("pointerup", (e) => { e.stopPropagation(); tik(); }); this.el.classList.add("tiklanir"); }
    s.katman.appendChild(this.el);
  }
  private olcu: [number, number] | null = null;
  set(html: string) { if (this.el.innerHTML !== html) { this.el.innerHTML = html; this.olcu = null; } }
  yerlestir() {
    this.hedef.getWorldPosition(this.v);
    this.v.y += this.yukseklik;
    const p = this.s.ekranda(this.v);
    // balon (ve üstündeki buton) ekranın dışına taşmasın: kenarlara yasla
    const W = this.s.katman.clientWidth, H = this.s.katman.clientHeight;
    if (!this.olcu || !this.olcu[0]) this.olcu = [this.el.offsetWidth, this.el.offsetHeight];
    const [w, h] = this.olcu;
    if (W && H && w) {
      p.x = Math.min(Math.max(p.x, w / 2 + 4), W - w / 2 - 4);
      p.y = this.alta ? Math.min(Math.max(p.y, 4), H - h - 4) : Math.min(Math.max(p.y, h + 4), H - 4);
    }
    this.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, ${this.alta ? "0" : "-100%"})`;
    this.el.style.display = this.hedef.visible && this.hedef.parent ? "" : "none";
  }
}

/** Yürüyen, oturan, bir şey taşıyan karakter (Kenney mini karakter animasyonları) */
export class Karakter {
  obj!: THREE.Object3D;
  mixer!: THREE.AnimationMixer;
  private eylemler = new Map<string, THREE.AnimationAction>();
  private aktif?: THREE.AnimationAction;
  private yol: THREE.Vector3[] = [];
  private varis?: () => void;
  hiz = 2.2;
  elde?: THREE.Object3D;

  static async yap(s: Sahne3D, yol: string, boy = 1.1) {
    const k = new Karakter();
    k.obj = await model(yol, boy);
    k.mixer = new THREE.AnimationMixer(k.obj.children[0]);
    for (const a of k.obj.userData.animasyonlar as THREE.AnimationClip[]) k.eylemler.set(a.name, k.mixer.clipAction(a));
    k.oynat("idle");
    s.scene.add(k.obj);
    k.sil = s.her((dt) => k.adim(dt));
    return k;
  }
  sil: () => void = () => {};

  oynat(ad: string, tekrar = true) {
    const e = this.eylemler.get(ad) ?? this.eylemler.get("idle");
    if (!e || e === this.aktif) return;
    e.reset();
    e.setLoop(tekrar ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    e.clampWhenFinished = !tekrar;
    e.fadeIn(0.15).play();
    this.aktif?.fadeOut(0.15);
    this.aktif = e;
  }

  /** Noktalardan geçerek yürü; varınca fn */
  git(noktalar: [number, number][], fn?: () => void) {
    this.yol = noktalar.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.varis = fn;
    this.oynat("walk");
  }
  get yuruyor() { return this.yol.length > 0; }

  bak(x: number, z: number) { this.obj.rotation.y = Math.atan2(x - this.obj.position.x, z - this.obj.position.z); }

  /** Elinde bir şey taşı (tabak, kasa...) */
  tasi(o?: THREE.Object3D) {
    if (this.elde) this.obj.remove(this.elde);
    this.elde = o;
    if (o) { o.position.set(0, 0.62, 0.32); this.obj.add(o); }
  }

  private adim(dt: number) {
    this.mixer.update(dt);
    if (!this.yol.length) return;
    const h = this.yol[0], p = this.obj.position;
    const dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz);
    const adim = this.hiz * dt;
    if (d <= adim) {
      p.x = h.x; p.z = h.z;
      this.yol.shift();
      if (!this.yol.length) {
        this.oynat("idle");
        const f = this.varis; this.varis = undefined; f?.();
      }
    } else {
      p.x += (dx / d) * adim; p.z += (dz / d) * adim;
      const hedefAci = Math.atan2(dx, dz);
      let fark = hedefAci - this.obj.rotation.y;
      while (fark > Math.PI) fark -= Math.PI * 2;
      while (fark < -Math.PI) fark += Math.PI * 2;
      this.obj.rotation.y += fark * Math.min(1, dt * 12);
    }
  }
}

export function rastgele<T>(a: T[]): T { return a[Math.floor(Math.random() * a.length)]; }

/** Tekrar eden modelleri tek seferde yerleştir */
export async function diz(s: Sahne3D | THREE.Object3D, yol: string, yerler: [number, number, number?][], boy?: number, gen?: number) {
  const hedef = s instanceof Sahne3D ? s.scene : s;
  const out: THREE.Object3D[] = [];
  for (const [x, z, r] of yerler) {
    const m = await model(yol, boy, gen);
    m.position.set(x, 0, z);
    m.rotation.y = r ?? 0;
    hedef.add(m);
    out.push(m);
  }
  return out;
}

/** Simit: hazır modeli olmadığı için küçük bir susamlı halka (yaklaşık 0.3 birim çap) */
export function simitModel(): THREE.Object3D {
  const g = new THREE.Group();
  const halka = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.045, 8, 16), new THREE.MeshStandardMaterial({ color: 0xb8742f, roughness: 0.8 }));
  halka.rotation.x = Math.PI / 2; halka.position.y = 0.045; halka.castShadow = true; g.add(halka);
  const susam = new THREE.MeshStandardMaterial({ color: 0xf3e2b8 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, r = 0.11 + (i % 2 ? 0.02 : -0.02);
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.009, 4, 3), susam);
    s.position.set(Math.cos(a) * r, 0.085, Math.sin(a) * r); g.add(s);
  }
  return g;
}

/** Sahne üstünde miktar seçtiren küçük pencere: −/+ düğmeleri, kaydırıcı, ¼ ½ hepsi kısayolları.
 *  `aciklama(n)` seçilen miktara göre alt satırı yazar (malzeme, süre...). */
export function miktarSor(katman: HTMLElement, baslik: string, max: number, aciklama: (n: number) => string, onay: (n: number) => void, baslangic = max) {
  katman.querySelectorAll(".s3-secim").forEach((x) => x.remove());
  let n = Math.max(1, Math.min(max, Math.round(baslangic)));
  const el = document.createElement("div");
  el.className = "s3-secim s3-miktar";
  el.innerHTML = `<b>${baslik}</b>
    <div class="s3-miktar-satir"><button data-d="-10">−10</button><button data-d="-1">−</button><span class="s3-miktar-n"></span><button data-d="1">+</button><button data-d="10">+10</button></div>
    <input type="range" min="1" max="${max}">
    <div class="s3-miktar-satir">${[0.25, 0.5, 1].map((o) => `<button data-o="${o}">${o === 1 ? "Hepsi" : o === 0.5 ? "½" : "¼"}</button>`).join("")}</div>
    <small></small>
    <div class="s3-miktar-satir"><button class="iptal" data-x="1">Vazgeç</button><button class="tamam" data-ok="1"></button></div>`;
  const giris = el.querySelector("input") as HTMLInputElement;
  // sadece sayıları günceller; kaydırıcı sürüklenirken yeniden çizilmez
  const ciz = () => {
    (el.querySelector(".s3-miktar-n") as HTMLElement).textContent = String(n);
    (el.querySelector("small") as HTMLElement).textContent = aciklama(n);
    (el.querySelector(".tamam") as HTMLElement).textContent = `Başlat (${n})`;
    giris.value = String(n);
  };
  giris.addEventListener("input", () => { n = Number(giris.value); ciz(); });
  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.x) { el.remove(); return; }
    if (b.dataset.ok) { el.remove(); onay(n); return; }
    if (b.dataset.d) n = Math.max(1, Math.min(max, n + Number(b.dataset.d)));
    if (b.dataset.o) n = Math.max(1, Math.round(max * Number(b.dataset.o)));
    ciz();
  });
  el.addEventListener("pointerup", (e) => e.stopPropagation());
  ciz();
  katman.appendChild(el);
  return el;
}
