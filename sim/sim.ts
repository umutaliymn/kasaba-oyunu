// Kasaba Oyunu — 28 günlük ekonomi simülasyonu (Aşama 0).
// Botlar 6 rolü oynar; 4 bot kasaba bölge pazarını (Gümrük) doldurur.
import * as C from "./config.ts";
import type { Good, Mode } from "./config.ts";

export type Role = "ciftlik" | "depo" | "market" | "restoran" | "eglence" | "belediye";
export const ROLES: Role[] = ["ciftlik", "depo", "market", "restoran", "eglence", "belediye"];

export interface Scenario {
  name: string;
  modes: Record<Role, Mode>;
  eff?: Partial<Record<Role, number>>; // ek verim çarpanı (ör. iki rol oynayan oyuncu)
  days?: number;
  overrides?: Partial<typeof C>;
}

type Stock = Record<Good, number>;
const zero = (): Stock => Object.fromEntries(C.GOODS.map((g) => [g, 0])) as Stock;

interface RoleState { money: number; level: number; invested: number; }

export interface DayLog {
  day: number; pop: number; happy: number; housing: number; kasa: number;
  I: number; F: number; H: number; E: number;
  money: Record<Role, number>; level: Record<Role, number>;
  importUnits: number; emergencyUnits: number; exportUnits: number; localUnits: number;
  meals: number; visitors: number; wasted: number; score: number; servet: number;
}

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export function run(sc: Scenario): DayLog[] {
  const days = sc.days ?? 28;
  // Altyapı (elektrik, su, yol) dünkü hizmet oranına göre tüm işletmelerin verimini etkiler
  let infra = 1;
  const eff = (r: Role) => C.EFF[sc.modes[r]] * (sc.eff?.[r] ?? 1) * (r === "belediye" ? 1 : 1 - C.INFRA_WEIGHT * (1 - infra));
  const active = (r: Role) => sc.modes[r] === "aktif";

  const roles = Object.fromEntries(ROLES.map((r) => [r, { money: C.START_MONEY, level: 1, invested: 0 }])) as Record<Role, RoleState>;
  const mult = (r: Role) => C.LEVEL_MULT[roles[r].level];

  let pop = C.START_POP, happy = C.START_HAPPY, kasa = C.START_KASA;
  let housingLv = C.START_HOUSING_LEVELS, services = C.START_SERVICES;
  let housingSpent = 0, serviceSpent = 0;
  const farmStock = zero(), marketStock = zero(), restStock = zero();
  const logs: DayLog[] = [];
  let lastVisitors = 0;

  for (let day = 1; day <= days; day++) {
    const weekend = day % 7 === 6 || day % 7 === 0;
    const tourists = happy >= 75 && weekend ? 1.3 : 1;
    let taxes = 0, importUnits = 0, emergencyUnits = 0, exportUnits = 0, localUnits = 0, wasted = 0;
    const emergencyLeft = Object.fromEntries(C.GOODS.map((g) => [g, pop * C.EMERGENCY_CAP_POP])) as Stock;
    const botListings = { ...zero(), ...C.BOT_TOWN_LISTINGS } as Stock;

    // --- Talep tahminleri
    const marketCustCap = C.MARKET_CAP * mult("market") * eff("market");
    const servedFrac = clamp(marketCustCap / pop);
    const demand = zero();
    for (const g of C.GOODS) demand[g] = pop * (C.BASKET[g] ?? 0);
    const restCap = C.RESTAURANT_CAP * mult("restoran") * eff("restoran");
    // Eğlence'nin dışarıdan çektiği turistler Restoran'da yer, Market'ten alışveriş yapar
    const touristCount = lastVisitors * C.TOURIST_SHARE;
    const restVisits = Math.min(restCap, (pop * (0.1 + happy / 500) + touristCount * 0.6) * tourists);
    const funCap = C.FUN_CAP * mult("eglence") * eff("eglence");

    // --- 1. Çiftlik üretimi
    for (const g of C.GOODS) {
      const cap = (C.FARM_CAP[g] ?? 0) * mult("ciftlik") * eff("ciftlik");
      if (!cap) continue;
      // Aktif çiftçi talebe göre eker; NPC körlemesine üretir
      let want = cap;
      if (active("ciftlik")) {
        const need = demand[g] + (g === "sut" ? restVisits * 1.2 + demand.peynir * 3 : 0) +
          (g === "bugday" ? demand.ekmek : 0) + (g === "sebze" ? restVisits : 0) + (g === "yumurta" ? restVisits * 0.5 : 0);
        want = Math.min(cap, need * 1.15 + (C.EXPORT_DEMAND_PER_DAY[g] ?? 0) * 0.5);
      }
      farmStock[g] += want;
      roles.ciftlik.money -= want * C.BASE[g] * C.FARM_UNIT_COST;
    }
    // Pazar tezgahı (sadece aktif çiftçi): halka doğrudan satış
    const standSold = zero();
    if (active("ciftlik")) for (const g of ["sut", "yumurta", "sebze"] as Good[]) {
      const q = Math.min(C.FARM_STAND_PER_DAY * mult("ciftlik") ** 0.5, farmStock[g], demand[g] * 0.25);
      farmStock[g] -= q; standSold[g] = q;
      const rev = q * C.BASE[g] * C.SHELF_MARKUP * 0.9;
      roles.ciftlik.money += rev * (1 - C.TAX); taxes += rev * C.TAX;
    }

    // --- 2. Depo: siparişleri taşı (kasaba içi → Gümrük → acil ithalat)
    let transport = C.DEPOT_CAP * mult("depo") * eff("depo");
    const shelfCost = zero(); // Market'in birim maliyetleri (ağırlıklı)
    const marketBought = zero();

    // Kasaba içi kaynak: ham mal Çiftlik'te, ekmek/peynir Restoran atölyesinde
    function supply(buyer: "market" | "restoran", g: Good, qty: number) {
      let got = 0, cost = 0;
      const local = g === "ekmek" || g === "peynir" ? restStock : farmStock;
      const seller: Role = g === "ekmek" || g === "peynir" ? "restoran" : "ciftlik";
      // Restoran kendi atölyesinden ekmek/peynir için taşıma kullanmaz
      if (buyer === "restoran" && seller === "restoran") return { got: 0, cost: 0 };
      const q1 = Math.min(qty, local[g], transport);
      if (q1 > 0) {
        local[g] -= q1; transport -= q1; got += q1; localUnits += q1;
        const sale = q1 * C.BASE[g];
        roles[seller].money += sale * (1 - C.TAX); taxes += sale * C.TAX;
        const buyPrice = q1 * C.BASE[g] * C.DEPOT_MARKUP;
        roles.depo.money += (buyPrice - sale) * (1 - C.TAX); taxes += (buyPrice - sale) * C.TAX;
        cost += buyPrice;
      }
      const q2 = Math.min(qty - got, botListings[g], transport);
      if (q2 > 0) {
        botListings[g] -= q2; transport -= q2; got += q2; importUnits += q2;
        const unit = C.BASE[g] * (C.BOT_LISTING_PRICE + 1 + C.CUSTOMS_REGION_TRANSPORT);
        const fee = q2 * C.BASE[g] * 0.08; // Depo'nun gümrük taşıma ücreti
        roles.depo.money += fee; cost += q2 * unit + fee;
      }
      const q3 = Math.min(qty - got, emergencyLeft[g], transport);
      if (q3 > 0) {
        emergencyLeft[g] -= q3; transport -= q3; got += q3; emergencyUnits += q3;
        cost += q3 * C.BASE[g] * C.EMERGENCY_MULT;
      }
      roles[buyer].money -= cost;
      return { got, cost };
    }

    // 2a. Restoran ham madde (yemek + atölye)
    const workshopCap = C.WORKSHOP_CAP * mult("restoran") * eff("restoran");
    const peynirNeed = Math.max(0, demand.peynir * servedFrac + restVisits * (C.MEAL.peynir ?? 0) - restStock.peynir);
    const ekmekNeed = Math.max(0, demand.ekmek * servedFrac + restVisits * (C.MEAL.ekmek ?? 0) - restStock.ekmek);
    const wsPeynir = Math.min(peynirNeed, workshopCap * 0.35);
    const wsEkmek = Math.min(ekmekNeed, workshopCap - wsPeynir);
    const sutIn = supply("restoran", "sut", wsPeynir * C.WORKSHOP.peynir.ratio).got;
    const bugIn = supply("restoran", "bugday", wsEkmek * C.WORKSHOP.ekmek.ratio).got;
    restStock.peynir += sutIn / C.WORKSHOP.peynir.ratio;
    restStock.ekmek += bugIn / C.WORKSHOP.ekmek.ratio;
    for (const g of ["sebze", "yumurta"] as Good[]) {
      const need = Math.max(0, restVisits * (C.MEAL[g] ?? 0) - restStock[g]);
      restStock[g] += supply("restoran", g, need).got;
    }
    // 2b. Market rafı: hedef 1 günlük satış
    for (const g of C.GOODS) {
      const target = Math.max(0, demand[g] * servedFrac - standSold[g]);
      const need = Math.max(0, target - marketStock[g]);
      if (!need) continue;
      // Ekmek/peynir: Restoran'dan rezerve edilen yemek payı dışındaki kısım
      if (g === "ekmek" || g === "peynir") {
        const reserve = restVisits * (C.MEAL[g] ?? 0);
        const spare = Math.max(0, restStock[g] - reserve);
        const q = Math.min(need, spare, transport);
        restStock[g] -= q; transport -= q; localUnits += q; marketStock[g] += q; marketBought[g] += q;
        const sale = q * C.BASE[g];
        roles.restoran.money += sale * (1 - C.TAX); taxes += sale * C.TAX;
        const buyPrice = sale * C.DEPOT_MARKUP;
        roles.depo.money += (buyPrice - sale) * (1 - C.TAX); taxes += (buyPrice - sale) * C.TAX;
        roles.market.money -= buyPrice; shelfCost[g] += buyPrice;
        const rest = need - q;
        if (rest > 0) {
          // Restoran yetmezse Gümrük
          const r2 = supplyImportOnly(g, rest);
          marketStock[g] += r2.got; marketBought[g] += r2.got; shelfCost[g] += r2.cost; roles.market.money -= r2.cost;
        }
      } else {
        const r = supply("market", g, need);
        marketStock[g] += r.got; marketBought[g] += r.got; shelfCost[g] += r.cost;
      }
    }
    function supplyImportOnly(g: Good, qty: number) {
      let got = 0, cost = 0;
      const q2 = Math.min(qty, botListings[g], transport);
      if (q2 > 0) {
        botListings[g] -= q2; transport -= q2; got += q2; importUnits += q2;
        const fee = q2 * C.BASE[g] * 0.08; roles.depo.money += fee;
        cost += q2 * C.BASE[g] * (C.BOT_LISTING_PRICE + 1 + C.CUSTOMS_REGION_TRANSPORT) + fee;
      }
      const q3 = Math.min(qty - got, emergencyLeft[g], transport);
      if (q3 > 0) { emergencyLeft[g] -= q3; transport -= q3; got += q3; emergencyUnits += q3; cost += q3 * C.BASE[g] * C.EMERGENCY_MULT; }
      return { got, cost };
    }

    // 2c. Fazla malı Gümrük'e ihraç et (Çiftlik), depo taşır
    for (const g of C.GOODS) {
      const keep = g === "sut" ? 0 : demand[g] * 0.3;
      const q = Math.min(Math.max(0, farmStock[g] - keep), C.EXPORT_DEMAND_PER_DAY[g] ?? 0, transport);
      if (q <= 0) continue;
      farmStock[g] -= q; transport -= q; exportUnits += q;
      const rev = q * C.BASE[g] * C.EXPORT_PRICE * 0.9;
      const fee = q * C.BASE[g] * 0.08;
      roles.ciftlik.money += rev - fee; roles.depo.money += fee;
    }

    // --- 3. Market satışı
    let basketWant = 0, basketGot = 0, priceRatioSum = 0, priceW = 0;
    for (const g of C.GOODS) {
      const want = demand[g];
      if (!want) continue;
      const canServe = want * servedFrac - standSold[g];
      const sold = Math.max(0, Math.min(marketStock[g], canServe));
      marketStock[g] -= sold;
      // Aktif Market ithal malı zararına satmaz: fiyatı maliyete göre ayarlar
      const unitCost = marketBought[g] ? shelfCost[g] / marketBought[g] : C.BASE[g] * C.DEPOT_MARKUP;
      let price = C.BASE[g] * C.SHELF_MARKUP;
      if (active("market")) price = Math.max(price, unitCost * 1.08);
      const rev = sold * price;
      roles.market.money += rev * (1 - C.TAX); taxes += rev * C.TAX;
      basketWant += want; basketGot += sold + standSold[g];
      priceRatioSum += (price / (C.BASE[g] * C.SHELF_MARKUP)) * want; priceW += want;
    }
    // Bozulma: süt 1 gün, diğerleri %15/gün
    for (const st of [farmStock, marketStock, restStock]) for (const g of C.GOODS) {
      const loss = st[g] * (g === "sut" ? 0.9 : 0.15); st[g] -= loss; wasted += loss;
    }

    // --- 4. Restoran servisi
    let meals = restVisits;
    for (const g of Object.keys(C.MEAL) as Good[]) meals = Math.min(meals, restStock[g] / (C.MEAL[g] ?? 1));
    for (const g of Object.keys(C.MEAL) as Good[]) restStock[g] -= meals * (C.MEAL[g] ?? 0);
    const mealRev = meals * C.MEAL_PRICE;
    roles.restoran.money += mealRev * (1 - C.TAX); taxes += mealRev * C.TAX;

    // --- 5. Eğlence
    const visitors = Math.min(funCap, pop * 0.2 * (happy / 60) * tourists + touristCount * 0.5 + pop * C.TOURIST_BASE);
    lastVisitors = visitors;
    const touristShop = touristCount * C.TOURIST_MARKET_SPEND;
    roles.market.money += touristShop * (1 - C.TAX); taxes += touristShop * C.TAX;
    const funRev = visitors * C.FUN_TICKET;
    roles.eglence.money += funRev * (1 - C.TAX); taxes += funRev * C.TAX;
    const snack = visitors * C.FUN_SNACK_FROM_MARKET;
    roles.eglence.money -= snack; roles.market.money += snack * 0.4 * (1 - C.TAX); taxes += snack * 0.4 * C.TAX;

    // --- 6. Belediye
    kasa += taxes;
    kasa -= services * C.SERVICE_UPKEEP;
    const housing = housingLv * C.HOUSING_PER_LEVEL;
    const mayorActs = true;
    const housingTrigger = active("belediye") ? 0.75 : 0.9;
    const serviceTrigger = active("belediye") ? 1 : 0.8;
    for (let k = 0; k < 6 && mayorActs; k++) {
      const hCost = C.HOUSING_COST * C.HOUSING_COST_GROWTH ** housingLv;
      const cov = (services * C.SERVICE_PER_UNIT) / pop;
      if (pop > housingLv * C.HOUSING_PER_LEVEL * housingTrigger && kasa > hCost) { kasa -= hCost; housingSpent += hCost; housingLv++; }
      else if (cov < serviceTrigger && kasa > C.SERVICE_COST) { kasa -= C.SERVICE_COST; serviceSpent += C.SERVICE_COST; services++; }
      else break;
      if (!active("belediye") && k >= 1) break; // Kaymakam günde en fazla 2 yatırım
    }

    // --- 7. Mutluluk (saatlik kayma) ve nüfus
    // Restoranda yiyen vatandaşın sepetinin bir kısmı karşılanmış sayılır
    const I = basketWant ? Math.min(1, (basketGot + meals * C.MEAL_BASKET_SHARE) / basketWant) : 0;
    const F = clamp(1 - 2.5 * (priceRatioSum / priceW - 1));
    const H = clamp((services * C.SERVICE_PER_UNIT) / pop);
    const E = clamp((restCap + funCap) / (pop * C.E_DENOM));
    const V = Math.max(0, (C.TAX * 100 - 10) * 1.5);
    infra = H;
    const W = C.HAPPY_WEIGHTS;
    const target = W.I * I + W.F * F + W.H * H + W.E * E - V;
    for (let h = 0; h < 24; h++) happy += (target - happy) * 0.1;
    happy = clamp(happy, 0, 100);

    let growth = growthRate(happy) + (happy >= 75 ? 0.02 : 0);
    if (I < C.FOOD_GATE) growth = Math.min(growth, (I - C.FOOD_GATE) * 0.3);
    let newPop = pop * (1 + (happy <= 30 && growth < 0 ? growth * 2 : growth));
    newPop = Math.min(newPop, housingLv * C.HOUSING_PER_LEVEL);
    pop = Math.max(10, newPop);

    // --- 8. Yükseltmeler (sadece aktif oyuncular; nakdin %70'ine kadar)
    for (const r of ROLES) {
      if (r === "belediye") continue;
      const st = roles[r];
      // NPC yavaş büyür: birkaç günde bir, parası iki katı varsa
      if (!active(r)) {
        if (day % C.NPC_UPGRADE_EVERY === 0 && st.level < C.MAX_LEVEL && st.money > C.upgradeCost(st.level) * 2) {
          const c = C.upgradeCost(st.level); st.money -= c; st.invested += c; st.level++;
        }
        continue;
      }
      while (st.level < C.MAX_LEVEL && st.money > C.upgradeCost(st.level) * 1.25) {
        const c = C.upgradeCost(st.level); st.money -= c; st.invested += c; st.level++;
      }
    }

    const servet = kasa + ROLES.reduce((s, r) => s + roles[r].money + roles[r].invested * 0.7, 0) + (housingSpent + serviceSpent) * 1.0;
    const score = (pop * happy) / 10 + servet / 50;
    logs.push({
      day, pop: Math.round(pop), happy: +happy.toFixed(1), housing, kasa: Math.round(kasa),
      I: +I.toFixed(2), F: +F.toFixed(2), H: +H.toFixed(2), E: +E.toFixed(2),
      money: Object.fromEntries(ROLES.map((r) => [r, Math.round(roles[r].money)])) as Record<Role, number>,
      level: Object.fromEntries(ROLES.map((r) => [r, r === "belediye" ? housingLv : roles[r].level])) as Record<Role, number>,
      importUnits: Math.round(importUnits), emergencyUnits: Math.round(emergencyUnits), exportUnits: Math.round(exportUnits),
      localUnits: Math.round(localUnits), meals: Math.round(meals), visitors: Math.round(visitors), wasted: Math.round(wasted),
      score: Math.round(score), servet: Math.round(servet),
    });
  }
  return logs;
}

// Mutluluk → günlük nüfus değişimi (belgedeki noktalar arasında doğrusal)
export function growthRate(m: number): number {
  const pts: [number, number][] = [[0, -0.2], [20, -0.15], [50, 0], [70, 0.1], [100, 0.25]];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    if (m <= x1) return y0 + ((m - x0) / (x1 - x0)) * (y1 - y0);
  }
  return 0.25;
}
