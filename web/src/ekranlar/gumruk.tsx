import { useState } from "preact/hooks";
import type { Ctx } from "../app";
import type { Ilan, Mal, Rol } from "../api";
import { Adet, Kutu, MALLAR, ROL_KISA, TABAN, kalanYazi, mal, sayi, tl } from "../ui";

export function Gumruk({ c }: { c: Ctx }) {
  const { d } = c;
  const alicilar = d.ben.roller.filter((r) => r !== "belediye");
  const [alici, setAlici] = useState<Rol | undefined>(alicilar[0]);
  const botIlan = d.ilanlar.filter((i) => !i.benim);
  const benim = d.ilanlar.filter((i) => i.benim);
  const kapiya = d.siparisler.filter((s) => s.alici === "gumruk" && (s.durum === "hazir" || s.durum === "yolda"));
  return (
    <div class="sayfa">
      <Kutu baslik="🛃 Gümrük: bölge pazarı">
        <p class="soluk">Gümrük bir işletme değil, kasabanın dış dünyaya açılan kapısı: kimseden mal almaz, satmaz. Burada bölgedeki diğer kasabaların satışa koyduğu mallar görünür. Pahalıdır: ilan fiyatına gümrük farkı (taban fiyat kadar) ve taşıma eklenir. Arkadaşından almak her zaman daha ucuzdur.</p>
        {alicilar.length > 1 && (
          <label>Kim için alıyorsun<select value={alici} onChange={(e) => setAlici((e.target as HTMLSelectElement).value as Rol)}>
            {alicilar.map((r) => <option key={r} value={r}>{ROL_KISA[r]}</option>)}
          </select></label>
        )}
      </Kutu>
      {MALLAR.map((m) => {
        const liste = botIlan.filter((i) => i.mal === m);
        return (
          <Kutu key={m} baslik={mal(m)} sag={<small class="soluk">taban {tl(TABAN[m])}</small>}>
            {liste.length ? liste.map((i) => <IlanSatiri key={i.id} i={i} c={c} alici={alici} />) : (
              <AcilIthalat c={c} m={m} alici={alici} />
            )}
          </Kutu>
        );
      })}
      {alicilar.length > 0 && <IlanVer c={c} />}
      {kapiya.length > 0 && (
        <Kutu baslik="🚚 Satışa çıkmak için kapıya giden yükler">
          <p class="soluk kucuk-yazi">Satılacak mal önce kasabanın giriş kapısındaki Gümrük'e taşınır. Depo kamyonu götürür (Depo yoksa 45 dk sonra dış nakliye). Kapıya varınca bölge pazarında satışa çıkar; başka bir kasaba alınca parası sana gelir.</p>
          {kapiya.map((s) => (
            <div key={s.id} class="satir">
              <span>{mal(s.mal)} × {s.miktar} · {tl(s.birim_fiyat)} <small class="soluk">({s.satici ? ROL_KISA[s.satici] : ""})</small></span>
              <small>{s.durum === "hazir" ? "Depo kamyonu bekliyor" : `Yolda, ${kalanYazi(s.teslim_zaman!)}`}</small>
            </div>
          ))}
        </Kutu>
      )}
      {benim.length > 0 && (
        <Kutu baslik="Senin kasabanın ilanları">
          {benim.map((i) => (
            <div key={i.id} class="satir">
              <span>{mal(i.mal)} × {i.miktar} · {tl(i.fiyat)} <small class="soluk">({i.rol ? ROL_KISA[i.rol] : ""}, {kalanYazi(i.bitis)})</small></span>
              {i.rol && d.ben.roller.includes(i.rol) && <button class="kucuk ikincil" onClick={() => c.e("ilan_geri", { ilan: i.id }, "İlan geri çekildi")}>Geri çek</button>}
            </div>
          ))}
        </Kutu>
      )}
    </div>
  );
}

