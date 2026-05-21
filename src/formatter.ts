/**
 * Report Formatter - 报告格式化模块
 * 将分析结果格式化为 Markdown 报告
 * 按仓库分组展示工作内容
 */

import type {
  ReportData,
  ReportOutput,
  ReportType,
  WorkItem,
  CommitRecord,
  SkippedRepository,
  TimeRange,
} from './types.js';

/**
 * 格式化日期为 YYYY-MM-DD 字符串（使用本地时间）
 */
function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 获取报告标题
 */
function getTitle(reportType: ReportType): string {
  switch (reportType) {
    case 'daily':
      return '# 工作日报';
    case 'weekly':
      return '# 工作周报';
    case 'monthly':
      return '# 工作月报';
  }
}

/**
 * 格式化时间范围显示
 */
function formatTimeRange(timeRange: TimeRange): string {
  const from = formatDate(timeRange.from);
  const to = formatDate(timeRange.to);

  if (from === to) {
    return `**时间范围**: ${from}`;
  }
  return `**时间范围**: ${from} ~ ${to}`;
}

/**
 * 根据仓库对工作项进行分组
 * 一个工作项可能跨多个仓库，按提交所属仓库拆分
 */
function groupByRepository(
  workItems: WorkItem[],
  commits: CommitRecord[],
  repositories: string[]
): Map<string, { category: string; summary: string }[]> {
  // 建立 hash -> repository 的映射
  const hashToRepo = new Map<string, string>();
  for (const commit of commits) {
    hashToRepo.set(commit.hash, commit.repository);
  }

  // 按仓库收集工作描述
  const repoWork = new Map<string, { category: string; summary: string }[]>();

  // 初始化所有仓库
  for (const repo of repositories) {
    repoWork.set(repo, []);
  }

  for (const item of workItems) {
    // 找出这个工作项涉及哪些仓库
    const reposForItem = new Set<string>();
    for (const hash of item.commitHashes) {
      const repo = hashToRepo.get(hash);
      if (repo) {
        reposForItem.add(repo);
      }
    }

    // 将工作项添加到对应仓库
    for (const repo of reposForItem) {
      const list = repoWork.get(repo);
      if (list) {
        list.push({ category: item.category, summary: item.summary });
      } else {
        repoWork.set(repo, [{ category: item.category, summary: item.summary }]);
      }
    }
  }

  return repoWork;
}

/**
 * 格式化工作内容 - 按仓库分组
 */
function formatWorkByRepo(
  workItems: WorkItem[],
  commits: CommitRecord[],
  repositories: string[]
): string {
  const lines: string[] = ['## 工作内容'];

  if (workItems.length === 0) {
    lines.push('', '暂无工作内容');
    return lines.join('\n');
  }

  const repoWork = groupByRepository(workItems, commits, repositories);

  for (const [repo, items] of repoWork) {
    if (items.length === 0) continue;

    lines.push('', `### 【${repo}】`);
    let idx = 1;
    for (const item of items) {
      lines.push(`${idx}. ${item.summary}`);
      idx++;
    }
  }

  return lines.join('\n');
}

/**
 * 格式化统计信息章节
 */
function formatStatistics(
  commits: CommitRecord[],
  repositories: string[]
): string {
  const lines: string[] = ['## 统计信息'];

  lines.push(`- 总提交数: ${commits.length}`);

  // 按仓库统计
  const repoCommitCounts = new Map<string, number>();
  for (const commit of commits) {
    const current = repoCommitCounts.get(commit.repository) || 0;
    repoCommitCounts.set(commit.repository, current + 1);
  }

  for (const repo of repositories) {
    const count = repoCommitCounts.get(repo) || 0;
    if (count > 0) {
      lines.push(`- ${repo}: ${count} 次提交`);
    }
  }

  return lines.join('\n');
}

/**
 * 计算各周提交数量趋势（月报专用）
 */
function formatCommitTrend(timeRange: TimeRange, commits: CommitRecord[]): string {
  const lines: string[] = ['## 提交趋势'];

  const start = new Date(timeRange.from);
  const end = new Date(timeRange.to);

  let weekStart = new Date(start);
  let weekNum = 1;

  lines.push('');
  while (weekStart <= end) {
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);
    const actualEnd = weekEnd > end ? end : weekEnd;

    const count = commits.filter(c => {
      const commitDate = new Date(c.date);
      return commitDate >= weekStart && commitDate <= actualEnd;
    }).length;

    const label = `第${weekNum}周 (${formatDate(weekStart)} ~ ${formatDate(actualEnd)})`;
    lines.push(`- ${label}: ${count} 次提交`);

    weekStart = new Date(weekStart);
    weekStart.setDate(weekStart.getDate() + 7);
    weekNum++;
  }

  return lines.join('\n');
}

/**
 * 格式化跳过的仓库章节
 */
function formatSkippedRepos(skippedRepos: SkippedRepository[]): string {
  const lines: string[] = ['## 跳过的仓库'];

  for (const repo of skippedRepos) {
    lines.push(`- ${repo.path}: ${repo.reason}`);
  }

  return lines.join('\n');
}

/**
 * 格式化报告主函数
 * 根据 ReportData 生成完整的 Markdown 报告
 */
export function format(data: ReportData): ReportOutput {
  const sections: string[] = [];

  // 1. 标题
  sections.push(getTitle(data.reportType));

  // 2. 时间范围
  sections.push(formatTimeRange(data.timeRange));

  // 3. 工作内容（按仓库分组）
  sections.push(formatWorkByRepo(data.workItems, data.commits, data.repositories));

  // 4. 统计信息
  sections.push(formatStatistics(data.commits, data.repositories));

  // 5. 提交趋势（仅月报）
  if (data.reportType === 'monthly') {
    sections.push(formatCommitTrend(data.timeRange, data.commits));
  }

  // 6. 跳过的仓库（仅当有跳过的仓库时）
  if (data.skippedRepos.length > 0) {
    sections.push(formatSkippedRepos(data.skippedRepos));
  }

  const content = sections.join('\n\n') + '\n';

  return {
    content,
    charCount: content.length,
    workItemCount: data.workItems.length,
  };
}
