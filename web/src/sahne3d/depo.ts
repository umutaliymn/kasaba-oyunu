// Depo 3D oyunu: hazırlanan siparişler yükleme alanında sandık olarak birikir.
// Sandığa dokun → işçin kamyona yükler. Kamyona dokun → yola çıkar (dolu sefere prim).
// Raflarda depo stoğu, soğuk oda, kamyon filosu; Gümrük kapısına giden/gelen yükler de buradan geçer.
import * as THREE from "three";
import { kademeEtiketi } from "../ekranlar/kademe";
import type { Ctx } from "../app";
import type { Mal, Siparis } from "../api";
import { MAL_EMOJI, ROL_EMOJI, TABAN, kalanYazi, simdi, tl } from "../ui";
import { gelisimSeviye } from "../ekranlar/gelisim";
import { Balon, Karakter, Sahne3D, V, model, onyukle } from "./motor";
import type { RolOyunu } from "./OyunEkrani";

const PALET_YER: [number, number][] = [];
for (const z of [-2.9, -1.6, -0.3, 1.0]) for (const x of [-3.2, 0, 3.2]) PALET_YER.push([x, z]);
const RAMPA_Z = 3.4;
const KAMYON_X = [-2.9, 0, 2.9, -5.8, 5.8];

interface Palet { s: Siparis; kok: THREE.Group; balon: Balon; yuklendi: boolean; kaldir: () => void }
interface Kamyon { n: number; kok: THREE.Group; balon: Balon; kasa: THREE.Group; gidiyor: number; geliyor: number; }

