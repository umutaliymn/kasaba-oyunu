import { useEffect, useRef, useState } from "preact/hooks";
import type { Durum, Rol } from "../api";
import { ROL_AD, ROL_EMOJI, mal, sayi, tl } from "../ui";
import type { Mal } from "../api";
import type { KasabaSahne, SeferBilgi } from "./kasaba3d";
import { simdi } from "../ui";

export function Kasaba3D({ d, git }: { d: Durum; git: (s: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sahne = useRef<KasabaSahne | null>(null);
  const [secili, setSecili] = useState<Rol | null>(null);
  const [sefer, setSefer] = useState<SeferBilgi | null>(null);
  const [hata, setHata] = useState(false);

  useEffect(() => {
    let iptal = false;
    // 3D kodu ayrı parça olarak yüklenir; ilk açılış hızlı kalır
    import("./kasaba3d").then(({ KasabaSahne }) => {
      if (iptal || !canvas.current) return;
      try {
        sahne.current = new KasabaSahne(canvas.current, (r, sf) => { if (sf) { setSefer(sf); setSecili(null); } else { setSecili(r); setSefer(null); } });
        sahne.current.guncelle(d);
      } catch { setHata(true); }
    });
    return () => { iptal = true; sahne.current?.kapat(); sahne.current = null; };
  }, []);

  useEffect(() => { sahne.current?.guncelle(d); }, [d]);
  // tarlalar büyürken sahne kendini güncellesin
  useEffect(() => {
    const i = setInterval(() => sahne.current?.guncelle(d), 20000);
    return () => clearInterval(i);
  }, [d]);

  if (hata) return null;
  return (
    <div class="sahne">
      <canvas ref={canvas} />
      <div class="sahne-dugmeler">
        <button class="kucuk ikincil" onClick={() => sahne.current?.yakinlas(1.25)}>＋</button>
        <button class="kucuk ikincil" onClick={() => sahne.current?.yakinlas(0.8)}>－</button>
      </div>
      {sefer && <KamyonKarti sf={sefer} kapat={() => setSefer(null)} />}
      {secili && <BinaKarti d={d} rol={secili} kapat={() => setSecili(null)} git={git} />}
      <small class="sahne-ipucu">Kaydırarak döndür · binaya veya kamyona dokun</small>
    </div>
  );
}

/** Kasabada bir binaya dokununca: kimin, hangi seviyede, elinde ne var, bugün ne kazandı */
// her rolün ürettiği mallar (bilgi kartında "bugün üretilen")
const URETIR: Record<Rol, Mal[]> = {
  ciftlik: ["bugday", "misir", "domates", "patates", "sut", "yumurta", "bal", "un", "peynir", "yogurt", "tereyag"],
  market: ["ekmek", "simit"], depo: [], restoran: [], eglence: [], belediye: [],
};
const kalanDk = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - simdi()) / 60000));

