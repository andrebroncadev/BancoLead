"use client";

import { useEffect, useRef } from "react";

/* Wheel picker (scroll picker) igual selecionar idade em jogo: coluna
 * rolável com snap, número do centro é o escolhido. Toque num número
 * também escolhe. */
export function WheelPicker({ label, value, min, max, onChange, formatValue }: {
  label: string; value: number; min: number; max: number; onChange: (value: number) => void; formatValue?: (value: number) => string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const itemH = 44;
  const values = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = (value - min) * itemH;
    // só posiciona na montagem; depois quem manda é o dedo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="wheel-picker">
      <span className="wheel-label">{label}</span>
      <div className="wheel-window">
        <div className="wheel-center" aria-hidden="true" />
        <div
          ref={ref}
          className="wheel-scroll"
          role="listbox"
          aria-label={label}
          onScroll={(e) => {
            const idx = Math.round(e.currentTarget.scrollTop / itemH);
            const next = Math.min(max, Math.max(min, min + idx));
            if (next !== value) onChange(next);
          }}
        >
          <div style={{ height: itemH }} aria-hidden="true" />
          {values.map((v) => (
            <button
              key={v}
              type="button"
              role="option"
              aria-selected={v === value}
              className={`wheel-item${v === value ? " selected" : ""}`}
              style={{ height: itemH }}
              onClick={() => {
                onChange(v);
                ref.current?.scrollTo({ top: (v - min) * itemH, behavior: "smooth" });
              }}
            >
              {formatValue ? formatValue(v) : v}
            </button>
          ))}
          <div style={{ height: itemH }} aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

/* Dois wheel pickers: adultos e crianças. Resultado no formato do
 * Andre: "10 pessoas (2 criança(s))"; sem criança, só o total. */
export function PeoplePicker({ adultos, criancas, onChange }: {
  adultos: number; criancas: number; onChange: (adultos: number, criancas: number) => void;
}) {
  const total = adultos + criancas;
  return (
    <div className="people-picker">
      <div className="people-wheels">
        <WheelPicker label="Adultos" value={adultos} min={1} max={99} formatValue={(v) => v === 99 ? "99 ou mais" : String(v)} onChange={(v) => onChange(v, criancas)} />
        <WheelPicker label="Crianças" value={criancas} min={0} max={50} onChange={(v) => onChange(adultos, v)} />
      </div>
      <p className="people-result" role="status">
        {adultos >= 99 ? `A partir de ${total}` : total} pessoa{total === 1 ? "" : "s"}
        {criancas > 0 ? ` (${criancas} criança${criancas === 1 ? "" : "s"})` : ""}
      </p>
    </div>
  );
}

export const formatBRLInput = (raw: string) => {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  return "R$ " + Number(digits).toLocaleString("pt-BR");
};

/* Orçamento formatado em R$ enquanto digita; guarda só os dígitos. */
export function BudgetInput({ value, onChange, placeholder = "R$ 25.000" }: {
  value: string; onChange: (digits: string) => void; placeholder?: string;
}) {
  return (
    <input
      inputMode="numeric"
      autoComplete="off"
      value={formatBRLInput(value)}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 9))}
    />
  );
}
