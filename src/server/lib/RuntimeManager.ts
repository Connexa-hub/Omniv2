import { containerManager, ExecResult } from './ContainerManager';
import { WorkspaceGuard } from './WorkspaceGuard';
import fs from 'fs/promises';
import path from 'path';
import portfinder from 'portfinder';
import { spawn, ChildProcess } from 'child_process';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { Express } from 'express';

export type Framework = 'react' | 'next' | 'vue' | 'svelte' | 'express' | 'fastapi' | 'django' | 'flutter' | 'static' | 'unknown';

interface RuntimeConfig {
  name: string;
  installCmd: string;
  devCmd: (port: number) => string;
  buildCmd: string;
  detectFiles: string[];
}

export const RUNTIME_REGISTRY: Record<Framework, RuntimeConfig> = {
  next: {
    name: 'Next.js',
    installCmd: 'npm install',
    devCmd: (port) => `npm run dev -- -p ${port}`,
    buildCmd: 'npm run build',
    detectFiles: ['next.config.js', 'next.config.mjs'],
  },
  react: {
    name: 'React (Vite)',
    installCmd: 'npm install',
    devCmd: (port) => `npx vite --port ${port} --host 0.0.0.0`,
    buildCmd: 'npm run build',
    detectFiles: ['vite.config.ts', 'vite.config.js', 'src/App.tsx'],
  },
  vue: {
    name: 'Vue',
    installCmd: 'npm install',
    devCmd: (port) => `npx vite --port ${port} --host 0.0.0.0`,
    buildCmd: 'npm run build',
    detectFiles: ['vue.config.js', 'src/App.vue'],
  },
  svelte: {
    name: 'Svelte',
    installCmd: 'npm install',
    devCmd: (port) => `npx vite --port ${port} --host 0.0.0.0`,
    buildCmd: 'npm run build',
    detectFiles: ['svelte.config.js'],
  },
  express: {
    name: 'Express',
    installCmd: 'npm install',
    devCmd: (port) => `PORT=${port} npx nodemon index.js`, // Simplified
    buildCmd: '',
    detectFiles: ['package.json'], // Can conflict, we need better detection
  },
  fastapi: {
    name: 'FastAPI',
    installCmd: 'pip install -r requirements.txt',
    devCmd: (port) => `uvicorn main:app --port ${port} --host 0.0.0.0 --reload`,
    buildCmd: '',
    detectFiles: ['main.py', 'requirements.txt'],
  },
  django: {
    name: 'Django',
    installCmd: 'pip install -r requirements.txt',
    devCmd: (port) => `python manage.py runserver 0.0.0.0:${port}`,
    buildCmd: 'python manage.py migrate',
    detectFiles: ['manage.py'],
  },
  flutter: {
    name: 'Flutter Web',
    installCmd: 'flutter pub get',
    devCmd: (port) => `flutter run -d web-server --web-port ${port} --web-hostname 0.0.0.0`,
    buildCmd: 'flutter build web',
    detectFiles: ['pubspec.yaml'],
  },
  static: {
    name: 'Static HTML',
    installCmd: '',
    devCmd: (port) => `npx http-server -p ${port} -c-1`,
    buildCmd: '',
    detectFiles: ['index.html'],
  },
  unknown: {
    name: 'Unknown',
    installCmd: '',
    devCmd: (port) => '',
    buildCmd: '',
    detectFiles: [],
  }
};

export class RuntimeManager {
  static async detectFramework(projectId: string): Promise<Framework> {
    const workspaceDir = await WorkspaceGuard.getWorkspacePath(projectId);
    try {
      const files = await fs.readdir(workspaceDir);
      
      // Order matters, Next.js before React
      if (files.includes('next.config.js') || files.includes('next.config.mjs')) return 'next';
      if (files.includes('vue.config.js') || files.some(f => f.endsWith('.vue'))) return 'vue';
      if (files.includes('svelte.config.js')) return 'svelte';
      if (files.includes('vite.config.ts') || files.includes('vite.config.js') || files.includes('src')) {
        const pkgPath = path.join(workspaceDir, 'package.json');
        try {
          const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf8'));
          if (pkg.dependencies?.express) return 'express';
          return 'react';
        } catch {
          return 'react';
        }
      }
      if (files.includes('manage.py')) return 'django';
      if (files.includes('requirements.txt') && files.includes('main.py')) return 'fastapi';
      if (files.includes('pubspec.yaml')) return 'flutter';
      if (files.includes('package.json')) {
        const pkg = JSON.parse(await fs.readFile(path.join(workspaceDir, 'package.json'), 'utf8'));
        if (pkg.dependencies?.express) return 'express';
      }
      if (files.includes('index.html')) return 'static';
      
      return 'unknown';
    } catch {
      return 'unknown';
    }
  }

  static async installDependencies(projectId: string): Promise<ExecResult> {
    const framework = await this.detectFramework(projectId);
    const config = RUNTIME_REGISTRY[framework];
    if (!config || !config.installCmd) return { stdout: 'No dependencies to install.', stderr: '', exitCode: 0 };
    return await containerManager.runCommand(projectId, config.installCmd, 120000);
  }
  
  static async buildProject(projectId: string): Promise<ExecResult> {
    const framework = await this.detectFramework(projectId);
    const config = RUNTIME_REGISTRY[framework];
    if (!config || !config.buildCmd) return { stdout: 'No build step required.', stderr: '', exitCode: 0 };
    return await containerManager.runCommand(projectId, config.buildCmd, 120000);
  }
}
