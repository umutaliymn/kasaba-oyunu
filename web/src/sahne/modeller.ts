// Low-poly kasaba modelleri: hepsi basit geometrilerden, dışarıdan dosya yok.
import * as THREE from "three";

const malzemeler = new Map<number, THREE.MeshStandardMaterial>();
export function mat(renk: number) {
  let m = malzemeler.get(renk);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: renk, flatShading: true, roughness: 0.9, metalness: 0 });
    malzemeler.set(renk, m);
  }
  return m;
}

export const R = {
  cimen: 0x8cc66d, cimenKoyu: 0x6fae55, yol: 0xb9ad98, yolCizgi: 0xf4efe4, toprak: 0x8b6a45, toprakAcik: 0xa98457,
  kirmizi: 0xc4513b, beyaz: 0xf4efe4, krem: 0xeee3c8, gri: 0x9aa0a6, koyuGri: 0x5f6368, sari: 0xf2c14e, turuncu: 0xe08a3c,
  mavi: 0x4f86c6, lacivert: 0x2f4f7f, yesil: 0x2f6b3a, kahve: 0x6b4a2f, ahsap: 0xa0703f, pembe: 0xe58fa5, mor: 0x7b5ea7,
  agacYaprak: 0x4c9a4a, agacYaprak2: 0x3d8a45, cam: 0xa9d3ea, siyah: 0x2b2a26, altin: 0xe3b23c, yesilAcik: 0x9fd07a,
};

export function kutu(w: number, h: number, d: number, renk: number, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(renk));
  m.position.set(x, y + h / 2, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// Beşik çatı (üçgen prizma)
export function cati(w: number, h: number, d: number, renk: number, x = 0, y = 0, z = 0) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(g, mat(renk));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

export function silindir(r: number, h: number, renk: number, x = 0, y = 0, z = 0, kenar = 8) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, kenar), mat(renk));
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  return m;
}

export function koni(r: number, h: number, renk: number, x = 0, y = 0, z = 0, kenar = 6) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, kenar), mat(renk));
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  return m;
}

export function agac(x: number, z: number, boy = 1) {
  const g = new THREE.Group();
  g.add(silindir(0.15 * boy, 0.6 * boy, R.kahve, 0, 0, 0, 5));
  g.add(koni(0.7 * boy, 1.4 * boy, Math.random() < 0.5 ? R.agacYaprak : R.agacYaprak2, 0, 0.5 * boy, 0, 6));
  g.position.set(x, 0, z);
  g.rotation.y = Math.random() * Math.PI;
  return g;
}

export function ev(renk: number, catiRenk: number) {
  const g = new THREE.Group();
  g.add(kutu(1.6, 1.1, 1.4, renk));
  g.add(cati(1.8, 0.8, 1.6, catiRenk, 0, 1.1, 0));
  g.add(kutu(0.35, 0.6, 0.05, R.kahve, 0.3, 0, 0.71));
  g.add(kutu(0.35, 0.3, 0.05, R.cam, -0.35, 0.5, 0.71));
  return g;
}

export function apartman(kat: number, renk: number) {
  const g = new THREE.Group();
  g.add(kutu(1.8, 0.9 * kat, 1.6, renk));
  for (let k = 0; k < kat; k++) for (const x of [-0.45, 0.45]) g.add(kutu(0.4, 0.35, 0.05, R.cam, x, 0.3 + 0.9 * k, 0.81));
  g.add(kutu(1.9, 0.12, 1.7, R.koyuGri, 0, 0.9 * kat, 0));
  return g;
}

// Çiftlik ahırı
export function ahir(seviye: number) {
  const g = new THREE.Group();
  const s = 0.85 + seviye * 0.12;
  g.add(kutu(3 * s, 1.8 * s, 2.4 * s, R.kirmizi));
  g.add(cati(3.3 * s, 1.2 * s, 2.6 * s, R.koyuGri, 0, 1.8 * s, 0));
  g.add(kutu(1 * s, 1.2 * s, 0.05, R.beyaz, 0, 0, 1.21 * s));
  if (seviye >= 2) g.add(silindir(0.55, 3.2, R.gri, 2.1 * s, 0, -0.4)); // silo
  if (seviye >= 2) g.add(koni(0.6, 0.6, R.kirmizi, 2.1 * s, 3.2, -0.4, 8));
  if (seviye >= 3) g.add(kutu(1.6, 1.0, 1.6, R.cam, -2.4 * s, 0, 0.2)); // sera
  return g;
}

