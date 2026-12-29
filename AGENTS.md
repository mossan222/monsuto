\# AGENTS.md - 2027新春 超・獣神祭 ガチャシミュレーター



本ファイルは \*\*Claude Code\*\* と \*\*Antigravity\*\* の共通仕様書（Single Source of Truth）である。

両ツールは作業前に必ず本ファイルを読み込み、役割境界・仕様・完了条件を厳守すること。



\---



\## 1. プロジェクト概要・技術スタック



\- \*\*目的\*\*: モンスト「新春！特別おまけ付き 超・獣神祭（2027年1月）」の確率検証・演出体験用Webシミュレーター

\- \*\*技術スタック\*\*: Vite + TypeScript（フレームワークなしのVanilla TS + CSS + Canvas）+ Vitest

\- \*\*公開想定\*\*: Vercel等の静的ホスティング（PC・スマホ両対応）

\- \*\*アセット方針\*\*: 外部画像URLには依存しない。属性カラー・レアリティ枠・CSS/SVG/Canvas演出でリッチに表現し、後から画像を差し替えやすいデータ構造にする。



\---



\## 2. 役割分担とファイル編集権限（厳守）



| 担当ツール | 責務 | 編集許可範囲 | 禁止事項 |

|---|---|---|---|

| \*\*Claude Code\*\* | データ定義、抽選エンジン、ホシ玉・おまけ計算、演出決定ロジック、モンテカルロ試算、状態管理、自動テスト | `src/data/`<br>`src/engine/`<br>`src/state/`<br>`tests/`<br>設定ファイル（`package.json`, `tsconfig.json`, `vite.config.ts`） | UIレイアウトやCSSアニメーションの作り込み |

| \*\*Antigravity\*\* | ガチャ画面UI、引っ張り操作、確定演出、結果モーダル、統計パネル表示、効果音、レスポンシブ調整 | `src/ui/`<br>`src/styles/`<br>`src/main.ts`<br>`index.html`<br>`public/` | `src/engine/` の抽選・確率ロジックの改変（呼び出し専用） |



\- UI実装中に `src/engine/` の仕様不足やバグを見つけた場合、Antigravityはロジックを勝手に書き換えず、症状と必要なインターフェースを報告すること。

\- 両ツールを同時に起動して同一リポジトリを編集しない。必ずフェーズ単位でテスト通過・Gitコミットしてから引き継ぐ。



\---



\## 3. ディレクトリ構成



```text

.

├── AGENTS.md

├── CLAUDE.md

├── index.html

├── src/

│   ├── data/

│   │   └── gacha2027.ts        # キャラ一覧・確率・おまけ定義（1/1 0:00に数値のみ更新）

│   ├── engine/

│   │   ├── rng.ts              # 単発/10連抽選、ホシ玉、おまけ、金の新春おまけ（純粋関数）

│   │   ├── effectResolver.ts   # 抽選結果から確定演出・止まる演出を逆算決定

│   │   └── monteCarlo.ts       # ターゲット出るまで周回・N回試行の確率分布計算

│   ├── state/

│   │   └── store.ts            # 所持/消費オーブ、課金額換算、ホシ玉、図鑑、履歴管理

│   ├── ui/

│   │   ├── pullStage.ts        # 引っ張り操作＆演出ステージ（Canvas/CSS）

│   │   ├── resultView.ts       # 排出結果グリッド・おまけ獲得表示・初ゲ演出

│   │   ├── analyticsView.ts    # 統計・課金額換算・モンテカルロ結果表示・戦績シェア

│   │   └── audio.ts            # Web Audio APIによる軽量効果音（ミュート対応）

│   ├── styles/

│   │   └── main.css

│   └── main.ts

└── tests/

&#x20;   ├── rng.test.ts             # 10万連収束テスト、ホシ玉、金おまけ重複なし検証

&#x20;   └── monteCarlo.test.ts      # 統計計算の整合性テスト

