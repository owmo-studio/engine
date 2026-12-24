import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';

const routes = new Map([
    ['/', ['index.html', 'text/html']],
    ['/lab.css', ['lab.css', 'text/css']],
    ['/lab.js', ['lab.js', 'text/javascript']],
    ['/engine.mjs', ['../../dist/index.mjs', 'text/javascript']],
]);

const server = createServer(async (request, response) => {
    const route = routes.get(request.url);
    if (!route || !['GET', 'HEAD'].includes(request.method)) {
        response.writeHead(404).end();
        return;
    }
    const [file, type] = route;
    try {
        const data = await readFile(new URL(file, import.meta.url));
        response.writeHead(200, {'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'});
        response.end(data);
    } catch {
        response.writeHead(500).end('Missing file: ' + file);
    }
});
server.listen(Number(process.argv[2] ?? 4178), '0.0.0.0', () => {
    console.log('Pointer lab: http://localhost:' + server.address().port);
});
