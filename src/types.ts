/**
 * Git Report Generator - 核心类型定义
 * 所有模块共享的接口和类型
 */

// ============================================================
// CLI Layer Types
// ============================================================

/** 命令行选项 */
export interface CLIOptions {
  config?: string;       // -c, 配置文件路径
  output?: string;       // -o, 输出文件路径
  author?: string;       // -a, 作者过滤
  from?: string;         // -f, 自定义起始日期 YYYY-MM-DD
  to?: string;           // -t, 自定义结束日期 YYYY-MM-DD
  repos?: string[];      // -r, 命令行指定的仓库路径
  detail?: boolean;      // --detail, 获取代码 diff 进行 AI 深度分析
}

/** 子命令类型：yesterday/daily/weekly/monthly 缩写 */
export type SubCommand = 'yd' | 'd' | 'w' | 'm';

// ============================================================
// Config Manager Types
// ============================================================

/** 应用配置 */
export interface AppConfig {
  repositories: string[];
  ai: {
    apiUrl: string;
    apiKey: string;
    model: string;
    timeout: number;
    maxRetries: number;
  };
  author?: string;
}

// ============================================================
// Repository Scanner Types
// ============================================================

/** 仓库扫描结果 */
export interface ScanResult {
  validRepos: ValidRepository[];
  skippedRepos: SkippedRepository[];
}

/** 有效仓库 */
export interface ValidRepository {
  path: string;
  name: string;
}

/** 跳过的仓库 */
export interface SkippedRepository {
  path: string;
  reason: string;
}

// ============================================================
// Commit Collector Types
// ============================================================

/** 时间范围 */
export interface TimeRange {
  from: Date;
  to: Date;
}

/** 提交记录 */
export interface CommitRecord {
  hash: string;
  author: string;
  date: Date;
  message: string;
  files: string[];
  repository: string;
  diff?: string;         // 代码变更内容（--detail 模式下填充）
}

/** 收集结果 */
export interface CollectionResult {
  commits: CommitRecord[];
  repoName: string;
}

// ============================================================
// AI Analyzer Types
// ============================================================

/** 工作分类 */
export type WorkCategory = '功能开发' | 'Bug 修复' | '代码重构' | '文档更新' | '配置变更' | '其他';

/** 工作项 */
export interface WorkItem {
  category: WorkCategory;
  summary: string;
  commitHashes: string[];
}

/** 分析结果 */
export interface AnalysisResult {
  workItems: WorkItem[];
  mode: 'ai' | 'keyword';
}

// ============================================================
// Report Formatter Types
// ============================================================

/** 报告类型 */
export type ReportType = 'daily' | 'weekly' | 'monthly';

/** 报告数据 */
export interface ReportData {
  timeRange: TimeRange;
  reportType: ReportType;
  repositories: string[];
  workItems: WorkItem[];
  commits: CommitRecord[];
  skippedRepos: SkippedRepository[];
  analysisMode: 'ai' | 'keyword';
}

/** 报告输出 */
export interface ReportOutput {
  content: string;
  charCount: number;
  workItemCount: number;
}
