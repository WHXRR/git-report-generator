/**
 * Commit Collector - 提交记录收集模块
 * 负责时间范围解析、作者解析和 Git 提交记录收集
 */

import { simpleGit } from 'simple-git';
import type {
  SubCommand,
  TimeRange,
  ValidRepository,
  CommitRecord,
  CollectionResult,
} from './types.js';

/**
 * 解析时间范围。
 * 支持预设范围（d/w/m）和自定义范围（from/to）。
 *
 * @param subCommand - 子命令类型：d（日报）、w（周报）、m（月报）
 * @param from - 自定义起始日期 YYYY-MM-DD
 * @param to - 自定义结束日期 YYYY-MM-DD
 * @returns TimeRange 包含 from 和 to 的时间范围
 * @throws Error 当日期格式无效或起始日期晚于结束日期时
 */
export function resolveTimeRange(subCommand?: SubCommand, from?: string, to?: string): TimeRange {
  // 自定义范围优先
  if (from || to) {
    if (!from || !to) {
      throw new Error('[ERROR] 使用自定义时间范围时，必须同时指定 -f（起始日期）和 -t（结束日期）参数');
    }

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(from)) {
      throw new Error(`[ERROR] 起始日期格式无效: "${from}"，请使用 YYYY-MM-DD 格式`);
    }
    if (!dateRegex.test(to)) {
      throw new Error(`[ERROR] 结束日期格式无效: "${to}"，请使用 YYYY-MM-DD 格式`);
    }

    const fromDate = new Date(from + 'T00:00:00');
    const toDate = new Date(to + 'T23:59:59');

    if (isNaN(fromDate.getTime())) {
      throw new Error(`[ERROR] 起始日期无效: "${from}"，请使用有效的 YYYY-MM-DD 格式`);
    }
    if (isNaN(toDate.getTime())) {
      throw new Error(`[ERROR] 结束日期无效: "${to}"，请使用有效的 YYYY-MM-DD 格式`);
    }

    if (fromDate > toDate) {
      throw new Error(`[ERROR] 起始日期 (${from}) 不能晚于结束日期 (${to})`);
    }

    return { from: fromDate, to: toDate };
  }

  // 预设范围
  const now = new Date();

  switch (subCommand) {
    case 'yd': {
      const yesterdayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0);
      const yesterdayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59);
      return { from: yesterdayStart, to: yesterdayEnd };
    }
    case 'd': {
      const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      return { from: dayStart, to: now };
    }
    case 'w': {
      const dayOfWeek = now.getDay();
      // 周一为一周的开始（getDay() 返回 0=周日, 1=周一, ...）
      const daysFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysFromMonday, 0, 0, 0);
      return { from: weekStart, to: now };
    }
    case 'm': {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
      return { from: monthStart, to: now };
    }
    default:
      throw new Error('[ERROR] 未指定有效的时间范围，请使用子命令 (d/w/m) 或 -f/-t 参数指定时间范围');
  }
}

/**
 * 解析作者信息。
 * 优先使用 CLI 参数指定的作者，否则读取 git config --global user.name。
 *
 * @param cliAuthor - 命令行 -a 参数指定的作者
 * @returns 作者名称字符串
 * @throws Error 当无法确定作者信息时
 */
export async function resolveAuthor(cliAuthor?: string): Promise<string> {
  // 优先使用 CLI 参数
  if (cliAuthor && cliAuthor.trim().length > 0) {
    return cliAuthor.trim();
  }

  // 尝试读取 git config --global user.name
  try {
    const git = simpleGit();
    const userName = await git.getConfig('user.name', 'global');
    if (userName.value && userName.value.trim().length > 0) {
      return userName.value.trim();
    }
  } catch {
    // git config 读取失败，继续抛出错误
  }

  throw new Error(
    '[ERROR] 无法确定作者信息，请通过 -a 参数指定作者或配置 Git 用户名 (git config --global user.name)'
  );
}

/**
 * 从指定仓库收集提交记录。
 * 使用 git log --all --no-merges 搜索所有分支上的实际工作提交。
 * 按 commit hash 去重，避免同一提交因出现在多个分支而重复。
 *
 * @param repo - 有效仓库信息
 * @param timeRange - 时间范围
 * @param author - 作者过滤字符串（子字符串匹配，不区分大小写）
 * @param detail - 是否获取代码 diff 内容
 * @returns CollectionResult 包含提交记录和仓库名称
 */
