// app/api/chat/route.ts
import { NextRequest } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
// Use 2.5 if you can; fall back to 1.5 if needed.
const MODEL = "gemini-2.5-flash";

function toGeminiRole(role: "user" | "bot") {
  return role === "bot" ? "model" : "user";
}

type Turn = { role: "user" | "bot"; parts: Array<{ text: string }> };

export async function POST(req: NextRequest) {
  try {
    const { message, contextTurns, useGrounding } = (await req.json()) as {
      message?: string;
      contextTurns?: Turn[];
      useGrounding?: boolean; // client can toggle this per turn
    };

    if (!message?.trim()) {
      return new Response(JSON.stringify({ error: "Missing 'message'." }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    // Build structured contents (bot -> model)
    const contents = [
      ...(Array.isArray(contextTurns) ? contextTurns : []).map((t) => ({
        role: toGeminiRole(t.role) as "user" | "model",
        parts: (t.parts || []).map((p) => ({ text: String(p.text ?? "") })),
      })),
      { role: "user" as const, parts: [{ text: message.trim() }] },
    ];

    const model = genAI.getGenerativeModel({ model: MODEL });

    async function streamOnce(enableGrounding: boolean) {
      const encoder = new TextEncoder();
      let lastChunk: any = null;

      // Build the request; type-escape so TS won’t block `googleSearch`
      const reqObj: any = {
        contents,
        generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
      };
      if (enableGrounding) {
        // Newer SDKs support this; older typings may not, hence the `any`.
        reqObj.tools = [{ googleSearch: {} }];
      }

      const streamResult = await model.generateContentStream(reqObj as any);

      const readable = new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            for await (const chunk of streamResult.stream) {
              lastChunk = chunk; // keep for grounding metadata at the end
              const piece = chunk.text();
              if (!piece) continue;

              // slow typing feel (adjust 30ms to taste)
              for (const ch of piece) {
                controller.enqueue(encoder.encode(ch));
                await new Promise((r) => setTimeout(r, 30));
              }
            }

            // Append sources if grounding was enabled and metadata exists
            if (enableGrounding && lastChunk) {
              const meta =
                lastChunk?.candidates?.[0]?.groundingMetadata ??
                lastChunk?.candidates?.[0]?.grounding_metadata;
              const chunks =
                meta?.groundingChunks ?? meta?.grounding_chunks ?? [];

              if (Array.isArray(chunks) && chunks.length > 0) {
                const lines = chunks
                  .map((c: any, i: number) => {
                    const uri =
                      c?.web?.uri || c?.web?.url || c?.uri || c?.url || "";
                    if (!uri) return null;
                    const title =
                      c?.web?.title ||
                      c?.title ||
                      (() => {
                        try {
                          return new URL(uri).hostname;
                        } catch {
                          return uri;
                        }
                      })();
                    return `[${i + 1}] ${title} — ${uri}`;
                  })
                  .filter(Boolean)
                  .join("\n");

                if (lines) {
                  controller.enqueue(
                    encoder.encode(`\n\nSources:\n${lines}`)
                  );
                }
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
    }

    // Try with grounding if requested; on “not supported”, retry without tools
    if (useGrounding) {
      try {
        return await streamOnce(true);
      } catch (err: any) {
        const msg = String(err?.message || "");
        const notSupported =
          msg.includes("Search Grounding is not supported") ||
          (msg.includes("googleSearch") && msg.includes("not supported"));
        if (notSupported) {
          // Fallback: answer without grounding
          return await streamOnce(false);
        }
        throw err;
      }
    } else {
      // Normal path (no grounding)
      return await streamOnce(false);
    }
  } catch (err: any) {
    const status = Number(err?.status) || 500;
    const msg = err?.message || "Request failed";
    return new Response(JSON.stringify({ error: msg }), {
      status: status >= 400 && status < 500 ? status : 502,
      headers: { "content-type": "application/json" },
    });
  }
}
