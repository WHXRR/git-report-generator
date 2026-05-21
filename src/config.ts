/**
 * Config Manager - 配置文件加载、验证和默认值生成
 * 负责 YAML 配置文件的完整生命周期管理
 */

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname, isAbsolute } from 'node:path';
import { parse as parseYAML } from 'yaml';
import type { AppConfig } from './types.js';

// ============================================================
// Error Classes
// ============================================================

/** 配置验证错误，包含行号信息 */
export class ConfigValidationError extends Error {
  public readonly line?: number;
  public readonly suggestion?: string;

  constructor(message: string, options?: { line?: number; suggestion?: string }) {
    const lineInfo = options?.line ? ` (line ${options.line})` : '';
    super(`${message}${lineInfo}`);
    this.name = 'ConfigValidationError';
    this.line = options?.line;
    this.suggestion = options?.suggestion;
  }
}

// ============================================================
// Default Config Template
// ============================================================

const DEFAULT_CONFIG_TEMPLATE = `# Git Report Generator 配置文件
# 详细说明请参考项目文档

# 仓库路径列表（支持绝对路径和相对路径，相对路径以本文件所在目录为基准）
# 至少配置 1 个，最多 50 个仓库路径
repositories:
  - /path/to/your/repo1
  - /path/to/your/repo2
  # - ../relative/path/to/repo3

# DeepSeek AI 服务配置（可选，未配置时使用基于提交消息前缀的关键词匹配模式）
# 配置 AI 后可获得更智能的提交分析和工作项归纳
ai:
  apiUrl: "https://api.deepseek.com/chat/completions"
  apiKey: "your-deepseek-api-key"
  model: "deepseek-chat"          # 使用的模型，默认 deepseek-chat
  timeout: 30000                  # 请求超时毫秒数，默认 30000
  maxRetries: 3                   # 最大重试次数，默认 3

# 默认作者过滤（可选，未设置时使用 git config --global user.name）
author: ""
`;

// ============================================================
// Public API
// ============================================================

/** 默认配置文件路径（项目根目录） */
export const DEFAULT_CONFIG_PATH = resolve(process.cwd(), '.grconfig.yaml');

/**
 * 加载配置文件
 * @param configPath 配置文件路径，默认为 ~/.grconfig.yaml
 * @returns 解析并验证后的应用配置
 */
export async function load(configPath?: string): Promise<AppConfig> {
  const resolvedPath = configPath ? resolve(configPath) : DEFAULT_CONFIG_PATH;

  if (!existsSync(resolvedPath)) {
    await generateDefault(resolvedPath);
    throw new ConfigValidationError(
      `配置文件不存在，已在 ${resolvedPath} 生成默认配置模板，请编辑后重新运行`,
      { suggestion: '请编辑配置文件，填入实际的仓库路径' }
    );
  }

  const content = await readFile(resolvedPath, 'utf-8');

  let parsed: unknown;
  try {
    parsed = parseYAML(content);
  } catch (err) {
    const yamlError = err as { mark?: { line?: number } };
    const line = yamlError.mark?.line ? yamlError.mark.line + 1 : undefined;
    throw new ConfigValidationError(
      '配置文件 YAML 格式错误',
      { line, suggestion: '请检查 YAML 语法，确保缩进和格式正确' }
    );
  }

  const configDir = dirname(resolvedPath);
  const config = validate(parsed, configDir);
  return config;
}

/**
 * 生成默认配置文件模板
 * @param targetPath 目标文件路径
 */
export async function generateDefault(targetPath: string): Promise<void> {
  const resolvedPath = resolve(targetPath);
  await writeFile(resolvedPath, DEFAULT_CONFIG_TEMPLATE, 'utf-8');
}

/**
 * 验证配置对象
 * @param raw 原始解析后的配置对象
 * @param configDir 配置文件所在目录（用于解析相对路径）
 * @returns 验证通过的 AppConfig
 * @throws ConfigValidationError 验证失败时抛出
 */
