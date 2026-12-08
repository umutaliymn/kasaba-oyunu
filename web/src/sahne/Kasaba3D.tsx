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
function BinaKarti({ d, rol, kapat, git }: { d: Durum; rol: Rol; kapat: () => void; git: (s: string) => void }) {
  const i = d.isletmeler[rol];
  const k = d.kasaba;
  const stok = (Object.entries(i.stok) as [Mal, number][]).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const benim = d.ben.roller.includes(rol);
  const sahip = i.oyuncu ? (i.aktif ? i.oyuncu : `${i.oyuncu} (uzakta, NPC idare ediyor)`) : "NPC işletiyor";
  const gelir = k.gunluk?.["gelir_" + rol] ?? 0;
  return (
    <div class="bina-karti" onClick={(e) => e.stopPropagation()}>
      <div class="satir"><b>{ROL_EMOJI[rol]} {ROL_AD[rol]} <small class="soluk">Sv{i.seviye}</small></b><button class="kucuk ikincil" onClick={kapat}>✕</button></div>
      <small>{sahip}</small>
      {rol === "belediye" ? (
        <div class="bina-bilgi">
          <span>👥 {k.nufus}/{k.konut_kap} kişi</span><span>🏠 {k.konut} konut bloğu</span><span>🏥 {k.hizmet} hizmet binası</span><span>💰 Kasa {tl(k.kasa)}</span>
        </div>
      ) : (
        <div class="bina-bilgi">
          <span>💰 {tl(i.para)}</span><span>📈 Bugün {tl(gelir)} satış</span>
          {stok.map(([m, v]) => <span key={m}>{mal(m)} {sayi(v)}</span>)}
          {rol === "eglence" && <span>🎟️ {i.veri.mekan === "lunapark" ? "Lunapark" : i.veri.mekan === "sinema" ? "Sinema" : "Mekan seçilmedi"}</span>}
        </div>
      )}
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