export function inek() {
  const g = new THREE.Group();
  g.add(kutu(0.7, 0.4, 0.35, R.beyaz, 0, 0.25, 0));
  g.add(kutu(0.25, 0.25, 0.25, R.beyaz, 0.42, 0.45, 0));
  g.add(kutu(0.2, 0.15, 0.36, R.siyah, -0.1, 0.5, 0));
  for (const [x, z] of [[-0.25, -0.12], [0.25, -0.12], [-0.25, 0.12], [0.25, 0.12]]) g.add(kutu(0.08, 0.25, 0.08, R.siyah, x, 0, z));
  return g;
}

export function tavuk() {
  const g = new THREE.Group();
  g.add(kutu(0.22, 0.2, 0.18, R.beyaz, 0, 0.08, 0));
  g.add(kutu(0.1, 0.12, 0.1, R.beyaz, 0.12, 0.25, 0));
  g.add(kutu(0.05, 0.05, 0.05, R.turuncu, 0.19, 0.27, 0));
  g.add(kutu(0.04, 0.06, 0.06, R.kirmizi, 0.12, 0.37, 0));
  return g;
}

// Tarla: durum 'bos' | 'buyuyor' | 'hazir'; urun bugday|sebze; ilerleme 0..1
export function tarla(durum: string, urun: string, ilerleme: number) {
  const g = new THREE.Group();
  const zemin = new THREE.Mesh(new THREE.BoxGeometry(3, 0.12, 2.4), mat(durum === "bos" ? R.toprakAcik : R.toprak));
  zemin.position.y = 0.06; zemin.receiveShadow = true;
  g.add(zemin);
  if (durum !== "bos") {
    const boy = durum === "hazir" ? 1 : 0.25 + 0.6 * ilerleme;
    const renk = urun === "bugday" ? (durum === "hazir" ? R.altin : R.yesilAcik) : (durum === "hazir" ? R.agacYaprak2 : R.yesilAcik);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
      const x = -1.2 + i * 0.6, z = -0.9 + j * 0.6;
      if (urun === "bugday") g.add(koni(0.12, 0.6 * boy, renk, x, 0.12, z, 4));
      else { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2 * boy, 0), mat(renk)); m.position.set(x, 0.12 + 0.18 * boy, z); m.castShadow = true; g.add(m); }
    }
  }
  return g;
}

export function depoBinasi(seviye: number) {
  const g = new THREE.Group();
  const s = 0.85 + seviye * 0.12;
  g.add(kutu(4 * s, 2 * s, 2.8 * s, R.gri));
  g.add(kutu(4.2 * s, 0.2, 3 * s, R.koyuGri, 0, 2 * s, 0));
  for (let i = 0; i < Math.min(seviye + 1, 4); i++) g.add(kutu(0.8, 1.2, 0.05, R.turuncu, -1.4 * s + i * 1.0 * s, 0, 1.41 * s));
  if (seviye >= 3) g.add(kutu(2, 1.4, 2, R.gri, 3 * s, 0, -0.5));
  return g;
}

export function kamyon(renk = R.mavi) {
  const g = new THREE.Group();
  g.add(kutu(0.9, 0.7, 0.6, R.beyaz, -0.2, 0.15, 0));
  g.add(kutu(0.45, 0.55, 0.58, renk, 0.48, 0.15, 0));
  g.add(kutu(0.05, 0.25, 0.45, R.cam, 0.71, 0.4, 0));
  for (const [x, z] of [[-0.4, 0.3], [0.45, 0.3], [-0.4, -0.3], [0.45, -0.3]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 8), mat(R.siyah));
    t.rotation.x = Math.PI / 2; t.position.set(x, 0.14, z); g.add(t);
  }
  return g;
}

