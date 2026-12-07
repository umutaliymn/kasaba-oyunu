// İlk girişte her ekran için 3-4 adımlık kısa tanıtım. Bir kez gösterilir, Kasaba ekranındaki ayarlardan tekrar açılır.
import { useState } from "preact/hooks";

type Adim = [string, string];
const EGITIM: Record<string, Adim[]> = {
  kasaba: [
    ["🏘️ Kasabana hoş geldin", "Her arkadaşın bir işletme yönetir. Biri yoksa onun yerine NPC (bilgisayar) çalışır, kasaba hiç durmaz."],
    ["🔗 Herkes birbirine bağlı", "Çiftlik üretir, Depo taşır, Market ve Restoran satar, Eğlence kasabayı mutlu eder, Belediye konut ve hizmet yapar."],
    ["🎯 Haftalık hedef", "Her hafta kasabanın 3 ortak hedefi var. Hepsi tutarsa Belediye'ye ödül ve kasabaya 1 gün bayram gelir."],
    ["⚠️ Krizler ve hava", "Ara sıra kuraklık, grev, fırtına ya da salgın çıkar; üstteki sarı banttaki ortak hedefi birlikte tutturun. Yağmur tarlaları sular, kar kamyonları yavaşlatır."],
    ["💬 Sohbet ve lig", "Kasaba sohbetinden arkadaşlarına ne lazım olduğunu yaz. Bölge liginde diğer kasabalarla yarışırsınız; sezon 28 gün sürer."],
    ["👆 Haritaya dokun", "Bir binaya dokununca kimin olduğunu, seviyesini ve elindeki malları görürsün. Kaydırarak döndür, iki parmakla yakınlaştır."],
  ],
  ciftlik: [
    ["🌾 Tarlalar", "Toprağa dokun ve ek. 💧 çıkınca sula, ✋ çıkınca hasat et. Sulanan tarla daha çok verir."],
    ["🐄 Hayvanlar", "Ağıla dokun, süt, yumurta ve bal topla. Hayvanlar ambardaki mısır ve buğdayı yer; ambar boşsa yem parası ödersin."],
    ["🧀 Mandıra ve değirmen", "Sütten peynir, yoğurt, tereyağı; buğdaydan un yap. İşlenmiş mal daha pahalı satılır."],
    ["📦 Satış", "Siparişler sekmesinden gelen istekleri kabul et. Fazlasını Gümrük'ten bölge pazarına satışa çıkarabilirsin."],
  ],
  depo: [
    ["🚚 Taşımacılık", "Hazır siparişler sandık olarak bekler. Sandığa dokun, işçin kamyona yükler. Kamyona dokun, yola çıkar."],
    ["💰 Kazanç", "Her taşımadan ücret alırsın. Kamyonu %80'den fazla doldurursan prim kazanırsın."],
    ["🛃 Kasaba kapısı", "Bölge pazarından gelen ve oraya satışa giden mallar da senin kamyonlarınla kapıya taşınır."],
    ["❄️ Soğuk depo", "Depoda mallar daha yavaş bozulur. Toptancı olarak herkese %20 fazlasına satabilirsin."],
  ],
  market: [
    ["🛒 Raflar", "Halk raflardan ekmek, süt, yumurta ve sebze alır. Raf boşalırsa kasabanın yiyecek puanı düşer."],
    ["🧾 Kasa", "Kasada bekleyen müşteriye dokun, okut. Kasiyer tutarsan diğer kasalar kendi çalışır."],
    ["🥖 Fırın", "Fırına dokun, undan ekmek ve simit pişir. Unu Çiftlik'ten ya da Depo'dan sipariş et."],
  ],
  restoran: [
    ["🍽️ Servis", "Oturan müşteriye dokun, siparişi al. Pişen istasyona dokun, tabağı götür. Bahşiş hızına bağlı."],
    ["👨‍🍳 Mutfak", "İstasyon etiketine dokunup yükselt. Aşçı ve garson tutunca kendileri çalışır."],
    ["🥚 Malzeme", "Yemeklerin malzemesini Çiftlik'ten, ekmeği Market'ten ya da Depo'dan sipariş et."],
  ],
  eglence: [
    ["🎡 Mekanın", "Ziyaretçiler sıraya girer. Dokun, tur başlasın. Tam dolu tur %25 fazla kazandırır."],
    ["🔧 Bakım", "Bozulan oyuncağa ya da salona dokunup tamir et. Bakımsız mekan az kazanır."],
    ["🍿 Büfe", "Büfede patlamış mısır, tost ve ayran satılır. Malzemeyi Çiftlik ve Market'ten iste."],
  ],
  belediye: [
    ["🏗️ İmar", "Boş arsaya dokun, konut ya da okul, sağlık ocağı, trafo, park kur. Konut olmadan nüfus artmaz."],
    ["📣 Şikayetler", "Sokakta şikayet eden vatandaşa dokun, ekip gidip çözer. Kasaba mutlu olur."],
    ["🗳️ Kararlar", "Vatandaş kartlarına karar ver, vergiyi ayarla. Yüksek vergi kasayı doldurur ama halkı üzer."],
  ],
};

export const egitimSifirla = () => Object.keys(EGITIM).forEach((k) => localStorage.removeItem("kasaba_egitim_" + k));

export function Egitim({ ekran }: { ekran: string }) {
  const adimlar = EGITIM[ekran];
  const anahtar = "kasaba_egitim_" + ekran;
  const [i, setI] = useState(0);
  const [acik, setAcik] = useState(() => !!adimlar && !localStorage.getItem(anahtar));
  if (!acik || !adimlar) return null;
  const bitir = () => { localStorage.setItem(anahtar, "1"); setAcik(false); };
  const [baslik, metin] = adimlar[i];
  return (
    <div class="egitim-arka" onClick={bitir}>
      <div class="egitim" onClick={(e) => e.stopPropagation()}>
        <h3>{baslik}</h3>
        <p>{metin}</p>
        <div class="noktalar">{adimlar.map((_, n) => <i key={n} class={n === i ? "on" : ""} />)}</div>
        <div class="dugmeler">
          <button class="ikincil" onClick={bitir}>Geç</button>
          {i < adimlar.length - 1 ? <button class="ana" onClick={() => setI(i + 1)}>İleri</button> : <button class="ana" onClick={bitir}>Başla</button>}
        </div>
      </div>
    </div>
  );
}
