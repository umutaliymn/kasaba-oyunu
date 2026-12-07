# Kasaba

Arkadaşlarla oynanan, herkesin kasabada bir işletme yönettiği co-op mobil web oyunu.

- `web/` — telefon arayüzü (Vite + Preact + TypeScript). Her telefonda tarayıcıdan açılır, ana ekrana eklenebilir.
- `supabase/` — sunucu: tablolar ve tüm oyun kuralları Postgres fonksiyonları olarak.
  - `kurulum.sql`: ilk kurulum (tabloları sıfırdan kurar, veriyi siler).
  - `guncelle.sql`: kural güncellemesi (veriyi silmez).
  - Denge sayıları `02_kurallar.sql` içindeki `oyun.ayarlar()` fonksiyonunda.
  - `test/senaryo.sql`: 4 sahte oyuncuyla 3 günlük yerel test.
- `sim/` — ekonomi simülasyonu (`node sim/run.ts`).

## Yayın
Derlenen oyun ayrı, herkese açık bir depodan GitHub Pages ile yayınlanır; bu depo özel kalır.