export function market(seviye: number) {
  const g = new THREE.Group();
  const s = 0.85 + seviye * 0.12;
  g.add(kutu(3.2 * s, 1.8 * s, 2.4 * s, R.krem));
  g.add(kutu(3.3 * s, 0.15, 2.5 * s, R.yesil, 0, 1.8 * s, 0));
  // tente
  const tente = kutu(3.2 * s, 0.1, 0.8, R.yesil, 0, 1.25 * s, 1.5 * s);
  tente.rotation.x = 0.35; g.add(tente);
  g.add(kutu(2.4 * s, 0.9 * s, 0.05, R.cam, 0, 0.1, 1.21 * s));
  g.add(kutu(1.6, 0.4, 0.1, R.kirmizi, 0, 1.85 * s, 1.15 * s)); // tabela
  if (seviye >= 3) { g.add(kutu(3.2 * s, 1.2, 2.4 * s, R.krem, 0, 1.95 * s, 0)); g.add(kutu(3.3 * s, 0.15, 2.5 * s, R.yesil, 0, 1.95 * s + 1.2, 0)); }
  for (let i = 0; i < Math.min(seviye, 4); i++) g.add(kutu(0.5, 0.4, 0.4, [R.sari, R.kirmizi, R.yesilAcik, R.turuncu][i], -1.2 + i * 0.8, 0, 1.6 * s));
  return g;
}

export function restoran(seviye: number) {
  const g = new THREE.Group();
  const s = 0.85 + seviye * 0.12;
  g.add(kutu(3 * s, 1.8 * s, 2.4 * s, R.turuncu));
  g.add(cati(3.3 * s, 1 * s, 2.6 * s, R.kahve, 0, 1.8 * s, 0));
  g.add(kutu(0.4, 1.2, 0.4, R.koyuGri, 0.9 * s, 2.2 * s, -0.5)); // baca
  g.add(kutu(2 * s, 0.7 * s, 0.05, R.cam, 0, 0.3, 1.21 * s));
  const masalar = Math.min(2 + seviye, 6);
  for (let i = 0; i < masalar; i++) {
    const x = -1.5 * s + (i % 3) * 1.5 * s, z = 2 * s + Math.floor(i / 3) * 0.9;
    g.add(silindir(0.3, 0.05, R.beyaz, x, 0.45, z, 8));
    g.add(silindir(0.05, 0.45, R.ahsap, x, 0, z, 5));
    if (seviye >= 2) { g.add(silindir(0.03, 1.2, R.ahsap, x, 0, z, 4)); g.add(koni(0.45, 0.3, i % 2 ? R.kirmizi : R.beyaz, x, 1.2, z, 8)); }
  }
  return g;
}

export function sinema(seviye: number) {
  const g = new THREE.Group();
  const s = 0.85 + seviye * 0.12;
  g.add(kutu(3.6 * s, 2.4 * s, 3 * s, R.mor));
  g.add(kutu(3 * s, 0.6, 0.3, R.sari, 0, 2.4 * s - 0.2, 1.6 * s));
  g.add(kutu(1.2 * s, 1.2, 0.05, R.siyah, 0, 0, 1.51 * s));
  for (let i = 0; i < 5; i++) g.add(kutu(0.15, 0.15, 0.15, R.beyaz, -1.2 * s + i * 0.6 * s, 2.4 * s + 0.15, 1.6 * s));
  return g;
}

