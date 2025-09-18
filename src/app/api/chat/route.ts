import { NextRequest } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
const MODEL = "gemini-1.5-flash";

// map your roles → Gemini roles
function toGeminiRole(role: "user" | "bot") {
  return role === "bot" ? "model" : "user";
}

const groundingTool = {
  googleSearch: {},
};

type Turn = {
  role: "user" | "bot";
  parts: Array<{ text: string }>;
};

export async function POST(req: NextRequest) {
  try {
    const { message, contextTurns } = (await req.json()) as {
      message?: string;
      contextTurns?: Turn[];
    };

    if (!message?.trim()) {
      return new Response(JSON.stringify({ error: "Missing 'message'." }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    // build structured contents for Gemini
    const contents = [
      ...(Array.isArray(contextTurns) ? contextTurns : []).map((t) => ({
        role: toGeminiRole(t.role) as "user" | "model",
        parts: (t.parts || []).map((p) => ({ text: String(p.text ?? "") })),
      })),
      // current user message as the last turn
      { role: "user" as const, parts: [{ text: message.trim() }] },
    ];

    const model = genAI.getGenerativeModel({ model: MODEL });

    const streamResult = await model.generateContentStream({
      contents,
       tools: [{ googleSearchRetrieval: {} }],  
      generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
    });

    const encoder = new TextEncoder();
    let lastChunk: any = null;

    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const chunk of streamResult.stream) {
            const piece = chunk.text();
            if (!piece) continue;
            
            lastChunk = chunk;

            // optional slow-typing throttle (30ms/char)
            for (const ch of piece) {
              controller.enqueue(encoder.encode(ch));
              await new Promise((r) => setTimeout(r, 30));
            }
          }
          controller.close();
        } catch (e) {
          controller.error(e);
        }
      },
    });

    return new Response(readable, {
      status: 200,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "x-accel-buffering": "no",
      },
    });
  } catch (err: any) {
    const status = Number(err?.status) || 500;
    const msg = err?.message || "Request failed";
    return new Response(JSON.stringify({ error: msg }), {
      status: status >= 400 && status < 500 ? status : 502,
      headers: { "content-type": "application/json" },
    });
  }
}
