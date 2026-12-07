import { useEffect, useRef, useState } from "preact/hooks";
import type { Durum, Rol } from "../api";
import { ROL_AD } from "../ui";
import type { KasabaSahne } from "./kasaba3d";

export function Kasaba3D({ d, sec }: { d: Durum; sec: (r: Rol) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sahne = useRef<KasabaSahne | null>(null);
  const [etiket, setEtiket] = useState<string | null>(null);
  const [hata, setHata] = useState(false);
  const secRef = useRef(sec);
  secRef.current = sec;

  useEffect(() => {
    let iptal = false;
    // 3D kodu ayrı parça olarak yüklenir; ilk açılış hızlı kalır
    import("./kasaba3d").then(({ KasabaSahne }) => {
      if (iptal || !canvas.current) return;
      try {
        sahne.current = new KasabaSahne(canvas.current, (r) => {
          setEtiket(ROL_AD[r]);
          setTimeout(() => setEtiket(null), 1500);
          secRef.current(r);
        });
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
      {etiket && <div class="sahne-etiket">{etiket}</div>}
      <small class="sahne-ipucu">Kaydırarak döndür · binaya dokun</small>
    </div>
  );
}
