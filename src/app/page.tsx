"use client";

import { useState } from "react";

type Role = "user" | "ai";
type Message = { role: Role; content: string };

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);

  const sendMessage = async () => {
    const prompt = input.trim();
    if (!prompt || pending) return;

    const userMsg: Message = { role: "user", content: prompt };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setPending(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: prompt }),
      });

      const data = await res.json();

      if (res.ok && data?.text) {
        setMessages((prev) => [...prev, { role: "ai", content: data.text }]);
      } else {
        const errMsg =
          (data && (data.error as string)) || `HTTP ${res.status} error`;
        setMessages((prev) => [...prev, { role: "ai", content: ` ${errMsg}` }]);
      }
    } catch (e: any) {
      setMessages((prev) => [
        ...prev,
        { role: "ai", content: ` Request failed: ${e?.message || e}` },
      ]);
    } finally {
      setPending(false);
    }
  };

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
        Gemini Chatbot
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
            AI is thinking…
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