function BinaKarti({ d, rol, kapat, git }: { d: Durum; rol: Rol; kapat: () => void; git: (s: string) => void }) {
  const i = d.isletmeler[rol];
  const k = d.kasaba;
  const g = k.gunluk ?? {};
  const stok = (Object.entries(i.stok) as [Mal, number][]).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]);
  const benim = d.ben.roller.includes(rol);
  const sahip = i.oyuncu ? (i.aktif ? i.oyuncu : `${i.oyuncu} (uzakta, NPC idare ediyor)`) : "NPC işletiyor";
  const gelir = g["gelir_" + rol] ?? 0;
  const evre: string = (d.ayar.evre_ad?.[rol === "eglence" && i.veri.mekan ? `eglence_${i.veri.mekan}` : rol] ?? d.ayar.evre_ad?.[rol] ?? [])[i.seviye] ?? "";
  const itibar = Number(i.veri.itibar ?? 3);
  const kd = Object.values((i.veri.kademe ?? {}) as Record<string, number>);
  const kdOrt = kd.length ? Math.round(kd.reduce((a, b) => a + b, 0) / kd.length) : 0;
  const isler = d.isler.filter((j) => j.rol === rol);
  const atolye = isler.filter((j) => j.tur === "atolye");
  const uretim = URETIR[rol].map((m) => [m, g["uretim_" + m] ?? 0] as [Mal, number]).filter(([, v]) => v >= 1);
  const satis = rol === "market" ? (Object.keys(g).filter((x) => x.startsWith("satis_")).map((x) => [x.slice(6), g[x]] as [Mal, number]).filter(([m, v]) => v >= 1 && (m as string) !== "sebze").sort((a, b) => b[1] - a[1])) : [];
  const gelen = d.siparisler.filter((s) => s.satici === rol && (s.durum === "acik" || s.durum === "hazir")).length;
  const bekleyen = d.siparisler.filter((s) => s.alici === rol && (s.durum === "acik" || s.durum === "hazir" || s.durum === "yolda")).length;
  // dikkat: üretimi durduran eksikler
  const uyari: string[] = [];
  const st = (m: Mal) => i.stok[m] ?? 0;
  if (rol === "market") {
    if (st("un") < 1) uyari.push("Un yok: fırın ekmek pişiremez. Çiftlik ya da Depo'dan un iste.");
    if (st("ekmek") < 1) uyari.push("Rafta ekmek kalmadı.");
  }
  if (rol === "eglence") for (const m of ["ekmek", "misir"] as Mal[]) if (st(m) < 1) uyari.push(`Büfede ${mal(m)} yok.`);
  if (rol === "restoran") {
    const eksik = new Set<Mal>();
    for (const y of (i.veri.menu ?? []) as string[]) for (const m of Object.keys(d.ayar.yemekler?.[y]?.malzeme ?? {}) as Mal[]) if (st(m) < 1) eksik.add(m);
    if (eksik.size) uyari.push(`Menü için eksik: ${[...eksik].map((m) => mal(m)).join(", ")}`);
  }
  if (rol === "ciftlik" && st("bugday") < 2 && st("misir") < 1) uyari.push("Ambarda yem yok: hayvan yemi parayla alınıyor.");
  if (rol === "eglence" && (i.veri.durum ?? 100) < 60) uyari.push(`Mekan yıprandı (%${Math.round(i.veri.durum ?? 100)}), tamir gerek.`);
  if (rol === "depo" && Number(i.veri.yipranma ?? 0) >= (d.ayar.yipranma_sinir ?? 70)) uyari.push("Kamyonlar yıprandı, seferler yavaş. Bakım gerek.");
  return (
    <div class="bina-karti" onClick={(e) => e.stopPropagation()}>
      <div class="satir"><b>{ROL_EMOJI[rol]} {ROL_AD[rol]} <small class="soluk">{evre ? `${evre} · ` : ""}Sv{i.seviye}</small></b><button class="kucuk ikincil" onClick={kapat}>✕</button></div>
      <small>{sahip}</small>
      <div class="bina-kaydir">
        {rol === "belediye" ? (
          <div class="bina-bilgi">
            <span>👥 {k.nufus}/{k.konut_kap} kişi</span><span>😊 Mutluluk {Math.round(k.mutluluk)}</span><span>🏠 {k.konut} konut</span><span>🏥 {k.hizmet} hizmet binası</span>
            <span>💰 Kasa {tl(k.kasa)}</span><span>🧾 Vergi %{Math.round(k.vergi * 100)} · bugün {tl(g.vergi ?? 0)}</span><span>📣 Bugün {sayi(g.sikayet ?? 0)} şikayet çözüldü</span>
            {kdOrt > 0 && <span>🪜 Ekipler ort. Lv {kdOrt}</span>}<span>🤝 Güven {itibar.toFixed(1)}</span>
          </div>
        ) : (
          <>
            <div class="bina-bilgi">
              <span>💰 {tl(i.para)}</span><span>📈 Bugün {tl(gelir)} gelir</span><span>⭐ İtibar {itibar.toFixed(1)}</span>
              {kdOrt > 0 && <span>🪜 İstasyonlar ort. Lv {kdOrt}</span>}
              {rol === "eglence" && <span>🎟️ {i.veri.mekan === "lunapark" ? "Lunapark" : i.veri.mekan === "sinema" ? "Sinema" : "Mekan seçilmedi"} · bugün {sayi(g.ziyaretci ?? 0)} ziyaretçi</span>}
              {rol === "eglence" && <span>🔧 Bakım %{Math.round(i.veri.durum ?? 100)}</span>}
              {rol === "restoran" && <span>🍽️ Bugün {sayi(g.porsiyon ?? 0)} porsiyon</span>}
              {rol === "market" && <span>🛒 Bugün {sayi(g.canli_musteri ?? 0)} müşteri kasada</span>}
              {rol === "depo" && <span>🚚 {d.ayar.kamyon_sayi} kamyon · {d.ayar.kamyon_kapasite} adet · bugün {sayi(g.sefer ?? 0)} sefer</span>}
              {rol === "depo" && <span>📦 Bugün {sayi(g.teslim ?? 0)} birim teslim</span>}
              {gelen > 0 && <span>📥 {gelen} sipariş bekliyor</span>}
              {bekleyen > 0 && <span>🕒 {bekleyen} siparişi yolda/bekliyor</span>}
            </div>
            {(uretim.length > 0 || atolye.length > 0 || rol === "market") && (
              <div class="bina-blok">
                <b>🏭 Üretim</b>
                {atolye.map((j) => <div key={j.id}>{mal(j.mal as Mal)} {sayi(j.miktar)} · {kalanDk(j.bitis) > 0 ? `${kalanDk(j.bitis)} dk kaldı` : "hazır, toplanmayı bekliyor"}</div>)}
                {rol === "market" && !atolye.some((j) => j.mal === "ekmek") && (
                  <div class="soluk">{st("un") >= 1 ? (i.aktif ? "Fırında parti yok: çırak yavaş pişiriyor (fırına dokunup parti başlatmak çok daha hızlı)." : "Fırını NPC işletiyor.") : "Fırın duruyor: un yok."}</div>
                )}
                {rol === "ciftlik" && <div class="soluk">{isler.filter((j) => j.tur === "tarla").length} tarla ekili, {isler.filter((j) => j.tur === "tarla" && kalanDk(j.bitis) === 0).length} hasat bekliyor</div>}
                {uretim.length > 0 && <div>Bugün üretilen: {uretim.map(([m, v]) => `${mal(m)} ${sayi(v)}`).join(" · ")}{(g.cirak_ekmek || g.cirak_un) ? <small class="soluk"> (çırak: {g.cirak_ekmek ? `${sayi(g.cirak_ekmek)} ekmek` : ""}{g.cirak_un ? ` ${sayi(g.cirak_un)} un` : ""})</small> : null}</div>}
              </div>
            )}
            {satis.length > 0 && <div class="bina-blok"><b>🧾 Bugün satılan</b><div>{satis.slice(0, 8).map(([m, v]) => `${mal(m)} ${sayi(v)}`).join(" · ")}</div></div>}
            <div class="bina-blok">
              <b>📦 Stok</b>
              <div>{stok.length ? stok.map(([m, v]) => `${mal(m)} ${sayi(v)}`).join(" · ") : <span class="soluk">Boş</span>}</div>
            </div>
          </>
        )}
        {uyari.length > 0 && <div class="bina-blok uyari">{uyari.map((u) => <div key={u}>⚠️ {u}</div>)}</div>}
      </div>
      {benim && <button class="ana kucuk" onClick={() => { kapat(); git(rol); }}>İşletmeme git</button>}
    </div>
  );
}