export async function depoKur(s: Sahne3D, c0: Ctx, uyar: (m: string) => void): Promise<RolOyunu> {
  let c = c0;
  const isl = () => c.d.isletmeler.depo;
  const gv = (a: string) => gelisimSeviye(c, "depo", a);
  await onyukle([V.ciftlik("woodenbox"), V.arac("truck"), V.calisan, V.arac("box")]);

  // ---------- Avlu ve depo binası
  const cim = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x86c060 }));
  cim.rotation.x = -Math.PI / 2; cim.position.y = -0.02; cim.receiveShadow = true; s.scene.add(cim);
  const avlu = new THREE.Mesh(new THREE.BoxGeometry(11, 0.06, 14), new THREE.MeshStandardMaterial({ color: 0xa9a49a, roughness: 0.95 }));
  avlu.position.set(0, 0, 0.6); avlu.receiveShadow = true; s.scene.add(avlu);
  const cizgi = new THREE.MeshStandardMaterial({ color: 0xf2c14e });
  for (const x of [-4.35, -1.45, 1.45, 4.35]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.01, 3.6), cizgi); m.position.set(x, 0.04, RAMPA_Z + 1.4); s.scene.add(m); }
  const yol = new THREE.Mesh(new THREE.BoxGeometry(3, 0.05, 10), new THREE.MeshStandardMaterial({ color: 0x8d8778 }));
  yol.position.set(0, 0.0, 12); s.scene.add(yol);
  // bina: arka duvar, yan duvarlar, çatı (önü açık)
  const duvar = new THREE.MeshStandardMaterial({ color: 0xd8cdb8 }), catiMat = new THREE.MeshStandardMaterial({ color: 0x4a6f8f });
  const kutu = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; s.scene.add(b); return b; };
  kutu(10.6, 2.6, 0.3, duvar, 0, 1.3, -6.2);
  kutu(0.3, 2.6, 4.4, duvar, -5.3, 1.3, -4.1); kutu(0.3, 2.6, 4.4, duvar, 5.3, 1.3, -4.1);
  kutu(11.2, 0.15, 1.2, catiMat, 0, 2.7, -5.6);
  // raflar
  const raflar: THREE.Group[] = [];
  for (let r = 0; r < 4; r++) {
    const g = new THREE.Group(); g.position.set(-3.6 + r * 2.4, 0, -5.4); s.scene.add(g);
    const metal = new THREE.MeshStandardMaterial({ color: 0x3f6aa1 }), tahta = new THREE.MeshStandardMaterial({ color: 0xc89a5b });
    for (const x of [-0.95, 0.95]) for (const z of [-0.35, 0.35]) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.2, 0.07), metal); d.position.set(x, 1.1, z); g.add(d); }
    for (const y of [0.1, 0.8, 1.5]) { const t = new THREE.Mesh(new THREE.BoxGeometry(2, 0.06, 0.8), tahta); t.position.set(0, y, 0); t.receiveShadow = true; g.add(t); }
    for (let n = 0; n < 9; n++) { const b = await model(V.arac("box"), 0.45); b.position.set(-0.6 + (n % 3) * 0.6, 0.13 + 0.7 * Math.floor(n / 3), 0); b.visible = false; b.userData.kutu = true; g.add(b); }
    raflar.push(g);
  }
  // soğuk oda (gelişim)
  const soguk = new THREE.Group(); soguk.position.set(-4.2, 0, -2.6); s.scene.add(soguk);
  const so = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.0, 1.4), new THREE.MeshStandardMaterial({ color: 0xdff1fb })); so.position.y = 1; so.castShadow = true; soguk.add(so);
  const sk = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.5, 0.05), new THREE.MeshStandardMaterial({ color: 0x8fc3e0 })); sk.position.set(0.2, 0.75, 0.72); soguk.add(sk);
  s.balon(soguk, "❄️", 2.2, "s3-etiket");
  const stokEtiket = new THREE.Object3D(); stokEtiket.position.set(0, 0, -4.6); s.scene.add(stokEtiket);
  const stokBalon = s.balon(stokEtiket, "", 2.6, "s3-etiket s3-stok");

  // ---------- İşçi
  const isci = await Karakter.yap(s, V.calisan, 1);
  isci.obj.position.set(0, 0, 2.0); isci.hiz = 3.2;
  s.balon(isci.obj, "Sen", 1.15, "s3-etiket");

  // ---------- Kamyonlar
  const kamyonlar: Kamyon[] = [];
  for (let n = 0; n < KAMYON_X.length; n++) {
    const kok = new THREE.Group(); kok.position.set(KAMYON_X[n], 0, RAMPA_Z + 1.6); s.scene.add(kok);
    const t = await model(V.arac("truck-flat"), 1.5); t.rotation.y = Math.PI; kok.add(t);
    const kasa = new THREE.Group(); kasa.position.set(0, 0.72, -0.45); kok.add(kasa);
    const k: Kamyon = { n, kok, kasa, gidiyor: 0, geliyor: 0, balon: s.balon(kok, "", 1.9, "s3-balon s3-kucuk", () => kamyonTik(k)) };
    s.tikla(kok, () => kamyonTik(k));
    kamyonlar.push(k);
  }

  // ---------- Bakım noktası (yıpranan kamyon) ve ihale panosu
  const bakimYer = new THREE.Object3D(); bakimYer.position.set(-5.2, 0, RAMPA_Z + 0.6); s.scene.add(bakimYer);
  let bakimTik = 0;
  const bakimBalon = s.balon(bakimYer, "", 1.4, "s3-balon s3-kucuk", () => {
    bakimTik++;
    s.ucanYazi(bakimYer.position.clone().setY(1.8), ["🔧", "🔩", "🛠️"][bakimTik % 3]);
    if (bakimTik >= 3) { bakimTik = 0; c.e("kamyon_bakim", {}, "Kamyonlar bakımdan çıktı, yine hızlılar! 🔧"); }
  });
  const pano = new THREE.Group(); pano.position.set(5.0, 0, RAMPA_Z + 0.4); s.scene.add(pano);
  { const ay = new THREE.MeshStandardMaterial({ color: 0x6b4a2b });
    for (const x of [-0.45, 0.45]) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.4, 0.08), ay); d.position.set(x, 0.7, 0); pano.add(d); }
    const t = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.06), new THREE.MeshStandardMaterial({ color: 0xf3e6c4 })); t.position.set(0, 1.15, 0.03); t.castShadow = true; pano.add(t); }
  const panoBalon = s.balon(pano, "", 1.8, "s3-balon s3-kucuk", () => uyar("İhaleler aşağıdaki 📋 Nakliye ihaleleri kutusunda: ücret peşin, kamyon saatlerce yolda."));

  // forklift kombosu: sandıkları art arda hızlı yükle
  let kombo = 0, sonYukleme = 0;

  // ---------- Paletler (hazır siparişler)
  const paletler = new Map<number, Palet>();
  const yukleniyor: number[] = []; // aktif kamyona yüklenen sipariş idleri
  let aktifKamyon = -1;
  const kapasite = () => c.d.ayar.kamyon_kapasite as number;
  const yuk = () => yukleniyor.reduce((t, id) => t + (paletler.get(id)?.s.miktar ?? 0), 0);
  const yoldaKamyon = () => ((isl().veri.kamyonlar ?? []) as string[]).filter((t) => new Date(t).getTime() > simdi()).sort();
  const bosKamyon = () => (c.d.ayar.kamyon_sayi as number) - yoldaKamyon().length;

  const ekspresDk = () => (c.d.ayar.ekspres_dk as number) ?? 10;
  const gecDk = () => (c.d.ayar.gec_dk as number) ?? 45;
  const bekleDk = (x: Siparis) => (simdi() - new Date(x.hazir_zaman ?? x.olusturma).getTime()) / 60000;
  const hedefAd = (x: Siparis) => (x.alici === "gumruk" ? "🛃" : ROL_EMOJI[x.alici]);

  async function paletEkle(sp: Siparis, yer: [number, number]) {
    const kok = new THREE.Group(); kok.position.set(yer[0], 0, yer[1]); s.scene.add(kok);
    const adet = Math.min(4, Math.ceil(sp.miktar / 15));
    const palet = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.9), new THREE.MeshStandardMaterial({ color: 0xb58750 })); palet.position.y = 0.05; palet.castShadow = true; kok.add(palet);
    for (let i = 0; i < adet; i++) {
      const b = await model(V.ciftlik("woodenbox"), 0.38); b.position.set((i % 2) * 0.42 - 0.21, 0.1 + Math.floor(i / 2) * 0.38, (i % 2 ? 0.1 : -0.1)); kok.add(b);
    }
    const p: Palet = { s: sp, kok, yuklendi: false, kaldir: () => {}, balon: s.balon(kok, "", 1.0, "s3-balon s3-kucuk s3-palet", () => paletTik(p)) };
    p.kaldir = s.tikla(kok, () => paletTik(p));
    paletler.set(sp.id, p);
  }

  function paletTik(p: Palet) {
    if (p.yuklendi) {
      // kamyondan geri indir
      const i = yukleniyor.indexOf(p.s.id); if (i >= 0) yukleniyor.splice(i, 1);
      p.yuklendi = false; kasayiCiz(); return;
    }
    if (bosKamyon() < 1) return uyar("Tüm kamyonlar yolda.");
    if (yuk() > 0 && yuk() + p.s.miktar > kapasite()) return uyar(`Kamyon kasası ${kapasite()} adet alır, bu sandık sığmaz.`);
    if (p.s.miktar > kapasite()) uyar(`Büyük sipariş: kamyon ${Math.ceil(p.s.miktar / kapasite())} sefer yapacak, süre uzar.`);
    if (aktifKamyon < 0) aktifKamyon = 0;
    p.yuklendi = true; yukleniyor.push(p.s.id);
    const an = performance.now();
    kombo = an - sonYukleme < 4500 ? kombo + 1 : 1; sonYukleme = an;
    if (kombo >= 2) s.ucanYazi(p.kok.position.clone().setY(1.6), `Kombo ×${kombo}!`, kombo >= 4 ? "s3-ucan altin" : undefined);
    const hedef = kamyonlar[aktifKamyon];
    const [px, pz] = [p.kok.position.x, p.kok.position.z];
    const tasinan = new THREE.Group();
    model(V.ciftlik("woodenbox"), 0.35).then((b) => tasinan.add(b));
    const hiz = 3.2 * (1 + 0.15 * gv("forklift"));
    isci.hiz = hiz;
    isci.git([[px, pz + 0.7]], () => {
      isci.tasi(tasinan); p.kok.visible = false;
      isci.git([[hedef.kok.position.x - 1.1, RAMPA_Z], [hedef.kok.position.x - 1.1, RAMPA_Z + 1.2]], () => { isci.tasi(undefined); kasayiCiz(); isci.git([[0, 2.0]]); });
    });
  }

  function kasayiCiz() {
    const k = kamyonlar[Math.max(0, aktifKamyon)];
    k.kasa.clear();
    let n = 0;
    for (const id of yukleniyor) {
      const p = paletler.get(id); if (!p) continue;
      const adet = Math.min(3, Math.ceil(p.s.miktar / 20));
      for (let i = 0; i < adet; i++, n++) {
        model(V.ciftlik("woodenbox"), 0.36).then((b) => { b.position.set((n % 2) * 0.42 - 0.21 + 0, 0.0 + Math.floor(n / 8) * 0.36, -0.9 + (Math.floor(n / 2) % 4) * 0.42); k.kasa.add(b); });
      }
    }
    for (const p of paletler.values()) p.kok.visible = !p.yuklendi;
  }

  function kamyonTik(k: Kamyon) {
    if (k.gidiyor > 0) return;
    if (!yukleniyor.length) return uyar("Önce sandıklara dokunup kamyona yükle.");
    const tamDolu = yuk() >= 0.8 * kapasite();
    const ids = [...yukleniyor];
    const mukemmel = yuk() >= 0.95 * kapasite();
    const eks = ids.filter((id) => { const p = paletler.get(id); return p && bekleDk(p.s) < ekspresDk(); }).length;
    const rota = ids.length >= 2 && new Set(ids.map((id) => paletler.get(id)?.s.alici)).size <= 2;
    const etiket = [mukemmel ? "💎 Mükemmel yük" : tamDolu ? "🏅 Dolu sefer" : "", eks ? `⚡ ${eks} ekspres` : "", rota ? "🧭 Tek rota" : ""].filter(Boolean).join(" · ");
    c.e("gonder", { siparisler: ids, kombo }, etiket ? `Kamyon yola çıktı! ${etiket}` : "Kamyon yola çıktı!").then((ok) => {
      if (!ok) return;
      const ucret = ids.reduce((t, id) => { const p = paletler.get(id); return p ? t + p.s.miktar * TABAN[p.s.mal] * (p.s.kaynak === "kasaba" ? c.d.ayar.depo_ucret : 0.08) : t; }, 0);
      s.ucanYazi(k.kok.position.clone().setY(2.2), `+${tl(ucret)}${mukemmel ? " 💎" : tamDolu ? " 🏅" : ""}`, mukemmel ? "s3-ucan altin" : undefined);
      if (eks) s.ucanYazi(k.kok.position.clone().setY(2.8), `⚡ Ekspres ×${eks}`, "s3-ucan mor");
      kombo = 0;
      yukleniyor.length = 0;
      k.gidiyor = 0.01;
    });
  }

  // ---------- Her kare
  let sayac = 0, oncekiBos = -1;
  // ---------- Kademe etiketleri (dokun → +1 seviye)
  const kdEtiket = ([["rampa", -1.45, RAMPA_Z + 1.1], ["kamyon", 1.45, RAMPA_Z + 1.1], ["ofis", -4.6, -3.6], ["garaj", 4.6, -3.6]] as [string, number, number][]).map(([a, x, z]) => {
    const yer = new THREE.Object3D(); yer.position.set(x, 0, z); s.scene.add(yer);
    return kademeEtiketi(s, () => c, "depo", a, yer, uyar, "", 2.0);
  });
  const sil = s.her((dt) => {
    for (const e of kdEtiket) e.guncelle(c);
    // yola çıkan kamyon avludan çıkıp gider
    for (const k of kamyonlar) {
      if (k.geliyor > 0) {
        k.geliyor = Math.max(0, k.geliyor - dt * 0.6);
        k.kok.position.z = RAMPA_Z + 1.6 + k.geliyor * 9;
        k.kok.rotation.y = 0;
      }
      if (k.gidiyor > 0) {
        k.gidiyor += dt;
        const t = k.gidiyor;
        if (t < 1) k.kok.position.z = RAMPA_Z + 1.6 + t * 1.5;
        else { k.kok.position.x += (0 - k.kok.position.x) * Math.min(1, dt * 3); k.kok.position.z += dt * 6; }
        if (t > 3) { k.gidiyor = 0; k.kasa.clear(); k.kok.visible = false; k.kok.position.set(KAMYON_X[k.n], 0, RAMPA_Z + 1.6); }
      }
    }
    sayac -= dt;
    if (sayac > 0) return;
    sayac = 0.4;
    const toplam = c.d.ayar.kamyon_sayi as number;
    const yolda = yoldaKamyon();
    const bos = toplam - yolda.length;
    // dönen kamyon avluya girer
    if (oncekiBos >= 0 && bos > oncekiBos) for (let n = oncekiBos; n < bos; n++) if (kamyonlar[n] && !kamyonlar[n].gidiyor) kamyonlar[n].geliyor = 1;
    oncekiBos = bos;
    const yip = (isl().veri.yipranma as number) ?? 0;
    bakimBalon.set(yip >= 50 ? `🔧 Bakım ${Math.round(yip)}% (3 dokun)` : "");
    bakimBalon.el.style.visibility = yip >= 50 ? "" : "hidden";
    bakimBalon.el.classList.toggle("uyari", yip >= ((c.d.ayar.yipranma_sinir as number) ?? 70));
    const ihaleler = ((isl().veri.ihale ?? []) as { tamam: boolean }[]).filter((x) => !x.tamam).length;
    panoBalon.set(ihaleler ? `📋 ${ihaleler} ihale` : "📋");
    // kamyonlar: boş olanlar rampada, yoldakiler yok (balonda kalan süre)
    kamyonlar.forEach((k, n) => {
      if (k.gidiyor > 0) return;
      const var_ = n < toplam;
      const rampada = n < bos;
      k.kok.visible = var_ && rampada;
      let html = "";
      if (!var_) html = "";
      else if (!rampada) html = `🛣️ ${kalanYazi(yolda[n - bos])}`;
      else if (n === Math.max(0, aktifKamyon) && yukleniyor.length) {
        const y = yuk(), kap = kapasite();
        const hedefler = [...new Set(yukleniyor.map((id) => paletler.get(id)?.s).filter(Boolean).map((x) => hedefAd(x!)))];
        const rota = yukleniyor.length >= 2 && hedefler.length <= 2;
        html = `🚚 ${Math.round((100 * y) / kap)}%${y >= 0.95 * kap ? " 💎" : y >= 0.8 * kap ? " 🏅" : ""} → ${hedefler.join("")}${rota ? " 🧭" : ""} ▶️`;
      } else html = n === 0 ? "🚚 Boş" : "🚚";
      k.balon.set(html);
      k.balon.el.style.visibility = html ? "" : "hidden";
      k.balon.el.classList.toggle("hazir", n === Math.max(0, aktifKamyon) && yukleniyor.length > 0);
      // yoldaki kamyon için rampada hayalet konum (balon görünsün)
      if (var_ && !rampada) { k.kok.visible = true; k.kok.children.forEach((ch) => (ch.visible = false)); }
      else k.kok.children.forEach((ch) => (ch.visible = true));
    });
    if (aktifKamyon >= bos) aktifKamyon = bos > 0 ? 0 : -1;
    // paletler: hazır siparişler
    const hazir = c.d.siparisler.filter((x) => x.durum === "hazir");
    const idler = new Set(hazir.map((x) => x.id));
    for (const [id, p] of paletler) if (!idler.has(id)) { s.scene.remove(p.kok); s.balonSil(p.balon); p.kaldir(); paletler.delete(id); const i = yukleniyor.indexOf(id); if (i >= 0) yukleniyor.splice(i, 1); }
    const dolu = new Set([...paletler.values()].map((p) => `${p.kok.position.x},${p.kok.position.z}`));
    for (const sp of hazir) {
      if (paletler.has(sp.id)) continue;
      const yer = PALET_YER.find(([x, z]) => !dolu.has(`${x},${z}`));
      if (!yer) break;
      dolu.add(`${yer[0]},${yer[1]}`);
      paletEkle(sp, yer);
    }
    for (const p of paletler.values()) {
      const bekleme = bekleDk(p.s);
      const eks = bekleme < ekspresDk() ? `⚡${Math.ceil(ekspresDk() - bekleme)}` : "";
      p.balon.set(`${MAL_EMOJI[p.s.mal as Mal]}${p.s.miktar}→${hedefAd(p.s)}${eks}${bekleme > gecDk() ? "⏰" : ""}`);
      p.balon.el.classList.toggle("altin", !!eks);
      p.balon.el.style.visibility = p.yuklendi ? "hidden" : "";
      p.balon.el.classList.toggle("hazir", !p.yuklendi && bosKamyon() > 0);
      p.balon.el.classList.toggle("uyari", bekleme > gecDk());
    }
    // stok rafları
    const st = Object.entries(isl().stok as Record<string, number>).filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1]);
    stokBalon.set(st.length ? st.slice(0, 6).map(([m, n]) => `${MAL_EMOJI[m as Mal]}${Math.floor(n)}`).join(" ") : "Raflar boş");
    const toplamStok = st.reduce((t, [, n]) => t + n, 0);
    const kutuSay = Math.min(36, Math.ceil(toplamStok / 15));
    raflar.forEach((r, i) => r.children.filter((ch) => ch.userData.kutu).forEach((b, n) => (b.visible = n * 4 + i < kutuSay)));
    soguk.visible = gv("sogutma") > 0;
  });

  return {
    guncelle(y) { c = y; },
    dur() { sil(); },
    hud() {
      const hazir = c.d.siparisler.filter((x) => x.durum === "hazir").length;
      return {
        rozetler: [`💰 ${tl(isl().para)}`, `⭐ ${((isl().veri.itibar as number) ?? 3).toFixed(1)}`, `🔧 ${Math.round((isl().veri.yipranma as number) ?? 0)}%`, `📦 ${hazir} sandık bekliyor`, `🚚 ${bosKamyon()}/${c.d.ayar.kamyon_sayi} kamyon rampada`, `⚖️ ${kapasite()} adet/kamyon`],
        mesaj: !hazir && !yukleniyor.length ? "Taşınacak sandık yok. Hazırlanan siparişler buraya gelir." : "",
        dugmeler: yukleniyor.length ? [{ yazi: `🚚 Yola çık (${yuk()}/${kapasite()})`, fn: () => kamyonTik(kamyonlar[Math.max(0, aktifKamyon)]) }] : [],
      };
    },
  };
}
