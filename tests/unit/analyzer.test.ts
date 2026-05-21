import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { analyzeWithKeywords, batchCommits, analyze } from '../../src/analyzer.js';
import type { CommitRecord, AppConfig } from '../../src/types.js';

function makeCommit(message: string, hash?: string): CommitRecord {
  return {
    hash: hash || Math.random().toString(36).slice(2, 42).padEnd(40, '0'),
    author: 'Test User',
    date: new Date(),
    message,
    files: ['file.ts'],
    repository: 'test-repo',
  };
}

describe('analyzeWithKeywords', () => {
  it('should return empty workItems for empty commits', () => {
    const result = analyzeWithKeywords([]);
    expect(result.workItems).toEqual([]);
    expect(result.mode).toBe('keyword');
  });

  it('should categorize feat prefix as 功能开发', () => {
    const commits = [makeCommit('feat: add login page')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems).toHaveLength(1);
    expect(result.workItems[0].category).toBe('功能开发');
    expect(result.workItems[0].commitHashes).toHaveLength(1);
  });

  it('should categorize feature prefix as 功能开发', () => {
    const commits = [makeCommit('feature(auth): implement OAuth')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems[0].category).toBe('功能开发');
  });

  it('should categorize fix prefix as Bug 修复', () => {
    const commits = [makeCommit('fix: resolve null pointer')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems[0].category).toBe('Bug 修复');
  });

  it('should categorize bugfix prefix as Bug 修复', () => {
    const commits = [makeCommit('bugfix: handle edge case')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems[0].category).toBe('Bug 修复');
  });

  it('should categorize refactor prefix as 代码重构', () => {
    const commits = [makeCommit('refactor: extract helper function')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems[0].category).toBe('代码重构');
  });

  it('should categorize docs prefix as 文档更新', () => {
    const commits = [makeCommit('docs: update README')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems[0].category).toBe('文档更新');
  });

  it('should categorize doc prefix as 文档更新', () => {
    const commits = [makeCommit('doc: add API docs')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems[0].category).toBe('文档更新');
  });

  it('should categorize chore prefix as 配置变更', () => {
    const commits = [makeCommit('chore: update dependencies')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems[0].category).toBe('配置变更');
  });

  it('should categorize config prefix as 配置变更', () => {
    const commits = [makeCommit('config: update eslint rules')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems[0].category).toBe('配置变更');
  });

  it('should categorize ci prefix as 配置变更', () => {
    const commits = [makeCommit('ci: add GitHub Actions')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems[0].category).toBe('配置变更');
  });

  it('should categorize build prefix as 配置变更', () => {
    const commits = [makeCommit('build: update webpack config')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems[0].category).toBe('配置变更');
  });

  it('should categorize unrecognized prefix as 其他', () => {
    const commits = [makeCommit('update something random')];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems[0].category).toBe('其他');
  });

  it('should be case-insensitive for prefix matching', () => {
    const commits = [
      makeCommit('FEAT: uppercase feature'),
      makeCommit('Fix: capitalized fix'),
      makeCommit('DOCS: uppercase docs'),
    ];
    const result = analyzeWithKeywords(commits);
    const categories = result.workItems.map(w => w.category);
    expect(categories).toContain('功能开发');
    expect(categories).toContain('Bug 修复');
    expect(categories).toContain('文档更新');
  });

  it('should group multiple commits of same category into one work item', () => {
    const commits = [
      makeCommit('feat: add login', 'a'.repeat(40)),
      makeCommit('feat: add register', 'b'.repeat(40)),
      makeCommit('feat: add profile', 'c'.repeat(40)),
    ];
    const result = analyzeWithKeywords(commits);
    expect(result.workItems).toHaveLength(1);
    expect(result.workItems[0].category).toBe('功能开发');
    expect(result.workItems[0].commitHashes).toHaveLength(3);
  });

  it('should ensure every commit appears in exactly one work item', () => {
    const commits = [
      makeCommit('feat: feature 1', 'a'.repeat(40)),
      makeCommit('fix: bug 1', 'b'.repeat(40)),
      makeCommit('docs: doc 1', 'c'.repeat(40)),
      makeCommit('random commit', 'd'.repeat(40)),
    ];
    const result = analyzeWithKeywords(commits);
    const allHashes = result.workItems.flatMap(w => w.commitHashes);
    expect(allHashes).toHaveLength(4);
    expect(new Set(allHashes).size).toBe(4);
    for (const commit of commits) {
      expect(allHashes).toContain(commit.hash);
    }
  });

  it('should generate summaries not exceeding 100 characters', () => {
    const commits = [
      makeCommit('feat: a very long feature description that goes on and on and on and on and on and on and on and on'),
      makeCommit('feat: another very long feature description that also goes on and on and on and on and on'),
    ];
    const result = analyzeWithKeywords(commits);
    for (const item of result.workItems) {
      expect(item.summary.length).toBeLessThanOrEqual(100);
    }
  });

  it('should handle prefix followed by colon', () => {
    const result = analyzeWithKeywords([makeCommit('feat: something')]);
    expect(result.workItems[0].category).toBe('功能开发');
  });

  it('should handle prefix followed by parenthesis', () => {
    const result = analyzeWithKeywords([makeCommit('feat(scope): something')]);
    expect(result.workItems[0].category).toBe('功能开发');
  });

  it('should handle prefix followed by space', () => {
    const result = analyzeWithKeywords([makeCommit('feat something')]);
    expect(result.workItems[0].category).toBe('功能开发');
  });

  it('should handle prefix followed by slash', () => {
    const result = analyzeWithKeywords([makeCommit('feat/something')]);
    expect(result.workItems[0].category).toBe('功能开发');
  });

  it('should not match prefix embedded in longer word', () => {
    const result = analyzeWithKeywords([makeCommit('feature-flag-update')]);
    // "feature" followed by "-" should not match since "-" is not a valid separator
    expect(result.workItems[0].category).toBe('其他');
  });

  it('should return mode as keyword', () => {
    const result = analyzeWithKeywords([makeCommit('feat: test')]);
    expect(result.mode).toBe('keyword');
  });
});

