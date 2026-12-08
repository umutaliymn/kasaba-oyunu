import type { Ctx } from "../app";
import type { Rol } from "../api";
import { Kutu, tl } from "../ui";
import * as THREE from "three";
import type { Sahne3D } from "../sahne3d/motor";

// Kademe merdiveni (sunucudaki oyun.kademe ile aynı kurallar): her istasyon 1-100 seviye,
// 10/25/50/75/100'de yıldız; 10, 50, 100'de yeni göz; 25 ve 75'te ürün fiyatı ×1,25; her seviye fiyata +%1, hıza +%2.
export const YILDIZ_ESIK = [10, 25, 50, 75, 100];
export const kademeGoz = (lv: number) => 1 + (lv >= 10 ? 1 : 0) + (lv >= 50 ? 1 : 0) + (lv >= 100 ? 1 : 0);
export const kademeCarpan = (lv: number) => (1 + 0.01 * lv) * Math.pow(1.25, (lv >= 25 ? 1 : 0) + (lv >= 75 ? 1 : 0));
export const kademeHiz = (lv: number) => 1 + 0.02 * (lv - 1);

export function kademeBilgi(c: Ctx, rol: Rol, anahtar: string) {
  const cfg = c.d.ayar.kademe?.[rol]?.[anahtar];
  if (!cfg) return null;
  const isl = c.d.isletmeler[rol];
  const lv: number = isl.veri.kademe?.[anahtar] ?? 1;
  const tavan: number = c.d.ayar.kademe_tavan?.[isl.seviye] ?? 100;
  const acilis: number = cfg.sv ?? 1;
  const kilitli = acilis > isl.seviye;
  const para: number = rol === "belediye" ? c.d.kasaba.kasa : isl.para;
  const maliyet = (n: number) => Math.round(cfg.taban * Math.pow(cfg.artis, n - 1));
  let top = 0, adet = 0;
  while (lv + adet < tavan && adet < 100 && top + maliyet(lv + adet) <= para) { top += maliyet(lv + adet); adet++; }
  const sonraki = YILDIZ_ESIK.find((y) => y > lv) ?? 100;
  const onceki = [...YILDIZ_ESIK].reverse().find((y) => y <= lv) ?? 0;
  return {
    cfg, lv, tavan, kilitli, acilis, dolu: kilitli || lv >= tavan, maliyet: maliyet(lv), yeter: para >= maliyet(lv), maxAdet: adet, maxMaliyet: top,
    yildiz: YILDIZ_ESIK.filter((y) => lv >= y).length, sonraki, ilerleme: (lv - onceki) / Math.max(1, sonraki - onceki),
  };
}

/** Rolün evre adları (Eğlence'de mekana göre) */
export function evreAdlari(c: Ctx, rol: Rol): string[] {
  const mekan = rol === "eglence" ? c.d.isletmeler.eglence?.veri?.mekan : null;
  return c.d.ayar.evre_ad?.[mekan ? `${rol}_${mekan}` : rol] ?? c.d.ayar.evre_ad?.[rol] ?? [];
}

