import { exec } from 'child_process';
import util from 'util';
import path from 'path';
import { WorkspaceGuard } from './WorkspaceGuard';

const execAsync = util.promisify(exec);

export type ContainerRuntime = 'local' | 'docker' | 'firecracker';

export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export abstract class ContainerProvider {
  abstract runCommand(projectId: string, command: string, timeoutMs?: number): Promise<ExecResult>;
}

export class LocalProvider extends ContainerProvider {
  async runCommand(projectId: string, command: string, timeoutMs: number = 20000): Promise<ExecResult> {
    const workspaceDir = await WorkspaceGuard.getWorkspacePath(projectId);
    
    // Basic sandboxing constraints (blocking dangerous operators or paths)
    const blockedKeywords = ['rm -rf /', 'mkfs', 'dd if=', '> /dev/sda'];
    for (const blocked of blockedKeywords) {
      if (command.includes(blocked)) {
        throw new Error(`Security Violation: Command contains restricted pattern '${blocked}'`);
      }
    }

    try {
      const { stdout, stderr } = await execAsync(command, { 
        timeout: timeoutMs, 
        cwd: workspaceDir,
        env: { ...process.env }
      });
      return { stdout, stderr, exitCode: 0 };
    } catch (error: any) {
      return { stdout: error.stdout || '', stderr: error.stderr || error.message, exitCode: error.code || 1 };
    }
  }
}

export class DockerProvider extends ContainerProvider {
  async runCommand(projectId: string, command: string, timeoutMs: number = 20000): Promise<ExecResult> {
    const workspaceDir = await WorkspaceGuard.getWorkspacePath(projectId);
    // In a real Docker implementation, we would mount the workspace volume
    const dockerCmd = `docker run --rm -v ${workspaceDir}:/workspace -w /workspace node:20 /bin/bash -c "${command.replace(/"/g, '\\"')}"`;
    
    try {
      const { stdout, stderr } = await execAsync(dockerCmd, { timeout: timeoutMs });
      return { stdout, stderr, exitCode: 0 };
    } catch (error: any) {
      return { stdout: error.stdout || '', stderr: error.stderr || error.message, exitCode: error.code || 1 };
    }
  }
}

export class FirecrackerProvider extends ContainerProvider {
  async runCommand(projectId: string, command: string, timeoutMs: number = 20000): Promise<ExecResult> {
    const workspaceDir = await WorkspaceGuard.getWorkspacePath(projectId);
    // Firecracker invocation via a wrapper like firectl or ignite
    // In production, the microVM must be pre-booted or pooled for low latency
    const fcCmd = `ignite run --rm --vcpus 2 --memory 1GB --copy-files ${workspaceDir}:/workspace weaveworks/ignite-ubuntu /bin/bash -c "${command.replace(/"/g, '\\"')}"`;
    
    try {
      const { stdout, stderr } = await execAsync(fcCmd, { timeout: timeoutMs });
      return { stdout, stderr, exitCode: 0 };
    } catch (error: any) {
      return { stdout: error.stdout || '', stderr: error.stderr || error.message, exitCode: error.code || 1 };
    }
  }
}

export class ContainerManager {
  private provider: ContainerProvider;

  constructor(runtime: ContainerRuntime = 'local') {
    if (runtime === 'docker') {
      this.provider = new DockerProvider();
    } else if (runtime === 'firecracker') {
      this.provider = new FirecrackerProvider();
    } else {
      this.provider = new LocalProvider();
    }
  }

  async runCommand(projectId: string, command: string, timeoutMs: number = 20000): Promise<ExecResult> {
    return this.provider.runCommand(projectId, command, timeoutMs);
  }
}

// Singleton for immediate use
export const containerManager = new ContainerManager(
  (process.env.CONTAINER_RUNTIME as ContainerRuntime) || 'local'
);