export function validate(raw: unknown, configDir?: string): AppConfig {
  if (raw === null || raw === undefined || typeof raw !== 'object') {
    throw new ConfigValidationError(
      '配置文件内容为空或格式无效',
      { line: 1, suggestion: '配置文件必须是有效的 YAML 对象' }
    );
  }

  const config = raw as Record<string, unknown>;

  // 验证 repositories
  if (!('repositories' in config) || !Array.isArray(config.repositories)) {
    throw new ConfigValidationError(
      '缺少 repositories 配置项或格式错误',
      { line: 1, suggestion: 'repositories 必须是一个路径列表' }
    );
  }

  const repositories = config.repositories as unknown[];

  if (repositories.length === 0) {
    throw new ConfigValidationError(
      '仓库路径列表不能为空，至少需要配置 1 个仓库路径',
      { line: 1, suggestion: '请在 repositories 下添加至少一个仓库路径' }
    );
  }

  if (repositories.length > 50) {
    throw new ConfigValidationError(
      `仓库路径数量超过上限：当前 ${repositories.length} 个，最多支持 50 个`,
      { suggestion: '请减少仓库路径数量至 50 个以内' }
    );
  }

  // 验证每个路径是字符串
  for (let i = 0; i < repositories.length; i++) {
    if (typeof repositories[i] !== 'string') {
      throw new ConfigValidationError(
        `仓库路径格式错误：第 ${i + 1} 个路径必须是字符串`,
        { suggestion: '仓库路径必须是字符串类型' }
      );
    }
  }

  // 解析路径：相对路径以配置文件所在目录为基准
  const baseDir = configDir || process.cwd();
  const resolvedRepositories = (repositories as string[]).map(p => {
    if (isAbsolute(p)) {
      return p;
    }
    return resolve(baseDir, p);
  });

  // 验证 AI 配置（可选，但如果存在则 apiUrl 和 apiKey 必填）
  let aiConfig: AppConfig['ai'] = {
    apiUrl: '',
    apiKey: '',
    model: 'deepseek-chat',
    timeout: 30000,
    maxRetries: 3,
  };

  if ('ai' in config && config.ai !== null && config.ai !== undefined) {
    if (typeof config.ai !== 'object') {
      throw new ConfigValidationError(
        'ai 配置项格式错误',
        { suggestion: 'ai 必须是一个包含 apiUrl 和 apiKey 的对象' }
      );
    }

    const ai = config.ai as Record<string, unknown>;

    if (!ai.apiUrl || typeof ai.apiUrl !== 'string') {
      throw new ConfigValidationError(
        'ai.apiUrl 未配置或格式错误',
        { suggestion: 'ai.apiUrl 必须是有效的 API 地址字符串' }
      );
    }

    if (!ai.apiKey || typeof ai.apiKey !== 'string') {
      throw new ConfigValidationError(
        'ai.apiKey 未配置或格式错误',
        { suggestion: 'ai.apiKey 必须是有效的 API 密钥字符串' }
      );
    }

    aiConfig = {
      apiUrl: ai.apiUrl,
      apiKey: ai.apiKey,
      model: typeof ai.model === 'string' ? ai.model : 'deepseek-chat',
      timeout: typeof ai.timeout === 'number' ? ai.timeout : 30000,
      maxRetries: typeof ai.maxRetries === 'number' ? ai.maxRetries : 3,
    };
  }

  // 解析 author（可选）
  const author = typeof config.author === 'string' && config.author.length > 0
    ? config.author
    : undefined;

  return {
    repositories: resolvedRepositories,
    ai: aiConfig,
    author,
  };
}

/**
 * 解析仓库路径（将相对路径转为绝对路径）
 * @param repoPath 仓库路径
 * @param baseDir 基准目录
 * @returns 绝对路径
 */
export function resolvePath(repoPath: string, baseDir: string): string {
  if (isAbsolute(repoPath)) {
    return repoPath;
  }
  return resolve(baseDir, repoPath);
}
