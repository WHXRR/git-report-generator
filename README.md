# Git Report Generator

自动收集多个 Git 仓库的提交记录，通过 AI 或关键词匹配分析提交内容，生成结构化的工作报告（日报、周报、月报）。

## 安装

```bash
npm install
npm run build
```

## 快速使用

```bash
# 生成日报，输出到 report.md
npm run d

# 生成周报，输出到 report.md
npm run w

# 生成月报，输出到 report.md
npm run y

# 深度分析模式（获取代码变更，AI 生成详细工作描述，适合汇报）
npm run d:detail
npm run w:detail
npm run y:detail
```

## 配置

首次运行会在项目根目录生成 `.grconfig.yaml` 配置模板，编辑后再次运行即可。

```yaml
# 仓库路径列表（至少 1 个，最多 50 个）
repositories:
  - /path/to/your/repo1
  - /path/to/your/repo2

# DeepSeek AI 配置（可选，不配置则用关键词匹配模式）
ai:
  apiUrl: "https://api.deepseek.com/chat/completions"
  apiKey: "your-api-key"
  model: "deepseek-chat"
  timeout: 30000
  maxRetries: 3

# 默认作者（可选，不填则读取 git config user.name）
author: ""
```

## 完整命令

通过 `npm run gr` 可以使用所有参数：

```bash
# 基本用法
npm run gr -- d                          # 日报输出到终端
npm run gr -- w                          # 周报输出到终端
npm run gr -- m                          # 月报输出到终端

# 输出到文件
npm run gr -- d -o report.md

# 指定作者
npm run gr -- w -a "张三"

# 自定义时间范围（-f 和 -t 必须成对使用）
npm run gr -- d -f 2024-01-01 -t 2024-01-31

# 指定仓库路径（覆盖配置文件）
npm run gr -- d -r /path/to/repo1 -r /path/to/repo2

# 指定配置文件
npm run gr -- d -c ./my-config.yaml

# 组合使用
npm run gr -- w -a "张三" -o weekly-report.md -r /path/to/repo
```

## 参数说明

| 参数 | 说明 |
|------|------|
| `d` | 子命令：生成日报（当天 00:00 至当前时刻） |
| `w` | 子命令：生成周报（本周一 00:00 至当前时刻） |
| `m` | 子命令：生成月报（本月 1 日 00:00 至当前时刻） |
| `-o <path>` | 输出文件路径（不指定则输出到终端） |
| `-a <name>` | 作者过滤（子字符串匹配，不区分大小写） |
| `-f <date>` | 自定义起始日期，格式 YYYY-MM-DD |
| `-t <date>` | 自定义结束日期，格式 YYYY-MM-DD |
| `-r <path>` | 仓库路径，可多次指定，覆盖配置文件 |
| `-c <path>` | 配置文件路径，默认为项目根目录 `.grconfig.yaml` |
| `--detail` | 深度分析模式：获取代码 diff，AI 生成详细工作描述 |

## 工作分类规则

未配置 AI 时，工具根据 commit message 前缀自动分类：

| 前缀 | 分类 |
|------|------|
| `feat` / `feature` | 功能开发 |
| `fix` / `bugfix` | Bug 修复 |
| `refactor` | 代码重构 |
| `docs` / `doc` | 文档更新 |
| `chore` / `config` / `ci` / `build` | 配置变更 |
| 其他 | 其他 |

## 开发

```bash
# 运行测试
npm test

# 监听模式测试
npm run test:watch

# 构建
npm run build
```