export function lunapark(seviye: number) {
  const g = new THREE.Group();
  const s = 0.8 + seviye * 0.15;
  const r = 2 * s;
  // dönme dolap
  const dolap = new THREE.Group();
  const halka = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 4, 16), mat(R.pembe));
  dolap.add(halka);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const kol = kutu(0.06, r, 0.06, R.beyaz); kol.position.set(0, 0, 0); kol.geometry.translate(0, -r / 2 + r / 2, 0);
    const kolG = new THREE.Group(); kol.position.y = 0; kolG.add(kol); kolG.rotation.z = a; dolap.add(kolG);
    const kabin = kutu(0.35, 0.35, 0.35, [R.sari, R.mavi, R.kirmizi, R.yesilAcik][i % 4]);
    kabin.position.set(Math.cos(a) * r, Math.sin(a) * r - 0.2, 0);
    kabin.userData.kabin = true;
    dolap.add(kabin);
  }
  dolap.position.y = r + 0.4;
  dolap.userData.doner = true;
  g.add(dolap);
  g.add(kutu(0.15, r + 0.4, 0.15, R.beyaz, -0.4, 0, 0.3));
  g.add(kutu(0.15, r + 0.4, 0.15, R.beyaz, 0.4, 0, 0.3));
  g.add(kutu(0.15, r + 0.4, 0.15, R.beyaz, -0.4, 0, -0.3));
  g.add(kutu(0.15, r + 0.4, 0.15, R.beyaz, 0.4, 0, -0.3));
  if (seviye >= 2) { // atlıkarınca
    const at = new THREE.Group();
    at.add(silindir(1, 0.2, R.krem, 0, 0, 0, 10));
    at.add(koni(1.1, 0.7, R.kirmizi, 0, 1.3, 0, 10));
    at.add(silindir(0.1, 1.3, R.altin, 0, 0, 0, 6));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; at.add(kutu(0.2, 0.3, 0.4, R.beyaz, Math.cos(a) * 0.7, 0.4, Math.sin(a) * 0.7)); }
    at.position.set(3 * s, 0, 1);
    at.userData.atli = true;
    g.add(at);
  }
  return g;
}

export function insaat() {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) g.add(kutu(0.1, 0.8, 0.1, R.turuncu, -1.5 + i, 0, 1.5));
  g.add(kutu(3.2, 0.1, 0.05, R.turuncu, 0, 0.6, 1.5));
  g.add(kutu(1.5, 0.5, 1, R.toprakAcik, 0, 0, -0.3));
  return g;
}

export function belediyeBinasi() {
  const g = new THREE.Group();
  g.add(kutu(4, 0.3, 3, R.krem));
  g.add(kutu(3.6, 2, 2.4, R.beyaz, 0, 0.3, 0));
  for (let i = 0; i < 5; i++) g.add(silindir(0.15, 1.8, R.krem, -1.4 + i * 0.7, 0.3, 1.35, 8));
  g.add(cati(4, 0.8, 2.8, R.kirmizi, 0, 2.3, 0));
  g.add(kutu(0.9, 1.6, 0.9, R.beyaz, 0, 2.3, -0.4)); // saat kulesi
  g.add(silindir(0.3, 0.05, R.altin, 0, 3.1, 0.06).rotateX(Math.PI / 2));
  g.add(koni(0.7, 0.8, R.kirmizi, 0, 3.9, -0.4, 4));
  g.add(silindir(0.04, 1.6, R.gri, 1.7, 0.3, 1.3, 4));
  g.add(kutu(0.6, 0.4, 0.03, R.kirmizi, 2.0, 1.5, 1.3)); // bayrak
  return g;
}

export function hizmetBinasi(i: number) {
  const g = new THREE.Group();
  const tur = i % 3;
  if (tur === 0) { // elektrik: trafo + direk
    g.add(kutu(1, 0.8, 0.8, R.gri));
    g.add(kutu(0.6, 0.4, 0.4, R.sari, 0, 0.8, 0));
  } else if (tur === 1) { // su kulesi
    g.add(silindir(0.08, 1.6, R.koyuGri, 0, 0, 0, 4));
    g.add(silindir(0.6, 0.8, R.mavi, 0, 1.6, 0, 8));
  } else { // okul / sağlık
    g.add(kutu(1.6, 1, 1.2, R.beyaz));
    g.add(kutu(1.7, 0.12, 1.3, R.mavi, 0, 1, 0));
    g.add(kutu(0.4, 0.4, 0.05, R.kirmizi, 0, 0.5, 0.62));
  }
  return g;
}

export function insan(renk: number) {
  const g = new THREE.Group();
  g.add(kutu(0.18, 0.35, 0.14, renk, 0, 0.12, 0));
  const kafa = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), mat(0xf0c8a0));
  kafa.position.y = 0.58; g.add(kafa);
  g.add(kutu(0.07, 0.14, 0.07, R.lacivert, -0.05, 0, 0));
  g.add(kutu(0.07, 0.14, 0.07, R.lacivert, 0.05, 0, 0));
  return g;
}

