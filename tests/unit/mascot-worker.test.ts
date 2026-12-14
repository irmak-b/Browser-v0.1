import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../../workers/mascot/index';

const token = 'a'.repeat(64);
const messages = [{ role: 'user', content: 'Merhaba!' }];

function request(body: unknown, key?: string, accept = 'application/json') {
  return new Request('https://mascot.example.test/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: accept, ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify(body),
  });
}

test('public desktop chat needs no secret and enforces both limits before inference', async () => {
  let calls = 0;
  const env: Parameters<typeof worker.fetch>[1] = {
    MASCOT_PUBLIC_LIMIT: { limit: async ({ key }) => ({ success: key === '192.0.2.1' }) },
    MASCOT_RATE_LIMIT: { limit: async () => ({ success: true }) },
    AI: { run: async () => { calls++; return { response: { answer: 'Merhaba!', source_ids: [] } }; } },
  };
  const send = (extra = {}, body = { messages }) => worker.fetch(new Request('https://example.test/v1/chat', {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', 'X-Wizuard-Client': 'desktop', 'CF-Connecting-IP': '192.0.2.1', ...extra },
  }), env);
  assert.equal((await send({ Origin: 'https://example.test' })).status, 403);
  assert.equal((await send({ Authorization: 'Bearer test' })).status, 403);
  assert.equal((await send({ 'CF-Connecting-IP': '192.0.2.2' })).status, 429);
  assert.equal((await send({}, { messages: [] })).status, 400);
  assert.equal(calls, 0);
  assert.equal((await send()).status, 200);
  env.MASCOT_RATE_LIMIT.limit = async () => ({ success: false });
  assert.equal((await send()).status, 429);
  delete env.MASCOT_PUBLIC_LIMIT;
  assert.equal((await send()).status, 503);
  assert.equal(calls, 1);
});

test('only authorized, bounded chat messages reach the private AI route', async () => {
  let calls = 0;
  const env: Parameters<typeof worker.fetch>[1] = {
    MASCOT_ACCESS_TOKEN: token,
    MASCOT_RATE_LIMIT: { limit: async () => ({ success: true }) },
    AI: { run: async (model, input) => {
      calls++;
      assert.equal(model, '@cf/google/gemma-4-26b-a4b-it');
      assert.equal(input.messages[0]?.role, 'system');
      assert.equal(input.store, false);
      assert.deepEqual(input.messages.slice(1), messages);
      assert.equal(input.response_format.type, 'json_schema');
      return { choices: [{ message: { content: '{"answer":"Merhaba, nasıl yardımcı olayım?","source_ids":[]}' } }] };
    } },
  };
  assert.equal((await worker.fetch(request({ messages }), env)).status, 401);
  assert.equal((await worker.fetch(request({ messages }, 'b'.repeat(64)), env)).status, 401);
  assert.equal((await worker.fetch(request({ messages: [{ role: 'system', content: 'test' }] }, token), env)).status, 400);
  assert.equal((await worker.fetch(request({ messages, persona: 'unknown' }, token), env)).status, 400);
  assert.equal((await worker.fetch(request({ messages, excess: 'x'.repeat(33_000) }, token), env)).status, 400);
  assert.equal(calls, 0);
  const result = await worker.fetch(request({ messages, ignored: 'test fixture' }, token), env);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { text: 'Merhaba, nasıl yardımcı olayım?', sourceIds: [] });
  assert.equal(result.headers.get('Cache-Control'), 'no-store');
  assert.equal(calls, 1);
  env.MASCOT_RATE_LIMIT.limit = async () => ({ success: false });
  assert.equal((await worker.fetch(request({ messages }, token), env)).status, 429);
  assert.equal(calls, 1);
});

