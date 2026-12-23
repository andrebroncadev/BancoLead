import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getGeminiClient, GEMINI_MODEL } from "@/lib/gemini";
import { isTeamEmail, normalizeEmail, parseIaTreino } from "@/lib/equipe";
import { ensureWorkspaceId } from "@/lib/workspace";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * POST /api/ai-test { mensagem, treino? }
 * Teste de estilo da "Minha IA": responde uma mensagem fictícia de cliente
 * usando só o treino do próprio usuário (o enviado no corpo, para testar
 * antes de salvar, ou o salvo em user_metadata.ia_treino). Sem catálogo,
 * sem preços — é só para conferir o jeito de falar.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  if (!isTeamEmail(user.email)) {
    const { workspaceId } = await ensureWorkspaceId(supabase, user);
    if (!workspaceId) return NextResponse.json({ error: "Conta sem acesso ao BancoLead." }, { status: 403 });
  }
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({ error: "A chave do Gemini ainda não está configurada na Vercel (GEMINI_API_KEY). Sem ela não dá para testar." }, { status: 503 });
  }

  let body: { mensagem?: unknown; treino?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Mensagem inválida." }, { status: 400 }); }
  const mensagem = typeof body.mensagem === "string" ? body.mensagem.trim().slice(0, 1000) : "";
  if (!mensagem) return NextResponse.json({ error: "Escreva uma mensagem de cliente fictícia para testar." }, { status: 400 });

  const treino = parseIaTreino(body.treino ?? user.user_metadata?.ia_treino);
  // Identidade = o próprio corretor logado: ele se apresenta ao cliente e a
  // IA só continua o atendimento como ele, em primeira pessoa.
  const email = normalizeEmail(user.email);
  const nome = email === "ericabronca@gmail.com" ? "Érica Bronca"
    : email === "andrebronca@gmail.com" || email === "andrebronca60@gmail.com" ? "André Bronca"
    : String(user.user_metadata?.nome || user.user_metadata?.name || user.user_metadata?.full_name || "").trim();
  const prompt = [
    "Você atende clientes de locação por temporada no WhatsApp, em Juquehy e São Sebastião (Litoral Norte de São Paulo). Fale em português brasileiro.",
    nome
      ? `IDENTIDADE: você é ${nome}. O cliente já falou com você e você já se apresentou; continue a conversa como você mesmo(a), em primeira pessoa, usando a sua identidade. Nunca se apresente de novo, nem como outra pessoa, equipe ou IA.`
      : "IDENTIDADE: fale como parte da equipe, sem inventar nome e sem se apresentar como IA.",
    treino.tom ? `Tom e jeito de falar: ${treino.tom}` : "",
    treino.instrucoes ? `Instruções e regras suas:\n${treino.instrucoes}` : "",
    treino.exemplos ? `Exemplos de respostas suas (siga esse jeito):\n${treino.exemplos}` : "",
    treino.passar_humano ? `Quando acontecer o seguinte, diga que já volta, para você assumir pessoalmente: ${treino.passar_humano}` : "",
    "Regras fixas: responda primeiro e diretamente à pergunta ou dúvida do cliente. Se ele perguntar “como assim?” ou pedir explicação de algo que você perguntou, esclareça o significado com exemplos concretos e linguagem simples; não ignore a dúvida nem volte à lista de qualificação antes de respondê-la. Exemplo: “perfil do grupo” quer dizer se são famílias, amigos, casais e se haverá crianças, adolescentes ou pessoas mais velhas — para entender as necessidades da hospedagem. Só depois continue a conversa, com no máximo uma pergunta pertinente. Use português correto, profissional e cordial; não use gírias por padrão, erros propositais ou imitação caricata, irônica ou satírica. Nunca se apresente como IA; não invente dados, não garanta disponibilidade nem confirme reserva, pagamento ou contrato. Não pressione nem prometa condições sem autorização.",
    "Isto é um teste de estilo, sem catálogo: responda só a mensagem abaixo, em balões curtos de WhatsApp separados por ||, sem JSON e sem explicar o teste.",
    "Mensagem do cliente:",
    mensagem,
  ].filter(Boolean).join("\n\n");

  try {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({ model: GEMINI_MODEL, contents: prompt });
    const resposta = (response.text || "").trim();
    if (!resposta) throw new Error("resposta vazia");
    return NextResponse.json({ resposta });
  } catch (error) {
    console.error("BancoLead ai-test error:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Não foi possível responder ao teste agora. Tente de novo em instantes." }, { status: 502 });
  }
}
