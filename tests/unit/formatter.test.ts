import { describe, it, expect } from 'vitest';
import { format } from '../../src/formatter.js';
import type {
  ReportData,
  WorkItem,
  CommitRecord,
  SkippedRepository,
} from '../../src/types.js';

function makeCommit(overrides: Partial<CommitRecord> = {}): CommitRecord {
  return {
    hash: 'abc1234567890abcdef1234567890abcdef123456',
    author: 'Test User',
    date: new Date('2024-01-15T10:00:00Z'),
    message: '提交消息',
    files: ['src/index.ts'],
    repository: 'repo1',
    ...overrides,
  };
}

function makeWorkItem(overrides: Partial<WorkItem> = {}): WorkItem {
  return {
    category: '功能开发',
    summary: '实现用户登录功能',
    commitHashes: ['abc1234567890abcdef1234567890abcdef123456'],
    ...overrides,
  };
}

function makeReportData(overrides: Partial<ReportData> = {}): ReportData {
  return {
    timeRange: {
      from: new Date('2024-01-15T00:00:00Z'),
      to: new Date('2024-01-15T23:59:59Z'),
    },
    reportType: 'daily',
    repositories: ['repo1'],
    workItems: [makeWorkItem()],
    commits: [makeCommit()],
    skippedRepos: [],
    analysisMode: 'keyword',
    ...overrides,
  };
}

