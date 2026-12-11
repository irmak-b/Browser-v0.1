import { MASCOT_REPLY_LIMIT, MASCOT_STREAM_TYPE, mascotLines, type MascotReply } from '../../src/shared/mascot';

function answerPrefix(json: string) {
  const encoded = /^\s*\{\s*"answer"\s*:\s*"((?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*)/.exec(json)?.[1];
  return encoded === undefined ? '' : (JSON.parse(`"${encoded}"`) as string).trimStart().slice(0, MASCOT_REPLY_LIMIT);
}

export function streamReply(model: ReadableStream<Uint8Array>, validate: (raw: string) => MascotReply | null,
  getTiming: () => { aiMs: number; workerMs: number }) {
  const request = new AbortController();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (body: object) => controller.enqueue(encoder.encode(`${JSON.stringify(body)}\n`));
      try {
        let raw = '';
        let shown = 0;
        for await (const line of mascotLines(model, request.signal)) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') break;
          if (!data) continue;
          const event = JSON.parse(data);
          const delta = event.choices?.[0]?.delta?.content ?? event.response;
          if (typeof delta !== 'string' || !delta || request.signal.aborted) continue;
          raw += delta;
          if (raw.length > 16_384) throw new Error('Model çıktısı sınırı aştı.');
          const preview = answerPrefix(raw);
          if (preview.length >= shown + 24) {
            shown = preview.length;
            send({ type: 'preview', text: preview });
          }
        }
        if (request.signal.aborted) return;
        const reply = validate(raw);
        send(reply ? { type: 'reply', ...reply, timing: getTiming() } : { type: 'error', error: 'invalid_answer' });
      } catch {
        if (!request.signal.aborted) send({ type: 'error', error: 'invalid_answer' });
      } finally {
        if (!request.signal.aborted) controller.close();
      }
    },
    cancel() { request.abort(); },
  });
  return new Response(stream, { headers: { 'Content-Type': MASCOT_STREAM_TYPE, 'Cache-Control': 'no-store' } });
}
