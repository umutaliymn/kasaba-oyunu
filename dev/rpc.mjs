// Yerel test için Supabase'in /rest/v1/rpc/<fonksiyon> uç noktasını taklit eder.
import http from "node:http";
import pg from "pg";
const pool = new pg.Pool({ host: "127.0.0.1", user: "postgres", password: "yerel", database: "kasaba" });
const IZINLI = new Set(["kasaba_kur", "kasabaya_katil", "durum", "eylem"]);
http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") { res.end(); return; }
  const m = req.url.match(/\/rest\/v1\/rpc\/(\w+)/);
  if (!m || !IZINLI.has(m[1])) { res.statusCode = 404; res.end("{}"); return; }
  let body = ""; for await (const c of req) body += c;
  const args = JSON.parse(body || "{}");
  const keys = Object.keys(args);
  const sql = `select public.${m[1]}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`;
  try {
    const r = await pool.query(sql, keys.map((k) => (typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k])));
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(r.rows[0].r));
  } catch (e) {
    console.error("HATA", m[1], body.slice(0,200), e.message); res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ message: e.message, code: e.code }));
  }
}).listen(54321, () => console.log("rpc :54321"));
