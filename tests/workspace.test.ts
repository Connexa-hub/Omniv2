import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { WorkspaceGuard } from '../src/server/lib/WorkspaceGuard';
import { containerManager } from '../src/server/lib/ContainerManager';
import path from 'path';
import fs from 'fs/promises';

describe('WorkspaceGuard & ContainerManager', () => {
  const testProjectId = 'test-project-123';
  let testWorkspacePath: string;

  beforeAll(async () => {
    testWorkspacePath = await WorkspaceGuard.getWorkspacePath(testProjectId);
  });

  afterAll(async () => {
    await fs.rm(testWorkspacePath, { recursive: true, force: true });
  });

  it('should return a valid workspace path', async () => {
    expect(testWorkspacePath.endsWith(testProjectId)).toBe(true);
    expect(testWorkspacePath.includes('platform/workspaces')).toBe(true);
  });

  it('should block path traversal', async () => {
    await expect(WorkspaceGuard.resolveFilePath(testProjectId, '../outside.txt'))
      .rejects.toThrow('Security Violation');
  });

  it('should resolve a valid file path', async () => {
    const filePath = await WorkspaceGuard.resolveFilePath(testProjectId, 'test.txt');
    expect(filePath.endsWith('test.txt')).toBe(true);
    expect(filePath.startsWith(testWorkspacePath)).toBe(true);
  });

  it('should write and read files securely', async () => {
    await WorkspaceGuard.writeFile(testProjectId, 'hello.txt', 'Hello World');
    const content = await WorkspaceGuard.readFile(testProjectId, 'hello.txt');
    expect(content).toBe('Hello World');
  });

  it('should block dangerous commands', async () => {
    await expect(containerManager.runCommand(testProjectId, 'rm -rf /'))
      .rejects.toThrow('Security Violation: Command contains restricted pattern');
  });
});
