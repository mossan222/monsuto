// Windows で cwd のドライブ文字が小文字(c:\)だと Vitest が二重に読み込まれて全テストが失敗するため、
// 実際の表記に揃えたパスで起動する。
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';

const cwd = realpathSync.native(process.cwd());
const vitest = join(cwd, 'node_modules', 'vitest', 'vitest.mjs');
const { status } = spawnSync(process.execPath, [vitest, 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
process.exit(status ?? 1);
