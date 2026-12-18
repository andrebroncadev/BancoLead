import { GoogleGenAI } from "@google/genai";

export function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY não configurada no servidor.");

  return new GoogleGenAI({ apiKey });
}

/* gemini-2.5-flash morreu (404). Modelo atual gratuito; se a variável da
 * Vercel ainda apontar para o modelo morto, ignora e usa o atual. */
const envModel = process.env.GEMINI_MODEL?.trim();
export const GEMINI_MODEL =
  envModel && envModel !== "gemini-2.5-flash" ? envModel : "gemini-3.5-flash-lite";
