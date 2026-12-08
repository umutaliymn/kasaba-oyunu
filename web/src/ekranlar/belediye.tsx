import { Yukselt } from "./siparisler";
import { useState } from "preact/hooks";
import { EsyaPaneli, KademePaneli } from "./kademe";
import type { Ctx } from "../app";
import type { Rol } from "../api";
import { Adet, Cubuk, Kutu, ROL_KISA, simdi, tl } from "../ui";
import { belediyeKur } from "../sahne3d/belediye";
import { OyunEkrani } from "../sahne3d/OyunEkrani";
import { GelisimPaneli } from "./gelisim";
import { GunlukGorevler } from "./gorevler";
import { ProjeKarti } from "./proje";

export function Belediye({ c }: { c: Ctx }) {
  const { d, e } = c;
  const k = d.kasaba;
  const [hibeRol, setHibeRol] = useState<Rol>("ciftlik");
  const [hibe, setHibe] = useState(100);
  const festivalBekle = new Date(k.festival?.hazir ?? 0).getTime() - simdi();
  const hibeLimit = Math.floor(k.kasa * 0.1 - (k.gunluk?.hibe ?? 0));
  return (
    <div class="sayfa">
      <OyunEkrani c={c} kur={belediyeKur} ayar={{ disari: true, boy: 15.6, merkez: [0, 1.6], aci: 0, egim: 0.98, gok: 0x9fd4ef }} yukseklik="68vh" />
      <p class="soluk kucuk-yazi oyun-ipucu">Boş arsaya dokun → konut ya da okul, sağlık ocağı, trafo, park kur. 🏡 Komşuluk önemli: konutun yanına park, okul, sağlık ocağı mutluluk katar, trafo düşürür. Şikayet eden vatandaşa dokun → doğru ekibi seç (🚧 Fen, 🧹 Temizlik, 👮 Zabıta, 🚑 Acil). Hızlı ve doğru çözüm kombo yapar, halkın güveni artar; kaçan şikayet güveni düşürür. 🎖️ Vali ziyaretine ve 🌧️ sağanağa hazır ol.</p>
      <Kutu baslik="🏛️ Belediye kasası" sag={<b>{tl(k.kasa)}</b>}>
        <p class="soluk kucuk-yazi">Gelirin her satıştan alınan vergi. Dün {tl(k.dun?.vergi ?? 0)} vergi toplandı. Hizmet binaları günde {tl(k.hizmet * 6)} bakım ister; yol, su, çöp ve aydınlatma için dün {tl(k.dun?.altyapi ?? 0)} altyapı gideri ödendi.</p>
      </Kutu>
      <ProjeKarti c={c} />
      <Kutu baslik="🎉 Kasaba festivali" sag={<b>{tl(k.festival.ucret)}</b>}>
        <p class="soluk kucuk-yazi">Kasadaki fazla parayı halka geri döndür. 6 saat bayram olur: eğlence dolar, çevreden turist gelir, Market ve Restoran kalabalıklaşır. Mutluluk +4. Günde bir yapılabilir, ücreti nüfusla artar.</p>
        {festivalBekle > 0
          ? <small class="soluk">Sonraki festival {Math.ceil(festivalBekle / 3600000)} saat sonra yapılabilir.</small>
          : <button class="ana" disabled={k.kasa < k.festival.ucret} onClick={() => e("festival", {}, "Festival başladı! 🎉")}>Festival düzenle ({tl(k.festival.ucret)})</button>}
      </Kutu>

      <KademePaneli c={c} rol="belediye" baslik="🏛️ Belediye ekipleri" aciklama="Her seviye o ekibin çözdüğü şikayetin mutluluğunu %0,5 artırır ve ekibi %2 hızlandırır. ⭐ 10, 50, 100: yeni araç (aynı anda bir ekip daha, günde 2 şikayet daha). Ekiplerin donanımı halkın mutluluğuna da eklenir." />
      <EsyaPaneli c={c} rol="belediye" />
      <GunlukGorevler c={c} rol="belediye" />
      <GelisimPaneli c={c} rol="belediye" baslik="⬆️ Belediye hizmetleri" />

      {d.kartlar.length > 0 && (
        <Kutu baslik="📨 Vatandaş kartları">
          {d.kartlar.map((kart) => (
            <div key={kart.id} class="kart">
              <p>{kart.baslik}</p>
              {kart.secilen === null ? (
                <div class="dugmeler">
                  {kart.secenekler.map((s, n) => (
                    <button key={n} class={"kucuk" + (n ? " ikincil" : "")} onClick={() => e("kart", { id: kart.id, secim: n }, "Karar verildi")}>{s.etiket}</button>
                  ))}
                </div>
              ) : <small class="soluk">Karar: {kart.secenekler[kart.secilen].etiket}</small>}
            </div>
          ))}
        </Kutu>
      )}

      <Kutu baslik="🏘️ Konut">
        <div class="satir"><span>Nüfus {k.nufus} / kapasite {k.konut_kap}</span></div>
        <Cubuk deger={1 - k.nufus / Math.max(k.konut_kap, 1)} etiket="Boş yer" />
        <small class="soluk">Kapasite dolunca nüfus büyümez.</small>
        <button class="ana" disabled={k.kasa < k.konut_maliyet} onClick={() => e("konut", {}, "Konut yapıldı (+70 kişi)")}>Konut bloğu yap (+70 kişi, {tl(k.konut_maliyet)})</button>
      </Kutu>

      <Kutu baslik="🏥 Hizmetler (elektrik, su, okul)">
        <div class="satir"><span>{k.hizmet} bina · {k.hizmet_kap} kişiye yeter</span><b>%{Math.round(k.gosterge.hizmet * 100)}</b></div>
        <Cubuk deger={k.gosterge.hizmet} />
        <small class="soluk">Hizmet yetmezse halk mutsuz olur ve tüm işletmeler yavaşlar.</small>
        <button class="ana" disabled={k.kasa < k.hizmet_maliyet} onClick={() => e("hizmet", {}, "Hizmet binası açıldı")}>Hizmet binası aç (+30 kişi, {tl(k.hizmet_maliyet)})</button>
      </Kutu>

      <Kutu baslik="💸 Vergi">
        <div class="satir">
          <span>Satış vergisi: <b>%{Math.round(k.vergi * 100)}</b></span>
          <span class="dugmeler">
            <button class="kucuk ikincil" disabled={k.vergi <= 0.05} onClick={() => e("vergi", { oran: Math.round((k.vergi - 0.01) * 100) / 100 })}>−</button>
            <button class="kucuk ikincil" disabled={k.vergi >= 0.25} onClick={() => e("vergi", { oran: Math.round((k.vergi + 0.01) * 100) / 100 })}>+</button>
          </span>
        </div>
        <small class="soluk">%10'un üstündeki her puan mutluluğu 1,5 düşürür. Arkadaşların da daha az kazanır!</small>
      </Kutu>

      <Yukselt c={c} rol="belediye" aciklama="Belediye büyüdükçe ekiplerin seviye tavanı yükselir, Zabıta (2) ve Acil (3) ekipleri geliştirilebilir olur. Bedeli kasadan ödenir." />
      <Kutu baslik="🎁 Hibe">
        <p class="soluk kucuk-yazi">Zor durumdaki bir işletmeye kasadan para ver. Günde en fazla {tl(Math.max(0, hibeLimit))}.</p>
        <label>Kime<select value={hibeRol} onChange={(ev) => setHibeRol((ev.target as HTMLSelectElement).value as Rol)}>
          {(["ciftlik", "depo", "market", "restoran", "eglence"] as Rol[]).map((r) => <option key={r} value={r}>{ROL_KISA[r]} ({tl(d.isletmeler[r].para)})</option>)}
        </select></label>
        <Adet deger={hibe} set={setHibe} max={Math.max(1, hibeLimit)} adim={50} />
        <button class="ikincil tam" disabled={hibeLimit < 1} onClick={() => e("hibe", { rol: hibeRol, miktar: hibe }, "Hibe verildi")}>Hibe ver</button>
      </Kutu>
    </div>
  );
}
