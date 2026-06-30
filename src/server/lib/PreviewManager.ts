import { spawn, ChildProcess } from 'child_process';
import portfinder from 'portfinder';
import { WorkspaceGuard } from './WorkspaceGuard';
import { RuntimeManager, RUNTIME_REGISTRY } from './RuntimeManager';
import { Express } from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';

interface PreviewSession {
  projectId: string;
  port: number;
  process: ChildProcess;
  logs: string[];
}

export class PreviewManager {
  private static sessions: Map<string, PreviewSession> = new Map();

  static async startPreview(projectId: string): Promise<number> {
    // If already running and alive, return existing port
    if (this.sessions.has(projectId)) {
      const session = this.sessions.get(projectId)!;
      if (session.process.exitCode === null) {
        return session.port;
      } else {
        // It died, so remove it and start again
        this.sessions.delete(projectId);
      }
    }

    const framework = await RuntimeManager.detectFramework(projectId);
    const config = RUNTIME_REGISTRY[framework];
    
    if (framework === 'unknown' || !config.devCmd) {
      throw new Error(`Cannot start preview: Unknown framework or missing dev command.`);
    }

    const workspaceDir = await WorkspaceGuard.getWorkspacePath(projectId);
    const port = await portfinder.getPortPromise({ port: 8000 });
    
    const cmdStr = config.devCmd(port);
    console.log(`[PreviewManager] Starting preview for ${projectId} on port ${port}: ${cmdStr}`);

    // In a production sandboxed environment, this would spawn a container.
    // Here we use spawn in the host environment for MVP, 
    // ensuring we run in the workspace dir.
    const proc = spawn(cmdStr, {
      cwd: workspaceDir,
      shell: true,
      env: { ...process.env, PORT: port.toString() }
    });

    const logs: string[] = [];
    
    proc.stdout?.on('data', (data) => {
      logs.push(data.toString());
      if (logs.length > 500) logs.shift();
    });

    proc.stderr?.on('data', (data) => {
      logs.push(`[ERROR] ${data.toString()}`);
      if (logs.length > 500) logs.shift();
    });

    proc.on('close', (code) => {
      console.log(`[PreviewManager] Process for ${projectId} exited with code ${code}`);
      logs.push(`[SYSTEM] Process exited with code ${code}`);
      // We don't remove it immediately so logs can be read
    });

    this.sessions.set(projectId, { projectId, port, process: proc, logs });
    
    // Give it a moment to boot
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    return port;
  }

  static stopPreview(projectId: string) {
    const session = this.sessions.get(projectId);
    if (session) {
      session.process.kill();
      this.sessions.delete(projectId);
    }
  }

  static getLogs(projectId: string): string[] {
    return this.sessions.get(projectId)?.logs || [];
  }

  static setupProxy(app: Express) {
    app.use('/preview/:projectId', async (req, res, next) => {
      const projectId = req.params.projectId;
      
      let port: number;
      try {
        port = await this.startPreview(projectId);
      } catch (e: any) {
        return res.status(500).send(`Preview failed to start: ${e.message}`);
      }

      // We dynamically create a proxy middleware for this request
      const proxy = createProxyMiddleware({
        target: `http://localhost:${port}`,
        changeOrigin: true,
        pathRewrite: {
          [`^/preview/${projectId}`]: '', // remove base path
        },
        ws: true,
      });

      proxy(req, res, next);
    });
  }
}
