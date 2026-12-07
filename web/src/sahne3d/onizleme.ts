// Geliştirme: tüm modelleri ızgarada gösterir (#onizleme)
import { Sahne3D, model } from "./motor";
import * as THREE from "three";
export async function onizleme(kok: HTMLElement) {
  if (location.search.includes("boyut")) {
    const liste: string[] = (await (await fetch(import.meta.env.BASE_URL + "varlik/liste.json")).json());
    const out: Record<string, string> = {};
    for (const y of liste) { try { const m = await model(y); const b = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()); out[y] = [b.x, b.y, b.z].map((v) => v.toFixed(2)).join(" "); } catch { out[y] = "HATA"; } }
    (window as any).boyutlar = out; console.log("BOYUT " + JSON.stringify(out)); return;
  }
  const liste: string[] = (await (await fetch(import.meta.env.BASE_URL + "varlik/liste.json")).json());
  const filtre = new URLSearchParams(location.search).get("p") || "";
  const yollar = liste.filter((y) => y.includes(filtre));
  kok.innerHTML = `<div style="position:relative;width:100vw;height:100vh"><canvas style="width:100%;height:100%;display:block"></canvas><div class="s3-katman"></div></div>`;
  const n = Math.ceil(Math.sqrt(yollar.length));
  const s = new Sahne3D(kok.querySelector("canvas")!, kok.querySelector(".s3-katman") as HTMLDivElement, { boy: n * 2.6, merkez: [n, n], zemin: 0xdddddd, aci: 0, egim: 1.0 });
  yollar.forEach(async (y, i) => {
    try {
      const m = await model(y, 1.4, 1.8);
      m.position.set((i % n) * 2.2, 0, Math.floor(i / n) * 2.2);
      s.scene.add(m);
      s.balon(m, y.split("/").pop()!.replace(/\.(glb|gltf)$/, ""), 0, "s3-etiket");
    } catch (e) { console.error(y, e); }
  });
}