describe('batchCommits', () => {
  it('should return empty array for empty input', () => {
    expect(batchCommits([])).toEqual([]);
  });

  it('should return single batch for commits under batch size', () => {
    const commits = Array.from({ length: 50 }, (_, i) => makeCommit(`commit ${i}`));
    const batches = batchCommits(commits);
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(50);
  });

  it('should return single batch for exactly 200 commits', () => {
    const commits = Array.from({ length: 200 }, (_, i) => makeCommit(`commit ${i}`));
    const batches = batchCommits(commits);
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(200);
  });

  it('should split into 2 batches for 201 commits', () => {
    const commits = Array.from({ length: 201 }, (_, i) => makeCommit(`commit ${i}`));
    const batches = batchCommits(commits);
    expect(batches).toHaveLength(2);
    expect(batches[0]).toHaveLength(200);
    expect(batches[1]).toHaveLength(1);
  });

  it('should support custom batch size', () => {
    const commits = Array.from({ length: 10 }, (_, i) => makeCommit(`commit ${i}`));
    const batches = batchCommits(commits, 3);
    expect(batches).toHaveLength(4);
    expect(batches[0]).toHaveLength(3);
    expect(batches[1]).toHaveLength(3);
    expect(batches[2]).toHaveLength(3);
    expect(batches[3]).toHaveLength(1);
  });

  it('should preserve all commits without duplication', () => {
    const commits = Array.from({ length: 450 }, (_, i) =>
      makeCommit(`commit ${i}`, i.toString().padStart(40, '0'))
    );
    const batches = batchCommits(commits);
    const allCommits = batches.flat();
    expect(allCommits).toHaveLength(450);
    const hashes = allCommits.map(c => c.hash);
    expect(new Set(hashes).size).toBe(450);
  });
});


