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
}
