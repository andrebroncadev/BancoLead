export const THEME_STORAGE = "bancolead-theme";
export const NAV_STORAGE = "bancolead-nav-position";
export const APPEARANCE_EVENT = "bancolead:appearance";
export type ThemeChoice = "system" | "light" | "dark" | "navy" | "navy-dark";
export type NavPosition = "auto" | "bottom" | "left" | "right";
export const themeChoices: { id: ThemeChoice; label: string; description: string }[] = [
  { id: "system", label: "Do sistema", description: "Acompanha o dispositivo" },
  { id: "light", label: "Claro", description: "Superfícies claras" },
  { id: "dark", label: "Ultra Dark", description: "Preto profundo, igual ao BancoImob" },
  { id: "navy", label: "Azul claro", description: "O azul do BancoLead" },
  { id: "navy-dark", label: "Azul escuro", description: "O azul do BancoImob" },
];
export const navChoices: { id: NavPosition; label: string }[] = [
  { id: "auto", label: "Automática" }, { id: "bottom", label: "Embaixo" },
  { id: "left", label: "À esquerda" }, { id: "right", label: "À direita" },
];
export function readAppearance(): { theme: ThemeChoice; nav: NavPosition } {
  let theme: string | null = null, nav: string | null = null;
  try { theme = localStorage.getItem(THEME_STORAGE); nav = localStorage.getItem(NAV_STORAGE);
    if (!theme) { const legacy = localStorage.getItem("bronca-unified-theme"); if (legacy === "light" || legacy === "dark") theme = legacy; }
  } catch { /* armazenamento indisponível */ }
  return {
    theme: themeChoices.find(x => x.id === theme)?.id ?? "system",
    nav: navChoices.find(x => x.id === nav)?.id ?? "auto",
  };
}
export function applyAppearance() {
  const { theme, nav } = readAppearance();
  const dark = theme === "dark" || theme === "navy" || theme === "navy-dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  root.dataset.palette = theme === "navy" ? "navy" : theme === "navy-dark" ? "navy-dark" : "default";
  root.dataset.navPosition = nav;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "navy" ? "#101c30" : theme === "navy-dark" ? "#222326" : dark ? "#080808" : "#f7f5ef");
}
export function setAppearance(choice: { theme?: ThemeChoice; nav?: NavPosition }) {
  try {
    if (choice.theme) localStorage.setItem(THEME_STORAGE, choice.theme);
    if (choice.nav) localStorage.setItem(NAV_STORAGE, choice.nav);
  } catch { return; }
  applyAppearance();
  window.dispatchEvent(new Event(APPEARANCE_EVENT));
  if (choice.theme) void pushThemeToAccount(choice.theme);
}

/* Tema sincronizado na conta (Andre, 28/12/2026): bronca_user_preferences
 * no Supabase compartilhado, valores canônicos system|light|ultra-dark|
 * navy-light|navy-dark. Trocar aqui troca no BancoImob e no BancoVenda;
 * abrir aqui lê o que foi trocado lá. localStorage continua como cache
 * instantâneo/offline. RLS: cada conta só a própria linha. */
const THEME_TO_ACCOUNT: Record<ThemeChoice, string> = {
  system: "system", light: "light", dark: "ultra-dark", navy: "navy-light", "navy-dark": "navy-dark",
};
const THEME_FROM_ACCOUNT: Record<string, ThemeChoice> = {
  system: "system", light: "light", "ultra-dark": "dark", "navy-light": "navy", "navy-dark": "navy-dark",
};
async function accountClient() {
  const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
  const supabase = createSupabaseBrowserClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user ? { supabase, userId: user.id } : null;
}
async function pushThemeToAccount(theme: ThemeChoice) {
  try {
    const account = await accountClient();
    if (!account) return;
    await account.supabase.from("bronca_user_preferences").upsert({
      user_id: account.userId, theme: THEME_TO_ACCOUNT[theme], updated_at: new Date().toISOString(),
    });
  } catch { /* offline: vale o cache local, sobe na próxima troca */ }
}
let themeSyncStarted = false;
export async function syncThemeFromAccount() {
  if (themeSyncStarted) return;
  themeSyncStarted = true;
  try {
    const account = await accountClient();
    if (!account) { themeSyncStarted = false; return; }
    const { data } = await account.supabase
      .from("bronca_user_preferences").select("theme").eq("user_id", account.userId).maybeSingle();
    const remote = data?.theme ? THEME_FROM_ACCOUNT[data.theme] : undefined;
    if (!remote) { void pushThemeToAccount(readAppearance().theme); return; }
    if (remote === readAppearance().theme) return;
    try { localStorage.setItem(THEME_STORAGE, remote); } catch { /* segue */ }
    applyAppearance();
    window.dispatchEvent(new Event(APPEARANCE_EVENT));
  } catch { themeSyncStarted = false; }
}
