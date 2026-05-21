/**
 * AI Analyzer - 提交记录分析模块
 * 支持 AI 语义分析和关键词匹配回退模式
 */

import type { CommitRecord, WorkCategory, WorkItem, AnalysisResult, AppConfig } from './types.js';

/**
 * 关键词前缀到工作分类的映射规则
 * 按优先级排列（较长的前缀优先匹配）
 */
const KEYWORD_RULES: { prefixes: string[]; category: WorkCategory }[] = [
  { prefixes: ['feature', 'feat'], category: '功能开发' },
  { prefixes: ['bugfix', 'fix'], category: 'Bug 修复' },
  { prefixes: ['refactor'], category: '代码重构' },
  { prefixes: ['docs', 'doc'], category: '文档更新' },
  { prefixes: ['chore', 'config', 'ci', 'build'], category: '配置变更' },
];

/**
 * 判断提交消息是否以指定前缀开头
 * 前缀后可跟冒号、括号、空格或直接结束
 */
function matchesPrefix(message: string, prefix: string): boolean {
  const lowerMessage = message.toLowerCase();
  if (!lowerMessage.startsWith(prefix)) {
    return false;
  }
  // 前缀后必须跟分隔符或消息结束
  const nextChar = lowerMessage[prefix.length];
  if (nextChar === undefined) {
    return true; // 消息恰好等于前缀
  }
  return nextChar === ':' || nextChar === '(' || nextChar === ' ' || nextChar === '/';
}

/**
 * 根据提交消息确定工作分类
 */
function categorizeCommit(message: string): WorkCategory {
  const trimmedMessage = message.trim();
  for (const rule of KEYWORD_RULES) {
    for (const prefix of rule.prefixes) {
      if (matchesPrefix(trimmedMessage, prefix)) {
        return rule.category;
      }
    }
  }
  return '其他';
}

/**
 * 生成工作项的中文描述摘要（不超过100字符）
 */
function generateSummary(category: WorkCategory, commits: CommitRecord[]): string {
  const count = commits.length;

  if (count === 1) {
    // 单条提交：直接使用提交消息（截断到100字符）
    const msg = commits[0].message.trim();
    const summary = `${category}：${msg}`;
    if (summary.length <= 100) {
      return summary;
    }
    return summary.slice(0, 97) + '...';
  }

  // 多条提交：生成汇总描述
  const prefix = `完成了 ${count} 项${category}`;

  // 尝试列出前几条提交消息的简短描述
  const descriptions: string[] = [];
  for (const commit of commits) {
    // 提取提交消息的核心部分（去掉前缀）
    const msg = commit.message.trim().replace(/^[\w/]+[\s:(]*/, '').replace(/\)\s*/, '');
    if (msg) {
      descriptions.push(msg);
    }
  }

  if (descriptions.length > 0) {
    const detail = `${prefix}，包括：${descriptions.slice(0, 3).join('、')}`;
    if (detail.length <= 100) {
      return detail;
    }
  }

  // 回退到简单描述
  return prefix;
}

/**
 * 基于关键词匹配的提交分析器
 * 每条提交生成独立的工作项，便于按仓库分组展示
 */
export function analyzeWithKeywords(commits: CommitRecord[]): AnalysisResult {
  if (commits.length === 0) {
    return { workItems: [], mode: 'keyword' };
  }

  // 每条提交生成一个工作项
  const workItems: WorkItem[] = [];

  for (const commit of commits) {
    const category = categorizeCommit(commit.message);
    // 提取提交消息的核心部分（去掉前缀如 feat: / fix(scope): 等）
    const cleanMsg = commit.message.trim()
      .replace(/^[\w/]+\([^)]*\):\s*/, '')  // feat(scope): xxx
      .replace(/^[\w/]+:\s*/, '');            // feat: xxx
    const summary = cleanMsg.length > 0 ? cleanMsg : commit.message.trim();

    workItems.push({
      category,
      summary: summary.length <= 100 ? summary : summary.slice(0, 97) + '...',
      commitHashes: [commit.hash],
    });
  }

  return { workItems, mode: 'keyword' };
}

/**
 * 将提交记录分批，每批不超过指定数量（默认200条）
 */
