// Uzun oyuncu testi: 3 oyuncu 6 rolü insan gibi oynar (gündüz aralıklı girer, gece uyur).
// Kullanım: node dev/oyuncu_bot.mjs <gun> <kasaba_adi> [tembel_rol,...]
import pg from "pg";
const GUN = +(process.argv[2] || 14), AD = process.argv[3] || "Bot Test " + Date.now() % 10000;
const TEMBEL = new Set((process.argv[4] || "").split(",").filter(Boolean));
const c = new pg.Client({ host: "127.0.0.1", user: "postgres", password: "yerel", database: "kasaba" });
await c.connect();
const bas = Date.now() + 60_000; // simülasyon başlangıcı (gerçek zaman)
let simdi = bas;
const hatalar = new Map(), sayac = new Map(), sureler = [];
const say = (k, n = 1) => sayac.set(k, (sayac.get(k) || 0) + n);
async function zaman(t) { await c.query("select set_config('kasaba.simdi', $1, false)", [new Date(t).toISOString()]); }
async function durum(j) {
  await zaman(simdi);
  const t0 = Date.now();
  const r = (await c.query("select public.durum($1) r", [j])).rows[0].r;
  sureler.push(Date.now() - t0);
  return r;
}
async function e(j, eylem, arg = {}) {
  await zaman(simdi);
  try {
    await c.query("select public.eylem($1, $2, $3::jsonb)", [j, eylem, JSON.stringify(arg)]);
    say("ok:" + eylem); return true;
  } catch (x) {
    const m = eylem + ": " + String(x.message).replace(/\d+(\.\d+)?/g, "#").slice(0, 90);
    hatalar.set(m, (hatalar.get(m) || 0) + 1); return false;
  }
}
const ileri = (sn) => { simdi += sn * 1000; };
const rnd = (a) => a[Math.floor(Math.random() * a.length)];

// kasaba ve oyuncular
await zaman(simdi);
const kur = (await c.query("select public.kasaba_kur($1, 'Ali') r", [AD])).rows[0].r;
const ali = kur.jeton, kod = kur.kod;
const ayse = (await c.query("select public.kasabaya_katil($1, 'Ayşe') r", [kod])).rows[0].r.jeton;
const mehmet = (await c.query("select public.kasabaya_katil($1, 'Mehmet') r", [kod])).rows[0].r.jeton;
const oyuncular = [
  { ad: "Ali", j: ali, roller: ["ciftlik", "depo"], sonraki: simdi },
  { ad: "Ayşe", j: ayse, roller: ["market", "restoran"], sonraki: simdi },
  { ad: "Mehmet", j: mehmet, roller: ["eglence", "belediye"], sonraki: simdi },
];
for (const o of oyuncular) for (const r of o.roller) await e(o.j, "rol_al", { rol: r });

const gelisimDene = async (j, d, rol) => {
  const g = d.ayar.gelisim?.[rol]; if (!g) return;
  const para = d.isletmeler[rol].para;
  const anahtarlar = Object.keys(g).sort(() => Math.random() - 0.5);
  for (const k of anahtarlar.slice(0, 2)) if (para > 1500) await e(j, "gelistir", { rol, anahtar: k });
};

// kademe merdiveni: en düşük açık istasyona, parasının %40'ını aşmayacak kadar seviye; yıldızla eşya
const kademeDene = async (j, d, rol) => {
  const t = d.ayar.kademe?.[rol]; if (!t) return;
  const is = d.isletmeler[rol];
  const acik = Object.entries(t).filter(([, x]) => (x.sv ?? 1) <= is.seviye).map(([k]) => [k, is.veri.kademe?.[k] ?? 1]).sort((a, b) => a[1] - b[1]);
  let butce = (rol === "belediye" ? d.kasaba.kasa * 0.3 : is.para * 0.4);
  for (const [k, lv] of acik.slice(0, 2)) {
    const x = t[k]; let adet = 0, top = 0;
    while (adet < 15 && top + x.taban * Math.pow(x.artis, lv + adet - 1) <= butce) { top += x.taban * Math.pow(x.artis, lv + adet - 1); adet++; }
    if (adet) { await e(j, "kademe", { rol, anahtar: k, adet }); butce -= top; }
  }
  const es = Object.keys(d.ayar.esyalar?.[rol] ?? {});
  if (es.length) await e(j, "esya_al", { rol, anahtar: rnd(es) });
};