// Kasaba projesi şantiyesi: aşama aşama yükselen yapı; bitmemişse vinç ve çit
export function santiye(tur: string, asama: number, toplam: number) {
  const g = new THREE.Group();
  const bitti = asama >= toplam;
  g.add(kutu(6, 0.06, 5, bitti ? R.krem : R.toprakAcik, 0, 0, 0));
  if (tur === "stadyum") {
    if (asama >= 1) { g.add(kutu(4.2, 0.08, 3, R.cimenKoyu, 0, 0.06, 0)); g.add(kutu(0.1, 0.02, 3, R.beyaz, 0, 0.15, 0)); }
    if (asama >= 2) { g.add(kutu(4.6, 0.7, 0.7, R.gri, 0, 0, -1.9)); g.add(kutu(4.6, 0.7, 0.7, R.gri, 0, 0, 1.9)); }
    if (asama >= 3) for (const [x, z] of [[-2.6, -2.2], [2.6, -2.2], [-2.6, 2.2], [2.6, 2.2]]) {
      g.add(silindir(0.06, 2.4, R.koyuGri, x, 0, z, 4)); g.add(kutu(0.5, 0.25, 0.2, R.sari, x, 2.4, z));
    }
  } else if (tur === "hastane") {
    for (let i = 0; i < asama; i++) g.add(kutu(3.6 - i * 0.4, 0.9, 2.6 - i * 0.3, R.beyaz, 0, 0.06 + i * 0.9, 0));
    if (asama >= 1) { g.add(kutu(0.6, 0.2, 0.05, R.kirmizi, 0, 0.5 + asama * 0.9, 1.31 - (asama - 1) * 0.15)); g.add(kutu(0.2, 0.6, 0.05, R.kirmizi, 0, 0.3 + asama * 0.9, 1.31 - (asama - 1) * 0.15)); }
  } else if (tur === "carsi") {
    const renk = [R.kirmizi, R.mavi, R.sari, R.yesil, R.turuncu, R.mor];
    for (let i = 0; i < asama * 2; i++) {
      const x = -2.2 + (i % 3) * 2.2, z = i < 3 ? -1.2 : 1.2;
      g.add(kutu(1.8, 0.9, 1.6, R.krem, x, 0.06, z)); g.add(cati(1.9, 0.5, 1.7, renk[i % renk.length], x, 0.96, z));
    }
  } else { // millet bahçesi
    if (asama >= 1) for (let i = 0; i < 8; i++) g.add(agac(-2.5 + (i % 4) * 1.6, i < 4 ? -2 : 2, 0.7));
    if (asama >= 2) { const s = silindir(1.1, 0.05, R.mavi, 0, 0.06, 0, 16); g.add(s); }
    if (asama >= 3) for (const x of [-1.8, 1.8]) { g.add(silindir(0.04, 0.9, R.gri, x, 0, 0.9, 4)); g.add(koni(0.6, 0.3, R.kirmizi, x, 0.9, 0.9, 8)); }
  }
  if (!bitti) {
    for (let i = 0; i < 6; i++) g.add(kutu(0.08, 0.6, 0.08, R.turuncu, -2.9 + i * 1.16, 0, 2.5));
    g.add(kutu(5.8, 0.08, 0.04, R.turuncu, 0, 0.45, 2.5));
    g.add(kutu(0.25, 4.2, 0.25, R.sari, 2.5, 0, -2)); // vinç kulesi
    const kol = kutu(3.6, 0.18, 0.18, R.sari, 1.0, 4.2, -2); kol.userData.vinc = true; g.add(kol);
    g.add(kutu(0.9, 0.5, 0.9, R.toprak, -2, 0, -1.6));
  } else {
    g.add(silindir(0.04, 2, R.gri, 2.8, 0, 2.3, 4)); g.add(kutu(0.6, 0.4, 0.03, R.kirmizi, 3.1, 1.6, 2.3));
  }
  return g;
}
