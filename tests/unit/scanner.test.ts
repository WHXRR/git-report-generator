import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { scan } from '../../src/scanner.js';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execSync } from 'node:child_process';

describe('Repository Scanner', () => {
  let tempDir: string;
  let validRepoPath: string;
  let nonGitDir: string;

  beforeAll(() => {
    // Create temp directory structure for testing
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-test-'));

    // Create a valid git repo
    validRepoPath = path.join(tempDir, 'valid-repo');
    fs.mkdirSync(validRepoPath);
    execSync('git init', { cwd: validRepoPath, stdio: 'ignore' });

    // Create a non-git directory
    nonGitDir = path.join(tempDir, 'not-a-repo');
    fs.mkdirSync(nonGitDir);
  });

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('should identify a valid git repository', async () => {
    const result = await scan([validRepoPath], tempDir);

    expect(result.validRepos).toHaveLength(1);
    expect(result.validRepos[0].path).toBe(validRepoPath);
    expect(result.validRepos[0].name).toBe('valid-repo');
    expect(result.skippedRepos).toHaveLength(0);
  });

  it('should skip non-existent paths with reason "路径不存在" and output [WARN]', async () => {
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    // When mixed with a valid repo, non-existent paths are skipped
    const result = await scan(['/non/existent/path', validRepoPath], tempDir);

    expect(result.skippedRepos).toHaveLength(1);
    expect(result.skippedRepos[0].path).toBe('/non/existent/path');
    expect(result.skippedRepos[0].reason).toBe('路径不存在');

    // Verify [WARN] output to stderr
    expect(stderrSpy).toHaveBeenCalledWith(
      expect.stringContaining('[WARN]')
    );

    stderrSpy.mockRestore();
  });

  it('should skip non-git directories with reason "不是有效的 Git 仓库"', async () => {
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    // When mixed with a valid repo, non-git dirs are skipped
    const result = await scan([nonGitDir, validRepoPath], tempDir);

    expect(result.skippedRepos).toHaveLength(1);
    expect(result.skippedRepos[0].path).toBe(nonGitDir);
    expect(result.skippedRepos[0].reason).toBe('不是有效的 Git 仓库');

    stderrSpy.mockRestore();
  });

  it('should resolve relative paths using basePath', async () => {
    const result = await scan(['valid-repo'], tempDir);

    expect(result.validRepos).toHaveLength(1);
    expect(result.validRepos[0].path).toBe(validRepoPath);
    expect(result.validRepos[0].name).toBe('valid-repo');
  });

  it('should partition mixed paths into validRepos and skippedRepos', async () => {
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    const result = await scan(
      [validRepoPath, '/non/existent', nonGitDir],
      tempDir
    );

    expect(result.validRepos).toHaveLength(1);
    expect(result.validRepos[0].path).toBe(validRepoPath);
    expect(result.skippedRepos).toHaveLength(2);
    expect(result.skippedRepos[0].reason).toBe('路径不存在');
    expect(result.skippedRepos[1].reason).toBe('不是有效的 Git 仓库');

    stderrSpy.mockRestore();
  });

  it('should throw fatal error when all repos are invalid', async () => {
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await expect(
      scan(['/non/existent', nonGitDir], tempDir)
    ).rejects.toThrow(/所有配置的仓库路径均无效/);

    stderrSpy.mockRestore();
  });

  it('should include all invalid paths and reasons in fatal error', async () => {
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    try {
      await scan(['/path/a', '/path/b'], tempDir);
    } catch (e: unknown) {
      const error = e as Error;
      expect(error.message).toContain('/path/a');
      expect(error.message).toContain('/path/b');
      expect(error.message).toContain('路径不存在');
    }

    stderrSpy.mockRestore();
  });

  it('should handle empty paths array without throwing', async () => {
    const result = await scan([], tempDir);

    expect(result.validRepos).toHaveLength(0);
    expect(result.skippedRepos).toHaveLength(0);
  });
});
