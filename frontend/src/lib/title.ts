/** Judul otomatis: 50 karakter pertama, dipotong di batas kata + "…".
 *  Sama dengan private.auto_title di supabase/migrations/0006_auto_title.sql. */
export function autoTitle(text: string): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= 50) return s;
  if (s[50] === " ") return s.slice(0, 50) + "…";
  const head = s.slice(0, 50);
  const i = head.lastIndexOf(" ");
  return (i >= 20 ? head.slice(0, i).replace(/[\s,.;:]+$/, "") : s.slice(0, 49)) + "…";
}