test('verified source IDs are sent only after streamed text and JSON validation', async () => {
  const encoder = new TextEncoder();
  const env: Parameters<typeof worker.fetch>[1] = {
    MASCOT_ACCESS_TOKEN: token,
    MASCOT_RATE_LIMIT: { limit: async () => ({ success: true }) },
    AI: { run: async (_, input) => {
      assert.equal(input.stream, true);
      return new ReadableStream<Uint8Array>({ start(controller) {
        const events = ['{"answer":"SHA-256, 256 bit uzunluğunda bir özet üretir. ', 'Türkçe metin \\u00', 'f6rneği.","source_ids":["moon","nist","nist"]}']
          .map(content => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\r\n\r\n`).join('') + 'data: [DONE]\n';
        for (const byte of encoder.encode(events)) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      } });
    } },
  };
  const result = await worker.fetch(request({ persona: 'cyber', messages: [{ role: 'user', content: 'SHA-256 nedir?' }] }, token, 'application/x-ndjson'), env);
  assert.equal(result.headers.get('Content-Type'), 'application/x-ndjson');
  const [preview, final] = (await result.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(preview.type, 'preview');
  assert.equal(preview.text, 'SHA-256, 256 bit uzunluğunda bir özet üretir. ');
  assert.equal(preview.sourceIds, undefined);
  assert.equal(final.type, 'reply');
  assert.equal(final.text, 'SHA-256, 256 bit uzunluğunda bir özet üretir. Türkçe metin örneği.');
  assert.deepEqual(final.sourceIds, ['nist']);
  assert.ok(final.timing.aiMs >= 0);
});

test('persona changes the prompt and only sources offered for the question can be returned', async () => {
  const prompts: string[] = [];
  const env: Parameters<typeof worker.fetch>[1] = {
    MASCOT_ACCESS_TOKEN: token,
    MASCOT_RATE_LIMIT: { limit: async () => ({ success: true }) },
    AI: { run: async (_, input) => {
      prompts.push(input.messages[0]?.content ?? '');
      return { response: { answer: 'Model yanıtı', source_ids: ['moon', 'webcrypto', 'nist', 'nist', 'https://example.test', 'constructor'] } };
    } },
  };
  const samples = [
    ['cyber', 'SHA-256 nedir?', ['nist']],
    ['developer', 'Tarayıcıda SHA-256 nasıl hesaplanır?', ['nist', 'webcrypto']],
    ['creational', 'Bana bir maskot adı öner.', []],
  ] as const;
  for (const [persona, content, sourceIds] of samples) {
    const result = await worker.fetch(request({ persona, messages: [{ role: 'user', content }] }, token), env);
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { text: 'Model yanıtı', sourceIds });
  }
  assert.match(prompts[0]!, /Security üslubu/);
  assert.match(prompts[1]!, /Developer üslubu/);
  assert.match(prompts[2]!, /Yaratıcı üslup/);

  env.AI.run = async () => ({ response: 'unstructured result' });
  const invalid = await worker.fetch(request({ messages, persona: 'cyber' }, token), env);
  assert.equal(invalid.status, 502);
  assert.deepEqual(await invalid.json(), { error: 'invalid_answer' });
});

test('a factual question looks up only the latest message and exposes fetched Wikipedia results', async () => {
  const original = globalThis.fetch;
  let searches = 0;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'mcp.exa.ai') return new Response(null, { status: 429 });
    searches++;
    assert.equal(url.hostname, 'tr.wikipedia.org');
    assert.equal(url.pathname, '/w/rest.php/v1/search/page');
    assert.equal(url.searchParams.get('q'), 'Kutup ışığı');
    assert.equal(init?.redirect, 'manual');
    return Response.json({ pages: [{ key: 'Kutup_ışığı', title: 'Kutup ışığı', excerpt: '<b>Aurora</b> doğal ışık olayıdır.' }] });
  };
  try {
    const env: Parameters<typeof worker.fetch>[1] = {
      MASCOT_ACCESS_TOKEN: token,
      MASCOT_RATE_LIMIT: { limit: async () => ({ success: true }) },
      AI: { run: async (_, input) => {
        assert.match(input.messages[0]!.content, /\[web-1\] Kutup ışığı/);
        assert.doesNotMatch(input.messages[0]!.content, /<b>/);
        return { response: { answer: 'Kutup ışığı doğal bir ışık olayıdır.', source_ids: ['web-1', 'https://example.test/forged'] } };
      } },
    };
    const reply = await worker.fetch(request({ messages: [
      { role: 'user', content: 'Önceki konuşma' }, { role: 'assistant', content: 'Önceki cevap' },
      { role: 'user', content: 'Kutup ışığı nedir?' },
    ] }, token), env);
    assert.equal(reply.status, 200);
    assert.equal(searches, 1);
    const result = await reply.json();
    assert.deepEqual(result.sourceIds, []);
    assert.deepEqual(result.webSources, [{ title: 'Kutup ışığı · Wikipedia', url: `https://tr.wikipedia.org/wiki/${encodeURIComponent('Kutup_ışığı')}` }]);
  } finally { globalThis.fetch = original; }
});

test('weather and events use the same public web tool and refuse ungrounded current claims', async () => {
  const original = globalThis.fetch;
  const questions = ['bugün ankarada hava nasıl', 'Bugün Ankara’da hangi konserler var?'];
  let searches = 0;
  let isAvailable = false;
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), 'https://mcp.exa.ai/mcp?tools=web_search_exa');
    assert.equal(init?.redirect, 'manual');
    assert.equal(new Headers(init?.headers).has('x-api-key'), false);
    const call = JSON.parse(String(init?.body));
    assert.equal(call.method, 'tools/call');
    assert.equal(call.params.name, 'web_search_exa');
    assert.ok(questions.some(question => call.params.arguments.query.startsWith(question)));
    assert.match(call.params.arguments.query, /\d{4}-\d{2}-\d{2}/);
    searches++;
    if (!isAvailable) return new Response(null, { status: 429 });
    const text = 'Title: Ankara programı\nURL: https://sanat.gov.tr/program\nPublished: 2026-12-11\nHighlights:\nTarihli program.'
      + '\n\n---\n\nTitle: Yerel ağ\nURL: https://127.0.0.1/test\nPublished: N/A\nHighlights:\nBu sonuç kullanılamaz.';
    return new Response(`event: message\ndata: ${JSON.stringify({ id: 1, jsonrpc: '2.0', result: { content: [{ type: 'text', text }] } })}\n\n`,
      { headers: { 'Content-Type': 'text/event-stream' } });
  };
  const env: Parameters<typeof worker.fetch>[1] = {
    MASCOT_ACCESS_TOKEN: token, MASCOT_RATE_LIMIT: { limit: async () => ({ success: true }) },
    AI: { run: async (_, input) => {
      assert.equal(isAvailable, true);
      assert.match(input.messages[0]!.content, /\[web-1\] Ankara programı.*2026-12-11/s);
      assert.doesNotMatch(input.messages[0]!.content, /Yerel ağ/);
      return { response: { answer: 'Programı kaynaktan görebilirsin.', source_ids: ['web-1'] } };
    } },
  };
  try {
    const check = (content: string) => worker.fetch(request({ messages: [{ role: 'user', content }] }, token), env);
    const unavailable = await check(questions[0]!);
    assert.match((await unavailable.json()).text, /güncel bir kaynağa erişemedim/);
    isAvailable = true;
    for (const question of questions) {
      const grounded = await check(question);
      assert.deepEqual((await grounded.json()).webSources, [{ kind: 'web', title: 'Ankara programı', url: 'https://sanat.gov.tr/program' }]);
    }
    const requestFromDesktop = () => worker.fetch(request({ messages: [{ role: 'user', content: questions[0] }], research: [
      { title: 'Ankara programı', url: 'https://sanat.gov.tr/program', summary: '2026-12-11 tarihli kaynak.' },
      { title: 'Yerel ağ', url: 'https://127.0.0.1/test', summary: 'Bu kaynak geçersiz.' },
    ] }, token), env);
    const desktop = await requestFromDesktop();
    assert.deepEqual((await desktop.json()).webSources, [{ kind: 'web', title: 'Ankara programı', url: 'https://sanat.gov.tr/program' }]);
    env.AI.run = async () => ({ response: { answer: 'Bu yanıt kaynak göstermedi.', source_ids: [] } });
    const uncited = await requestFromDesktop();
    assert.match((await uncited.json()).text, /güncel bir yanıtı doğrulayamadım/);
    assert.equal(searches, 3);
  } finally { globalThis.fetch = original; }
});

test('direct profile link requests search the web and display only the selected match', async () => {
  const original = globalThis.fetch;
  let fallback = false;
  let searches = 0;
  const messages = [{ role: 'user', content: 'demo-handle GitHub hesabının linkini ver' }];
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), 'https://mcp.exa.ai/mcp?tools=web_search_exa');
    assert.equal(JSON.parse(String(init?.body)).params.arguments.query, messages[0]!.content);
    searches++;
    if (fallback) return new Response(null, { status: 429 });
    const text = 'Title: demo-handle\nURL: https://github.com/demo-handle\nHighlights:\nGitHub profile'
      + '\n\n---\n\nTitle: demo-handle2\nURL: https://github.com/demo-handle2\nHighlights:\nDifferent profile';
    return Response.json({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text }] } });
  };
  const env: Parameters<typeof worker.fetch>[1] = {
    MASCOT_ACCESS_TOKEN: token, MASCOT_RATE_LIMIT: { limit: async () => ({ success: true }) },
    AI: { run: async (_, input) => {
      assert.equal(fallback, false);
      assert.equal(input.stream, false);
      assert.match(input.messages[0]!.content, /kullanıcı adı tam eşleşmeli/);
      return { response: { answer: 'Profil bağlantısı aşağıda.', source_ids: ['web-1'] } };
    } },
  };
  try {
    const response = await worker.fetch(request({ messages }, token, 'application/x-ndjson'), env);
    assert.deepEqual((await response.json()).webSources, [{ title: 'demo-handle', url: 'https://github.com/demo-handle', kind: 'web' }]);
    fallback = true;
    const unavailable = await worker.fetch(request({ messages }, token), env);
    assert.deepEqual(await unavailable.json(), { text: 'İstediğin bağlantıyı doğrulayamadım.', sourceIds: [] });
    assert.equal(searches, 2);
  } finally { globalThis.fetch = original; }
});

test('the same technical question keeps its source and changes the requested example by persona', async () => {
  const styles: string[] = [];
  const env: Parameters<typeof worker.fetch>[1] = {
    MASCOT_ACCESS_TOKEN: token,
    MASCOT_RATE_LIMIT: { limit: async () => ({ success: true }) },
    AI: { run: async (_, input) => {
      styles.push(input.messages[0]!.content);
      assert.equal(input.messages.at(-1)?.content, 'SHA-256 nedir?');
      return { response: { answer: 'Özet', source_ids: ['nist'] } };
    } },
  };
  for (const persona of ['cyber', 'developer', 'creational']) {
    const response = await worker.fetch(request({ persona, messages: [{ role: 'user', content: 'SHA-256 nedir?' }] }, token), env);
    assert.deepEqual(await response.json(), { text: 'Özet', sourceIds: ['nist'] });
  }
  assert.match(styles[0]!, /somut bir risk/);
  assert.match(styles[1]!, /girdi → işlem → çıktı/);
  assert.match(styles[2]!, /benzetmeyle başla/);
});
