import { streamUserQuery } from '@/lib/scholara-engine';

export const runtime = 'nodejs'; // Use nodejs runtime for compatibility with Cheerio
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        const { message } = await req.json();

        if (!message || typeof message !== 'string') {
            return new Response(JSON.stringify({ error: 'Invalid request' }), { status: 400 });
        }

        const encoder = new TextEncoder();
        const readable = new ReadableStream({
            async start(controller) {
                try {
                    for await (const chunk of streamUserQuery(message)) {
                        controller.enqueue(encoder.encode(JSON.stringify(chunk) + '\n'));
                    }
                    controller.close();
                } catch (e) {
                    controller.error(e);
                }
            }
        });

        return new Response(readable, {
            headers: {
                'Content-Type': 'application/x-ndjson',
                'Transfer-Encoding': 'chunked'
            }
        });

    } catch (error) {
        console.error('API Route Error:', error);
        return new Response(JSON.stringify({ error: 'Internal Server Error' }), { status: 500 });
    }
}
