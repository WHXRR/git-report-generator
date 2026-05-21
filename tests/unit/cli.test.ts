import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createProgram, extractOptions, validateDatePair } from '../../src/cli.js';
import type { CLIOptions } from '../../src/types.js';

describe('CLI - createProgram', () => {
  it('should create a program with name "gr"', () => {
    const program = createProgram();
    expect(program.name()).toBe('gr');
  });

  it('should have version 1.0.0', () => {
    const program = createProgram();
    expect(program.version()).toBe('1.0.0');
  });

  it('should register subcommands d, w, m', () => {
    const program = createProgram();
    const commandNames = program.commands.map(cmd => cmd.name());
    expect(commandNames).toContain('d');
    expect(commandNames).toContain('w');
    expect(commandNames).toContain('m');
  });

  it('should register global options -c, -o, -a, -f, -t, -r', () => {
    const program = createProgram();
    const optionFlags = program.options.map(opt => opt.short);
    expect(optionFlags).toContain('-c');
    expect(optionFlags).toContain('-o');
    expect(optionFlags).toContain('-a');
    expect(optionFlags).toContain('-f');
    expect(optionFlags).toContain('-t');
    expect(optionFlags).toContain('-r');
  });
});

describe('CLI - extractOptions', () => {
  it('should extract all options from program', async () => {
    const program = createProgram();
    program.exitOverride();
    program.parse(['-c', 'config.yaml', '-o', 'out.md', '-a', '张三', '-f', '2024-01-01', '-t', '2024-01-31', '-r', '/repo1', '-r', '/repo2', 'd'], { from: 'user' });

    const options = extractOptions(program);
    expect(options.config).toBe('config.yaml');
    expect(options.output).toBe('out.md');
    expect(options.author).toBe('张三');
    expect(options.from).toBe('2024-01-01');
    expect(options.to).toBe('2024-01-31');
    expect(options.repos).toEqual(['/repo1', '/repo2']);
  });

  it('should return undefined for unset options', () => {
    const program = createProgram();
    program.exitOverride();
    program.parse(['d'], { from: 'user' });

    const options = extractOptions(program);
    expect(options.config).toBeUndefined();
    expect(options.output).toBeUndefined();
    expect(options.author).toBeUndefined();
    expect(options.from).toBeUndefined();
    expect(options.to).toBeUndefined();
    expect(options.repos).toBeUndefined();
  });
});

describe('CLI - validateDatePair', () => {
  let exitSpy: ReturnType<typeof vi.spyOn>;
  let stderrSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);
    stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    exitSpy.mockRestore();
    stderrSpy.mockRestore();
  });

  it('should pass when both -f and -t are provided', () => {
    const options: CLIOptions = { from: '2024-01-01', to: '2024-01-31' };
    expect(() => validateDatePair(options)).not.toThrow();
  });

  it('should pass when neither -f nor -t is provided', () => {
    const options: CLIOptions = {};
    expect(() => validateDatePair(options)).not.toThrow();
  });

  it('should error when -f is provided but -t is missing', () => {
    const options: CLIOptions = { from: '2024-01-01' };
    expect(() => validateDatePair(options)).toThrow();
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(stderrSpy).toHaveBeenCalledWith(
      expect.stringContaining('-f')
    );
  });

  it('should error when -t is provided but -f is missing', () => {
    const options: CLIOptions = { to: '2024-01-31' };
    expect(() => validateDatePair(options)).toThrow();
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(stderrSpy).toHaveBeenCalledWith(
      expect.stringContaining('-t')
    );
  });
});
