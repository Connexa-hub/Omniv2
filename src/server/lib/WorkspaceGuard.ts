import fs from 'fs/promises';
import path from 'path';

export class WorkspaceGuard {
  static get rootDir() {
    return process.cwd();
  }

  static get workspacesDir() {
    return path.join(this.rootDir, 'platform', 'workspaces');
  }

  static get templatesDir() {
    return path.join(this.workspacesDir, 'templates');
  }

  /**
   * Returns the secure absolute path to a workspace.
   * Creates the directory if it doesn't exist.
   */
  static async getWorkspacePath(projectId: string): Promise<string> {
    if (!projectId || projectId === 'null' || projectId === 'undefined' || projectId === 'templates') {
      throw new Error("Invalid project ID: cannot be null, undefined, or 'templates'");
    }

    // Sanitize projectId to prevent traversal
    const sanitizedId = path.basename(projectId);
    const dir = path.join(this.workspacesDir, sanitizedId);
    
    // Ensure the directory is actually within workspacesDir
    const absoluteDir = path.resolve(dir);
    if (!absoluteDir.startsWith(path.resolve(this.workspacesDir))) {
      throw new Error("Invalid workspace path access");
    }

    await fs.mkdir(absoluteDir, { recursive: true });
    return absoluteDir;
  }

  /**
   * Clones a template into a workspace if it's empty
   */
  static async cloneTemplate(projectId: string, templateName: string = 'react'): Promise<void> {
    const workspaceDir = await this.getWorkspacePath(projectId);
    
    // Check if the workspace is already populated
    const files = await fs.readdir(workspaceDir);
    if (files.length > 0) {
      return; // Already initialized
    }
    
    const templateDir = path.join(this.templatesDir, templateName);
    
    try {
      await fs.access(templateDir);
    } catch {
      console.warn(`Template ${templateName} not found. Falling back to empty workspace.`);
      return;
    }
    
    await fs.cp(templateDir, workspaceDir, { recursive: true });
  }

  /**
   * Validates a file path within a workspace and returns the absolute path.
   * Throws if the path tries to escape the workspace.
   */
  static async resolveFilePath(projectId: string, filePath: string): Promise<string> {
    const workspaceDir = await this.getWorkspacePath(projectId);
    
    // Normalize and sanitize the requested file path
    const normalizedPath = filePath.startsWith('/') ? filePath.slice(1) : filePath;
    const absoluteFilePath = path.resolve(workspaceDir, normalizedPath);

    // Security Check: Ensure the target file is strictly inside the project's workspace
    if (!absoluteFilePath.startsWith(workspaceDir)) {
      throw new Error("Security Violation: Attempted to access files outside of the workspace bounds.");
    }

    return absoluteFilePath;
  }

  /**
   * Safely write a file within a workspace.
   */
  static async writeFile(projectId: string, filePath: string, content: string): Promise<void> {
    const absoluteFilePath = await this.resolveFilePath(projectId, filePath);
    await fs.mkdir(path.dirname(absoluteFilePath), { recursive: true });
    await fs.writeFile(absoluteFilePath, content, 'utf-8');
  }

  /**
   * Safely read a file within a workspace.
   */
  static async readFile(projectId: string, filePath: string): Promise<string> {
    const absoluteFilePath = await this.resolveFilePath(projectId, filePath);
    return await fs.readFile(absoluteFilePath, 'utf-8');
  }

  /**
   * Safely delete a file within a workspace.
   */
  static async deleteFile(projectId: string, filePath: string): Promise<void> {
    const absoluteFilePath = await this.resolveFilePath(projectId, filePath);
    await fs.unlink(absoluteFilePath);
  }
}
