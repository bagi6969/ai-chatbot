import { NextRequest } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
const MODEL = "gemini-1.5-flash"; 

function buildPrompt(context: string | undefined, message: string) {
  const sys = context?.trim()
    ? `Context: ${context.trim()}\nUse only this context to answer.`
    : "No additional context provided.";
  return `${sys}\n\nUser: ${message.trim()}`;
}

export async function POST(req: NextRequest) {
  try {
    const { message, context } = (await req.json()) as {
      message?: string; context?: string;
    };
    if (!message?.trim()) {
      return new Response(JSON.stringify({ error: "Missing 'message'." }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    const model = genAI.getGenerativeModel({ model: MODEL });
    const prompt = buildPrompt(context, message);

    // stream from Gemini and forward bytes
    const streamResult = await model.generateContentStream({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
    });

    const encoder = new TextEncoder();
    const readable = new ReadableStream<Uint8Array>({
     async start(controller) {
  try {
    for await (const chunk of streamResult.stream) {
      const piece = chunk.text();
      if (piece) {
      for (const char of piece) {
          controller.enqueue(encoder.encode(char));
          await new Promise(r => setTimeout(r, 30));
        }
      }
    }
    controller.close();
  } catch (e) {
    controller.error(e);
  }
}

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