export async function collect(
  repo: ValidRepository,
  timeRange: TimeRange,
  author: string,
  detail: boolean = false
): Promise<CollectionResult> {
  const fromISO = timeRange.from.toISOString();
  const toISO = timeRange.to.toISOString();

  try {
    const git = simpleGit(repo.path);

    // 使用记录起始标记和消息体结束标记来可靠地解析输出
    // 格式：---GR_START---\nhash\nauthor\ndate\nmessage---GR_BODY_END---\n\nfile1\nfile2
    const RECORD_START = '---GR_START---';
    const BODY_END = '---GR_BODY_END---';

    const format = `${RECORD_START}%n%H%n%an%n%aI%n%B${BODY_END}`;

    const logArgs = [
      'log',
      '--all',
      '--no-merges',
      `--after=${fromISO}`,
      `--before=${toISO}`,
      `--author=${author}`,
      '--regexp-ignore-case',
      `--format=${format}`,
      '--name-only',
    ];

    const result = await git.raw(logArgs);

    if (!result || result.trim().length === 0) {
      return { commits: [], repoName: repo.name };
    }

    // 解析输出
    const commits = parseGitLogOutput(result, RECORD_START, BODY_END, repo.name);

    // 按 commit hash 去重
    const seen = new Set<string>();
    const deduplicated: CommitRecord[] = [];
    for (const commit of commits) {
      if (!seen.has(commit.hash)) {
        seen.add(commit.hash);
        deduplicated.push(commit);
      }
    }

    // detail 模式：获取每个 commit 的 diff 内容
    if (detail && deduplicated.length > 0) {
      for (const commit of deduplicated) {
        try {
          // 获取 diff，限制大小避免过大
          const diff = await git.raw([
            'show',
            '--stat',
            '--patch',
            '--no-color',
            commit.hash,
            '--',
          ]);
          // 截断过长的 diff（每个 commit 最多保留 3000 字符）
          commit.diff = diff.length > 3000 ? diff.slice(0, 3000) + '\n... (已截断)' : diff;
        } catch {
          commit.diff = '';
        }
      }
    }

    return { commits: deduplicated, repoName: repo.name };
  } catch {
    // 单个仓库 Git 操作失败时返回空结果
    process.stderr.write(`[WARN] 仓库 ${repo.name} 提交收集失败，已跳过\n`);
    return { commits: [], repoName: repo.name };
  }
}

/**
 * 解析 git log 的原始输出为 CommitRecord 数组。
 *
 * 输出格式（每条记录）：
 * ---GR_START---
 * <40-char hash>
 * <author name>
 * <ISO date with timezone>
 * <message body (may be multi-line)>
 * ---GR_BODY_END---
 * <empty line>
 * <file1>
 * <file2>
 * ...
 *
 * @param output - git log 原始输出
 * @param recordStart - 记录起始标记
 * @param bodyEnd - 消息体结束标记
 * @param repoName - 仓库名称
 * @returns CommitRecord 数组
 */
function parseGitLogOutput(
  output: string,
  recordStart: string,
  bodyEnd: string,
  repoName: string
): CommitRecord[] {
  const commits: CommitRecord[] = [];

  // 按记录起始标记拆分，每个块包含一条完整记录（字段+文件列表）
  const records = output.split(recordStart);

  for (const record of records) {
    if (!record.trim()) continue;

    // 按 bodyEnd 标记分离元数据和文件列表
    const bodyEndIndex = record.indexOf(bodyEnd);
    if (bodyEndIndex === -1) continue;

    const metaPart = record.substring(0, bodyEndIndex);
    const filesPart = record.substring(bodyEndIndex + bodyEnd.length);

    // 解析元数据部分：第一行空（因为 format 以 %n 开头），然后是 hash, author, date, message
    const lines = metaPart.split('\n');

    // 跳过开头的空行
    let startIdx = 0;
    while (startIdx < lines.length && lines[startIdx].trim() === '') {
      startIdx++;
    }

    if (startIdx + 3 >= lines.length) continue;

    const hash = lines[startIdx].trim();
    const authorName = lines[startIdx + 1].trim();
    const dateStr = lines[startIdx + 2].trim();
    // 消息是从第4行开始到结尾的所有内容
    const message = lines.slice(startIdx + 3).join('\n').trim();

    // 验证 hash 格式（40字符十六进制）
    if (!/^[0-9a-f]{40}$/i.test(hash)) continue;

    const date = new Date(dateStr);
    if (isNaN(date.getTime())) continue;

    // 解析文件列表（bodyEnd 之后的非空行）
    const files = filesPart
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    commits.push({
      hash,
      author: authorName,
      date,
      message,
      files,
      repository: repoName,
    });
  }

  return commits;
}