export function batchCommits(commits: CommitRecord[], batchSize: number = 200): CommitRecord[][] {
  if (commits.length === 0) {
    return [];
  }

  const batches: CommitRecord[][] = [];
  for (let i = 0; i < commits.length; i += batchSize) {
    batches.push(commits.slice(i, i + batchSize));
  }
  return batches;
}

/** 重试延迟（毫秒） */
const RETRY_DELAYS = [2000, 4000, 8000];

/** 有效的工作分类列表 */
const VALID_CATEGORIES: WorkCategory[] = ['功能开发', 'Bug 修复', '代码重构', '文档更新', '配置变更', '其他'];

/**
 * 构建发送给 AI 的 prompt（普通模式）
 */
function buildPrompt(commits: CommitRecord[]): string {
  const commitLines = commits.map(c =>
    `- [${c.hash.slice(0, 7)}] (${c.repository}) ${c.message}`
  ).join('\n');

  return `请分析以下 Git 提交记录，将它们按工作内容分类为工作项。

分类规则：
- 功能开发：新功能、新特性相关的提交
- Bug 修复：修复缺陷、问题相关的提交
- 代码重构：重构、优化代码结构相关的提交
- 文档更新：文档、注释相关的提交
- 配置变更：构建、CI、依赖、配置相关的提交
- 其他：无法归入以上分类的提交

请将属于同一功能或同一目的的多个提交归纳为同一工作项。每个工作项的描述摘要不超过100个字符。

提交记录：
${commitLines}

请以 JSON 格式返回结果，格式如下：
{
  "workItems": [
    {
      "category": "分类名称",
      "summary": "工作项描述摘要",
      "commitHashes": ["完整的commit hash"]
    }
  ]
}

注意：
1. category 必须是以下之一：功能开发、Bug 修复、代码重构、文档更新、配置变更、其他
2. commitHashes 中使用提交记录中的完整 hash（方括号中的短 hash 对应的完整值为：${commits.map(c => `${c.hash.slice(0, 7)}=${c.hash}`).join(', ')}）
3. 每个提交必须且只能出现在一个工作项中
4. summary 不超过100个字符`;
}

/**
 * 构建发送给 AI 的 prompt（detail 模式，含代码变更）
 */
function buildDetailPrompt(commits: CommitRecord[]): string {
  const commitBlocks = commits.map(c => {
    const diffSection = c.diff ? `\n代码变更:\n${c.diff}` : '';
    return `---\n仓库: ${c.repository}\nHash: ${c.hash}\n提交信息: ${c.message}${diffSection}`;
  }).join('\n\n');

  return `你是一个专业的技术周报撰写助手。请根据以下 Git 提交记录及其代码变更内容，为每个仓库生成详细的工作描述。

要求：
1. 根据代码变更的实际内容，用专业但易懂的语言描述做了什么工作
2. 将相关的提交合并为一条工作描述（比如同一个功能的多次提交合并描述）
3. 描述要具体，体现技术细节和业务价值，适合汇报给领导
4. 每条工作描述控制在 50-150 个字符
5. 分类规则：功能开发、Bug 修复、代码重构、文档更新、配置变更、其他

提交记录及代码变更：
${commitBlocks}

请以 JSON 格式返回结果：
{
  "workItems": [
    {
      "category": "分类名称",
      "summary": "详细的工作描述",
      "commitHashes": ["完整的commit hash"]
    }
  ]
}

注意：
1. category 必须是以下之一：功能开发、Bug 修复、代码重构、文档更新、配置变更、其他
2. summary 要具体描述做了什么，不要只写 commit message 原文
3. 每个提交必须且只能出现在一个工作项中
4. commitHashes 使用完整的 40 字符 hash`;
}

/**
 * 延迟指定毫秒数
 */
function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 验证 AI 返回的 JSON 结构是否有效
 */
