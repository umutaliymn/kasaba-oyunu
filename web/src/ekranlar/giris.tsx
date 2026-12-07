import { useState } from "preact/hooks";
import type { Ctx } from "../app";
import { Kutu, ROLLER, ROL_ACIKLAMA, ROL_AD, ROL_EMOJI } from "../ui";

export function Giris(p: { hata: string | null; kur: (k: string, a: string) => Promise<void>; katil: (k: string, a: string) => Promise<void> }) {
  const davetKodu = new URLSearchParams(location.search).get("kod") ?? "";
  const [mod, setMod] = useState<"katil" | "kur">(davetKodu ? "katil" : "katil");
  const [ad, setAd] = useState(localStorage.getItem("kasaba_ad") ?? "");
  const [kod, setKod] = useState(davetKodu);
  const [kasaba, setKasaba] = useState("");
  const [bekle, setBekle] = useState(false);
  const gonder = async () => {
    setBekle(true);
    localStorage.setItem("kasaba_ad", ad);
    if (mod === "kur") await p.kur(kasaba, ad); else await p.katil(kod, ad);
    setBekle(false);
  };
  return (
    <div class="giris">
      <img src="./ikon.svg" width={88} height={88} alt="" />
      <h1>Kasaba</h1>
      <p class="soluk">Arkadaşlarınla bir kasaba kur. Herkes bir işletmeyi yönetsin.</p>
      <div class="sekmeler">
        <button class={mod === "katil" ? "secili" : ""} onClick={() => setMod("katil")}>Kasabaya katıl</button>
        <button class={mod === "kur" ? "secili" : ""} onClick={() => setMod("kur")}>Yeni kasaba kur</button>
      </div>
      <label>Adın<input value={ad} maxLength={20} onInput={(e) => setAd((e.target as HTMLInputElement).value)} placeholder="Örn. Umut" /></label>
      {mod === "katil" ? (
        <label>Kasaba kodu<input value={kod} maxLength={5} onInput={(e) => setKod((e.target as HTMLInputElement).value.toUpperCase())} placeholder="5 harfli kod" /></label>
      ) : (
        <label>Kasabanın adı<input value={kasaba} maxLength={30} onInput={(e) => setKasaba((e.target as HTMLInputElement).value)} placeholder="Örn. Yeşilköy" /></label>
      )}
      <button class="ana" disabled={bekle} onClick={gonder}>{bekle ? "Bekle…" : mod === "kur" ? "Kasabayı kur" : "Katıl"}</button>
      {p.hata && <p class="hata-yazi">{p.hata}</p>}
    </div>
  );
}

export function RolSecimi(p: { c: Ctx; gez: () => void }) {
  const { d, e, git } = p.c;
  const benim = d.ben.roller;
  return (
    <div class="sayfa">
      <Kutu baslik="Rolünü seç">
        <p class="soluk">Her rolü bir kişi yönetir. Boş roller bilgisayar (NPC) tarafından yavaş yönetilir. Kişi az ise biri 2 rol alabilir.</p>
        <p>Davet kodu: <b class="kod">{d.kasaba.kod}</b></p>
      </Kutu>
      {ROLLER.map((r) => {
        const i = d.isletmeler[r];
        const benimki = benim.includes(r);
        return (
          <div key={r} class={"rol-kart" + (benimki ? " benim" : "")}>
            <div class="rol-emoji">{ROL_EMOJI[r]}</div>
            <div class="rol-yazi">
              <b>{ROL_AD[r]}</b>
              <small>{ROL_ACIKLAMA[r]}</small>
              <small class="soluk">{i.oyuncu ? `Yöneten: ${i.oyuncu}` : "Boş (NPC yönetiyor)"}</small>
            </div>
            {benimki ? (
              <button class="kucuk ikincil" onClick={() => e("rol_birak", { rol: r }, "Rol bırakıldı")}>Bırak</button>
            ) : !i.oyuncu ? (
              <button class="kucuk" disabled={benim.length >= 2} onClick={async () => { if (await e("rol_al", { rol: r }, `${ROL_AD[r]} senin!`)) git(r); }}>Al</button>
            ) : null}
          </div>
        );
      })}
      <button class="ikincil tam" onClick={p.gez}>{benim.length ? "Kasabaya dön" : "Şimdilik sadece kasabaya bak"}</button>
    </div>
  );
}
