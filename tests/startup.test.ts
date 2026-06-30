import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Startup & Import Tests', () => {
  it('should have required configuration files', () => {
    expect(fs.existsSync(path.resolve(process.cwd(), 'package.json'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'tsconfig.json'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'vite.config.ts'))).toBe(true);
  });

  it('should have essential source files', () => {
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/main.tsx'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/App.tsx'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'server.ts'))).toBe(true);
  });
});
