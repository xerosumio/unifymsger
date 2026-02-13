import store from './store'
import { OLLAMA_BASE_URL } from './ollama-service'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface OllamaModel {
  name: string
  size: number
  modified_at: string
}

function getBaseUrl(): string {
  const mode = store.get('ollamaMode') || 'embedded'
  if (mode === 'embedded') {
    return OLLAMA_BASE_URL
  }
  return store.get('ollamaUrl') || 'http://localhost:11434'
}

function getModel(): string {
  return store.get('ollamaModel') || 'llama3.2'
}

export async function checkOllamaConnection(): Promise<boolean> {
  try {
    const res = await fetch(getBaseUrl())
    return res.ok
  } catch {
    return false
  }
}

export async function listModels(): Promise<OllamaModel[]> {
  try {
    const res = await fetch(`${getBaseUrl()}/api/tags`)
    if (!res.ok) return []
    const data = await res.json()
    return data.models || []
  } catch {
    return []
  }
}

export async function chat(messages: ChatMessage[]): Promise<string> {
  const res = await fetch(`${getBaseUrl()}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: getModel(),
      messages,
      stream: false
    })
  })

  if (!res.ok) {
    throw new Error(`Ollama error: ${res.status} ${res.statusText}`)
  }

  const data = await res.json()
  return data.message?.content || ''
}

export async function summarizeMessages(chatContent: string): Promise<string> {
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content:
        'You are a helpful assistant that summarizes chat conversations concisely. Provide a brief summary highlighting key points, decisions, and action items.'
    },
    {
      role: 'user',
      content: `Please summarize the following chat conversation:\n\n${chatContent}`
    }
  ]
  return chat(messages)
}

export async function generateSmartReplies(chatContent: string): Promise<string[]> {
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content:
        'You are a helpful assistant that suggests reply options for chat messages. Provide exactly 3 brief, natural reply suggestions. Format them as a numbered list (1. 2. 3.) with nothing else.'
    },
    {
      role: 'user',
      content: `Based on these recent messages, suggest 3 reply options:\n\n${chatContent}`
    }
  ]
  const response = await chat(messages)
  // Parse numbered responses
  const replies = response
    .split('\n')
    .filter((line) => /^\d+[.)]\s/.test(line.trim()))
    .map((line) => line.replace(/^\d+[.)]\s*/, '').trim())
  return replies.length > 0 ? replies : [response]
}

export async function searchWithAI(query: string, chatContent: string): Promise<string> {
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content:
        'You are a helpful assistant that searches through chat history. Answer the user\'s query based on the provided chat content. If the answer is not found, say so clearly.'
    },
    {
      role: 'user',
      content: `Search query: "${query}"\n\nChat content to search through:\n\n${chatContent}`
    }
  ]
  return chat(messages)
}
