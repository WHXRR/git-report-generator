/**
 * Repository Scanner - 仓库扫描模块
 * 验证仓库路径并返回有效仓库列表
 */

import path from 'node:path';
import fs from 'node:fs';
import { simpleGit } from 'simple-git';
import type { ScanResult, ValidRepository, SkippedRepository } from './types.js';

/**
 * 扫描给定路径列表，验证每个路径是否为有效的 Git 仓库。
 * 将路径分区为 validRepos 和 skippedRepos。
 * 对无效路径输出 [WARN] 警告到 stderr。
 * 所有仓库均无效时抛出致命错误。
 *
 * @param paths - 仓库路径列表（可能包含相对路径）
 * @param basePath - 基准路径，用于解析相对路径（通常为配置文件所在目录）
 * @returns ScanResult 包含有效仓库和跳过仓库的分区结果
 * @throws Error 当所有仓库均无效时抛出致命错误
 */
export async function scan(paths: string[], basePath: string): Promise<ScanResult> {
  const validRepos: ValidRepository[] = [];
  const skippedRepos: SkippedRepository[] = [];

  for (const rawPath of paths) {
    // 解析路径：相对路径以 basePath 为基准
    const resolvedPath = path.isAbsolute(rawPath)
      ? rawPath
      : path.resolve(basePath, rawPath);

    // 检查路径是否存在
    if (!fs.existsSync(resolvedPath)) {
      const reason = '路径不存在';
      skippedRepos.push({ path: rawPath, reason });
      process.stderr.write(`[WARN] 跳过仓库 ${rawPath}: ${reason}\n`);
      continue;
    }

    // 检查是否为有效的 Git 仓库
    const isValid = await isGitRepository(resolvedPath);
    if (!isValid) {
      const reason = '不是有效的 Git 仓库';
      skippedRepos.push({ path: rawPath, reason });
      process.stderr.write(`[WARN] 跳过仓库 ${rawPath}: ${reason}\n`);
      continue;
    }

    // 有效仓库
    validRepos.push({
      path: resolvedPath,
      name: path.basename(resolvedPath),
    });
  }

  // 所有仓库均无效时抛出致命错误
  if (validRepos.length === 0 && paths.length > 0) {
    const details = skippedRepos
      .map((repo) => `  - ${repo.path}: ${repo.reason}`)
      .join('\n');
    const errorMessage = `[ERROR] 所有配置的仓库路径均无效:\n${details}`;
    process.stderr.write(errorMessage + '\n');
    throw new Error(errorMessage);
  }

  return { validRepos, skippedRepos };
}

/**
 * 检查给定路径是否为有效的 Git 仓库。
 * 优先使用 git rev-parse --git-dir 命令验证。
 *
 * @param repoPath - 要检查的路径（绝对路径）
 * @returns 是否为有效的 Git 仓库
 */
async function isGitRepository(repoPath: string): Promise<boolean> {
  try {
    const git = simpleGit(repoPath);
    await git.revparse(['--git-dir']);
    return true;
  } catch {
    return false;
  }
}
