// Kasaba Oyunu — ekonomi simülasyonu ayarları.
// Tüm sayılar başlangıç tahminidir; simülasyonla ayarlanır.

export const GOODS = ["sut", "yumurta", "sebze", "bugday", "ekmek", "peynir"] as const;
export type Good = (typeof GOODS)[number];

// Taban fiyat (Çiftlik/üretici satış fiyatı, ₺)
export const BASE: Record<Good, number> = {
  sut: 8, yumurta: 5, sebze: 6, bugday: 3, ekmek: 7, peynir: 25,
};
// Zincir çarpanları (süt örneği: 8 → 12 → 15)
export const DEPOT_MARKUP = 1.35; // Depo → Market/Restoran (süt: 8 → 10,8)
export const SHELF_MARKUP = 2.0; // Market raf fiyatı / taban (süt: 16)

// Vatandaş başına günlük sepet
export const BASKET: Partial<Record<Good, number>> = {
  sut: 1, ekmek: 1, yumurta: 1, sebze: 1, peynir: 0.2,
};

// Restoran: bir porsiyonun malzemesi ve fiyatı
export const MEAL: Partial<Record<Good, number>> = {
  sebze: 1, yumurta: 0.5, peynir: 0.3, ekmek: 0.5,
};
export const MEAL_PRICE = 55;
// Restoran atölyesi: girdi → çıktı
export const WORKSHOP = {
  peynir: { from: "sut" as Good, ratio: 3 }, // 3 süt → 1 peynir
  ekmek: { from: "bugday" as Good, ratio: 1 }, // 1 buğday → 1 ekmek (un ara adımı dahil)
};

// Seviye sistemi: her rol 1..MAX_LEVEL; kapasite çarpanı ve yükseltme maliyeti
export const MAX_LEVEL = 8;
export const LEVEL_MULT = [0, 1, 1.8, 3, 4.8, 7.5, 11, 16, 23];
export const UPGRADE_COST_BASE = 1500; // Sv1→Sv2
export const UPGRADE_COST_GROWTH = 1.7;
export const upgradeCost = (lvl: number) => Math.round(UPGRADE_COST_BASE * UPGRADE_COST_GROWTH ** (lvl - 1));

// Rol kapasiteleri (Sv1, günlük)
export const FARM_CAP: Partial<Record<Good, number>> = { sut: 45, yumurta: 45, sebze: 55, bugday: 60 };
export const FARM_UNIT_COST = 0.45; // taban fiyatın oranı olarak üretim maliyeti
export const FARM_STAND_PER_DAY = 10; // pazar tezgahı, her maldan
export const DEPOT_CAP = 260; // birim/gün taşıma
export const MARKET_CAP = 110; // müşteri/gün (kasa + raf)
export const RESTAURANT_CAP = 30; // porsiyon/gün
export const WORKSHOP_CAP = 30; // atölye çıktı birimi/gün
export const FUN_CAP = 30; // ziyaretçi/gün
export const FUN_TICKET = 22;
export const FUN_SNACK_FROM_MARKET = 6; // ziyaretçi başı Market'ten büfe alımı ₺

// Oyuncu modları
export type Mode = "aktif" | "npc";
export const EFF = { aktif: 1.0, npc: 0.6 }; // NPC: %60 kapasite, yükseltme yok

// Belediye
export const TAX = 0.1;
export const HOUSING_PER_LEVEL = 70; // konut kapasitesi, Sv başına (Belediye "konut" yatırımı)
export const HOUSING_COST = 900;
export const HOUSING_COST_GROWTH = 1.12;
export const SERVICE_COST = 700; // 1 hizmet birimi (30 kişiye yeter)
export const SERVICE_PER_UNIT = 30;
export const SERVICE_UPKEEP = 6; // birim başına günlük bakım
export const NPC_MAYOR_DELAY_DAYS = 2; // Kaymakam yatırımları geç ve az yapar

// Gümrük (bölge pazarı, 4 bot kasaba)
export const BOT_TOWN_LISTINGS: Partial<Record<Good, number>> = { // bölgedeki tüm botların günlük toplam ilanı
  sut: 70, yumurta: 70, sebze: 70, bugday: 90, ekmek: 50, peynir: 15,
};
export const BOT_LISTING_PRICE = 0.75; // taban oranı
export const CUSTOMS_REGION_TRANSPORT = 0.05;
export const EMERGENCY_MULT = 3;
export const EMERGENCY_CAP_POP = 0.1;
export const EXPORT_DEMAND_PER_DAY: Partial<Record<Good, number>> = { // botların bizden günlük alabileceği
  sut: 60, yumurta: 60, sebze: 60, bugday: 80, ekmek: 50, peynir: 20,
};
export const EXPORT_PRICE = 0.75; // ilan fiyatı (taban oranı); satıcı %90 alır

// Nüfus ve mutluluk
export const START_POP = 50;
export const START_HAPPY = 60;
export const START_KASA = 2000;
export const START_MONEY = 1000;
export const START_HOUSING_LEVELS = 1; // 70 kişilik
export const START_SERVICES = 2;

// Gıda kapısı: sepetin bu orandan azı karşılanırsa nüfus büyümez (zincir nüfusu taşımalı)
export const FOOD_GATE = 0.7;
// Eğlence oranı paydası: E = (Restoran + Eğlence kapasitesi) / (nüfus × bu değer)
export const E_DENOM = 1.0;
// Bir restoran porsiyonu halkın sepetinden kaç birim karşılar
export const MEAL_BASKET_SHARE = 1;
// Turizm: Eğlence ziyaretçilerinin bir kısmı kasaba dışından gelir (ertesi gün etkisi)
export const TOURIST_SHARE = 0.5;
export const TOURIST_BASE = 0.05; // nüfusun bu kadarı kadar dış ziyaretçi talebi
export const TOURIST_MARKET_SPEND = 12; // turist başı Market harcaması ₺
// Mutluluk hedefi ağırlıkları (belgede 40/20/25/15)
export const HAPPY_WEIGHTS = { I: 35, F: 15, H: 25, E: 25 };
// Altyapı eksikliğinin işletme verimine etkisi (H=0 iken verim %40 düşer)
export const INFRA_WEIGHT = 0.4;
// NPC işletme en fazla bu kadar günde bir seviye atlar
export const NPC_UPGRADE_EVERY = 3;