async function ortak(o, d, rol) {
  await kademeDene(o.j, d, rol);
  await e(o.j, "sandik_ac", {});
  for (const g of d.ayar.gorevler?.[rol] || []) await e(o.j, "gorev_al", { rol, id: g.id });
  const is = d.isletmeler[rol];
  if (["market", "restoran", "eglence"].includes(rol) && !(is.veri.gelisim?.mudur >= 1) && is.para > 700) await e(o.j, "gelistir", { rol, anahtar: "mudur" });
  if (["market", "restoran", "eglence"].includes(rol) && d.ben.enerji && d.ben.enerji.deger < 10 && d.ben.enerji.reklam_kalan > 0) await e(o.j, "reklam", {});
  if ((rol === "belediye" ? d.kasaba.kasa : is.para) > is.yukseltme * 1.4) await e(o.j, "yukselt", { rol });
  await gelisimDene(o.j, d, rol);
  // kasaba projesine katkı
  const pj = d.kasaba.proje;
  if (pj?.tur && pj.gerek) {
    const kasam = rol === "belediye" ? d.kasaba.kasa : is.para;
    const eksik = pj.gerek.para - (pj.para || 0);
    if (eksik > 0 && kasam > 4000) await e(o.j, "proje_bagis", { rol, miktar: Math.floor(Math.min(eksik, kasam * 0.15)) });
    if (rol !== "belediye") for (const [m, n] of Object.entries(pj.gerek.mallar)) {
      const kalan = n - (pj.mallar?.[m] || 0) - (pj.yolda?.[m] || 0);
      const v = Math.floor(Math.min(kalan, Math.max((is.stok[m] || 0) * 0.4, Math.min(is.stok[m] || 0, 5))));
      if (v >= Math.min(5, kalan) && v >= 1) await e(o.j, "proje_mal", { rol, mal: m, miktar: v });
    }
  }
  // gelen siparişler
  for (const s of d.siparisler.filter((s) => s.satici === rol && s.durum === "acik")) {
    if ((is.stok[s.mal] || 0) >= s.miktar) await e(o.j, "siparis_kabul", { id: s.id });
    else if (Math.random() < 0.3) await e(o.j, "siparis_reddet", { id: s.id });
  }
}

async function ciftlik(o, d) {
  const sv = d.isletmeler.ciftlik.seviye;
  const isler = d.isler.filter((x) => x.rol === "ciftlik");
  for (const x of isler.filter((x) => x.tur === "tarla" && x.ot)) if (Math.random() < 0.8) await e(o.j, "ot_temizle", { id: x.id });
  for (const x of isler.filter((x) => x.tur === "tarla" && new Date(x.bitis) <= simdi)) await e(o.j, "hasat", { id: x.id });
  for (const x of isler.filter((x) => x.tur === "tarla" && new Date(x.bitis) > simdi)) await e(o.j, "sula", { id: x.id });
  for (const x of isler.filter((x) => x.tur === "atolye" && new Date(x.bitis) <= simdi)) await e(o.j, "atolye_topla", { id: x.id });
  const d2 = await durum(o.j);
  const dolu = new Set(d2.isler.filter((x) => x.rol === "ciftlik" && x.tur === "tarla").map((x) => x.yuva));
  const stok = d2.isletmeler.ciftlik.stok;
  const urunler = Object.entries(d.ayar.tarla).filter(([, v]) => v.sv <= sv).map(([k]) => k).sort((a, b) => (stok[a] || 0) - (stok[b] || 0));
  for (let y = 0; y < 3 + 2 * (sv - 1) + 2; y++) if (!dolu.has(y)) await e(o.j, "ek", { yuva: y, urun: urunler[y % urunler.length] });
  for (const t of ["inek", "tavuk", "ari"]) if ((d2.isletmeler.ciftlik.veri.hayvan?.[t] || 0) > 0 && Math.random() < 0.6) await e(o.j, "sev", { tur: t });
  await e(o.j, "hayvan_topla", {});
  const d3 = await durum(o.j);
  for (const [i, p] of (d3.isletmeler.ciftlik.veri.pazar || []).entries()) {
    if (!p.tamam && Object.entries(p.mallar).every(([m, n]) => (d3.isletmeler.ciftlik.stok[m] || 0) >= n * 1.5)) await e(o.j, "pazar_teslim", { rol: "ciftlik", i });
  }
  for (const u of ["un", "peynir", "yogurt", "tereyag"]) {
    const a = d.ayar.atolye[u]; const girdi = Object.entries(a.girdi)[0];
    const n = Math.min(a.parti * sv, Math.floor((stok[girdi[0]] || 0) * 0.6 / girdi[1]));
    if (n >= 5) await e(o.j, "atolye", { urun: u, miktar: n });
  }
  if (d2.isletmeler.ciftlik.para > 2500) await e(o.j, "hayvan_al", { tur: rnd(["inek", "tavuk", "tavuk", "ari"]) });
  // fazlası bölge pazarına
  for (const m of ["bugday", "misir", "bal"]) if ((stok[m] || 0) > 250) await e(o.j, "gumruk_sat", { rol: "ciftlik", mal: m, miktar: 100, fiyat: d.ayar.mallar?.[m]?.taban });
  await ortak(o, d2, "ciftlik");
}

