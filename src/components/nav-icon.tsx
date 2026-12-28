import type { ReactNode } from "react";
const icons: Record<string, ReactNode> = {
"configuracoes": <><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,
"leads": <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1"/></>,
"finalizados": <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
"bot": <><rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 8V4m0 0h3"/><circle cx="9" cy="13" r=".6" fill="currentColor"/><circle cx="15" cy="13" r=".6" fill="currentColor"/><path d="M9.5 16.5h5"/></>,
"dashboard": <><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="3" y="14" width="8" height="7" rx="2"/><rect x="14" y="11" width="7" height="10" rx="2"/></>,
"pendencias": <><path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></>,
"atribuir": <><path d="M4 7h12m-4-4 4 4-4 4"/><path d="M20 17H8m4 4-4-4 4-4"/></>,
"minha-ia": <><path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3z"/></>
};
export function NavIcon({ id }: { id: string }) {
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{icons[id]}</svg>;
}
