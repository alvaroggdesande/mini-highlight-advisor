export type Language = "en" | "es";
const KEY = "mha-lang";

const known = (v: string | null | undefined): Language | null => (v === "en" || v === "es" ? v : null);

/** The landing page's choice (?lang=), else the painter's last choice, else the browser's language. */
export function firstLanguage(): Language {
  const url = new URL(window.location.href);
  const asked = known(url.searchParams.get("lang"));
  if (url.searchParams.has("lang")) {
    // Used once: left in the address, it would undo a later change on every reload.
    url.searchParams.delete("lang");
    window.history.replaceState(window.history.state, "", url);
  }
  let stored: Language | null = null;
  try { stored = known(localStorage.getItem(KEY)); } catch { /* storage is blocked */ }
  return asked ?? stored ?? (navigator.language?.toLowerCase().startsWith("es") ? "es" : "en");
}

export function rememberLanguage(lang: string): void {
  document.documentElement.lang = lang;
  try { localStorage.setItem(KEY, lang); } catch { /* storage is blocked: just not remembered */ }
}
