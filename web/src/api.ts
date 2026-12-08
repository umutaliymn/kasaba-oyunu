import { createClient } from "@supabase/supabase-js";

// Bu iki değer gizli değildir: her oyuncunun telefonunda zaten bulunur.
// Oyun verisine erişim sadece sunucudaki kurallar (public.durum / public.eylem) üzerinden olur.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? "https://viqifljebsnmwdzjzfhx.supabase.co";
const SUPABASE_KEY = "sb_publishable_Sk7APFWM2qvmqMBPvj-_ug_7g01w6_s";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const JETON = "kasaba_jeton";
export const jetonAl = () => localStorage.getItem(JETON);
export const jetonKaydet = (j: string) => localStorage.setItem(JETON, j);
export const jetonSil = () => localStorage.removeItem(JETON);

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(temizle(error.message));
  return data as T;
}

function temizle(m: string) {
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "İnternet bağlantısı yok gibi. Tekrar dene.";
  return m;
}

export const kasabaKur = (kasaba: string, ad: string) =>
  rpc<{ jeton: string; kod: string }>("kasaba_kur", { p_kasaba: kasaba, p_ad: ad });
export const kasabayaKatil = (kod: string, ad: string) =>
  rpc<{ jeton: string; kod: string }>("kasabaya_katil", { p_kod: kod, p_ad: ad });
export const durumAl = (jeton: string) => rpc<Durum>("durum", { p_jeton: jeton });
export const eylemYap = (jeton: string, eylem: string, arg: Record<string, unknown> = {}) =>
  rpc<Durum>("eylem", { p_jeton: jeton, p_eylem: eylem, p_arg: arg });

// ---------------- Tipler
export type Hava = "gunes" | "bulut" | "yagmur" | "kar";
export interface Olay {
  tur: "kuraklik" | "grev" | "firtina" | "salgin"; ad: string; metin: string; anahtar: string; hedef_ad: string;
  hedef: number; ilerleme: number; baslangic: string; bitis: string; bitti: boolean; sonuc?: "cozuldu" | "kacti";
}
export type Rol = "ciftlik" | "depo" | "market" | "restoran" | "eglence" | "belediye";
export type Mal = "bugday" | "misir" | "domates" | "patates" | "sut" | "yumurta" | "bal" | "un" | "peynir" | "yogurt" | "tereyag" | "ekmek" | "simit";

export interface Kural { mal: Mal; esik: number; miktar: number; satici: Rol }
export interface Isletme {
  oyuncu: string | null; benim: boolean; aktif: boolean; para: number; seviye: number; yukseltme: number | null; yukseltme_nufus?: number | null;
  veri: any; stok: Partial<Record<Mal, number>>;
}
export interface Siparis {
  id: number; alici: Rol | "gumruk" | "proje"; satici: Rol | null; kaynak: "kasaba" | "gumruk" | "acil"; mal: Mal; miktar: number;
  birim_fiyat: number; durum: "acik" | "hazir" | "yolda" | "teslim" | "iptal"; olusturma: string;
  hazir_zaman: string | null; teslim_zaman: string | null; nakliye: string | null;
}
export interface Ilan { id: number; bot: string; benim: boolean; rol: Rol | null; mal: Mal; miktar: number; fiyat: number; alis: number; bitis: string }
export interface Is { id: number; rol: Rol; tur: "tarla" | "atolye"; yuva: number; mal: string; miktar: number; bitis: string; sulama?: number; ot?: number }
export interface Kart { id: number; baslik: string; secenekler: { etiket: string; para: number; mutluluk: number }[]; secilen: number | null }
export interface Durum {
  simdi: string;
  ben: { id: string; ad: string; roller: Rol[]; enerji?: { deger: number; max: number; dk: number; maliyet: Partial<Record<Rol, number>>; reklam_enerji: number; reklam_kalan: number; reklam_tavan: number; xp?: number; usta?: number; vardiya?: { rol?: string; kazanc?: number; n?: number; kat?: boolean; ek?: number; hedef?: { tur: string; hedef: number }[]; bitti?: boolean; yildiz?: number; xp?: number; usta?: number; usta_once?: number; [k: string]: any } } };
  kasaba: { yetisiyor?: boolean; 
    ad: string; kod: string; gun: number; nufus: number; mutluluk: number; kasa: number; vergi: number; konut: number;
    konut_kap: number; hizmet: number; hizmet_kap: number; hiz: number; konut_maliyet: number; hizmet_maliyet: number;
    gosterge: { ihtiyac: number; fiyat: number; hizmet: number; eglence: number };
    puan: number; servet: number; gunluk: Record<string, number>; dun: Record<string, number>; gun_bitis: string; hafta: any;
    olay: Olay | Record<string, never>; hava: Hava; sezon_gun: number; proje: Proje; projeler: Record<string, ProjeTanim>; festival: { ucret: number; hazir: string }; mevsim?: string; mevsimler?: Record<string, { ad: string; emoji: string; aciklama: string }>;
  };
  oyuncular: { ad: string; son_gorulme: string; roller: Rol[]; istatistik: Record<string, number>; ben: boolean }[];
  mesajlar: { id: number; ad: string; rol: Rol | null; metin: string; zaman: string; ben: boolean }[];
  lig: { ad: string; puan: number; nufus: number; ben: boolean; bot: boolean }[];
  isletmeler: Record<Rol, Isletme>;
  siparisler: Siparis[];
  ilanlar: Ilan[];
  isler: Is[];
  akis: { zaman: string; rol: Rol | null; metin: string }[];
  kartlar: Kart[];
  gunler: { gun: number; nufus: number; mutluluk: number; kasa: number; servet: number; puan: number }[];
  acil_kalan: { limit: number };
  ayar: any;
}

export type ProjeAsama = { ad: string; para: number; mallar: Partial<Record<Mal, number>> };
export type ProjeTanim = { ad: string; emoji: string; aciklama: string; asamalar: ProjeAsama[] };
export type Proje = {
  tur?: string | null; asama?: number; para?: number; mallar?: Partial<Record<Mal, number>>; biten?: Record<string, number>; son?: string;
  gerek: ProjeAsama | null; toplam: number; yolda: Partial<Record<Mal, number>>;
};