const yerAd = (r: string | null) => r === "gumruk" ? "🛃 Gümrük kapısı" : r === "proje" ? "🏗️ Şantiye" : r ? `${ROL_EMOJI[r as Rol]} ${ROL_AD[r as Rol]}` : "🛃 Gümrük kapısı";
const sure = (ms: number) => {
  const dk = Math.max(0, Math.ceil(ms / 60000));
  return dk >= 60 ? `${Math.floor(dk / 60)} sa ${dk % 60} dk` : `${dk} dk`;
};

/** Yoldaki bir kamyona dokununca: ne taşıyor, nereden nereye, ne kadar kaldı */
function KamyonKarti({ sf, kapat }: { sf: SeferBilgi; kapat: () => void }) {
  const [, tikla] = useState(0);
  useEffect(() => { const i = setInterval(() => tikla((x) => x + 1), 1000); return () => clearInterval(i); }, []);
  const an = simdi();
  const bos = sf.siparisler.length === 0;
  const durum = bos ? "🅿️ Depoda boşta bekliyor" : an < sf.teslim ? `🚚 Yolda · varışa ${sure(sf.teslim - an)}` : an < sf.donus ? `↩️ Teslim etti, dönüyor · ${sure(sf.donus - an)}` : "✅ Döndü";
  const yuk = sf.siparisler.reduce((t, s) => t + s.miktar, 0);
  return (
    <div class="bina-karti" onClick={(e) => e.stopPropagation()}>
      <div class="satir"><b>{sf.depo ? "🚛 Depo kamyonu" : "🚚 Dış nakliye"}</b><button class="kucuk ikincil" onClick={kapat}>✕</button></div>
      <small>{durum}</small>
      {!bos && (
        <div class="kamyon-yuk">
          {sf.siparisler.map((s) => (
            <div key={s.id} class="satir"><span>{mal(s.mal)} {sayi(s.miktar)}</span><small>{yerAd(s.satici ?? (s.kaynak === "kasaba" ? null : "gumruk"))} → {yerAd(s.alici)}</small></div>
          ))}
          <small class="soluk">Toplam yük: {sayi(yuk)} birim{an < sf.teslim ? ` · varış ${new Date(sf.teslim).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}` : ""}</small>
        </div>
      )}
    </div>
  );
}
