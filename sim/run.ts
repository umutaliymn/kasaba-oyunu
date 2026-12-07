import { run, ROLES, type Role, type Scenario, type DayLog } from "./sim.ts";
import type { Mode } from "./config.ts";
import { writeFileSync } from "node:fs";

const all = (m: Mode) => Object.fromEntries(ROLES.map((r) => [r, m])) as Record<Role, Mode>;
const without = (r: Role): Scenario => ({ name: `${r} NPC`, modes: { ...all("aktif"), [r]: "npc" } });

export const SCENARIOS: Scenario[] = [
  { name: "6 aktif", modes: all("aktif") },
  { name: "4 kişi (2 kişi çift rol)", modes: all("aktif"), eff: { eglence: 0.75, belediye: 1, depo: 0.75, restoran: 0.85 } },
  ...ROLES.map(without),
  { name: "hepsi NPC (ihmal)", modes: all("npc") },
];

const results = SCENARIOS.map((s) => ({ s, logs: run(s) }));
const base = results[0].logs.at(-1)!.score;

const pad = (x: unknown, n: number) => String(x).padStart(n);
console.log("Senaryo".padEnd(26), pad("Nüfus", 6), pad("Mutl", 5), pad("I", 5), pad("H", 5), pad("E", 5), pad("Kasa", 8), pad("Puan", 7), pad("Δ%", 5),
  "  Para: " + ROLES.map((r) => r.slice(0, 4)).join(" / "));
for (const { s, logs } of results) {
  const L = logs.at(-1)!;
  console.log(s.name.padEnd(26), pad(L.pop, 6), pad(L.happy, 5), pad(L.I, 5), pad(L.H, 5), pad(L.E, 5), pad(L.kasa, 8), pad(L.score, 7),
    pad(Math.round((L.score / base - 1) * 100), 5), "  " + ROLES.map((r) => `${L.money[r]}(Sv${L.level[r]})`).join(" / "));
}
const show = process.argv[2];
if (show) {
  const r = results.find((x) => x.s.name.startsWith(show))!;
  for (const d of r.logs) console.log(JSON.stringify({ ...d, money: undefined, level: undefined }), JSON.stringify(d.level));
}
writeFileSync(new URL("./results.json", import.meta.url), JSON.stringify(results.map(({ s, logs }) => ({ name: s.name, logs })), null, 0));
export type { DayLog };