async function depo(o, d) {
  await ortak(o, d, "depo");
  const d2 = await durum(o.j);
  const v = d2.isletmeler.depo; const sv = v.seviye;
  const kap = 60 + 40 * (sv - 1);
  if ((v.veri.yipranma || 0) >= 60) await e(o.j, "kamyon_bakim", {});
  let hazir = d2.siparisler.filter((s) => s.durum === "hazir").sort((a, b) => a.miktar - b.miktar);
  for (let k = 0; k < 4 && hazir.length; k++) {
    const sec = []; let top = 0;
    for (const s of hazir) if (top + s.miktar <= kap) { sec.push(s.id); top += s.miktar; }
    if (!sec.length) { sec.push(hazir[0].id); say("depo:buyuk_siparis_cok_sefer"); } // kasadan büyük tek sipariş: birkaç sefer
    if (!(await e(o.j, "gonder", { siparisler: sec, kombo: Math.floor(Math.random() * 5) }))) break;
    hazir = hazir.filter((s) => !sec.includes(s.id));
  }
  const d3 = await durum(o.j);
  const yolda = (d3.isletmeler.depo.veri.kamyonlar || []).filter((t) => new Date(t) > simdi).length;
  if (d3.ayar.kamyon_sayi - yolda >= 2 && !d3.siparisler.some((s) => s.durum === "hazir")) {
    const i = (d3.isletmeler.depo.veri.ihale || []).findIndex((x) => !x.tamam && x.dk <= 120);
    if (i >= 0) await e(o.j, "ihale_al", { i });
  }
}

async function market(o, d) {
  const sv = d.isletmeler.market.seviye;
  for (const x of d.isler.filter((x) => x.rol === "market" && x.tur === "atolye" && new Date(x.bitis) <= simdi)) await e(o.j, "atolye_topla", { id: x.id });
  const stok = d.isletmeler.market.stok;
  if ((stok.un || 0) >= 10) await e(o.j, "atolye", { urun: "ekmek", miktar: Math.min(20 * sv, Math.floor(stok.un * 0.7)) });
  if (sv >= 2 && (stok.un || 0) >= 20 && (stok.tereyag || 0) >= 2) await e(o.j, "atolye", { urun: "simit", miktar: Math.min(20 * sv, Math.floor(stok.un * 0.3), Math.floor(stok.tereyag / 0.1)) });
  const bol = Object.entries(stok).filter(([m]) => !["un", "bugday", "misir"].includes(m)).sort((x, y) => y[1] - x[1])[0];
  if (bol && bol[1] > 30) await e(o.j, "kampanya", { mal: bol[0] });
  // canlı kasa: birkaç müşteri
  const mallar = Object.entries(stok).filter(([, n]) => n >= 2).map(([m]) => m);
  await e(o.j, "vardiya_baslat", { rol: "market" });
  for (let i = 0; i < 12 && mallar.length; i++) {
    const sepet = {}; for (let k = 0; k < 3; k++) sepet[rnd(mallar)] = 1;
    if (!(await e(o.j, "kasa", { sepet, yanlis: Math.random() < 0.1 }))) break;
    ileri(5);
  }
  await e(o.j, "vardiya_bitir", {});
  await ortak(o, d, "market");
}