function validateAIResponse(data: unknown, commits: CommitRecord[]): WorkItem[] | null {
  if (!data || typeof data !== 'object') return null;

  const obj = data as Record<string, unknown>;
  if (!Array.isArray(obj.workItems)) return null;

  const validItems: WorkItem[] = [];
  const allCommitHashes = new Set(commits.map(c => c.hash));

  for (const item of obj.workItems) {
    if (!item || typeof item !== 'object') return null;
    const workItem = item as Record<string, unknown>;

    // 验证 category
    if (typeof workItem.category !== 'string' || !VALID_CATEGORIES.includes(workItem.category as WorkCategory)) {
      return null;
    }

    // 验证 summary
    if (typeof workItem.summary !== 'string' || workItem.summary.length === 0) {
      return null;
    }

    // 验证 commitHashes
    if (!Array.isArray(workItem.commitHashes) || workItem.commitHashes.length === 0) {
      return null;
    }

    for (const hash of workItem.commitHashes) {
      if (typeof hash !== 'string') return null;
    }

    validItems.push({
      category: workItem.category as WorkCategory,
      summary: workItem.summary.slice(0, 150),
      commitHashes: workItem.commitHashes as string[],
    });
  }

  // 验证所有提交都被分配了
  const assignedHashes = new Set(validItems.flatMap(item => item.commitHashes));
  for (const hash of allCommitHashes) {
    if (!assignedHashes.has(hash)) {
      return null;
    }
  }

  return validItems;
}

/**
 * 调用 DeepSeek API 分析单批提交记录（含重试逻辑）
 */
async function callAIWithRetry(
  commits: CommitRecord[],
  aiConfig: AppConfig['ai'],
  detail: boolean = false
): Promise<WorkItem[] | null> {
  const prompt = detail ? buildDetailPrompt(commits) : buildPrompt(commits);

  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), aiConfig.timeout || 30000);

      const response = await fetch(aiConfig.apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${aiConfig.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: aiConfig.model || 'deepseek-chat',
          messages: [
            { role: 'system', content: '你是一个 Git 提交记录分析助手，负责将提交记录分类为工作项。请始终以 JSON 格式返回结果。' },
            { role: 'user', content: prompt },
          ],
          response_format: { type: 'json_object' },
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`API responded with status ${response.status}`);
      }

      const result = await response.json() as {
        choices?: Array<{ message?: { content?: string } }>;
      };

      const content = result?.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('AI response missing content');
      }

      const parsed = JSON.parse(content);
      const validated = validateAIResponse(parsed, commits);
      if (!validated) {
        throw new Error('AI response structure validation failed');
      }

      return validated;
    } catch (error) {
      if (attempt < RETRY_DELAYS.length) {
        const delayMs = RETRY_DELAYS[attempt];
        process.stderr.write(`[WARN] AI 请求失败 (第 ${attempt + 1} 次)，${delayMs / 1000} 秒后重试...\n`);
        await delay(delayMs);
      }
    }
  }

  return null;
}

/**
 * 使用 AI 分析提交记录，失败时回退到关键词模式
 *
 * @param commits - 提交记录列表
 * @param aiConfig - AI 配置（apiUrl, apiKey, model, timeout, maxRetries）
 * @param detail - 是否使用 detail 模式（含代码变更分析）
 * @returns 分析结果，包含工作项列表和分析模式标识
 */
export async function analyze(commits: CommitRecord[], aiConfig: AppConfig['ai'], detail: boolean = false): Promise<AnalysisResult> {
  // AI 未配置时直接使用关键词模式
  if (!aiConfig.apiUrl || !aiConfig.apiKey) {
    process.stderr.write('[WARN] AI 服务未配置（缺少 apiUrl 或 apiKey），使用关键词匹配模式\n');
    return analyzeWithKeywords(commits);
  }

  // detail 模式必须有 AI 配置
  if (detail && (!aiConfig.apiUrl || !aiConfig.apiKey)) {
    process.stderr.write('[WARN] --detail 模式需要配置 AI 服务，回退到关键词匹配模式\n');
    return analyzeWithKeywords(commits);
  }

  // 空提交列表直接返回
  if (commits.length === 0) {
    return { workItems: [], mode: 'ai' };
  }

  // detail 模式下分批大小更小（因为 diff 内容较大）
  const batchSize = detail ? 20 : 200;
  const batches = commits.length > batchSize ? batchCommits(commits, batchSize) : [commits];
  const allWorkItems: WorkItem[] = [];

  for (const batch of batches) {
    const result = await callAIWithRetry(batch, aiConfig, detail);
    if (result === null) {
      // AI 分析失败，回退到关键词模式
      process.stderr.write('[ERROR] AI 分析失败（已重试 3 次），回退到关键词匹配模式\n');
      return analyzeWithKeywords(commits);
    }
    allWorkItems.push(...result);
  }

  return { workItems: allWorkItems, mode: 'ai' };
}
