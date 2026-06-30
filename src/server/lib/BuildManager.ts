import fs from 'fs/promises';
import path from 'path';
import { WorkspaceGuard } from './WorkspaceGuard';

export interface BuildSnapshot {
  id: string;
  timestamp: number;
  message: string;
}

export class BuildManager {
  static async createSnapshot(projectId: string, message: string = "Manual snapshot"): Promise<string> {
    const workspacePath = await WorkspaceGuard.getWorkspacePath(projectId);
    const snapshotId = `snap_${Date.now()}`;
    const snapshotDir = path.join(path.dirname(workspacePath), '.snapshots', projectId, snapshotId);
    
    await fs.mkdir(snapshotDir, { recursive: true });
    
    // Copy all files
    const copyRecursive = async (src: string, dest: string) => {
      const stats = await fs.stat(src);
      if (stats.isDirectory()) {
        if (src.includes('node_modules') || src.includes('.git') || src.includes('.snapshots')) return;
        await fs.mkdir(dest, { recursive: true });
        const entries = await fs.readdir(src);
        for (const entry of entries) {
          await copyRecursive(path.join(src, entry), path.join(dest, entry));
        }
      } else {
        await fs.copyFile(src, dest);
      }
    };
    
    await copyRecursive(workspacePath, snapshotDir);
    
    // Save metadata
    const metadata: BuildSnapshot = { id: snapshotId, timestamp: Date.now(), message };
    await fs.writeFile(path.join(snapshotDir, 'metadata.json'), JSON.stringify(metadata));
    
    return snapshotId;
  }
  
  static async getSnapshots(projectId: string): Promise<BuildSnapshot[]> {
    const workspacePath = await WorkspaceGuard.getWorkspacePath(projectId);
    const snapshotsDir = path.join(path.dirname(workspacePath), '.snapshots', projectId);
    
    try {
      const entries = await fs.readdir(snapshotsDir);
      const snapshots: BuildSnapshot[] = [];
      
      for (const entry of entries) {
        const metadataPath = path.join(snapshotsDir, entry, 'metadata.json');
        try {
          const content = await fs.readFile(metadataPath, 'utf8');
          snapshots.push(JSON.parse(content));
        } catch (e) {
          // ignore
        }
      }
      
      return snapshots.sort((a, b) => b.timestamp - a.timestamp);
    } catch (e) {
      return [];
    }
  }
  
  static async rollbackToSnapshot(projectId: string, snapshotId: string): Promise<boolean> {
    const workspacePath = await WorkspaceGuard.getWorkspacePath(projectId);
    const snapshotDir = path.join(path.dirname(workspacePath), '.snapshots', projectId, snapshotId);
    
    try {
      await fs.access(snapshotDir);
      
      // Clear current workspace (except node_modules)
      const clearRecursive = async (dir: string) => {
        const entries = await fs.readdir(dir);
        for (const entry of entries) {
          if (entry === 'node_modules') continue;
          const fullPath = path.join(dir, entry);
          const stats = await fs.stat(fullPath);
          if (stats.isDirectory()) {
            await clearRecursive(fullPath);
            await fs.rmdir(fullPath).catch(() => {});
          } else {
            await fs.unlink(fullPath);
          }
        }
      };
      
      await clearRecursive(workspacePath);
      
      // Copy snapshot back
      const copyRecursive = async (src: string, dest: string) => {
        const entries = await fs.readdir(src);
        for (const entry of entries) {
          if (entry === 'metadata.json') continue;
          const srcPath = path.join(src, entry);
          const destPath = path.join(dest, entry);
          const stats = await fs.stat(srcPath);
          
          if (stats.isDirectory()) {
            await fs.mkdir(destPath, { recursive: true });
            await copyRecursive(srcPath, destPath);
          } else {
            await fs.copyFile(srcPath, destPath);
          }
        }
      };
      
      await copyRecursive(snapshotDir, workspacePath);
      return true;
    } catch (e) {
      console.error("Rollback failed:", e);
      return false;
    }
  }
}
