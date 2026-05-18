export function safeJsonParse<T>(value: string): T | null {
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

export function parseModelJson<T>(rawText: string): T {
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonPayload = fenced ? fenced[1] : rawText;
  return JSON.parse(jsonPayload.trim()) as T;
}
