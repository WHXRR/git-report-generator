/**
 * 主流程编排 - 管道式执行
 * 加载配置 → 扫描仓库 → 收集提交 → AI分析 → 格式化报告 → 输出
 */

import { writeFile } from 'node:fs/promises';
import { existsSync, accessSync, constants } from 'node:fs';
import { dirname } from 'node:path';
import type { CLIOptions, SubCommand, ReportType, CommitRecord, ReportData } from './types.js';
import { load, ConfigValidationError } from './config.js';
import { scan } from './scanner.js';
import { resolveTimeRange, resolveAuthor, collect } from './collector.js';
import { analyze } from './analyzer.js';
import { format } from './formatter.js';

/**
 * 将 SubCommand 映射为 ReportType
 */
function mapSubCommandToReportType(subCommand: SubCommand): ReportType {
  switch (subCommand) {
    case 'yd': return 'daily';
    case 'd': return 'daily';
    case 'w': return 'weekly';
    case 'm': return 'monthly';
  }
}

/**
 * 运行主流程管道
 * 加载配置 → 扫描仓库 → 收集提交 → AI分析 → 格式化报告 → 输出
 */
export async function run(subCommand: SubCommand, options: CLIOptions): Promise<void> {
  // 1. 加载配置
  let config;
  try {
    config = await load(options.config);
  } catch (err) {
    if (err instanceof ConfigValidationError) {
      process.stderr.write(`[ERROR] ${err.message}\n`);
      if (err.suggestion) {
        process.stderr.write(`[INFO] ${err.suggestion}\n`);
      }
      process.exit(1);
    }
    throw err;
  }

  // 如果 CLI 指定了 -r 仓库路径，覆盖配置文件中的仓库列表
  if (options.repos && options.repos.length > 0) {
    config.repositories = options.repos;
  }

  // 2. 扫描仓库
  process.stderr.write('[INFO] 正在扫描仓库...\n');
  let scanResult;
  try {
    scanResult = await scan(config.repositories, process.cwd());
    for (const repo of scanResult.validRepos) {
      process.stderr.write(`[INFO] 扫描仓库: ${repo.name}\n`);
    }
  } catch (err) {
    // Scanner 致命错误（所有仓库无效）
    if (err instanceof Error) {
      process.stderr.write(`[ERROR] ${err.message}\n`);
    }
    process.exit(1);
  }

  // 3. 解析时间范围
  let timeRange;
  try {
    timeRange = resolveTimeRange(subCommand, options.from, options.to);
  } catch (err) {
    if (err instanceof Error) {
      process.stderr.write(`${err.message}\n`);
    }
    process.exit(1);
  }

  // 4. 解析作者
  let author;
  try {
    author = await resolveAuthor(options.author || config.author);
  } catch (err) {
    if (err instanceof Error) {
      process.stderr.write(`${err.message}\n`);
    }
    process.exit(1);
  }

  // 5. 收集提交记录
  const useDetail = options.detail === true;
  if (useDetail) {
    process.stderr.write('[INFO] 正在收集提交记录（含代码变更）...\n');
  } else {
    process.stderr.write('[INFO] 正在收集提交记录...\n');
  }
  const allCommits: CommitRecord[] = [];

  for (const repo of scanResult.validRepos) {
    const result = await collect(repo, timeRange, author, useDetail);
    if (result.commits.length > 0) {
      allCommits.push(...result.commits);
      process.stderr.write(`[INFO] 已收集 ${result.commits.length} 条提交 (from ${repo.name})\n`);
    }
  }

  // 6. AI 分析
  process.stderr.write('[INFO] 正在分析提交记录...\n');
  const analysisResult = await analyze(allCommits, config.ai, useDetail);
  process.stderr.write(`[INFO] 分析完成，使用 ${analysisResult.mode} 模式\n`);

  // 7. 格式化报告
  const reportType = mapSubCommandToReportType(subCommand);
  const reportData: ReportData = {
    timeRange,
    reportType,
    repositories: scanResult.validRepos.map(r => r.name),
    workItems: analysisResult.workItems,
    commits: allCommits,
    skippedRepos: scanResult.skippedRepos,
    analysisMode: analysisResult.mode,
  };

  const reportOutput = format(reportData);

  // 8. 输出
  if (options.output) {
    // 写入文件
    const outputDir = dirname(options.output);

    // 检查目录是否存在
    if (!existsSync(outputDir)) {
      process.stderr.write(`[ERROR] 输出文件目录不存在: ${outputDir}\n`);
      process.exit(1);
    }

    // 检查目录写入权限
    try {
      accessSync(outputDir, constants.W_OK);
    } catch {
      process.stderr.write(`[ERROR] 无写入权限: ${outputDir}\n`);
      process.exit(1);
    }

    try {
      await writeFile(options.output, reportOutput.content, 'utf-8');
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      process.stderr.write(`[ERROR] 写入文件失败: ${errMsg}\n`);
      process.exit(1);
    }
  } else {
    // 输出到 stdout
    process.stdout.write(reportOutput.content);
  }

  // 输出摘要
  process.stderr.write(`[INFO] 报告生成完成：${reportOutput.charCount} 字符，${reportOutput.workItemCount} 个工作项\n`);
}
