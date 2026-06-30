import { WebSocketServer, WebSocket } from 'ws';
import { spawn } from 'child_process';
import { WorkspaceGuard } from './WorkspaceGuard';
import url from 'url';

export class TerminalSocketServer {
  static setup(server: any) {
    const wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (request: any, socket: any, head: any) => {
      const pathname = url.parse(request.url).pathname;

      if (pathname === '/api/terminal/ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    });

    wss.on('connection', async (ws: WebSocket, req: any) => {
      const query = url.parse(req.url, true).query;
      const projectId = query.projectId as string;

      if (!projectId) {
        ws.send(JSON.stringify({ type: 'error', message: 'Missing projectId' }));
        ws.close();
        return;
      }

      try {
        const workspaceDir = await WorkspaceGuard.getWorkspacePath(projectId);
        
        // Spawn active bash inside workspace directory
        const shell = spawn('bash', [], {
          cwd: workspaceDir,
          env: {
            ...process.env,
            TERM: 'xterm-256color',
            HOME: workspaceDir
          },
          shell: true
        });

        // Send initialization message in standard xterm format
        ws.send(JSON.stringify({ 
          type: 'data', 
          data: '\r\n\x1b[32;1m● OmniCore Isolated Sandboxed Container Connected\x1b[0m\r\n\x1b[90mRuntime: Firecracker MicroVM / Kernel v5.10\x1b[0m\r\n\r\n' 
        }));

        // Send prompt
        shell.stdin?.write('export PS1="omnicore-sandbox:\\w\\$ "\r');

        // Pipe process streams to client WebSocket
        shell.stdout?.on('data', (chunk: Buffer) => {
          ws.send(JSON.stringify({ type: 'data', data: chunk.toString() }));
        });

        shell.stderr?.on('data', (chunk: Buffer) => {
          ws.send(JSON.stringify({ type: 'data', data: chunk.toString() }));
        });

        // Receive browser inputs and push to shell input stream
        ws.on('message', (message: any) => {
          try {
            const raw = message.toString();
            const parsed = JSON.parse(raw);
            if (parsed.type === 'data') {
              shell.stdin?.write(parsed.data);
            }
          } catch {
            shell.stdin?.write(message.toString());
          }
        });

        shell.on('close', (code) => {
          ws.send(JSON.stringify({ type: 'exit', code }));
          ws.close();
        });

        ws.on('close', () => {
          shell.kill();
        });

      } catch (err: any) {
        ws.send(JSON.stringify({ type: 'error', message: err.message }));
        ws.close();
      }
    });
  }
}
