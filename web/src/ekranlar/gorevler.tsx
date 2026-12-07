// Günlük rol görevleri ve haftalık kasaba hedefi
import type { Ctx } from "../app";
import type { Durum, Rol } from "../api";
import { Cubuk, Kutu, kalanYazi, sayi, simdi, tl } from "../ui";

interface Gorev { id: string; ad: string; anahtar: string; hedef: number; sabit?: boolean }

export function gorevDurumu(d: Durum, rol: Rol) {
  const isl = d.isletmeler[rol];
  const liste: Gorev[] = d.ayar.gorevler?.[rol] ?? [];
  const gun = d.kasaba.gun;
  const alinan: string[] = isl.veri.gorev?.gun === gun ? isl.veri.gorev.alinan ?? [] : [];
  return liste.map((g) => {
    const hedef = g.hedef * (g.sabit ? 1 : isl.seviye);
    const ilerleme = d.kasaba.gunluk?.[g.anahtar] ?? 0;
    return { ...g, hedef, ilerleme, alindi: alinan.includes(g.id), hazir: ilerleme >= hedef && !alinan.includes(g.id) };
  });
}

export function GunlukGorevler({ c, rol }: { c: Ctx; rol: Rol }) {
  const { d } = c;
  const g = gorevDurumu(d, rol);
  if (!g.length) return null;
  const sv = d.isletmeler[rol].seviye;
  const odul = (d.ayar.gorev_odul ?? 80) * sv, bonus = (d.ayar.gorev_bonus ?? 150) * sv;
  const tamam = g.filter((x) => x.alindi).length;
  return (
    <Kutu baslik="📋 Bugünün görevleri" sag={<small class="soluk">{tamam}/{g.length} · hepsine +{tl(bonus)}</small>}>
      {g.map((x) => (
        <div key={x.id} class="gorev">
          <div class="satir">
            <span>{x.alindi ? "✅" : x.hazir ? "🎁" : "⬜"} {x.ad.replace("%s", sayi(x.hedef))}</span>
            {x.hazir ? (
              <button class="ana kucuk" onClick={() => c.e("gorev_al", { rol, id: x.id }, `Ödül alındı: ${tl(odul)}`)}>Al {tl(odul)}</button>
            ) : (
              <small class="soluk">{sayi(Math.min(x.ilerleme, x.hedef))}/{sayi(x.hedef)}</small>
            )}
          </div>
          {!x.alindi && <Cubuk deger={x.ilerleme / x.hedef} />}
        </div>
      ))}
      <p class="soluk kucuk-yazi">Görevler her gün yenilenir. Hedefler işletmenin seviyesiyle büyür.</p>
    </Kutu>
  );
}

export function bayramMi(d: Durum) {
  const b = d.kasaba.hafta?.bayram_bitis;
  return !!b && new Date(b).getTime() > simdi();
}

export function HaftaKarti({ d }: { d: Durum }) {
  const h = d.kasaba.hafta;
  if (!h?.hedefler) return null;
  const kalanGun = Math.max(0, h.bitis_gun - d.kasaba.gun);
  return (
    <Kutu baslik={`🎯 ${h.no}. haftanın kasaba hedefi`} sag={<small class="soluk">{h.tamam ? "Tuttu!" : kalanGun ? `${kalanGun} gün kaldı` : "son gün"}</small>}>
      {bayramMi(d) && <p class="bayram-yazi">🎉 Kasabada bayram var! Eğlenceye herkes geliyor. Bitmesine {kalanYazi(h.bayram_bitis)}.</p>}
      {h.hedefler.map((x: { anahtar: string; ad: string; hedef: number }) => {
        const v = h.ilerleme?.[x.anahtar] ?? 0;
        return (
          <div key={x.anahtar} class="gorev">
            <div class="satir"><span>{v >= x.hedef ? "✅" : "⬜"} {sayi(x.hedef)} {x.ad}</span><small class="soluk">{sayi(Math.min(v, x.hedef))}/{sayi(x.hedef)}</small></div>
            <Cubuk deger={v / x.hedef} />
          </div>
        );
      })}
      <p class="soluk kucuk-yazi">Üçü de tutarsa Belediye kasasına {tl(h.odul)}, herkese +5 mutluluk ve 1 gün bayram. Herkes birlikte çalışır.</p>
    </Kutu>
  );
}