function IlanSatiri({ i, c, alici }: { i: Ilan; c: Ctx; alici?: Rol }) {
  const [n, setN] = useState(Math.min(20, i.miktar));
  return (
    <div class="ilan">
      <div class="satir"><span><b>{i.bot}</b> · {i.miktar} adet</span><span>{tl(i.alis)}/adet <small class="soluk">(ilan {tl(i.fiyat)})</small></span></div>
      {alici && (
        <div class="dugmeler">
          <Adet deger={n} set={setN} max={i.miktar} />
          <button class="kucuk" onClick={() => c.e("gumruk_al", { alici, ilan: i.id, miktar: n }, "Satın alındı. Depo getirecek.")}>Al ({tl(n * i.alis)})</button>
        </div>
      )}
    </div>
  );
}

function AcilIthalat({ c, m, alici }: { c: Ctx; m: Mal; alici?: Rol }) {
  const [n, setN] = useState(10);
  const birim = TABAN[m] * c.d.ayar.acil_carpan;
  return (
    <div>
      <p class="soluk">Bölgede ilan yok. Acil ithalat: birim {tl(birim)}, 6 saatte gelir, günde en fazla {c.d.acil_kalan.limit} adet.</p>
      {alici && (
        <div class="dugmeler">
          <Adet deger={n} set={setN} max={c.d.acil_kalan.limit} />
          <button class="kucuk ikincil" onClick={() => c.e("acil_ithalat", { alici, mal: m, miktar: n }, "Acil ithalat yolda")}>Getirt ({tl(n * birim)})</button>
        </div>
      )}
    </div>
  );
}

function IlanVer({ c }: { c: Ctx }) {
  const saticilar = c.d.ben.roller.filter((r) => r !== "belediye");
  const [rol, setRol] = useState<Rol>(saticilar[0]);
  const stok = c.d.isletmeler[rol]?.stok ?? {};
  const mallar = MALLAR.filter((m) => (stok[m] ?? 0) >= 1);
  const [m, setM] = useState<Mal>(mallar[0] ?? "sut");
  const [n, setN] = useState(20);
  const [oran, setOran] = useState(0.75);
  if (!mallar.length) return null;
  const secili = mallar.includes(m) ? m : mallar[0];
  const fiyat = Math.round(TABAN[secili] * oran * 100) / 100;
  return (
    <Kutu baslik="📤 Fazla malını sat (ihracat)">
      <p class="soluk kucuk-yazi">Mal Depo kamyonuyla kasaba kapısındaki Gümrük'e gider, orada ilana çıkar. Bot kasabalar ilanını zamanla alır; ucuz ilan daha hızlı satılır. Satışın %90'ı sana kalır. 2 günde satılmayan geri gelir.</p>
      {saticilar.length > 1 && (
        <label>Hangi işletmeden<select value={rol} onChange={(e) => setRol((e.target as HTMLSelectElement).value as Rol)}>
          {saticilar.map((r) => <option key={r} value={r}>{ROL_KISA[r]}</option>)}
        </select></label>
      )}
      <label>Ne<select value={secili} onChange={(e) => setM((e.target as HTMLSelectElement).value as Mal)}>
        {mallar.map((x) => <option key={x} value={x}>{mal(x)} (elde {sayi(stok[x])})</option>)}
      </select></label>
      <label>Kaç adet<Adet deger={n} set={setN} max={Math.floor(stok[secili] ?? 0)} /></label>
      <label>İlan fiyatı: {tl(fiyat)} <small class="soluk">(tabanın %{Math.round(oran * 100)}'i · {oran <= 0.85 ? "hızlı satılır" : oran <= 0.95 ? "1-2 günde satılır" : "yavaş satılır"})</small>
        <input type="range" min={0.5} max={1} step={0.05} value={oran} onInput={(e) => setOran(Number((e.target as HTMLInputElement).value))} />
      </label>
      <button class="ana" onClick={() => c.e("gumruk_sat", { rol, mal: secili, miktar: n, fiyat }, "Mal Gümrük'e yola çıkıyor")}>İlan ver (en fazla {tl(n * fiyat * 0.9)} kazanç)</button>
    </Kutu>
  );
}
