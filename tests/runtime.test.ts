import { describe, it, expect, vi } from 'vitest';
import { RuntimeManager } from '../src/server/lib/RuntimeManager';

describe('RuntimeManager', () => {
  it('detectFramework should be defined', () => {
    expect(RuntimeManager.detectFramework).toBeDefined();
  });
});
