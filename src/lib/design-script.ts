import { DESIGN_KEY } from "@/lib/design-key";

/**
 * <head> içinde, boyamadan önce çalışan küçük betik: kayıtlı tasarımı
 * <html data-design> özniteliğine yazar, böylece yanlış tasarım yanıp sönmez.
 */
export const designBootScript = `try{var d=localStorage.getItem(${JSON.stringify(
  DESIGN_KEY,
)});if(d==="classic"||d==="cinema")document.documentElement.dataset.design=d}catch(e){}`;
