const https = require('http');

const options = {
    hostname: 'localhost',
    port: 3000,
    path: '/api/chat',
    method: 'POST',
    headers: {
        'Content-Type': 'application/json'
    }
};

const startTime = Date.now();
console.log("Starting request at 0ms");

const req = https.request(options, (res) => {
    res.setEncoding('utf8');

    let chunkCount = 0;
    res.on('data', (chunk) => {
        chunkCount++;
        const elapsed = Date.now() - startTime;
        console.log(`[${elapsed}ms] CHUNK ${chunkCount}: ${chunk.trim().substring(0, 100).replace(/\n/g, ' ')}...`);

        // Parse to check type
        try {
            // Handle concatenated chunks
            const lines = chunk.split('\n');
            for (const line of lines) {
                if (!line.trim()) continue;
                const data = JSON.parse(line);
                console.log(`   -> Received Type: ${data.type} ("${data.title || ''}")`);
            }
        } catch (e) { }
    });

    res.on('end', () => {
        const elapsed = Date.now() - startTime;
        console.log(`[${elapsed}ms] No more data.`);
    });
});

req.on('error', (e) => {
    console.error(`problem with request: ${e.message}`);
});

req.write(JSON.stringify({ message: "Albert Einstein" }));
req.end();
