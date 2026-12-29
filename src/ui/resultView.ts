import { GACHA_2027 } from '../data/gacha2027';
import type { GachaState, HistoryEntry } from '../state/store';
import {
  ELEMENT_META,
  LIMITED_CHARACTERS,
  aggregateRandomOmake,
  escapeHtml,
  getCharacterTier,
  getOmakeName,
  getTierLabel,
  renderCharacterVisual,
  requireCharacter,
} from './catalog';

export interface ResultViewOptions {
  /** モーダルフッターから再抽選するコールバック */
  onPullAgain: (kind: 'single' | 'ten') => void;
}

type PanelTab = 'dex' | 'omake' | 'history';

/**
 * 結果モーダル（排出グリッド・ホシ玉・おまけ）と、
 * 簡易図鑑・獲得おまけ・直近履歴パネルを管理するビュー。
 */
export class ResultView {
  public readonly panelElement: HTMLElement;
  private readonly modalBackdrop: HTMLElement;
  private readonly options: ResultViewOptions;
  private readonly panelBody: HTMLElement;
  private readonly tabButtons: HTMLButtonElement[];

  private activeTab: PanelTab = 'dex';
  private latestState: GachaState | null = null;
  private lastOpenedEntry: HistoryEntry | null = null;

  constructor(options: ResultViewOptions) {
    this.options = options;

    // サイド／下部パネル
    this.panelElement = document.createElement('section');
    this.panelElement.className = 'collection-panel';
    this.panelElement.setAttribute('aria-label', '図鑑・おまけ・履歴');
    this.panelElement.innerHTML = `
      <div class="panel-tabs" role="tablist">
        <button type="button" class="panel-tab is-active" role="tab" data-tab="dex" aria-selected="true">限定図鑑</button>
        <button type="button" class="panel-tab" role="tab" data-tab="omake" aria-selected="false">獲得おまけ</button>
        <button type="button" class="panel-tab" role="tab" data-tab="history" aria-selected="false">直近履歴</button>
      </div>
      <div class="panel-body"></div>
    `;

    this.panelBody = this.panelElement.querySelector('.panel-body') as HTMLElement;
    this.tabButtons = Array.from(this.panelElement.querySelectorAll<HTMLButtonElement>('[data-tab]'));

    for (const btn of this.tabButtons) {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.tab as PanelTab | undefined;
        if (!nextTab) return;
        this.activeTab = nextTab;
        this.updateTabButtons();
        if (this.latestState) this.renderPanelBody(this.latestState);
      });
    }

    // 結果モーダル
    this.modalBackdrop = document.createElement('div');
    this.modalBackdrop.className = 'modal-backdrop';
    this.modalBackdrop.hidden = true;
    this.modalBackdrop.setAttribute('role', 'dialog');
    this.modalBackdrop.setAttribute('aria-modal', 'true');
    this.modalBackdrop.setAttribute('aria-label', 'ガチャ排出結果');
    document.body.appendChild(this.modalBackdrop);

    this.modalBackdrop.addEventListener('click', (event) => {
      if (event.target === this.modalBackdrop) {
        this.closeModal();
      }
    });

    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !this.modalBackdrop.hidden) {
        this.closeModal();
      }
    });
  }

  /** 排出結果モーダルを表示する */
  public showResult(entry: HistoryEntry): void {
    this.lastOpenedEntry = entry;
    const isTen = entry.outcome.kind === 'ten';
    const tenPullNum = entry.outcome.next.tenPullCount;
    const effectTags = this.buildEffectTags(entry);

    const hoshidamaHtml = this.buildHoshidamaSection(entry);
    const slotsHtml = entry.effect.slots
      .map((slot) => {
        const char = requireCharacter(slot.characterId);
        const tier = getCharacterTier(char);
        const meta = ELEMENT_META[char.element];
        const tierBadgeClass = `badge--${tier}`;
        return `
          <article class="result-card result-card--${tier}">
            ${renderCharacterVisual(char, isTen ? 'md' : 'lg')}
            <div class="result-card__info">
              <div class="result-card__badges">
                ${slot.isNew ? '<span class="badge badge--new">NEW</span>' : ''}
                <span class="badge ${tierBadgeClass}">${getTierLabel(tier)}</span>
              </div>
              <div class="result-card__name">${escapeHtml(char.name)}</div>
              <div class="result-card__sub">
                <span>${meta.label}属性</span>
                <span>★${char.rarity}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    const omakeHtml = this.buildOmakeSection(entry, tenPullNum);

    this.modalBackdrop.innerHTML = `
      <div class="result-modal">
        <header class="result-modal__header">
          <div class="result-modal__title-wrap">
            <h2 class="result-modal__title">
              <span>${isTen ? `10連結果（累計${tenPullNum}回目）` : 'シングル結果'}</span>
              <span class="history-seq">#${entry.seq}</span>
            </h2>
            <div class="result-modal__meta">
              <span>消費オーブ: ${entry.outcome.orbCost}個</span>
              ${effectTags}
            </div>
          </div>
          <button type="button" class="modal-close-icon" data-modal-close aria-label="閉じる">×</button>
        </header>

        <div class="result-modal__body">
          ${hoshidamaHtml}
          <div class="result-grid ${isTen ? 'result-grid--ten' : 'result-grid--single'}">
            ${slotsHtml}
          </div>
          ${omakeHtml}
        </div>

        <footer class="result-modal__footer">
          <button type="button" class="modal-btn modal-btn--close" data-modal-close>閉じる</button>
          <button
            type="button"
            class="modal-btn ${isTen ? 'modal-btn--secondary' : 'modal-btn--primary'}"
            data-pull-again="single"
          >
            もう1回 シングル
          </button>
          <button
            type="button"
            class="modal-btn ${isTen ? 'modal-btn--primary' : 'modal-btn--secondary'}"
            data-pull-again="ten"
          >
            もう1回 10連
          </button>
        </footer>
      </div>
    `;

    this.modalBackdrop.hidden = false;

    for (const closeBtn of this.modalBackdrop.querySelectorAll('[data-modal-close]')) {
      closeBtn.addEventListener('click', () => this.closeModal());
    }
    for (const pullBtn of this.modalBackdrop.querySelectorAll<HTMLButtonElement>('[data-pull-again]')) {
      pullBtn.addEventListener('click', () => {
        const kind = pullBtn.dataset.pullAgain === 'single' ? 'single' : 'ten';
        this.options.onPullAgain(kind);
      });
    }

    const body = this.modalBackdrop.querySelector('.result-modal__body');
    if (body) body.scrollTop = 0;
  }

  /** 結果モーダルを閉じる */
  public closeModal(): void {
    this.modalBackdrop.hidden = true;
    this.lastOpenedEntry = null;
  }

  /** モーダルが開いているか返す */
  public isModalOpen(): boolean {
    return !this.modalBackdrop.hidden && this.lastOpenedEntry !== null;
  }

  /** サイドパネル（図鑑・おまけ・履歴）を最新状態で再描画する */
  public renderPanel(state: GachaState): void {
    this.latestState = state;
    this.renderPanelBody(state);
  }

  private updateTabButtons(): void {
    for (const btn of this.tabButtons) {
      const isActive = btn.dataset.tab === this.activeTab;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    }
  }

  private renderPanelBody(state: GachaState): void {
    if (this.activeTab === 'dex') {
      this.renderDexTab(state);
    } else if (this.activeTab === 'omake') {
      this.renderOmakeTab(state);
    } else {
      this.renderHistoryTab(state);
    }
  }

  private renderDexTab(state: GachaState): void {
    const ownedLimitedCount = LIMITED_CHARACTERS.filter((c) => (state.collection[c.id] ?? 0) > 0).length;
    const totalLimitedUnits = LIMITED_CHARACTERS.reduce((sum, c) => sum + (state.collection[c.id] ?? 0), 0);

    const permanentCount = GACHA_2027.characters
      .filter((c) => c.availability === 'permanent' && c.rarity >= 5)
      .reduce((sum, c) => sum + (state.collection[c.id] ?? 0), 0);
    const star4Count = GACHA_2027.characters
      .filter((c) => c.rarity === 4)
      .reduce((sum, c) => sum + (state.collection[c.id] ?? 0), 0);

    const cardsHtml = LIMITED_CHARACTERS.map((char) => {
      const count = state.collection[char.id] ?? 0;
      const tier = getCharacterTier(char);
      const isOwned = count > 0;
      return `
        <div class="dex-card dex-card--${tier} ${isOwned ? 'is-owned' : 'is-unowned'}">
          ${renderCharacterVisual(char, 'sm')}
          <div class="dex-card__info">
            <div class="dex-card__name" title="${escapeHtml(char.name)}">${escapeHtml(char.name)}</div>
            <div class="dex-card__meta">
              <span>${ELEMENT_META[char.element].label} / ${getTierLabel(tier)}</span>
              <span class="dex-count ${isOwned ? '' : 'dex-count--zero'}">${isOwned ? `×${count}` : '未所持'}</span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    this.panelBody.innerHTML = `
      <div class="panel-summary">
        <span>限定コンプ: <strong>${ownedLimitedCount} / ${LIMITED_CHARACTERS.length}</strong></span>
        <span>限定累計: <strong>${totalLimitedUnits}体</strong></span>
      </div>
      <div class="dex-grid">${cardsHtml}</div>
      <div class="dex-other-summary">
        <span class="dex-other-pill">恒常★5-6 累計: <strong>${permanentCount}体</strong></span>
        <span class="dex-other-pill">★4 累計: <strong>${star4Count}体</strong></span>
      </div>
    `;
  }

  private renderOmakeTab(state: GachaState): void {
    const goldCards = GACHA_2027.goldOmake.items
      .map((item) => {
        const got = state.goldOmakeIds.includes(item.id) || (state.omakeInventory[item.id] ?? 0) > 0;
        return `
          <div class="gold-omake-item ${got ? 'is-got' : ''}">
            <span class="gold-omake-item__status">${got ? '✓ 獲得済み' : '未獲得（5・10回目10連）'}</span>
            <strong>${escapeHtml(item.name)}</strong>
          </div>
        `;
      })
      .join('');

    const invRows = GACHA_2027.omake.items
      .map((item) => {
        const count = state.omakeInventory[item.id] ?? 0;
        return `
          <div class="omake-inv-row">
            <span>${escapeHtml(item.name)}</span>
            <span class="omake-inv-row__count">×${count.toLocaleString('ja-JP')}</span>
          </div>
        `;
      })
      .join('');

    this.panelBody.innerHTML = `
      <div class="panel-summary">
        <span>金の新春おまけ</span>
        <strong>${state.goldOmakeIds.length} / ${GACHA_2027.goldOmake.items.length}</strong>
      </div>
      <div class="gold-omake-box">${goldCards}</div>
      <div class="omake-group__label">通常おまけ・単発おまけ 累計所持数</div>
      <div class="omake-inv-list">${invRows}</div>
    `;
  }

  private renderHistoryTab(state: GachaState): void {
    if (state.history.length === 0) {
      this.panelBody.innerHTML = '<p class="empty-note">まだガチャ履歴がありません。引っ張るかボタンで回してみましょう！</p>';
      return;
    }

    const recent = [...state.history].reverse().slice(0, 40);
    const rowsHtml = recent
      .map((entry) => {
        const isTen = entry.outcome.kind === 'ten';
        const star5Plus = entry.outcome.characterIds.filter((id) => requireCharacter(id).rarity >= 5).length;
        const limitedCount = entry.outcome.characterIds.filter(
          (id) => requireCharacter(id).availability === 'limited',
        ).length;
        const hasPickup = entry.outcome.characterIds.some((id) => requireCharacter(id).isPickup);
        const hasHoshi = entry.outcome.hoshidama.length > 0;
        const hasKyupiin = entry.outcome.hoshidama.some((h) => h.isKyupiin);
        const hasGold = entry.outcome.omake.gold !== null;

        return `
          <button type="button" class="history-row" data-history-seq="${entry.seq}">
            <div class="history-row__main">
              <span class="history-seq">#${entry.seq}</span>
              <span class="history-kind">${isTen ? `10連(${entry.outcome.next.tenPullCount}回目)` : '単発'}</span>
              <div class="history-tags">
                ${hasPickup ? '<span class="mini-tag mini-tag--pickup">サーティーン</span>' : ''}
                ${limitedCount > 0 ? `<span class="mini-tag mini-tag--limited">限定×${limitedCount}</span>` : ''}
                ${star5Plus > 0 && limitedCount === 0 ? `<span class="mini-tag mini-tag--limited">★5-6×${star5Plus}</span>` : ''}
                ${hasHoshi ? `<span class="mini-tag mini-tag--hoshi">${hasKyupiin ? 'ホシ玉キュピーン' : 'ホシ玉'}</span>` : ''}
                ${hasGold ? '<span class="mini-tag mini-tag--gold">金おまけ</span>' : ''}
              </div>
            </div>
            <span class="history-seq">詳細 ▸</span>
          </button>
        `;
      })
      .join('');

    this.panelBody.innerHTML = `
      <div class="panel-summary">
        <span>直近履歴（最新40件）</span>
        <strong>累計 ${state.history.length}回</strong>
      </div>
      <div class="history-list">${rowsHtml}</div>
    `;

    const entryMap = new Map(recent.map((e) => [e.seq, e]));
    for (const row of this.panelBody.querySelectorAll<HTMLButtonElement>('[data-history-seq]')) {
      row.addEventListener('click', () => {
        const seq = Number(row.dataset.historySeq);
        const entry = entryMap.get(seq);
        if (entry) this.showResult(entry);
      });
    }
  }

  private buildEffectTags(entry: HistoryEntry): string {
    const tags: string[] = [];
    if (entry.effect.effect === 'pickup_confirm') {
      tags.push('<span class="mini-tag mini-tag--pickup">サーティーン確定</span>');
    } else if (entry.effect.effect === 'limited_confirm') {
      tags.push('<span class="mini-tag mini-tag--limited">限定確定</span>');
    }
    if (entry.effect.newIndexes.length > 0) {
      tags.push(`<span class="mini-tag mini-tag--limited">初ゲ ${entry.effect.newIndexes.length}</span>`);
    }
    if (entry.outcome.hoshidama.length > 0) {
      const hasKyupiin = entry.outcome.hoshidama.some((h) => h.isKyupiin);
      tags.push(`<span class="mini-tag mini-tag--hoshi">${hasKyupiin ? 'ホシ玉キュピーン!!' : 'ホシ玉発動'}</span>`);
    }
    return tags.join('');
  }

  private buildHoshidamaSection(entry: HistoryEntry): string {
    if (entry.outcome.hoshidama.length === 0) return '';

    return entry.outcome.hoshidama
      .map((bonus, i) => {
        const effectSlot = entry.effect.hoshidama[i];
        const char = requireCharacter(bonus.characterId);
        const tier = getCharacterTier(char);
        const meta = ELEMENT_META[char.element];
        const isKyupiin = bonus.isKyupiin || effectSlot?.effect === 'hoshidama_kyupiin';
        return `
          <section class="hoshi-result-section ${isKyupiin ? 'is-kyupiin' : ''}">
            <div class="hoshi-result-section__head">
              <span>${isKyupiin ? '🌈 ホシ玉ガチャ（キュピーン!! 限定確定）' : '★ ホシ玉ガチャ発動（★5-6確定）'}</span>
            </div>
            <article class="result-card result-card--${tier}">
              ${renderCharacterVisual(char, 'md')}
              <div class="result-card__info">
                <div class="result-card__badges">
                  ${isKyupiin ? '<span class="badge badge--kyupiin">キュピーン!!</span>' : '<span class="badge badge--limited">ホシ玉確定</span>'}
                  ${effectSlot?.isNew ? '<span class="badge badge--new">NEW</span>' : ''}
                  <span class="badge badge--${tier}">${getTierLabel(tier)}</span>
                </div>
                <div class="result-card__name">${escapeHtml(char.name)}</div>
                <div class="result-card__sub">
                  <span>${meta.label}属性</span>
                  <span>★${char.rarity}</span>
                </div>
              </div>
            </article>
          </section>
        `;
      })
      .join('');
  }

  private buildOmakeSection(entry: HistoryEntry, tenPullNum: number): string {
    const { fixed, random, gold } = entry.outcome.omake;
    const isSingle = entry.outcome.kind === 'single';
    const aggregatedRandom = aggregateRandomOmake(random);

    const goldHtml = gold
      ? `
        <div class="gold-omake-banner">
          <div>
            <div class="gold-omake-banner__label">🎉 金の新春おまけ（10連 累計${tenPullNum}回目特典）</div>
            <div class="gold-omake-banner__name">${escapeHtml(getOmakeName(gold))}</div>
          </div>
          <span class="badge badge--new">獲得！</span>
        </div>
      `
      : '';

    const fixedHtml =
      fixed.length > 0
        ? `
          <div>
            <div class="omake-group__label">固定おまけ</div>
            <div class="omake-chips">
              ${fixed
                .map(
                  (grant) =>
                    `<span class="omake-chip omake-chip--fixed">${escapeHtml(getOmakeName(grant.itemId))}<span class="omake-chip__count">×${grant.count}</span></span>`,
                )
                .join('')}
            </div>
          </div>
        `
        : '';

    // Phase 1仕様: 単発ガチャのおまけも omake.random (1個) に入る
    const randomHtml =
      aggregatedRandom.length > 0
        ? `
          <div>
            <div class="omake-group__label">${isSingle ? '単発おまけ（1個）' : `ランダムおまけ（${random.length}個）`}</div>
            <div class="omake-chips">
              ${aggregatedRandom
                .map(
                  (item) =>
                    `<span class="omake-chip">${escapeHtml(item.name)}${item.count > 1 ? `<span class="omake-chip__count">×${item.count}</span>` : ''}</span>`,
                )
                .join('')}
            </div>
          </div>
        `
        : '';

    if (!goldHtml && !fixedHtml && !randomHtml) return '';

    return `
      <section class="omake-section">
        <h3 class="omake-section__title">獲得おまけ</h3>
        ${goldHtml}
        ${fixedHtml}
        ${randomHtml}
      </section>
    `;
  }
}
