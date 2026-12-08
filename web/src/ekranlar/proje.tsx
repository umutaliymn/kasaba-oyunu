// Kasaba projesi: Belediye büyük bir yapı seçer, herkes para ve mal verir. Mallar Depo kamyonuyla şantiyeye gider.
import type { Ctx } from "../app";
import type { Mal, Rol } from "../api";
import { Cubuk, Kutu, ROL_KISA, mal, sayi, tl } from "../ui";

export function ProjeKarti({ c }: { c: Ctx }) {
  const { d } = c;
  const p = d.kasaba.proje ?? ({ gerek: null, toplam: 0, yolda: {} } as any);
  const tanimlar = d.kasaba.projeler ?? {};
  const benimRoller = d.ben.roller as Rol[];
  const belediyeyim = benimRoller.includes("belediye");
  const biten = p.biten ?? {};

  if (!p.tur || !p.gerek) {
    const secilebilir = Object.entries(tanimlar).filter(([k]) => !biten[k]);
    return (
      <Kutu baslik="🏗️ Kasaba projesi">
        {Object.keys(biten).length > 0 && (
          <p class="kucuk-yazi">✅ Biten projeler: {Object.keys(biten).map((k) => `${tanimlar[k]?.emoji ?? ""} ${tanimlar[k]?.ad ?? k}`).join(", ")} (+{p.toplam} mutluluk)</p>
        )}
        {secilebilir.length === 0 ? <p>Bütün projeler bitti, kasaba gurur duyuyor! 🎉</p>
          : belediyeyim ? (
            <>
              <p class="soluk kucuk-yazi">Kasaba için büyük bir yapı seç. Herkes para ve mal verir, her biten aşama kasabaya kalıcı bonus kazandırır.</p>
              {secilebilir.map(([k, t]) => (
                <div key={k} class="proje-secim">
                  <div><b>{t.emoji} {t.ad}</b><small class="soluk"> · 3 aşama · toplam {tl(t.asamalar.reduce((a, x) => a + x.para, 0))}</small></div>
                  <small>{t.aciklama}</small>
                  <button class="kucuk" onClick={() => c.e("proje_sec", { tur: k }, `${t.ad} projesi başladı!`)}>Bu projeyi başlat</button>
                </div>
              ))}
            </>
          ) : <p class="soluk kucuk-yazi">Belediye bir proje seçince burada görünecek. Herkes para ve malla katkı verebilir.</p>}
      </Kutu>
    );
  }

  const t = tanimlar[p.tur];
  const g = p.gerek;
  const n = t?.asamalar.length ?? 3;
  const para = p.para ?? 0;
  const mallar = Object.entries(g.mallar) as [Mal, number][];
  const bagisRolleri = benimRoller.filter((r) => (r === "belediye" ? d.kasaba.kasa : d.isletmeler[r]?.para ?? 0) >= 100);
  return (
    <Kutu baslik={`${t?.emoji ?? "🏗️"} ${t?.ad ?? "Proje"}`} sag={<small>Aşama {(p.asama ?? 0) + 1}/{n}</small>}>
      <p class="kucuk-yazi"><b>{g.ad}</b> · {t?.aciklama}</p>
      <div class="satir"><span>💰 Para</span><small>{tl(para)} / {tl(g.para)}</small></div>
      <Cubuk deger={para / g.para} />
      {para < g.para && bagisRolleri.length > 0 && (
        <div class="dugmeler">
          {bagisRolleri.slice(0, 2).flatMap((r) => [500, 2000].map((m) => (
            <button key={r + m} class="kucuk ikincil" onClick={() => c.e("proje_bagis", { rol: r, miktar: m }, "Bağış için teşekkürler!")}>
              {ROL_KISA[r]}: {tl(Math.min(m, g.para - para))}
            </button>
          )))}
        </div>
      )}
      {mallar.map(([m, gerek]) => {
        const gelen = p.mallar?.[m] ?? 0, yolda = p.yolda?.[m] ?? 0;
        const kalan = Math.max(0, gerek - gelen - yolda);
        const verebilen = benimRoller.filter((r) => r !== "belediye" && (d.isletmeler[r]?.stok?.[m] ?? 0) >= 1);
        return (
          <div key={m} class="proje-mal">
            <div class="satir"><span>{mal(m)}</span><small>{sayi(gelen)}{yolda > 0 ? ` (+${sayi(yolda)} yolda)` : ""} / {sayi(gerek)}</small></div>
            <Cubuk deger={(gelen + yolda) / gerek} />
            {kalan > 0 && verebilen.map((r) => {
              const v = Math.min(kalan, Math.floor(d.isletmeler[r].stok[m] ?? 0));
              return v >= 1 ? <button key={r} class="kucuk ikincil" onClick={() => c.e("proje_mal", { rol: r, mal: m, miktar: v }, "Mal şantiyeye yola çıkacak")}>🚚 {ROL_KISA[r]}'dan {sayi(v)} gönder</button> : null;
            })}
          </div>
        );
      })}
      <p class="soluk kucuk-yazi">Mallar Depo kamyonuyla şantiyeye gider. Her biten aşama +1 mutluluk ve proje bonusu verir. Şu ana kadar {p.toplam} aşama bitti.</p>
    </Kutu>
  );
}

export function Kampanya({ c }: { c: Ctx }) {
  const { d } = c;
  const i = d.isletmeler.market;
  const k = i.veri.kampanya as { mal: Mal; bitis: string } | undefined;
  const aktif = k && new Date(k.bitis).getTime() > Date.now();
  const yapildi = (d.kasaba.gunluk?.kampanya ?? 0) >= 1;
  const mallar = ((d.ayar.mallar ?? []) as any[]).filter((m) => m.sepet > 0).map((m) => m.mal as Mal);
  return (
    <Kutu baslik="📣 Günün kampanyası">
      {aktif ? <p>{mal(k!.mal)} %15 indirimde! Komşu kasabalardan da müşteri geliyor. Kalan {Math.max(0, Math.round((new Date(k!.bitis).getTime() - Date.now()) / 60000))} dk.</p>
        : yapildi ? <p class="soluk">Bugünkü kampanyan bitti, yarın yeni bir kampanya yapabilirsin.</p>
        : (
          <>
            <p class="soluk kucuk-yazi">Bir malı 8 saat indirime sok: o mal %50 daha çok satılır, halk da sevinir. Stoğu bol olan malı seç.</p>
            <div class="dugmeler">
              {mallar.filter((m) => (i.stok[m] ?? 0) >= 20).map((m) => (
                <button key={m} class="kucuk ikincil" onClick={() => c.e("kampanya", { mal: m }, "Kampanya başladı!")}>{mal(m)}</button>
              ))}
            </div>
          </>
        )}
    </Kutu>
  );
}
