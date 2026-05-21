/**
 * Commit Collector - 集成测试（使用真实 Git 仓库）
 * 验证 collect() 函数能正确收集提交记录
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { collect } from '../../src/collector.js';
import type { ValidRepository, TimeRange } from '../../src/types.js';

describe('collect - real git repo', () => {
  let repoPath: string;
  let repoName: string;

  beforeAll(() => {
    // Create a temporary git repo
    repoPath = mkdtempSync(join(tmpdir(), 'gr-test-'));
    repoName = repoPath.split('/').pop()!;

    execSync('git init', { cwd: repoPath });
    execSync('git config user.name "Test User"', { cwd: repoPath });
    execSync('git config user.email "test@example.com"', { cwd: repoPath });

    // Create commits with specific dates
    writeFileSync(join(repoPath, 'file1.txt'), 'hello');
    execSync('git add .', { cwd: repoPath });
    execSync('git commit -m "feat: initial commit"', {
      cwd: repoPath,
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: '2024-06-15T10:00:00+08:00',
        GIT_COMMITTER_DATE: '2024-06-15T10:00:00+08:00',
      },
    });

    writeFileSync(join(repoPath, 'file2.txt'), 'world');
    execSync('git add .', { cwd: repoPath });
    execSync('git commit -m "fix: bug fix"', {
      cwd: repoPath,
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: '2024-06-15T14:00:00+08:00',
        GIT_COMMITTER_DATE: '2024-06-15T14:00:00+08:00',
      },
    });

    writeFileSync(join(repoPath, 'file3.txt'), 'docs');
    execSync('git add .', { cwd: repoPath });
    execSync('git commit -m "docs: update readme"', {
      cwd: repoPath,
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: '2024-06-16T09:00:00+08:00',
        GIT_COMMITTER_DATE: '2024-06-16T09:00:00+08:00',
      },
    });
  });

  afterAll(() => {
    rmSync(repoPath, { recursive: true, force: true });
  });

  it('should collect all commits within time range', async () => {
    const repo: ValidRepository = { path: repoPath, name: repoName };
    const timeRange: TimeRange = {
      from: new Date('2024-06-14T00:00:00Z'),
      to: new Date('2024-06-17T23:59:59Z'),
    };

    const result = await collect(repo, timeRange, 'Test User');
    expect(result.repoName).toBe(repoName);
    expect(result.commits.length).toBe(3);
  });

  it('should filter by author (case-insensitive substring match)', async () => {
    const repo: ValidRepository = { path: repoPath, name: repoName };
    const timeRange: TimeRange = {
      from: new Date('2024-06-14T00:00:00Z'),
      to: new Date('2024-06-17T23:59:59Z'),
    };

    // git log --author does case-insensitive substring matching natively
    const result = await collect(repo, timeRange, 'test user');
    expect(result.commits.length).toBe(3);
  });

  it('should return empty for non-matching author', async () => {
    const repo: ValidRepository = { path: repoPath, name: repoName };
    const timeRange: TimeRange = {
      from: new Date('2024-06-14T00:00:00Z'),
      to: new Date('2024-06-17T23:59:59Z'),
    };

    const result = await collect(repo, timeRange, 'NonExistentAuthor');
    expect(result.commits).toEqual([]);
  });

  it('should collect full 40-char commit hashes', async () => {
    const repo: ValidRepository = { path: repoPath, name: repoName };
    const timeRange: TimeRange = {
      from: new Date('2024-06-14T00:00:00Z'),
      to: new Date('2024-06-17T23:59:59Z'),
    };

    const result = await collect(repo, timeRange, 'Test User');
    for (const commit of result.commits) {
      expect(commit.hash).toMatch(/^[0-9a-f]{40}$/);
    }
  });

  it('should collect commit messages', async () => {
    const repo: ValidRepository = { path: repoPath, name: repoName };
    const timeRange: TimeRange = {
      from: new Date('2024-06-14T00:00:00Z'),
      to: new Date('2024-06-17T23:59:59Z'),
    };

    const result = await collect(repo, timeRange, 'Test User');
    const messages = result.commits.map((c) => c.message);
    expect(messages).toContain('feat: initial commit');
    expect(messages).toContain('fix: bug fix');
    expect(messages).toContain('docs: update readme');
  });

  it('should collect changed files list', async () => {
    const repo: ValidRepository = { path: repoPath, name: repoName };
    const timeRange: TimeRange = {
      from: new Date('2024-06-14T00:00:00Z'),
      to: new Date('2024-06-17T23:59:59Z'),
    };

    const result = await collect(repo, timeRange, 'Test User');
    // Each commit should have at least one file
    for (const commit of result.commits) {
      expect(commit.files.length).toBeGreaterThan(0);
    }
  });

  it('should set repository name on each commit', async () => {
    const repo: ValidRepository = { path: repoPath, name: repoName };
    const timeRange: TimeRange = {
      from: new Date('2024-06-14T00:00:00Z'),
      to: new Date('2024-06-17T23:59:59Z'),
    };

    const result = await collect(repo, timeRange, 'Test User');
    for (const commit of result.commits) {
      expect(commit.repository).toBe(repoName);
    }
  });

  it('should deduplicate commits by hash', async () => {
    const repo: ValidRepository = { path: repoPath, name: repoName };
    const timeRange: TimeRange = {
      from: new Date('2024-06-14T00:00:00Z'),
      to: new Date('2024-06-17T23:59:59Z'),
    };

    const result = await collect(repo, timeRange, 'Test User');
    const hashes = result.commits.map((c) => c.hash);
    const uniqueHashes = new Set(hashes);
    expect(hashes.length).toBe(uniqueHashes.size);
  });

  it('should filter by time range correctly', async () => {
    const repo: ValidRepository = { path: repoPath, name: repoName };
    // Only include June 15 (should get 2 commits)
    const timeRange: TimeRange = {
      from: new Date('2024-06-15T00:00:00+08:00'),
      to: new Date('2024-06-15T23:59:59+08:00'),
    };

    const result = await collect(repo, timeRange, 'Test User');
    expect(result.commits.length).toBe(2);
  });

  it('should return empty result for time range with no commits', async () => {
    const repo: ValidRepository = { path: repoPath, name: repoName };
    const timeRange: TimeRange = {
      from: new Date('2025-01-01T00:00:00Z'),
      to: new Date('2025-12-31T23:59:59Z'),
    };

    const result = await collect(repo, timeRange, 'Test User');
    expect(result.commits).toEqual([]);
    expect(result.repoName).toBe(repoName);
  });
});
