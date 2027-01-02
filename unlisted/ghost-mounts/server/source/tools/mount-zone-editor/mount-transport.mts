import type { IncomingMessage, ServerResponse } from 'node:http';
import contract from './mount-mcp.cjs';

const { McpServer } = contract.requireHost('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = contract.requireHost('@modelcontextprotocol/sdk/server/streamableHttp.js');

export async function handleMountMcp(req: IncomingMessage, res: ServerResponse, call: (tool: string, args: unknown) => unknown) {
    const server = new McpServer({ name: 'ghostscape-mount-studio', version: '1.0.0' }, {
        instructions: 'Start with mount_guide. Discover cache assets and preview a draft before you save it to the game catalogue.',
    });
    contract.registerMountTools(server, call);
    const port = req.socket.localPort;
    const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        maxRequestBodySize: 1024 * 1024,
        enableDnsRebindingProtection: true,
        allowedHosts: [`127.0.0.1:${port}`, `localhost:${port}`],
        allowedOrigins: [`http://127.0.0.1:${port}`, `http://localhost:${port}`],
    });
    res.once('close', () => { void server.close().catch(error => console.warn('[mount-mcp] close failed', error)); });
    await server.connect(transport);
    await transport.handleRequest(req, res);
}
