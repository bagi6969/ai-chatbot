import { NextRequest } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = "gemini-1.5-flash"; 


async function* geminiTextStream(prompt: string, apiKey: string) {
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: MODEL });

  const result = await model.generateContentStream({
    contents: [{ role: "user", parts: [{ text: prompt }]}],
    generationConfig: { temperature: 0.2, maxOutputTokens: 1024 },
  });

  for await (const chunk of result.stream) {
    const piece = chunk.text();
    if (piece) yield piece; 
  }
}

export async function POST(req: NextRequest) {
  try {
    const { message } = (await req.json()) as { message?: string };
    if (!message?.trim()) return new Response("Missing 'message'", { status: 400 });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return new Response("GEMINI_API_KEY not set", { status: 500 });

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const chunk of geminiTextStream(message.trim(), apiKey)) {
            controller.enqueue(encoder.encode(chunk));
          }
          controller.close();
        } catch (e) {
          controller.error(e);
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "Transfer-Encoding": "chunked",
      },
    });
  } catch (err: any) {
    return new Response(err?.message || "Server error", { status: 500 });
  }
}
