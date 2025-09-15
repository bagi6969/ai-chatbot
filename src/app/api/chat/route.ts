import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export const runtime = "nodejs";
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
const MODEL = "gemini-1.5-flash";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({} as any));
    const message: string | undefined = body?.message;
    const context: string | undefined = body?.context;

    if (!message?.trim()) {
      return NextResponse.json({ error: "Missing 'message'" }, { status: 400 });
    }

    const sys = context?.trim()
      ? `Context: ${context.trim()}\nUse only this context to answer.`
      : "No additional context provided.";

    const model = genAI.getGenerativeModel({ model: MODEL });


    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: `${sys}\n\nUser: ${message.trim()}` }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 512 },
    });

    const text = result.response.text();


    return NextResponse.json({ text }); 
  } catch (err: any) {
    console.error("Gemini error:", err);
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}
