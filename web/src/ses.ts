// Ses efektleri ve hafif arka plan müziği. Dosya indirmeden, tarayıcının ses motoruyla üretilir.
let ctx: AudioContext | null = null;
let ana: GainNode | null = null;
let muzikZaman: number | undefined;

const ayar = {
  get efekt() { return localStorage.getItem("kasaba_ses") !== "0"; },
  set efekt(v: boolean) { localStorage.setItem("kasaba_ses", v ? "1" : "0"); },
  get muzik() { return localStorage.getItem("kasaba_muzik") === "1"; },
  set muzik(v: boolean) { localStorage.setItem("kasaba_muzik", v ? "1" : "0"); },
};
export const sesAyar = ayar;

function hazirla() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    ana = ctx.createGain(); ana.gain.value = 0.5; ana.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function nota(frekans: number, bas: number, sure: number, tur: OscillatorType = "sine", ses = 0.2) {
  const c = hazirla(); if (!c || !ana) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = tur; o.frequency.value = frekans;
  const t = c.currentTime + bas;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(ses, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + sure);
  o.connect(g); g.connect(ana);
  o.start(t); o.stop(t + sure + 0.05);
}

export type SesTuru = "tik" | "para" | "basari" | "hata" | "kamyon";
export function cal(tur: SesTuru) {
  if (!ayar.efekt) return;
  switch (tur) {
    case "tik": nota(880, 0, 0.08, "triangle", 0.12); break;
    case "para": nota(1318, 0, 0.12, "square", 0.06); nota(1760, 0.07, 0.2, "square", 0.06); break;
    case "basari": [523, 659, 784, 1046].forEach((f, i) => nota(f, i * 0.08, 0.25, "triangle", 0.12)); break;
    case "hata": nota(196, 0, 0.18, "sawtooth", 0.06); nota(165, 0.12, 0.22, "sawtooth", 0.06); break;
    case "kamyon": nota(330, 0, 0.18, "square", 0.05); nota(330, 0.25, 0.25, "square", 0.05); break;
  }
}

// Arka plan müziği: yumuşak, pentatonik, yavaş tekrar eden bir ezgi
const DIZI = [392, 440, 523, 587, 659, 784];
export function muzikBaslat() {
  if (!ayar.muzik || muzikZaman !== undefined) return;
  if (!hazirla()) return;
  let adim = 0;
  const cal1 = () => {
    if (document.visibilityState !== "visible") return;
    const kok = [196, 220, 174.6, 196][Math.floor(adim / 8) % 4];
    if (adim % 8 === 0) { nota(kok, 0, 3.2, "sine", 0.05); nota(kok * 1.5, 0, 3.2, "sine", 0.03); }
    if (Math.random() < 0.7) nota(DIZI[Math.floor(Math.random() * DIZI.length)], 0, 0.9, "triangle", 0.035);
    adim++;
  };
  muzikZaman = window.setInterval(cal1, 420);
}
export function muzikDurdur() { clearInterval(muzikZaman); muzikZaman = undefined; }
