// UI は Antigravity 担当。ここは build を通すための最小エントリ。
import { GACHA_2027 } from './data/gacha2027';

const app = document.querySelector<HTMLDivElement>('#app');
if (app) app.textContent = `${GACHA_2027.title}（UI準備中）`;
