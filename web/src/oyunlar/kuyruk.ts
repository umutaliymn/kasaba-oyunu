import type { Ctx } from "../app";

/** Mini oyun olaylarını sunucuya sırayla gönderir. Hız sınırına takılırsa bekleyip yeniden dener. */
export function gonderKuyrugu(c: Ctx, eylem: string, yavasla: RegExp, uyar: (m: string) => void) {
  const liste: Record<string, unknown>[] = [];
  let calisiyor = false;
  const isle = async () => {
    if (calisiyor || !liste.length) return;
    calisiyor = true;
    try {
      await c.sessiz(eylem, liste[0]);
      liste.shift();
    } catch (err: any) {
      if (yavasla.test(err.message)) await new Promise((r) => setTimeout(r, 2500));
      else { liste.shift(); uyar(err.message); }
    }
    calisiyor = false;
    if (liste.length) isle();
  };
  return {
    ekle: (arg: Record<string, unknown>) => { liste.push(arg); isle(); },
    bekleyen: () => liste.length,
  };
}