describe('Report Formatter', () => {
  describe('日报格式', () => {
    it('应生成包含所有必要章节的日报', () => {
      const data = makeReportData();
      const result = format(data);

      expect(result.content).toContain('# 工作日报');
      expect(result.content).toContain('**时间范围**: 2024-01-15');
      expect(result.content).toContain('**涉及仓库**: repo1');
      expect(result.content).toContain('## 工作内容');
      expect(result.content).toContain('### 功能开发');
      expect(result.content).toContain('- 实现用户登录功能');
      expect(result.content).toContain('## 统计信息');
      expect(result.content).toContain('- 总提交数: 1');
    });

    it('日报应包含详细提交记录（哈希+消息）', () => {
      const data = makeReportData();
      const result = format(data);

      expect(result.content).toContain('`abc1234`');
      expect(result.content).toContain('提交消息');
    });

    it('日报应列出每个工作项下的所有关联提交', () => {
      const commits = [
        makeCommit({ hash: 'aaa1234567890abcdef1234567890abcdef123456', message: '消息1' }),
        makeCommit({ hash: 'bbb1234567890abcdef1234567890abcdef123456', message: '消息2' }),
      ];
      const workItems = [
        makeWorkItem({
          commitHashes: [
            'aaa1234567890abcdef1234567890abcdef123456',
            'bbb1234567890abcdef1234567890abcdef123456',
          ],
        }),
      ];
      const data = makeReportData({ commits, workItems });
      const result = format(data);

      expect(result.content).toContain('`aaa1234`');
      expect(result.content).toContain('消息1');
      expect(result.content).toContain('`bbb1234`');
      expect(result.content).toContain('消息2');
    });
  });

  describe('周报格式', () => {
    it('应生成周报标题', () => {
      const data = makeReportData({
        reportType: 'weekly',
        timeRange: {
          from: new Date('2024-01-15T00:00:00Z'),
          to: new Date('2024-01-21T23:59:59Z'),
        },
      });
      const result = format(data);

      expect(result.content).toContain('# 工作周报');
      expect(result.content).toContain('**时间范围**: 2024-01-15 ~ 2024-01-21');
    });

    it('周报不应包含单条提交记录', () => {
      const data = makeReportData({ reportType: 'weekly' });
      const result = format(data);

      expect(result.content).toContain('- 实现用户登录功能');
      expect(result.content).not.toContain('`abc1234`');
    });
  });

  describe('月报格式', () => {
    it('应生成月报标题', () => {
      const data = makeReportData({
        reportType: 'monthly',
        timeRange: {
          from: new Date('2024-01-01T00:00:00Z'),
          to: new Date('2024-01-31T23:59:59Z'),
        },
      });
      const result = format(data);

      expect(result.content).toContain('# 工作月报');
    });

    it('月报不应包含单条提交记录', () => {
      const data = makeReportData({ reportType: 'monthly' });
      const result = format(data);

      expect(result.content).toContain('- 实现用户登录功能');
      expect(result.content).not.toContain('`abc1234`');
    });

    it('月报应包含提交趋势章节', () => {
      const data = makeReportData({
        reportType: 'monthly',
        timeRange: {
          from: new Date('2024-01-01T00:00:00Z'),
          to: new Date('2024-01-31T23:59:59Z'),
        },
        commits: [
          makeCommit({ date: new Date('2024-01-03T10:00:00Z') }),
          makeCommit({ hash: 'def1234567890abcdef1234567890abcdef123456', date: new Date('2024-01-10T10:00:00Z') }),
          makeCommit({ hash: 'ghi1234567890abcdef1234567890abcdef123456', date: new Date('2024-01-20T10:00:00Z') }),
        ],
      });
      const result = format(data);

      expect(result.content).toContain('## 提交趋势');
      expect(result.content).toContain('次提交');
    });
  });

  describe('跳过的仓库', () => {
    it('当 skippedRepos 非空时应包含跳过的仓库章节', () => {
      const skippedRepos: SkippedRepository[] = [
        { path: '/path/to/invalid', reason: '路径不存在' },
      ];
      const data = makeReportData({ skippedRepos });
      const result = format(data);

      expect(result.content).toContain('## 跳过的仓库');
      expect(result.content).toContain('- /path/to/invalid: 路径不存在');
    });

    it('当 skippedRepos 为空时不应包含跳过的仓库章节', () => {
      const data = makeReportData({ skippedRepos: [] });
      const result = format(data);

      expect(result.content).not.toContain('## 跳过的仓库');
    });
  });

  describe('统计信息', () => {
    it('应包含总提交数', () => {
      const commits = [
        makeCommit({ hash: 'aaa1234567890abcdef1234567890abcdef123456', repository: 'repo1' }),
        makeCommit({ hash: 'bbb1234567890abcdef1234567890abcdef123456', repository: 'repo1' }),
        makeCommit({ hash: 'ccc1234567890abcdef1234567890abcdef123456', repository: 'repo2' }),
      ];
      const data = makeReportData({
        commits,
        repositories: ['repo1', 'repo2'],
      });
      const result = format(data);

      expect(result.content).toContain('- 总提交数: 3');
      expect(result.content).toContain('- repo1: 2 次提交');
      expect(result.content).toContain('- repo2: 1 次提交');
    });

    it('应包含按分类的提交数统计', () => {
      const workItems: WorkItem[] = [
        makeWorkItem({
          category: '功能开发',
          commitHashes: ['aaa1234567890abcdef1234567890abcdef123456', 'bbb1234567890abcdef1234567890abcdef123456'],
        }),
        makeWorkItem({
          category: 'Bug 修复',
          summary: '修复登录问题',
          commitHashes: ['ccc1234567890abcdef1234567890abcdef123456'],
        }),
      ];
      const data = makeReportData({ workItems });
      const result = format(data);

      expect(result.content).toContain('- 功能开发: 2 次提交');
      expect(result.content).toContain('- Bug 修复: 1 次提交');
    });
  });

  describe('ReportOutput 属性', () => {
    it('charCount 应等于 content 的实际长度', () => {
      const data = makeReportData();
      const result = format(data);

      expect(result.charCount).toBe(result.content.length);
    });

    it('workItemCount 应等于 workItems 数组长度', () => {
      const workItems = [
        makeWorkItem(),
        makeWorkItem({ category: 'Bug 修复', summary: '修复问题' }),
      ];
      const data = makeReportData({ workItems });
      const result = format(data);

      expect(result.workItemCount).toBe(2);
    });
  });

  describe('边界情况', () => {
    it('空工作项列表应正常生成报告', () => {
      const data = makeReportData({ workItems: [], commits: [] });
      const result = format(data);

      expect(result.content).toContain('# 工作日报');
      expect(result.content).toContain('暂无工作内容');
      expect(result.content).toContain('- 总提交数: 0');
      expect(result.workItemCount).toBe(0);
    });

    it('多分类多仓库应正确分组显示', () => {
      const commits = [
        makeCommit({ hash: 'aaa1234567890abcdef1234567890abcdef123456', repository: 'repo1', message: '添加功能' }),
        makeCommit({ hash: 'bbb1234567890abcdef1234567890abcdef123456', repository: 'repo2', message: '修复bug' }),
      ];
      const workItems: WorkItem[] = [
        makeWorkItem({
          category: '功能开发',
          summary: '添加新功能',
          commitHashes: ['aaa1234567890abcdef1234567890abcdef123456'],
        }),
        makeWorkItem({
          category: 'Bug 修复',
          summary: '修复登录bug',
          commitHashes: ['bbb1234567890abcdef1234567890abcdef123456'],
        }),
      ];
      const data = makeReportData({
        commits,
        workItems,
        repositories: ['repo1', 'repo2'],
      });
      const result = format(data);

      expect(result.content).toContain('### 功能开发');
      expect(result.content).toContain('### Bug 修复');
      expect(result.content).toContain('**涉及仓库**: repo1, repo2');
    });

    it('时间范围跨天时应显示起止日期', () => {
      const data = makeReportData({
        reportType: 'weekly',
        timeRange: {
          from: new Date('2024-01-15T00:00:00Z'),
          to: new Date('2024-01-19T23:59:59Z'),
        },
      });
      const result = format(data);

      expect(result.content).toContain('2024-01-15 ~ 2024-01-19');
    });
  });
});
