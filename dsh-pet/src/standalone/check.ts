/**
 * 独立模式体检（`--check`）：不 `apply`、不起窗口、不联网，只回答"为什么能/不能跑起来"。
 *
 * 为什么单独一份而不是复用路由：体检的价值恰恰在于**不启动宿主**（否则一跑就把桌宠窗口拉起来，
 * 排查"没出现"时反而多一个变量）。因此这里直接读插件自己的纯模块
 * （`host/config.ts` 的 readAllConfig/flattenPetList、`host/helper-process.ts` 的 Electron 解析），
 * 与插件内运行时读的是同一份配置与同一套解析规则。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { flattenPetList, readAllConfig } from '../host/config';
import {
  dshHomeDir,
  electronLandingDir,
  hasGraphicalDisplay,
  packageRoot,
  resolveElectronPath,
} from '../host/helper-process';
import type { StandaloneLogger } from './context';
import { configPathsFor, describePets, isDesktopVisible } from './options';

/** 包版本（读不到就 unknown）—— 体检报告与启动横幅共用 */
export function packageVersion(root: string): string {
  try {
    const parsed = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version?: unknown };
    return typeof parsed.version === 'string' ? parsed.version : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * 打印体检报告。
 * @param logger 输出目标
 * @returns 进程退出码：0 = 就绪；1 = 缺包内默认配置或配置读不出来
 */
export function runCheck(logger: StandaloneLogger): number {
  const home = dshHomeDir();
  const paths = configPathsFor(packageRoot, home);
  const electron = resolveElectronPath();
  const lines: string[] = [
    `Node            ${process.version}（${process.platform}-${process.arch}）`,
    `Plugin          dsh-pet@${packageVersion(packageRoot)}  ${packageRoot}`,
    `DSH_HOME        ${home}`,
    `User config     ${paths.userFile}${existsSync(paths.userFile) ? '' : ' (missing → using built-in default)'}`,
    `Pet pack dir    ${paths.petDir}${existsSync(paths.petDir) ? '' : ' (missing)'}`,
    `Default config  ${paths.defaultFile}${existsSync(paths.defaultFile) ? '' : '  ✗ missing'}`,
    `Electron        ${electron ?? `未发现（首次运行会下载到 ${electronLandingDir()}）`}`,
    `Display         ${hasGraphicalDisplay() ? 'yes' : 'no (desktop window skipped; for remote desktop/Xvfb set DSH_PET_DESKTOP_FORCE=1)'}`,
  ];

  const fail = (message: string): number => {
    for (const line of lines) logger.info(line);
    logger.error(message);
    return 1;
  };

  if (!existsSync(paths.defaultFile)) {
    return fail(
      'Cannot read the built-in default config: you are probably running the source directly (package root resolved to src/).' +
        'For standalone mode use the build output: npm run bundle, then node lib/standalone.js, or npm run standalone.',
    );
  }

  try {
    const merged = readAllConfig(paths);
    const entries = Object.keys(merged);
    lines.push(`Config entries  ${entries.length}: ${entries.join(', ') || '(none)'}`);
    for (const entry of entries) {
      const conf = merged[entry] ?? {};
      const pets = Array.isArray(conf.pets) ? (conf.pets as Record<string, unknown>[]) : [];
      const animations = conf.animations as { idle?: unknown[] } | undefined;
      const idle = Array.isArray(animations?.idle) ? animations.idle.length : 0;
      lines.push(`  Entry ${entry}: ${pets.length} pet(s)  ${describePets(pets)} | ${idle} idle animation(s)`);
    }
    const desktopVisible = flattenPetList(merged).filter(isDesktopVisible);
    lines.push(
      `桌面小窗        ${desktopVisible.length} 只${
        desktopVisible.length === 0
          ? '(display must be desktop or both, otherwise standalone mode has nothing to show)'
          : ''
      }`,
    );
    for (const line of lines) logger.info(line);
    logger.info('Result: config and Electron are ready; you can start it (npm run standalone).');
    return 0;
  } catch (error) {
    return fail(`Failed to read config: ${error instanceof Error ? error.message : String(error)}`);
  }
}
