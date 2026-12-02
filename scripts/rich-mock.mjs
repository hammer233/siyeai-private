import { createServer } from 'node:http';

export function createRichMock({ formattedReply, capture }) {
    const model = 'rich-content-fixture';
    return createServer(async (request, response) => {
        const json = (status, data) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
        if (request.method === 'GET' && request.url === '/v1/models') {
            return json(200, { object: 'list', data: [{ id: model, object: 'model', owned_by: 'fixture' }] });
        }
        if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
            return json(404, { error: { message: 'Unknown fixture route' } });
        }
        let body;
        try {
            const chunks = [];
            let totalBytes = 0;
            for await (const chunk of request) {
                totalBytes += chunk.length;
                if (totalBytes > 131072) return json(413, { error: { message: 'Fixture request too large' } });
                chunks.push(chunk);
            }
            body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (body.model !== model || !Array.isArray(body.messages) ||
                !body.messages.every(message => typeof message?.role === 'string' && typeof message?.content === 'string')) throw new Error();
        } catch {
            return json(400, { error: { message: 'Expected synthetic text messages and fixture model' } });
        }
        const hasPreset = body.messages.some(({ role, content }) => role === 'system' && content.includes('[fixture:status-format]'));
        const content = hasPreset ? formattedReply : '值班状态正常。';
        capture?.({ roles: body.messages.map(message => message.role), hasPreset, stream: body.stream === true });
        const base = { id: 'chatcmpl-rich-fixture', model, created: 1 };
        if (body.stream !== true) {
            return json(200, { ...base, object: 'chat.completion', choices: [
                { index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' },
            ] });
        }
        response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        const chunk = (delta, finish_reason) => response.write('data: ' + JSON.stringify({
            ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }],
        }) + '\n\n');
        chunk({ role: 'assistant' }, null);
        for (const line of content.match(/[^\n]+\n*|\n+/g) ?? []) chunk({ content: line }, null);
        chunk({}, 'stop');
        response.end('data: [DONE]\n\n');
    });
}
