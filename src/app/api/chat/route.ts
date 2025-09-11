import { NextRequest, NextResponse } from 'next/server'
import { GoogleGenerativeAI } from '@google/generative-ai'

export const runtime = 'nodejs' // ensure Node runtime so process.env works

type ChatRequest = { message: string }

export async function POST(req: NextRequest) {
  try {
    const { message } = (await req.json()) as ChatRequest

    if (!message || typeof message !== 'string' || !message.trim()) {
      return NextResponse.json({ error: 'Empty message' }, { status: 400 })
    }

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is not set in .env.local' },
        { status: 500 }
      )
    }

    // === Official SDK template pattern ===
    const genAI = new GoogleGenerativeAI(apiKey)
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' })

    const result = await model.generateContent(message)
    const text = result.response.text()

    if (!text || !text.trim()) {
      return NextResponse.json(
        { error: 'Empty response from model' },
        { status: 502 }
      )
    }

    return NextResponse.json({ text })
  } catch (err: any) {
    const msg =
      (typeof err?.message === 'string' && err.message) ||
      (typeof err === 'string' && err) ||
      'Unknown server error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
