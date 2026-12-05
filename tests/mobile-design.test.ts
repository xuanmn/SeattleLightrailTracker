import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { HeaderComponent } from '../src/components/Header';
import { StationPickerModal } from '../src/components/StationPickerModal';
import { FaqModal } from '../src/components/FaqModal';
import { SettingsModal } from '../src/components/SettingsModal';
import { StationCardComponent } from '../src/components/StationCard';
import { Station } from '../src/types/transit';

describe('Mobile Frontend Design & UX Specifications', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders responsive mobile labels and icons on Header action buttons', () => {
    const header = new HeaderComponent('line-1', {
      onMapClick: () => {},
      onFaqClick: () => {},
      onSettingsClick: () => {},
      onLineChange: () => {},
    });

    const el = header.getElement();
    const mapBtn = el.querySelector('.header-map-btn') as HTMLButtonElement;
    expect(mapBtn).not.toBeNull();
    expect(mapBtn.querySelector('.header-btn-label-desktop')?.textContent).toBe('Link Map');
    expect(mapBtn.querySelector('.header-btn-label-mobile')?.textContent).toBe('Map');

    const faqBtn = el.querySelector('.header-faq-btn') as HTMLButtonElement;
    expect(faqBtn).not.toBeNull();
    expect(faqBtn.querySelector('.header-btn-label-desktop')?.textContent).toBe('Transit Guide & FAQ');
    expect(faqBtn.querySelector('.header-btn-label-mobile')?.textContent).toBe('Guide');
  });

  it('supports swipe-to-dismiss on modal headers without visual drag handle indicators', () => {
    new StationPickerModal({
      onTogglePin: () => {},
      isStationPinned: () => false,
    });
    new FaqModal();
    const settings = new SettingsModal({
      onSettingsSaved: () => {},
    });

    const dragHandles = document.querySelectorAll('.modal-drag-handle');
    expect(dragHandles.length).toBe(0);

    // Open settings modal and test swipe down on header
    settings.open();
    const settingsOverlay = document.querySelectorAll('.modal-overlay')[2] as HTMLElement;
    expect(settingsOverlay.classList.contains('open')).toBe(true);

    const header = settingsOverlay.querySelector('.modal-header') as HTMLElement;
    expect(header).not.toBeNull();

    const touch = (y: number) =>
      ({
        identifier: 0,
        target: header,
        clientX: 100,
        clientY: y,
        pageX: 100,
        pageY: y,
      } as unknown as Touch);

    // Swipe down 120px on modal header (exceeds 80px threshold)
    header.dispatchEvent(
      new TouchEvent('touchstart', {
        bubbles: true,
        cancelable: true,
        touches: [touch(50)],
        changedTouches: [touch(50)],
      })
    );

    header.dispatchEvent(
      new TouchEvent('touchmove', {
        bubbles: true,
        cancelable: true,
        touches: [touch(180)],
        changedTouches: [touch(180)],
      })
    );

    header.dispatchEvent(
      new TouchEvent('touchend', {
        bubbles: true,
        cancelable: true,
        touches: [],
        changedTouches: [touch(180)],
      })
    );

    expect(settingsOverlay.classList.contains('open')).toBe(false);
  });

  it('supports real-time search filtering in StationPickerModal for fast mobile station discovery', () => {
    const picker = new StationPickerModal({
      onTogglePin: () => {},
      isStationPinned: () => false,
    });

    picker.open('line-1');

    const searchInput = document.querySelector('.picker-search-input') as HTMLInputElement;
    expect(searchInput).not.toBeNull();

    // Type "westlake" into search input
    searchInput.value = 'westlake';
    searchInput.dispatchEvent(new Event('input'));

    const visibleRows = document.querySelectorAll('.picker-station-row');
    expect(visibleRows.length).toBe(1);
    expect(visibleRows[0].textContent).toContain('Westlake');

    // Search for Pinehurst by street address
    searchInput.value = '13110 5th Ave';
    searchInput.dispatchEvent(new Event('input'));
    const addressRows = document.querySelectorAll('.picker-station-row');
    expect(addressRows.length).toBe(1);
    expect(addressRows[0].textContent).toContain('Pinehurst');

    // Search for Pinehurst by zip code
    searchInput.value = '98125';
    searchInput.dispatchEvent(new Event('input'));
    const zipRows = document.querySelectorAll('.picker-station-row');
    expect(zipRows.length).toBe(1);
    expect(zipRows[0].textContent).toContain('Pinehurst');

    // Clear search
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input'));
    const allRows = document.querySelectorAll('.picker-station-row');
    expect(allRows.length).toBeGreaterThan(1);
  });

  it('renders thumb-friendly directional segmented controls on StationCard', () => {
    const mockStation: Station = {
      id: 'westlake',
      name: 'Westlake',
      lines: ['line-1'],
      platforms: {
        northbound: { stopId: '1', cardinalDirection: 'Northbound', terminalDestination: 'Lynnwood' },
        southbound: { stopId: '2', cardinalDirection: 'Southbound', terminalDestination: 'Federal Way' },
      },
    };

    const card = new StationCardComponent(mockStation, false, false, {
      onTogglePin: () => {},
    });

    const el = card.getElement();
    const segmented = el.querySelector('.direction-segmented-control');
    expect(segmented).not.toBeNull();

    const segmentBtns = segmented?.querySelectorAll('.direction-segment-btn');
    expect(segmentBtns?.length).toBe(3); // Both, North, South
  });

  it('shows the full station list (not stale search results) when the picker is reopened', () => {
    const picker = new StationPickerModal({
      onTogglePin: () => {},
      isStationPinned: () => false,
    });

    picker.open('line-1');
    const searchInput = document.querySelector('.picker-search-input') as HTMLInputElement;
    searchInput.value = 'westlake';
    searchInput.dispatchEvent(new Event('input'));
    picker.close();

    picker.open('line-1');

    expect(searchInput.value).toBe('');
    expect(document.querySelectorAll('.picker-station-row').length).toBeGreaterThan(1);
  });

  it('replaces the loading skeleton with an explicit message when live data is unavailable', () => {
    const mockStation: Station = {
      id: 'westlake',
      name: 'Westlake',
      lines: ['line-1'],
      platforms: {
        northbound: { stopId: '1', cardinalDirection: 'Northbound', terminalDestination: 'Lynnwood' },
        southbound: { stopId: '2', cardinalDirection: 'Southbound', terminalDestination: 'Federal Way' },
      },
    };
    const card = new StationCardComponent(mockStation, false, false, { onTogglePin: () => {} });

    card.setUnavailable();

    const el = card.getElement();
    expect(el.querySelectorAll('.skeleton-row').length).toBe(0);
    expect(el.textContent).toContain('Live data unavailable');
  });

  it('preserves native mobile pull-to-refresh without overscroll-behavior-y: none on root html', async () => {
    // @ts-ignore vite raw import
    const themeCss = (await import('../src/styles/theme.css?raw')).default as string;
    
    // Ensure overscroll-behavior-y: none is not set on html, which breaks mobile pull-to-refresh
    expect(themeCss).not.toMatch(/html\s*\{[^}]*overscroll-behavior-y:\s*none/);
  });

  it('displays verified, accurate Sound Transit fares, tapping rules, and regional guides in FaqModal', () => {
    const faq = new FaqModal();
    faq.open();

    const text = document.body.textContent || '';
    // Verified Flat Fare
    expect(text).toContain('$3.00');
    // Verified Tap Rule (no tap off)
    expect(text).toContain('do NOT need to tap off');
    // Verified Free Youth
    expect(text).toContain('Youth (18 & under): Free');
    // Verified 2 Line Crosslake Guide & standardized travel time
    expect(text).toContain('Downtown Redmond');
    expect(text).toContain('~40–45 min');
    // Verified Security Contact
    expect(text).toContain('206-398-5268');
  });

  it('displays verified Sound Transit pet and service animal policy in FaqModal', () => {
    const faq = new FaqModal();
    faq.open();

    const text = document.body.textContent || '';
    expect(text).toContain('Pets & Service Animals');
    expect(text).toContain('Americans with Disabilities Act');
    expect(text).toContain('leashed, well-behaved');
    expect(text).toContain('Aggressive animals are never allowed');
    expect(text).toContain('carrier');
    expect(text).toContain('cleaning up after your pet');
    expect(text).toContain('block seating or passenger movement');
    expect(text).toContain('Pet travel is not guaranteed');
  });

  it('renders FaqModal with dedicated full-screen mobile classes', () => {
    const faq = new FaqModal();
    faq.open();

    const overlay = document.querySelector('.faq-modal-overlay');
    expect(overlay).not.toBeNull();

    const container = document.querySelector('.faq-modal-container');
    expect(container).not.toBeNull();
  });

  it('prevents mobile background flicker when opening Transit Guide FaqModal', () => {
    const faqCss = readFileSync(process.cwd() + '/src/styles/faq.css', 'utf-8');

    // Mobile media query must disable backdrop-filter on .modal-overlay.faq-modal-overlay with compound specificity
    expect(faqCss).toMatch(/@media\s*\([^)]*max-width:\s*768px[^)]*\)[\s\S]*?\.modal-overlay\.faq-modal-overlay[\s\S]*?backdrop-filter:\s*none/);
    expect(faqCss).toContain('.modal-container.faq-modal-container');
  });

  it('renders actionable phone/SMS links, semantic accordion details, and tip badges', () => {
    const faq = new FaqModal();
    faq.open();

    // Actionable contact links
    const telLink = document.querySelector('a[href="tel:2063985268"]');
    const smsLink = document.querySelector('a[href="sms:2063985268"]');
    const lostFoundLink = document.querySelector('a[href="tel:2065533000"]');
    const emergency911Link = document.querySelector('a[href="tel:911"]');

    expect(telLink).not.toBeNull();
    expect(smsLink).not.toBeNull();
    expect(lostFoundLink).not.toBeNull();
    expect(emergency911Link).toBeNull();
    expect(lostFoundLink?.closest('.faq-action-btns')).not.toBeNull();

    // Direct official service alerts and rules & etiquette links
    const alertsLink = document.querySelector('a[href="https://www.soundtransit.org/ride-with-us/service-alerts"]');
    expect(alertsLink).not.toBeNull();
    const rulesLink = document.querySelector('a[href="https://www.soundtransit.org/ride-with-us/know-before-you-go/rules-etiquette"]');
    expect(rulesLink).not.toBeNull();

    // Semantic accordion details and summary
    const accordions = document.querySelectorAll('details.faq-item');
    expect(accordions.length).toBeGreaterThan(0);
    const summary = document.querySelector('details.faq-item summary.faq-q');
    expect(summary).not.toBeNull();

    // Visual tip badges
    const tipBadges = document.querySelectorAll('.faq-tip-badge, .faq-badge-tip, .route-badge');
    expect(tipBadges.length).toBeGreaterThan(0);
  });

  it('ensures modal footer has seamless background and mobile safe-area padding without box color cutoffs', () => {
    const modalCss = readFileSync(process.cwd() + '/src/styles/modal.css', 'utf-8');

    // Ensure .modal-footer does not have dark rgba(0, 0, 0, 0.2) background creating a jarring box cut off
    expect(modalCss).not.toMatch(/\.modal-footer\s*\{[^}]*background:\s*rgba\(0,\s*0,\s*0,\s*0\.2\)/);

    // Ensure mobile .modal-footer includes env(safe-area-inset-bottom) padding
    expect(modalCss).toMatch(/\.modal-footer\s*\{[^}]*env\(safe-area-inset-bottom\)/);
  });

  it('prevents iOS search input auto-zoom, enforces dynamic viewport & full safe-area insets, and avoids sticky hover on touch devices', () => {
    const themeCss = readFileSync(process.cwd() + '/src/styles/theme.css', 'utf-8');
    const layoutCss = readFileSync(process.cwd() + '/src/styles/layout.css', 'utf-8');
    const boardCss = readFileSync(process.cwd() + '/src/styles/board.css', 'utf-8');
    const alertsCss = readFileSync(process.cwd() + '/src/styles/alerts.css', 'utf-8');
    const pickerCss = readFileSync(process.cwd() + '/src/styles/picker.css', 'utf-8');
    const settingsCss = readFileSync(process.cwd() + '/src/styles/settings.css', 'utf-8');
    const faqCss = readFileSync(process.cwd() + '/src/styles/faq.css', 'utf-8');
    const modalCss = readFileSync(process.cwd() + '/src/styles/modal.css', 'utf-8');
    const mapCss = readFileSync(process.cwd() + '/src/styles/map.css', 'utf-8');

    // Picker search input must be >= 1rem (16px) so iOS Safari does not auto-zoom on focus,
    // and mobile departure list must declare a vh fallback before 55dvh
    expect(pickerCss).toMatch(/\.picker-search-input\s*\{[^}]*font-size:\s*1rem/);
    expect(pickerCss).toMatch(/max-height:\s*55vh;\s*max-height:\s*55dvh;/);

    // Root uses scroll-padding-top for sticky header clearance (with taller mobile --header-height), 100dvh, and overflow-x: clip
    expect(themeCss).toMatch(/html\s*\{[^}]*scroll-padding-top:[^;]*var\(--header-height\)[^;]*env\(safe-area-inset-top/);
    expect(themeCss).toMatch(/@media\s*\(max-width:\s*768px\)[\s\S]*?:root\s*\{[^}]*--header-height:\s*108px/);
    expect(themeCss).toMatch(/body\s*\{[^}]*min-height:\s*100dvh/);
    expect(themeCss).toMatch(/body\s*\{[^}]*overflow-x:\s*clip/);

    // Layout uses 100dvh and respects left/right/bottom safe-area insets on mobile
    expect(layoutCss).toMatch(/#app\s*\{[^}]*min-height:\s*100dvh/);
    expect(layoutCss).toMatch(/\.app-container\s*\{[^}]*env\(safe-area-inset-left/);
    expect(layoutCss).toMatch(/\.main-content\s*\{[^}]*env\(safe-area-inset-bottom/);

    // Every non-scrollbar :hover selector across all stylesheets must be gated inside @media (hover: hover)
    const findUngatedHoverSelectors = (css: string): string[] => {
      const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
      const ungated: string[] = [];
      let depth = 0;
      const hoverMediaDepths: number[] = [];
      let buffer = '';

      for (let i = 0; i < stripped.length; i++) {
        const ch = stripped[i];
        if (ch === '{') {
          const prelude = buffer.trim();
          buffer = '';
          depth++;
          if (/^@media\b[^{]*hover:\s*hover/.test(prelude)) {
            hoverMediaDepths.push(depth);
          } else if (
            prelude.includes(':hover') &&
            !prelude.includes('::-webkit-scrollbar') &&
            hoverMediaDepths.length === 0
          ) {
            ungated.push(prelude);
          }
        } else if (ch === '}') {
          if (hoverMediaDepths[hoverMediaDepths.length - 1] === depth) {
            hoverMediaDepths.pop();
          }
          depth = Math.max(0, depth - 1);
          buffer = '';
        } else if (ch === ';') {
          buffer = '';
        } else {
          buffer += ch;
        }
      }

      return ungated;
    };

    for (const [name, css] of [
      ['theme.css', themeCss],
      ['layout.css', layoutCss],
      ['board.css', boardCss],
      ['alerts.css', alertsCss],
      ['picker.css', pickerCss],
      ['settings.css', settingsCss],
      ['faq.css', faqCss],
      ['modal.css', modalCss],
      ['map.css', mapCss],
    ] as const) {
      expect(findUngatedHoverSelectors(css), `${name} has un-gated :hover selectors`).toEqual([]);
    }

    // Coarse-pointer (touch) ergonomics >= 44px target rules present across interactive stylesheets
    expect(layoutCss).toMatch(/@media\s*\(pointer:\s*coarse\)[\s\S]*?\.header-text-btn::after\s*\{[^}]*inset:\s*-5px\s+0/);
    expect(layoutCss).toMatch(/@media\s*\(pointer:\s*coarse\)[\s\S]*?\.icon-btn::after\s*\{[^}]*inset:\s*-5px;/);
    expect(boardCss).toMatch(/@media\s*\(pointer:\s*coarse\)[\s\S]*?\.direction-segment-btn[\s\S]*?min-height:\s*44px/);
    expect(boardCss).toMatch(/@media\s*\(pointer:\s*coarse\)[\s\S]*?\.empty-dashboard-btn[\s\S]*?min-height:\s*44px/);
    expect(boardCss).toMatch(/@media\s*\(pointer:\s*coarse\)[\s\S]*?\.star-btn\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px/);
    expect(alertsCss).toMatch(/@media\s*\(pointer:\s*coarse\)[\s\S]*?min-height:\s*44px/);
    expect(pickerCss).toMatch(/@media\s*\(pointer:\s*coarse\)[\s\S]*?min-height:\s*44px/);
    expect(settingsCss).toMatch(/@media\s*\(pointer:\s*coarse\)/);
    expect(faqCss).toMatch(/@media\s*\(pointer:\s*coarse\)[\s\S]*?\.faq-action-btn[\s\S]*?min-height:\s*44px/);
    expect(mapCss).toMatch(/@media\s*\(pointer:\s*coarse\)[\s\S]*?\.map-official-link::after/);
  });

  it('prevents mobile horizontal overflow in root, header padding, grid tracks, picker rows, and full-screen modals while preserving sticky header & modal scroll lock', () => {
    const themeCss = readFileSync(process.cwd() + '/src/styles/theme.css', 'utf-8');
    const layoutCss = readFileSync(process.cwd() + '/src/styles/layout.css', 'utf-8');
    const boardCss = readFileSync(process.cwd() + '/src/styles/board.css', 'utf-8');
    const modalCss = readFileSync(process.cwd() + '/src/styles/modal.css', 'utf-8');
    const pickerCss = readFileSync(process.cwd() + '/src/styles/picker.css', 'utf-8');
    const faqCss = readFileSync(process.cwd() + '/src/styles/faq.css', 'utf-8');
    const mapCss = readFileSync(process.cwd() + '/src/styles/map.css', 'utf-8');

    const extractBlocks = (css: string, headerRe: RegExp): string => {
      const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
      const globalRe = new RegExp(headerRe.source, headerRe.flags.includes('g') ? headerRe.flags : `${headerRe.flags}g`);
      const chunks: string[] = [];
      let match: RegExpExecArray | null;
      while ((match = globalRe.exec(stripped)) !== null) {
        let idx = match.index + match[0].length;
        let depth = 1;
        const start = idx;
        while (idx < stripped.length && depth > 0) {
          if (stripped[idx] === '{') depth++;
          else if (stripped[idx] === '}') depth--;
          idx++;
        }
        chunks.push(stripped.slice(start, idx - 1));
      }
      return chunks.join('\n');
    };

    const extractSelectorBlocks = (css: string, selector: RegExp): string =>
      extractBlocks(css, new RegExp(`(?:^|[{},;])\\s*(?:${selector.source})\\s*(?:,[^{;]*)?\\{`, selector.flags));

    const stripNestedAtRules = (css: string): string => {
      const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
      let out = '';
      for (let i = 0; i < stripped.length; i++) {
        if (stripped[i] === '@' && /^@(?:media|container|supports)\b/.test(stripped.slice(i))) {
          const brace = stripped.indexOf('{', i);
          if (brace === -1) break;
          let depth = 1;
          let idx = brace + 1;
          while (idx < stripped.length && depth > 0) {
            if (stripped[idx] === '{') depth++;
            else if (stripped[idx] === '}') depth--;
            idx++;
          }
          i = idx - 1;
          continue;
        }
        out += stripped[i];
      }
      return out;
    };

    // Both html and body clip horizontal spillover without fixed html height.
    // Modal scroll lock puts overflow: hidden ONLY on html.modal-open (not body.modal-open)
    // so body never becomes a nested scroll container that detaches sticky .app-header mid-scroll.
    const topLevelThemeCss = stripNestedAtRules(themeCss);
    const htmlRule = extractSelectorBlocks(topLevelThemeCss, /html/);
    expect(htmlRule).toMatch(/overflow-x:\s*clip/);
    expect(htmlRule).toMatch(/min-height:\s*100%/);
    expect(htmlRule).not.toMatch(/(?:^|[\s;])height:\s*100%/);
    expect(extractSelectorBlocks(topLevelThemeCss, /body/)).toMatch(/overflow-x:\s*clip/);
    const topLevelModalCss = stripNestedAtRules(modalCss);
    const bodyModalOpenTouchSelector =
      /(?:html(?:\.[-\w]+)?\s*(?:>\s*)?)?body\.modal-open|html\.modal-open\s*(?:>\s*)?body/;
    const compoundQualifier = '(?:\\.[-\\w]+|\\[[^\\]]*\\]|:(?!:)[-\\w]+(?:\\([^)]*\\))?)*';
    const bodyInModalCssSelector = new RegExp(
      `(?:(?:html|:root)${compoundQualifier}\\s*(?:>\\s*)?)?body${compoundQualifier}`
    );
    expect(extractSelectorBlocks(topLevelModalCss, /html\.modal-open/)).toMatch(/overflow:\s*hidden/);
    expect(extractSelectorBlocks(topLevelModalCss, bodyModalOpenTouchSelector)).toMatch(/touch-action:\s*none/);
    expect(extractSelectorBlocks(modalCss, bodyInModalCssSelector)).not.toMatch(
      /overflow(?:-(?:x|y|block|inline))?:\s*[^;}]*\b(?:hidden|auto|scroll)\b/
    );

    // Mobile .header-inner uses padding-block only (never clobbering .app-container horizontal safe-area padding)
    // and keeps Row 1 on a single row via flex: 1 1 0 on .header-inner .brand-section + flex-shrink: 0 on .header-actions
    const topLevelLayoutCss = stripNestedAtRules(layoutCss);
    const mobile768Block = extractBlocks(layoutCss, /@media\s*\(max-width:\s*768px\)\s*\{/);
    const mobileHeaderInner = extractSelectorBlocks(mobile768Block, /\.header-inner/);
    expect(mobileHeaderInner).toContain('padding-block:');
    expect(mobileHeaderInner).not.toMatch(/\bpadding(?:-(?:inline(?:-(?:start|end))?|left|right))?\s*:/);
    expect(extractSelectorBlocks(mobile768Block, /\.header-inner\s+\.brand-section/)).toMatch(/flex:\s*1\s+1\s+0/);
    expect(extractSelectorBlocks(mobile768Block, /\.header-actions/)).toMatch(/flex-shrink:\s*0/);
    expect(extractSelectorBlocks(topLevelLayoutCss, /\.brand-section/)).toMatch(/min-width:\s*0/);
    expect(extractSelectorBlocks(topLevelLayoutCss, /\.brand-text/)).toMatch(/min-width:\s*0/);

    // StationPickerModal rows use dedicated .picker-station-info (decoupled from header .brand-section)
    // with row gap and non-shrinking action button
    const picker = new StationPickerModal({ onTogglePin: () => {}, isStationPinned: () => false });
    picker.open('line-1');
    try {
      const firstRow = document.querySelector('.picker-station-row');
      expect(firstRow?.querySelector('.picker-station-info')).not.toBeNull();
      expect(firstRow?.querySelector('.brand-section')).toBeNull();
    } finally {
      picker.close();
    }
    const topLevelPickerCss = stripNestedAtRules(pickerCss);
    expect(extractSelectorBlocks(topLevelPickerCss, /\.picker-station-row/)).toMatch(/gap:/);
    const pickerInfoRule = extractSelectorBlocks(topLevelPickerCss, /\.picker-station-info/);
    expect(pickerInfoRule).toMatch(/flex:\s*1\s+1\s+0/);
    expect(pickerInfoRule).toMatch(/min-width:\s*0/);
    expect(extractSelectorBlocks(topLevelPickerCss, /\.picker-station-row\s+\.station-name-wrap/)).toMatch(/min-width:\s*0/);
    expect(extractSelectorBlocks(topLevelPickerCss, /\.picker-station-row\s+\.station-name/)).toMatch(/overflow-wrap:\s*break-word/);
    expect(extractSelectorBlocks(topLevelPickerCss, /\.picker-station-row\s+\.station-subname/)).toMatch(/overflow-wrap:\s*break-word/);
    const pickerMobile650 = extractBlocks(pickerCss, /@media\s*\(max-width:\s*650px\)\s*\{/);
    expect(extractSelectorBlocks(pickerMobile650, /\.picker-station-row/)).toMatch(/gap:\s*0\.5rem/);
    expect(extractSelectorBlocks(pickerMobile650, /\.picker-station-info/)).toMatch(/gap:\s*0\.5rem/);
    const pickerAddBtnRule = extractSelectorBlocks(topLevelPickerCss, /\.picker-add-btn/);
    expect(pickerAddBtnRule).toMatch(/flex-shrink:\s*0/);
    expect(pickerAddBtnRule).toMatch(/white-space:\s*nowrap/);

    // Grid tracks clamp to 100% above 640px (notched landscape) and use minmax(0, 1fr) on mobile
    const topLevelBoardCss = stripNestedAtRules(boardCss);
    expect(extractSelectorBlocks(topLevelBoardCss, /\.stations-grid/)).toMatch(/minmax\(min\(540px,\s*100%\),\s*1fr\)/);
    const mobile640Block = extractBlocks(boardCss, /@media\s*\(max-width:\s*640px\)\s*\{/);
    expect(extractSelectorBlocks(mobile640Block, /\.stations-grid/)).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);

    // Picker search input shrinks inside flex container, and full-screen modals avoid 100vw & uncap max-width on mobile
    expect(extractSelectorBlocks(topLevelPickerCss, /\.picker-search-input/)).toMatch(/min-width:\s*0/);
    expect(faqCss).not.toMatch(/width:\s*100vw/);
    const faqMobile768 = extractBlocks(faqCss, /@media\s*\(max-width:\s*768px\)\s*\{/);
    expect(extractSelectorBlocks(faqMobile768, /\.modal-container\.faq-modal-container/)).toMatch(/max-width:\s*100%/);
    expect(mapCss).not.toMatch(/(?:max-)?width:\s*100vw/);
  });
});

