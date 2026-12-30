/** Counts characters per day for one key. Runs in a Durable Object, so two requests can never both take the last of it. */
export class Quota {
  constructor(private state: DurableObjectState) {}
  async fetch(request: Request) {
    const { amount, limit } = (await request.json()) as { amount: number; limit: number }
    const day = new Date().toISOString().slice(0, 10)
    const saved = await this.state.storage.get<{ day: string; used: number }>('count')
    const used = saved?.day === day ? saved.used : 0
    if (used + amount > limit) return Response.json({ ok: false, used })
    await this.state.storage.put('count', { day, used: used + amount })
    return Response.json({ ok: true, used: used + amount })
  }
}