async function restoran(o, d) {
  const sv = d.isletmeler.restoran.seviye;
  const stok = d.isletmeler.restoran.stok;
  const acik = Object.entries(d.ayar.yemekler).filter(([, y]) => y.sv <= sv);
  const yapilir = acik.filter(([, y]) => Object.entries(y.malzeme).every(([m, n]) => (stok[m] || 0) >= n * 5)).map(([k]) => k);
  const menu = (yapilir.length ? yapilir : acik.map(([k]) => k)).slice(0, 2 + 2 * sv);
  if (JSON.stringify(menu) !== JSON.stringify(d.isletmeler.restoran.veri.menu)) await e(o.j, "menu", { menu });
  if (sv >= 3 && !d.isletmeler.restoran.veri.uzmanlik) await e(o.j, "uzmanlik", { rol: "restoran", secim: Math.random() < 0.5 ? "kahvalti" : "esnaf" });
  await e(o.j, "vardiya_baslat", { rol: "restoran" });
  let kombo = 0;
  for (let i = 0; i < 8; i++) {
    const tabaklar = [rnd(menu), rnd(menu), rnd(menu)].map((y) => { kombo++; return { yemek: y, bahsis: Math.random() * 0.3, m: Math.random() < 0.4, k: Math.min(1.5, 1 + 0.05 * kombo), b: Math.random() < 0.2 ? 1.25 : 1 }; });
    const kizgin = Math.random() < 0.15 ? 1 : 0;
    if (kizgin) kombo = 0;
    const yanik = Math.random() < 0.1 ? [rnd(menu)] : [];
    const arg = { tabaklar, yanik, kizgin, kombo };
    if (i === 4 && Math.random() < 0.3) arg.elestirmen = Math.random() < 0.6;
    if (!(await e(o.j, "servis", arg))) break;
    ileri(15);
  }
  await e(o.j, "vardiya_bitir", {});
  await ortak(o, d, "restoran");
}

async function eglence(o, d) {
  const v = d.isletmeler.eglence.veri;
  if (!v.mekan) await e(o.j, "mekan_sec", { mekan: "lunapark" });
  if ((v.durum ?? 100) < 60) await e(o.j, "tamir", {});
  const stok = d.isletmeler.eglence.stok;
  const bufe = Object.entries(d.ayar.bufe).filter(([, b]) => Object.entries(b.malzeme).every(([m, n]) => (stok[m] || 0) >= n * 4)).map(([k]) => k);
  await e(o.j, "vardiya_baslat", { rol: "eglence" });
  for (let i = 0; i < 10; i++) {
    const urun = bufe.length ? rnd(bufe) : "tost";
    if (!(await e(o.j, "etkinlik", { kisi: 8, bufe: bufe.length ? 3 : 0, urun, bonus: Math.random() * 0.25, c: 1 + Math.floor(Math.random() * Math.min(5, d.isletmeler.eglence.seviye + 1)) }))) break;
    ileri(12);
  }
  await e(o.j, "vardiya_bitir", {});
  await ortak(o, d, "eglence");
}

async function belediye(o, d) {
  const k = d.kasaba;
  if (!k.proje?.tur) { const t = Object.keys(k.projeler).find((x) => !k.proje?.biten?.[x]); if (t) await e(o.j, "proje_sec", { tur: t }); }
  if (k.festival && k.kasa > 3 * k.festival.ucret && !(new Date(k.festival.hazir) > new Date(d.simdi))) await e(o.j, "festival", {});
  let kombo = 0;
  for (let i = 0; i < 6; i++) {
    const m = Math.random() < 0.6; kombo = Math.random() < 0.8 ? kombo + 1 : 0;
    if (!(await e(o.j, "sikayet", { m, kombo, b: Math.random() < 0.1 ? 1.5 : 1, kacan: Math.random() < 0.15 ? 1 : 0, ekip: rnd(["fen", "temizlik", "zabita", "acil"]) }))) break; ileri(6);
  }
  // imar: konutu parka/okula komşu boş arsaya koy
  const harita = d.isletmeler.belediye.veri.harita || [];
  const bos = []; for (let x = 0; x < 6; x++) for (let y = 0; y < 8; y++) if (!harita.some((b) => b.x === x && b.y === y)) bos.push({ x, y });
  const komsu = (p, tur) => harita.filter((b) => Math.abs(b.x - p.x) <= 1 && Math.abs(b.y - p.y) <= 1 && tur.includes(b.tur)).length;
  const en = (tur) => bos.sort((a, b) => komsu(b, tur) - komsu(a, tur))[0];
  if (k.nufus > k.konut_kap * 0.85) { const p = en(["park", "okul", "saglik"]); await e(o.j, "konut", p || {}); }
  if (k.nufus > k.hizmet_kap * 0.9) { const t = rnd(["okul", "saglik", "park", "enerji"]); const p = t === "enerji" ? bos[bos.length - 1] : en(["konut"]); await e(o.j, "hizmet", { bina: t, ...(p || {}) }); }
  for (const kart of d.kartlar.filter((x) => x.secilen == null)) {
    const en = kart.secenekler.reduce((b, s, i) => ((s.mutluluk || 0) * 50 + (s.para || 0) > (kart.secenekler[b].mutluluk || 0) * 50 + (kart.secenekler[b].para || 0) ? i : b), 0);
    await e(o.j, "kart", { id: kart.id, secim: en });
  }
  if (k.mutluluk > 85 && k.vergi < 0.15) await e(o.j, "vergi", { oran: Math.round((k.vergi + 0.01) * 100) / 100 });
  if (k.mutluluk < 70 && k.vergi > 0.08) await e(o.j, "vergi", { oran: Math.round((k.vergi - 0.01) * 100) / 100 });
  await ortak(o, d, "belediye");
}
const OYNA = { ciftlik, depo, market, restoran, eglence, belediye };