/** İstasyon merdivenleri: ×1 / ×10 / MAX ile seviye al, sonraki yıldıza ilerleme çubuğu */
export function KademePaneli({ c, rol, baslik, aciklama, adlar }: { c: Ctx; rol: Rol; baslik: string; aciklama?: string; adlar?: Record<string, { ad: string; emoji: string }> }) {
  const tanim0 = c.d.ayar.kademe?.[rol] as Record<string, { ad: string; emoji: string }> | undefined;
  if (!tanim0) return null;
  const tanim = Object.fromEntries(Object.entries(tanim0).map(([k, t]) => [k, { ...t, ...(adlar?.[k] ?? {}) }]));
  const isl = c.d.isletmeler[rol];
  const evreAd = evreAdlari(c, rol);
  const sonrakiEvre = (c.d.ayar.evre_kademe ?? [])[isl.seviye + 1];
  return (
    <Kutu baslik={baslik} sag={<small class="soluk">{evreAd[isl.seviye] ?? ""}</small>}>
      <p class="soluk kucuk-yazi">
        {aciklama ?? "Her seviye o istasyonun yemeklerini %1 pahalı, %2 hızlı yapar. ⭐ 10, 50, 100: yeni göz. ⭐ 25, 75: fiyat ×1,25."}
        {sonrakiEvre ? ` ${evreAd[isl.seviye + 1] ?? "Sonraki evre"} için açık olanların hepsi en az ${sonrakiEvre}. seviye olmalı.` : ""}
      </p>
      {Object.entries(tanim).map(([k, t]) => {
        const b = kademeBilgi(c, rol, k)!;
        if (b.kilitli) return (
          <div key={k} class="kademe kilitli"><div class="satir"><span>🔒 {t.emoji} <b>{t.ad}</b></span><small class="soluk">{evreAd[b.acilis] ?? `${b.acilis}. seviye`} evresinde açılır</small></div></div>
        );
        const al = (adet: number, yazi: string) => c.e("kademe", { rol, anahtar: k, adet }, yazi);
        return (
          <div key={k} class="kademe">
            <div class="satir">
              <span>{t.emoji} <b>{t.ad}</b> Lv {b.lv} <span class="kademe-yildiz">{"★".repeat(b.yildiz)}{"☆".repeat(5 - b.yildiz)}</span></span>
              <small class="soluk">{kademeGoz(b.lv)} göz · ×{kademeCarpan(b.lv).toFixed(2)}</small>
            </div>
            <div class="cubuk"><div style={{ width: `${Math.round(b.ilerleme * 100)}%`, background: "#e3b23c" }} /></div>
            <div class="dugmeler">
              {b.dolu ? <small class="soluk">Bu evrede en üst seviye ({b.tavan}). İşletmeyi büyüt.</small> : (
                <>
                  <button class="kucuk" disabled={!b.yeter} onClick={() => al(1, `${t.ad} Lv ${b.lv + 1}`)}>+1 ({tl(b.maliyet)})</button>
                  <button class="kucuk ikincil" disabled={b.maxAdet < 2} onClick={() => al(10, `${t.ad} yükseldi`)}>+10</button>
                  <button class="kucuk ikincil" disabled={b.maxAdet < 2} onClick={() => al(100, `${t.ad} +${b.maxAdet}`)}>MAX +{b.maxAdet} ({tl(b.maxMaliyet)})</button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </Kutu>
  );
}

/** Oyuncunun kendi istatistikleri (yıldız bakiyesi, eşyalar) */
export function benimIst(c: Ctx): Record<string, any> {
  return ((c.d as any).oyuncular ?? []).find((o: any) => o.ben)?.istatistik ?? {};
}
export function yildizBakiye(ist: Record<string, any>) {
  return Object.entries(ist).filter(([k]) => k.startsWith("yildiz_") && k !== "yildiz_harcanan").reduce((t, [, v]) => t + (+v || 0), 0) - (+ist.yildiz_harcanan || 0);
}
/** Eşyanın etkisi (oran × seviye); sahnede hız, sabır gibi istemci tarafı etkiler için */
export function esyaEtki(c: Ctx, rol: Rol, anahtar: string) {
  const lv = +(benimIst(c).esya?.[rol]?.[anahtar] ?? 0);
  return lv * (c.d.ayar.esyalar?.[rol]?.[anahtar]?.oran ?? 0);
}

/** Kalıcı eşyalar: vardiya yıldızlarıyla alınır, oyuncuda kalır (sonraki sezona da taşınır) */
export function EsyaPaneli({ c, rol }: { c: Ctx; rol: Rol }) {
  const tanim = c.d.ayar.esyalar?.[rol] as Record<string, { ad: string; emoji: string; etki: string; max: number; taban: number; artis: number }> | undefined;
  if (!tanim) return null;
  const ist = benimIst(c);
  const bakiye = yildizBakiye(ist);
  const gun = c.d.kasaba.gun;
  const acildi = +(ist.sandik_gun ?? 0) >= gun;
  const hazir = !acildi && c.d.ben.roller.some((r) => { const g = c.d.isletmeler[r]?.veri?.gorev; return g?.gun === gun && (g.alinan?.length ?? 0) >= 2; });
  const son = ist.sandik_son as { nadir: number; rol?: Rol; esya?: string; lv?: number; yildiz?: number } | undefined;
  const sonAd = son?.esya ? c.d.ayar.esyalar?.[son.rol!]?.[son.esya] : null;
  return (
    <Kutu baslik="🎒 Kalıcı eşyalar" sag={<b>⭐ {bakiye}</b>}>
      <div class={`sandik ${hazir ? "hazir" : ""}`}>
        <span>🎁 <b>Günlük ekipman sandığı</b><br /><small class="soluk">
          {acildi ? (son ? `Bugün: ${son.nadir === 3 ? "🟣 EFSANE" : son.nadir === 2 ? "🔵 Nadir" : "⚪ Sıradan"} · ${sonAd ? `${sonAd.emoji} ${sonAd.ad} Lv ${son.lv}` : ""}${son.yildiz ? ` +⭐${son.yildiz}` : ""}. Yarın yenisi.` : "Bugünkü sandık açıldı.")
            : hazir ? "Hazır! Rastgele bir eşyan +1, +2 ya da +3 seviye atlar." : "Bugün bir işletmende 2 günlük görev ödülü al, sandık açılsın."}
        </small></span>
        {!acildi && <button class="kucuk" disabled={!hazir} onClick={() => c.e("sandik_ac", {}, "🎁 Sandık açıldı!")}>Aç</button>}
      </div>
      <p class="soluk kucuk-yazi">Vardiyada, günlük görevlerde (Çiftlik, Depo, Belediye) ve istasyon eşiklerinde (10/25/50/75/100) kazandığın yıldızlarla alınır. Eşyalar senin; yeni sezonda da seninle kalır.</p>
      {Object.entries(tanim).map(([k, t]) => {
        const lv = +(ist.esya?.[rol]?.[k] ?? 0);
        const fiyat = Math.round(t.taban * Math.pow(t.artis, lv));
        return (
          <div key={k} class="satir">
            <span>{t.emoji} <b>{t.ad}</b> {lv ? `Lv ${lv}` : ""}<br /><small class="soluk">{t.etki} (her seviye)</small></span>
            {lv >= t.max ? <small>MAX</small> : <button class="kucuk" disabled={bakiye < fiyat} onClick={() => c.e("esya_al", { rol, anahtar: k }, `${t.ad} Lv ${lv + 1}!`)}>⭐ {fiyat}</button>}
          </div>
        );
      })}
    </Kutu>
  );
}

/** Sahnede istasyon etiketi: dokun → +1 seviye (art arda dokunarak). Restoran dışındaki rollerde ortak. */
export function kademeEtiketi(s: Sahne3D, cGetir: () => Ctx, rol: Rol, anahtar: string, hedef: THREE.Object3D, uyar: (m: string) => void, birim = "", yukseklik = 0) {
  let bekleyen = 0;
  const el = s.balon(hedef, "", yukseklik, yukseklik ? "s3-etiket s3-ist-etiket" : "s3-etiket s3-ist-etiket s3-alta", () => {
    const c = cGetir(); const b = kademeBilgi(c, rol, anahtar);
    if (!b) return;
    if (b.kilitli) return uyar(`${b.cfg.ad}: ${evreAdlari(c, rol)[b.acilis] ?? b.acilis + ". seviye"} evresinde açılır.`);
    if (b.dolu) return uyar(`${b.cfg.ad} bu evrede en üst seviyede (${b.tavan}). İşletmeyi büyüt.`);
    if (!b.yeter) return uyar(`${b.cfg.ad} Lv ${b.lv + 1} için ${tl(b.maliyet)} gerekiyor.`);
    if (bekleyen > 2) return;
    bekleyen++;
    const eskiGoz = kademeGoz(b.lv);
    c.e("kademe", { rol, anahtar, adet: 1 }).then((ok) => {
      bekleyen--;
      if (!ok) return;
      const y = hedef.getWorldPosition(new THREE.Vector3()).setY(1.7);
      const yeni = b.lv + 1;
      if (YILDIZ_ESIK.includes(yeni)) s.ucanYazi(y, kademeGoz(yeni) > eskiGoz ? "⭐ Yıldız! Yeni göz açıldı" : "⭐ Yıldız! Fiyat ×1,25", "s3-ucan altin");
      else s.ucanYazi(y, `Lv ${yeni}`);
    });
  });
  let son = "";
  const yaz = (h: string) => { if (h !== son) { son = h; el.set(h); } };
  return {
    el,
    guncelle(c: Ctx, ek = "") {
      const b = kademeBilgi(c, rol, anahtar);
      if (!b) { el.el.style.visibility = "hidden"; return; }
      el.el.style.visibility = "";
      if (b.kilitli) { yaz(`🔒 ${b.cfg.emoji}`); el.el.style.opacity = "0.55"; return; }
      el.el.style.opacity = "";
      yaz(`${b.cfg.emoji} Lv${b.lv}${b.yildiz ? ` ⭐${b.yildiz}` : ""}${ek || birim ? `<br>${ek || birim}` : ""} ${!b.dolu ? `⬆${tl(b.maliyet)}` : "MAX"}<i class="kd"><i style="width:${Math.round(b.ilerleme * 100)}%"></i></i>`);
      el.el.classList.toggle("yetmez", !b.yeter);
    },
  };
}
