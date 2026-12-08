// Enerji: kapasiteyle çalışan rollerde (Market kasası, Restoran servisi, Eğlence etkinliği) canlı oynamanın yakıtı.
import type { Ctx } from "./app";
import type { Rol } from "./api";
import { simdi } from "./ui";

export function enerjiSimdi(c: Ctx): number {
  const e = c.d.ben.enerji;
  if (!e) return 999;
  const gecen = (simdi() - new Date(c.d.simdi).getTime()) / 60000 / e.dk;
  return e.deger >= e.max ? e.deger : Math.min(e.max, e.deger + Math.max(0, gecen));
}

/** Bu enerjiyle kaç birim (müşteri / tabak / misafir) daha karşılanabilir */
export function enerjiBirim(c: Ctx, rol: Rol, bekleyen = 0): number {
  const m = c.d.ben.enerji?.maliyet?.[rol] ?? 1;
  return Math.max(0, Math.floor((enerjiSimdi(c) + 1e-6) / m) - bekleyen);
}

/** Bir sonraki enerji puanına kalan dakika */
export function sonrakiEnerjiDk(c: Ctx): number {
  const e = c.d.ben.enerji;
  if (!e) return 0;
  const v = enerjiSimdi(c);
  return Math.ceil((1 - (v % 1)) * e.dk);
}