// ana döngü
const gunluk = [];
const bitis = bas + GUN * 24 * 3600_000;
let sonGun = 0;
while (simdi < bitis) {
  const saat = (new Date(simdi).getUTCHours() + 3) % 24;
  for (const o of oyuncular) {
    if (simdi < o.sonraki) continue;
    if (saat < 8 || saat >= 24) { o.sonraki = simdi + 30 * 60_000; continue; }
    const d = await durum(o.j);
    for (const r of o.roller) if (!TEMBEL.has(r)) { await OYNA[r](o, await durum(o.j)); }
    if (Math.random() < 0.15) await e(o.j, "mesaj", { metin: rnd(["Süt lazım!", "Kamyon yola çıkıyor", "Ekmek bitti", "Harika gidiyoruz"]) });
    o.sonraki = simdi + (60 + Math.random() * 120) * 60_000; // 1-3 saatte bir girer
  }
  ileri(30 * 60);
  const gun = Math.floor((simdi - bas) / 86_400_000);
  if (gun > sonGun) {
    sonGun = gun;
    const d = await durum(ali);
    const k = d.kasaba;
    gunluk.push({ gun, nufus: k.nufus, mutluluk: Math.round(k.mutluluk), gida: k.gosterge.ihtiyac, eg: k.gosterge.eglence, hz: k.gosterge.hizmet,
      kasa: k.kasa, fest: k.dun?.festival ?? 0, proje: (k.proje?.tur || "-") + ":" + (k.proje?.asama ?? "") + " biten:" + (k.proje?.toplam ?? 0), olay: k.olay?.ad ? k.olay.ad + ":" + (k.olay.sonuc || "sürüyor") : "", hava: k.hava,
      hafta: (k.hafta?.no || 0) + (k.hafta?.tamam ? "✓" : ""), roller: Object.entries(d.isletmeler).map(([r, v]) => `${r.slice(0, 4)}:${v.seviye}:${v.para}`).join(" "),
      maas: Object.entries(k.dun || {}).filter(([x]) => x.startsWith("maas_")).map(([x, v]) => x.slice(5, 9) + ":" + Math.round(v)).join(" "),
      ms_max: Math.max(...sureler.splice(0)), itibar: Object.entries(d.isletmeler).map(([r, v]) => r.slice(0, 3) + (v.veri.itibar ?? "-")).join(" "), uzm: d.isletmeler.restoran.veri.uzmanlik,
      yip: d.isletmeler.depo.veri.yipranma, koms: d.isletmeler.belediye.veri.komsuluk,
      oyuncu: (d.oyuncular || []).map((x) => `${x.ad}:xp${x.istatistik?.xp ?? 0}:⭐${(x.istatistik?.yildiz_restoran ?? 0) + (x.istatistik?.yildiz_market ?? 0) + (x.istatistik?.yildiz_eglence ?? 0)}`).join(" ") });
    console.log(JSON.stringify(gunluk.at(-1)));
  }
}
console.log("\nEN SIK HATALAR:");
for (const [m, n] of [...hatalar].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(n, m);
console.log("\nBAŞARILI EYLEMLER:", JSON.stringify(Object.fromEntries([...sayac].sort())));
await c.end();