describe('analyze', () => {
  let stderrSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    stderrSpy.mockRestore();
    vi.restoreAllMocks();
  });

  const validAiConfig: AppConfig['ai'] = {
    apiUrl: 'https://api.deepseek.com/chat/completions',
    apiKey: 'test-api-key',
    model: 'deepseek-chat',
    timeout: 30000,
    maxRetries: 3,
  };

  it('should fall back to keyword mode when apiUrl is empty', async () => {
    const commits = [makeCommit('feat: add login')];
    const config = { ...validAiConfig, apiUrl: '' };
    const result = await analyze(commits, config);
    expect(result.mode).toBe('keyword');
    expect(stderrSpy).toHaveBeenCalledWith(
      expect.stringContaining('[WARN]')
    );
  });

  it('should fall back to keyword mode when apiKey is empty', async () => {
    const commits = [makeCommit('fix: resolve bug')];
    const config = { ...validAiConfig, apiKey: '' };
    const result = await analyze(commits, config);
    expect(result.mode).toBe('keyword');
    expect(stderrSpy).toHaveBeenCalledWith(
      expect.stringContaining('[WARN]')
    );
  });

  it('should return empty workItems for empty commits with AI configured', async () => {
    const result = await analyze([], validAiConfig);
    expect(result.workItems).toEqual([]);
    expect(result.mode).toBe('ai');
  });

  it('should return AI mode result on successful API call', async () => {
    const commits = [
      makeCommit('feat: add login page', 'a'.repeat(40)),
      makeCommit('fix: resolve null pointer', 'b'.repeat(40)),
    ];

    const mockResponse = {
      choices: [{
        message: {
          content: JSON.stringify({
            workItems: [
              { category: '功能开发', summary: '实现了登录页面', commitHashes: ['a'.repeat(40)] },
              { category: 'Bug 修复', summary: '修复了空指针问题', commitHashes: ['b'.repeat(40)] },
            ],
          }),
        },
      }],
    };

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockResponse),
    }));

    const result = await analyze(commits, validAiConfig);
    expect(result.mode).toBe('ai');
    expect(result.workItems).toHaveLength(2);
    expect(result.workItems[0].category).toBe('功能开发');
    expect(result.workItems[1].category).toBe('Bug 修复');

    vi.unstubAllGlobals();
  });

  it('should fall back to keyword mode after all retries fail', async () => {
    const commits = [makeCommit('feat: add feature', 'a'.repeat(40))];

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')));

    // Use fake timers to avoid waiting for actual delays
    vi.useFakeTimers();

    const analyzePromise = analyze(commits, validAiConfig);

    // Advance through all retry delays
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(4000);
    await vi.advanceTimersByTimeAsync(8000);

    const result = await analyzePromise;

    expect(result.mode).toBe('keyword');
    expect(stderrSpy).toHaveBeenCalledWith(
      expect.stringContaining('[ERROR]')
    );

    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should fall back to keyword mode when API returns invalid JSON structure', async () => {
    const commits = [makeCommit('feat: add feature', 'a'.repeat(40))];

    const mockResponse = {
      choices: [{
        message: {
          content: JSON.stringify({ invalid: 'structure' }),
        },
      }],
    };

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockResponse),
    }));

    vi.useFakeTimers();

    const analyzePromise = analyze(commits, validAiConfig);

    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(4000);
    await vi.advanceTimersByTimeAsync(8000);

    const result = await analyzePromise;

    expect(result.mode).toBe('keyword');

    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should handle batching for more than 200 commits', async () => {
    const commits = Array.from({ length: 250 }, (_, i) =>
      makeCommit(`feat: feature ${i}`, i.toString().padStart(40, '0'))
    );

    // Create mock responses for each batch
    const batch1Hashes = commits.slice(0, 200).map(c => c.hash);
    const batch2Hashes = commits.slice(200).map(c => c.hash);

    let callCount = 0;
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => {
      callCount++;
      const hashes = callCount === 1 ? batch1Hashes : batch2Hashes;
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          choices: [{
            message: {
              content: JSON.stringify({
                workItems: [
                  { category: '功能开发', summary: `批次 ${callCount} 功能开发`, commitHashes: hashes },
                ],
              }),
            },
          }],
        }),
      });
    }));

    const result = await analyze(commits, validAiConfig);
    expect(result.mode).toBe('ai');
    expect(result.workItems).toHaveLength(2);
    expect(callCount).toBe(2);

    vi.unstubAllGlobals();
  });

  it('should fall back to keyword mode when API returns non-ok status', async () => {
    const commits = [makeCommit('feat: add feature', 'a'.repeat(40))];

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.resolve({}),
    }));

    vi.useFakeTimers();

    const analyzePromise = analyze(commits, validAiConfig);

    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(4000);
    await vi.advanceTimersByTimeAsync(8000);

    const result = await analyzePromise;

    expect(result.mode).toBe('keyword');

    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should use AbortController for timeout', async () => {
    const commits = [makeCommit('feat: add feature', 'a'.repeat(40))];

    vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, options: { signal: AbortSignal }) => {
      // Verify signal is passed
      expect(options.signal).toBeInstanceOf(AbortSignal);
      return Promise.reject(new Error('aborted'));
    }));

    vi.useFakeTimers();

    const analyzePromise = analyze(commits, validAiConfig);

    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(4000);
    await vi.advanceTimersByTimeAsync(8000);

    const result = await analyzePromise;
    expect(result.mode).toBe('keyword');

    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
