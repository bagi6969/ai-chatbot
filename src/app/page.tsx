"use client";

import { useRef, useState } from "react";

type Role = "user" | "ai";
type Message = { role: Role; content: string };

async function* streamText(rs: ReadableStream<Uint8Array>) {
  const reader = rs.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) yield decoder.decode(value, { stream: true });
    }
    const tail = decoder.decode();
    if (tail) yield tail;
  } finally {
    reader.releaseLock();
  }
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // keep your context builder as-is
  function buildContextFromLast10(history: Message[]) {
    const last10 = history.slice(-10);
    const MAX_PER_MSG = 800;
    const lines = last10.map((m) => {
      const who = m.role === "ai" ? "Assistant" : "User";
      const txt = m.content.trim();
      const clipped =
        txt.length > MAX_PER_MSG ? txt.slice(0, MAX_PER_MSG) + "…" : txt;
      return `${who}: ${clipped}`;
    });
    const ctx = lines.join("\n").slice(0, 8000);
    return `Conversation (last 10 turns):\n${ctx}\n\nUse ONLY this conversation as context.`;
  }

  const sendMessage = async () => {
    const prompt = input.trim();
    if (!prompt || pending) return;

    const withUser: Message[] = [
      ...messages,
      { role: "user", content: prompt },
    ];

    setMessages(withUser);
    setInput("");
    setPending(true);

    const context = buildContextFromLast10(withUser);

    const aiIndex = withUser.length;
    setMessages((prev) => [...prev, { role: "ai", content: "" }]);

    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const res = await fetch("/api/chat?v=2", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: prompt, context }),
        signal: ac.signal,
      });

      if (!res.ok) {
        const isJSON = res.headers
          .get("content-type")
          ?.includes("application/json");
        const errText = isJSON
          ? (await res.json())?.error ?? `(HTTP ${res.status})`
          : await res.text();
        setMessages((prev) => {
          const next = [...prev];
          next[aiIndex] = { role: "ai", content: ` ${errText}` };
          return next;
        });
        return;
      }

      if (!res.body) {
        const fallback = await res.text();
        setMessages((prev) => {
          const next = [...prev];
          next[aiIndex] = {
            role: "ai",
            content: fallback || `(HTTP ${res.status})`,
          };
          return next;
        });
        return;
      }

      // --- STREAM WITH JS YIELD ---
      for await (const chunk of streamText(res.body)) {
        setMessages((prev) => {
          const next = [...prev];
          const curr = next[aiIndex]?.content ?? "";
          next[aiIndex] = { role: "ai", content: curr + chunk };
          return next;
        });
      }
    } catch (e: any) {
      if (e?.name === "AbortError") {
        setMessages((prev) => {
          const next = [...prev];
          next[aiIndex] = { role: "ai", content: "⏹ Request cancelled." };
          return next;
        });
      } else {
        setMessages((prev) => {
          const next = [...prev];
          next[aiIndex] = {
            role: "ai",
            content: ` ${e?.message || String(e)}`,
          };
          return next;
        });
      }
    } finally {
      setPending(false);
      abortRef.current = null;
    }
  };

  const cancel = () => abortRef.current?.abort();

  return (
    <main
      style={{
        maxWidth: 720,
        margin: "40px auto",
        padding: 16,
        fontFamily:
          "-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif",
      }}
    >
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 16 }}>
        Gemini Chatbot (Streaming)
      </h1>

      <div
        style={{
          border: "1px solid #e5e7eb",
          borderRadius: 8,
          padding: 12,
          minHeight: 300,
          maxHeight: "60vh",
          overflowY: "auto",
          background: "#fafafa",
        }}
      >
        {messages.length === 0 && (
          <div style={{ color: "#6b7280" }}>
            Ask me anything to get started…
          </div>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            style={{
              background: m.role === "user" ? "#e0f2fe" : "#f3f4f6",
              padding: 10,
              borderRadius: 6,
              marginBottom: 8,
              whiteSpace: "pre-wrap",
            }}
          >
            <strong>{m.role === "user" ? "You" : "AI"}:</strong> {m.content}
          </div>
        ))}

        {pending && (
          <div
            style={{
              background: "#fef3c7",
              padding: 10,
              borderRadius: 6,
              marginTop: 8,
            }}
          >
            AI is typing…{" "}
            <button onClick={cancel} style={{ marginLeft: 8 }}>
              Cancel
            </button>
          </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && sendMessage()}
          placeholder="Ask something…"
          style={{
            flex: 1,
            padding: "10px 12px",
            border: "1px solid #d1d5db",
            borderRadius: 6,
            outline: "none",
          }}
        />
        <button
          onClick={sendMessage}
          disabled={pending}
          style={{
            padding: "10px 16px",
            borderRadius: 6,
            border: "none",
            background: pending ? "#9ca3af" : "#2563eb",
            color: "white",
            cursor: pending ? "not-allowed" : "pointer",
          }}
        >
          Send
        </button>
      </div>
    </main>
  );
}
