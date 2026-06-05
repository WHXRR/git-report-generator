#!/usr/bin/env node
/**
 * CLI 入口 - 使用 Commander.js 定义 `gr` 命令行接口
 */

import { Command } from 'commander';
import type { CLIOptions, SubCommand } from './types.js';

/**
 * Commander 自定义收集函数，支持 -r 多次指定
 */
function collectRepos(value: string, previous: string[] | undefined): string[] {
  if (!previous) {
    return [value];
  }
  return [...previous, value];
}

/**
 * 创建并配置 Commander 程序实例
 * 导出供测试使用
 */
export function createProgram(): Command {
  const program = new Command();

  program
    .name('gr')
    .description('Git 提交记录分析工具 - 自动收集多个仓库的提交记录并生成结构化工作报告')
    .version('1.0.0');

  // 全局参数
  program
    .option('-c, --config <path>', '配置文件路径')
    .option('-o, --output <path>', '报告输出文件路径')
    .option('-a, --author <name>', '提交作者过滤')
    .option('-f, --from <date>', '自定义起始日期 (YYYY-MM-DD)')
    .option('-t, --to <date>', '自定义结束日期 (YYYY-MM-DD)')
    .option('-r, --repos <path>', '仓库路径（可多次指定）', collectRepos, undefined)
    .option('--detail', '获取代码变更内容，通过 AI 生成详细工作描述');

  // 子命令：yd（昨日报告）
  program
    .command('yd')
    .description('生成昨日报告（昨天提交记录）')
    .action(async () => {
      await handleCommand('yd', program);
    });

  // 子命令：d（日报）
  program
    .command('d')
    .description('生成日报（当天提交记录）')
    .action(async () => {
      await handleCommand('d', program);
    });

  // 子命令：w（周报）
  program
    .command('w')
    .description('生成周报（本周提交记录）')
    .action(async () => {
      await handleCommand('w', program);
    });

  // 子命令：m（月报）
  program
    .command('m')
    .description('生成月报（本月提交记录）')
    .action(async () => {
      await handleCommand('m', program);
    });

  return program;
}

/**
 * 从 Commander 程序实例中提取 CLIOptions
 */
export function extractOptions(program: Command): CLIOptions {
  const opts = program.opts();
  return {
    config: opts.config,
    output: opts.output,
    author: opts.author,
    from: opts.from,
    to: opts.to,
    repos: opts.repos,
    detail: opts.detail,
  };
}

/**
 * 验证 -f/-t 必须成对出现
 * 如果只提供了其中一个，输出错误并退出
 */
export function validateDatePair(options: CLIOptions): void {
  const hasFrom = options.from !== undefined;
  const hasTo = options.to !== undefined;

  if (hasFrom && !hasTo) {
    process.stderr.write('[ERROR] 指定了 -f (--from) 参数但缺少 -t (--to) 参数，-f 和 -t 必须成对使用\n');
    process.exit(1);
  }

  if (!hasFrom && hasTo) {
    process.stderr.write('[ERROR] 指定了 -t (--to) 参数但缺少 -f (--from) 参数，-f 和 -t 必须成对使用\n');
    process.exit(1);
  }
}

/**
 * 子命令的共享处理函数
 */
async function handleCommand(subCommand: SubCommand, program: Command): Promise<void> {
  const options = extractOptions(program);

  // 验证 -f/-t 成对
  validateDatePair(options);

  // 调用主流程（task 9.2 实现）
  const { run: runPipeline } = await import('./main.js');
  await runPipeline(subCommand, options);
}

/**
 * 运行 CLI 入口
 */
export async function run(argv?: string[]): Promise<void> {
  const program = createProgram();

  // 无参数时显示帮助
  if (!argv) {
    argv = process.argv;
  }

  // 解析参数
  await program.parseAsync(argv);

  // 如果没有子命令被执行（即没有 d/w/m），显示帮助
  if (!program.args.length && argv.length <= 2) {
    program.help();
  }
}

// 直接执行时运行 CLI
const isDirectRun = process.argv[1] && (
  process.argv[1].endsWith('/cli.js') ||
  process.argv[1].endsWith('/cli.ts')
);

if (isDirectRun) {
  run().catch((err: Error) => {
    process.stderr.write(`[ERROR] ${err.message}\n`);
    process.exit(1);
  });
}
