import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { StationCardComponent } from '../src/components/StationCard';
import { STATIONS } from '../src/data/stations';
import { StationArrivals } from '../src/types/transit';

describe('Mobile Performance Optimizations', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  describe('Fix 1: IntersectionObserver-gated Visibility & Polling', () => {
    it('initializes IntersectionObserver on the card element', () => {
      const station = STATIONS[0];
      const card = new StationCardComponent(station, false, false, {
        onTogglePin: () => {},
      });

      expect(card.isVisible).toBe(true);
      expect(card.getElement()).toBeDefined();
    });

    it('triggers onBecameVisible callback when an offscreen card enters viewport', () => {
      const station = STATIONS[0];
      const onBecameVisible = vi.fn();

      const card = new StationCardComponent(station, false, false, {
        onTogglePin: () => {},
        onBecameVisible,
      });

      // Initially set to false to simulate off-screen card
      card.isVisible = false;

      // Access the mock IntersectionObserver instance and trigger an intersection event
      const observer = (card as unknown as { observer?: { trigger: (entries: Partial<IntersectionObserverEntry>[]) => void } }).observer;
      expect(observer).toBeDefined();

      observer?.trigger([{ isIntersecting: true }]);

      expect(card.isVisible).toBe(true);
      expect(onBecameVisible).toHaveBeenCalledWith(station.id);
    });

    it('does not trigger onBecameVisible when card becomes invisible', () => {
      const station = STATIONS[0];
      const onBecameVisible = vi.fn();

      const card = new StationCardComponent(station, false, false, {
        onTogglePin: () => {},
        onBecameVisible,
      });

      card.isVisible = true;

      const observer = (card as unknown as { observer?: { trigger: (entries: Partial<IntersectionObserverEntry>[]) => void } }).observer;
      observer?.trigger([{ isIntersecting: false }]);

      expect(card.isVisible).toBe(false);
      expect(onBecameVisible).not.toHaveBeenCalled();
    });

    it('disconnects the observer on card destroy() to prevent memory leaks', () => {
      const station = STATIONS[0];
      const card = new StationCardComponent(station, false, false, {
        onTogglePin: () => {},
      });

      const observer = (card as unknown as { observer?: { disconnect: () => void; targets: Set<Element> } }).observer;
      expect(observer).toBeDefined();
      expect(observer?.targets.size).toBe(1);

      card.destroy();

      expect(observer?.targets.size).toBe(0);
      expect((card as unknown as { observer?: unknown }).observer).toBeUndefined();
    });

    it('shares a single IntersectionObserver instance across multiple StationCardComponents', () => {
      const sharedObserver = StationCardComponent.createSharedObserver();
      const cards = STATIONS.slice(0, 6).map(
        (s) =>
          new StationCardComponent(
            s,
            false,
            false,
            { onTogglePin: () => {} },
            'both',
            sharedObserver
          )
      );

      const firstObserver = (cards[0] as unknown as { observer?: { targets: Set<Element>; trigger: (entries: Partial<IntersectionObserverEntry>[]) => void } }).observer;
      expect(firstObserver).toBeDefined();
      expect(firstObserver).toBe(sharedObserver);

      for (const card of cards) {
        const obs = (card as unknown as { observer?: unknown }).observer;
        expect(obs).toBe(firstObserver);
      }
      expect(firstObserver?.targets.size).toBe(6);

      // Trigger intersection specifically for cards[3] without affecting cards[2]
      cards[2].isVisible = false;
      cards[3].isVisible = false;
      firstObserver?.trigger([{ target: cards[3].getElement(), isIntersecting: true }]);
      expect(cards[2].isVisible).toBe(false);
      expect(cards[3].isVisible).toBe(true);

      cards.forEach((c) => c.destroy());
      expect(firstObserver?.targets.size).toBe(0);
    });
  });

  describe('Fix 4: Clock-Only Time Format Toggle & Unfetched Direction Skeleton', () => {
    it('updates clock elements in-place on setTimeFormat without running full updateArrivals', () => {
      const station = STATIONS[0];
      const card = new StationCardComponent(station, false, false, { onTogglePin: () => {} });
      // Use a known UTC epoch: 2026-10-31T22:05:00Z = 3:05 PM Pacific (PDT, UTC-7)
      const target = Date.UTC(2026, 9, 31, 22, 5, 0);

      card.updateArrivals({
        station,
        lastUpdated: target - 60000,
        direction1: {
          platform: station.platforms.northbound!,
          arrivals: [
            {
              tripId: 'trip_clock',
              routeName: '1 Line',
              destination: 'Lynnwood City Center',
              direction: 'Northbound',
              scheduledDepartureTime: target,
              predictedDepartureTime: target,
              delaySeconds: 0,
              isRealtime: true,
              statusText: 'On Time',
              statusType: 'ontime',
            },
          ],
        },
        direction2: {
          platform: station.platforms.southbound!,
          arrivals: [],
        },
      });

      const updateSpy = vi.spyOn(card, 'updateArrivals');
      const clockEl = card.getElement().querySelector('.dep-clock') as HTMLElement;
      expect(clockEl.textContent).toMatch(/PM/i);

      card.setTimeFormat(true);

      expect(updateSpy).not.toHaveBeenCalled();
      expect(clockEl.textContent).toBe('15:05');
    });

    it('preserves loading skeleton on unfetched platform when dir2Fetched is false', () => {
      const station = STATIONS[0];
      const card = new StationCardComponent(
        station,
        false,
        false,
        { onTogglePin: () => {} },
        'dir1'
      );

      expect(card.getDirectionFilter()).toBe('dir1');

      const now = Date.now();
      card.updateArrivals({
        station,
        lastUpdated: now,
        dir1Fetched: true,
        dir2Fetched: false,
        direction1: {
          platform: station.platforms.northbound!,
          arrivals: [],
        },
        direction2: {
          platform: station.platforms.southbound!,
          arrivals: [],
        },
      });

      const columns = card.getElement().querySelectorAll('.platform-column');
      // Fetched platform 1 shows "No upcoming trains"
      expect(columns[0].textContent).toContain('No upcoming trains');
      // Unfetched platform 2 keeps skeleton rows instead of flashing "No upcoming trains"
      expect(columns[1].querySelectorAll('.skeleton-row').length).toBeGreaterThan(0);
      expect(columns[1].textContent).not.toContain('No upcoming trains');
    });
  });

  describe('Fix 5: TransitTrackerApp Empty-Dashboard Ticker Pause & Lazy Direction Polling', () => {
    it('does not run the 1-second ticker when no station cards are rendered, and lazily fetches hidden platform on direction switch', async () => {
      localStorage.setItem('seattle_transit_pinned_stations', JSON.stringify([]));
      const setIntervalSpy = vi.spyOn(window, 'setInterval');
      const clearIntervalSpy = vi.spyOn(window, 'clearInterval');

      const fetchMock = vi.fn(async (_url: string) => ({
        ok: true,
        status: 200,
        json: async () => ({
          code: 200,
          data: { entry: { stopId: 'x', arrivalsAndDepartures: [] } },
        }),
      }));
      vi.stubGlobal('fetch', fetchMock);

      const { clearStorageCache } = await import('../src/services/storage');
      const { clearArrivalsCache } = await import('../src/services/oba-api');
      clearStorageCache();
      clearArrivalsCache();

      document.body.innerHTML = '<div id="app"></div>';
      const { TransitTrackerApp } = await import('../src/main');
      const app = new TransitTrackerApp();

      // Empty dashboard (0 pinned stations): 1000ms ticker should NOT be active
      const active1sCallsWhileEmpty = setIntervalSpy.mock.calls.filter((c) => c[1] === 1000);
      expect(active1sCallsWhileEmpty.length).toBe(0);
      app.destroy();

      // Now mount with 1 pinned station filtered to 'dir1'
      document.body.innerHTML = '<div id="app"></div>';
      localStorage.setItem('seattle_transit_pinned_stations', JSON.stringify(['westlake']));
      localStorage.setItem('seattle_transit_direction_filters', JSON.stringify({ westlake: 'dir1' }));
      clearStorageCache();
      clearArrivalsCache();
      fetchMock.mockClear();

      const appWithCard = new TransitTrackerApp();
      // Let initial poll settle
      await new Promise((r) => setTimeout(r, 20));

      // Only 1 OBA platform (Northbound 40_1121) should have been fetched!
      const getObaUrls = () =>
        fetchMock.mock.calls
          .map((call) => String(call[0]))
          .filter((url) => url.includes('onebusaway.org'));

      expect(getObaUrls()).toHaveLength(1);
      expect(getObaUrls()[0]).toContain('40_1121');

      // Clicking Southbound ('dir2') lazily fetches the previously skipped Southbound platform (40_1108)
      const dirBtns = document.querySelectorAll<HTMLButtonElement>('#station-westlake .direction-segment-btn');
      expect(dirBtns.length).toBe(3);
      dirBtns[2].click();
      await new Promise((r) => setTimeout(r, 20));

      expect(getObaUrls()).toHaveLength(2);
      expect(getObaUrls()[1]).toContain('40_1108');

      appWithCard.destroy();
      expect(clearIntervalSpy).toHaveBeenCalled();
      setIntervalSpy.mockRestore();
      clearIntervalSpy.mockRestore();
      vi.unstubAllGlobals();
    });

    it('replaces unfetched platform skeleton with "Live data unavailable" while preserving fetched platform when lazy direction fetch fails', async () => {
      const now = Date.now();
      let shouldFail = false;
      const fetchMock = vi.fn(async (_url: string) => {
        if (shouldFail) throw new TypeError('Failed to fetch');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 200,
            data: {
              entry: {
                stopId: '40_1121',
                arrivalsAndDepartures: [
                  {
                    tripId: 'NORTH_LIVE_1',
                    routeId: '40_100479',
                    routeShortName: '1 Line',
                    tripHeadsign: 'Lynnwood City Center',
                    scheduledDepartureTime: now + 6 * 60 * 1000,
                    predictedDepartureTime: now + 6 * 60 * 1000,
                    predicted: true,
                  },
                ],
              },
            },
          }),
        };
      });
      vi.stubGlobal('fetch', fetchMock);

      const { clearStorageCache } = await import('../src/services/storage');
      const { clearArrivalsCache } = await import('../src/services/oba-api');
      document.body.innerHTML = '<div id="app"></div>';
      localStorage.setItem('seattle_transit_pinned_stations', JSON.stringify(['westlake']));
      localStorage.setItem('seattle_transit_direction_filters', JSON.stringify({ westlake: 'dir1' }));
      clearStorageCache();
      clearArrivalsCache();

      const { TransitTrackerApp } = await import('../src/main');
      const app = new TransitTrackerApp();
      await new Promise((r) => setTimeout(r, 20));

      // Simulate entering a tunnel (offline) and switching to 'Both'
      shouldFail = true;
      const dirBtns = document.querySelectorAll<HTMLButtonElement>('#station-westlake .direction-segment-btn');
      dirBtns[0].click(); // 'Both'
      await new Promise((r) => setTimeout(r, 20));

      const columns = document.querySelectorAll('#station-westlake .platform-column');
      // Platform 1 preserves its valid Northbound train
      expect(columns[0].textContent).toContain('Lynnwood City Center');
      // Platform 2 replaces skeleton shimmer with "Live data unavailable"
      expect(columns[1].querySelectorAll('.skeleton-row').length).toBe(0);
      expect(columns[1].textContent).toContain('Live data unavailable');

      app.destroy();
      vi.unstubAllGlobals();
    });

    it('prunes expired departures when switching back to a stale unpolled direction so departed trains never pulse as ARRIVING', async () => {
      let fakeNow = 1700000000000;
      const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

      let shouldFail = false;
      const fetchMock = vi.fn(async (_url: string) => {
        if (shouldFail) throw new TypeError('Tunnel offline');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 200,
            data: {
              entry: {
                stopId: 'x',
                arrivalsAndDepartures: [
                  {
                    tripId: 'SOON_TRAIN',
                    routeId: '40_100479',
                    routeShortName: '1 Line',
                    tripHeadsign: 'Lynnwood City Center',
                    scheduledDepartureTime: fakeNow + 30 * 1000, // departs in 30s
                    predictedDepartureTime: fakeNow + 30 * 1000,
                    predicted: true,
                  },
                ],
              },
            },
          }),
        };
      });
      vi.stubGlobal('fetch', fetchMock);

      const { clearStorageCache } = await import('../src/services/storage');
      const { clearArrivalsCache } = await import('../src/services/oba-api');
      document.body.innerHTML = '<div id="app"></div>';
      localStorage.setItem('seattle_transit_pinned_stations', JSON.stringify(['westlake']));
      localStorage.setItem('seattle_transit_direction_filters', JSON.stringify({ westlake: 'dir1' }));
      clearStorageCache();
      clearArrivalsCache();

      const { TransitTrackerApp } = await import('../src/main');
      const app = new TransitTrackerApp();
      await new Promise((r) => setTimeout(r, 20));

      const dirBtns = document.querySelectorAll<HTMLButtonElement>('#station-westlake .direction-segment-btn');
      // Switch to dir2 at t = 0
      dirBtns[2].click();
      await new Promise((r) => setTimeout(r, 20));

      // Advance clock by 5 minutes (SOON_TRAIN departed 4m30s ago) and enter a tunnel
      fakeNow += 5 * 60 * 1000;
      shouldFail = true;

      // Switch back to dir1 while offline in tunnel
      dirBtns[1].click();
      await new Promise((r) => setTimeout(r, 20));

      const col1 = document.querySelectorAll('#station-westlake .platform-column')[0];
      // Must NOT display the departed train from 4.5 minutes ago as ARRIVING!
      expect(col1.textContent).not.toContain('ARRIVING');

      app.destroy();
      nowSpy.mockRestore();
      vi.unstubAllGlobals();
    });

    it('catches rejected lazy modal loaders and surfaces the status banner instead of an unhandled rejection', async () => {
      document.body.innerHTML = '<div id="app"></div>';
      localStorage.setItem('seattle_transit_pinned_stations', JSON.stringify([]));
      const { clearStorageCache } = await import('../src/services/storage');
      clearStorageCache();

      const { TransitTrackerApp } = await import('../src/main');
      const app = new TransitTrackerApp();

      // Simulate transient dynamic import rejection on getPickerModal
      (app as unknown as { getPickerModal: () => Promise<never> }).getPickerModal = () =>
        Promise.reject(new TypeError('Failed to fetch dynamically imported module'));

      const unhandled = vi.fn();
      window.addEventListener('unhandledrejection', unhandled);

      const addBtn = document.querySelector('.empty-dashboard-btn') as HTMLButtonElement;
      expect(addBtn).not.toBeNull();
      addBtn.click();
      await new Promise((r) => setTimeout(r, 20));

      window.removeEventListener('unhandledrejection', unhandled);
      expect(unhandled).not.toHaveBeenCalled();

      const banner = document.querySelector('.status-banner') as HTMLElement;
      expect(banner.classList.contains('hidden')).toBe(false);

      app.destroy();
    });
  });

  describe('Fix 2: GPU-Composited Approach Bar via transform: scaleX', () => {
    it('uses transform scaleX for the bar and translateX for the train instead of width/left', () => {
      const station = STATIONS[0];
      const card = new StationCardComponent(station, false, false, {
        onTogglePin: () => {},
      });

      const el = card.getElement();
      const trackWrap = el.querySelector('.station-approach-track-wrap') as HTMLElement;
      const bar = trackWrap.querySelector('.station-approach-bar') as HTMLElement;
      const train = trackWrap.querySelector('.station-approach-train') as HTMLElement;

      expect(bar).not.toBeNull();
      expect(train).not.toBeNull();

      const now = 1700000000000;
      const arrivalsData: StationArrivals = {
        station,
        lastUpdated: now,
        direction1: {
          platform: station.platforms.northbound!,
          arrivals: [
            {
              tripId: 'trip_approach',
              routeName: '1 Line',
              destination: 'Lynnwood City Center',
              direction: 'Northbound',
              scheduledDepartureTime: now + 2.5 * 60 * 1000, // 2.5 min = 50% progress
              predictedDepartureTime: now + 2.5 * 60 * 1000,
              delaySeconds: 0,
              isRealtime: true,
              statusText: 'On Time',
              statusType: 'ontime',
            },
          ],
        },
        direction2: {
          platform: station.platforms.southbound!,
          arrivals: [],
        },
      };

      card.updateArrivals(arrivalsData);

      expect(trackWrap.classList.contains('active')).toBe(true);
      // scaleX(0.5) is applied for 50% progress
      expect(bar.style.transform).toBe('scaleX(0.5)');
      // Train dot tracks the progress edge at 50% via a composited transform (no layout)
      expect(train.style.transform).toBe('translateX(50%)');
      expect(train.style.left).toBe('');
      // Verify style.width is not used for animation
      expect(bar.style.width).toBe('');
    });

    it('resets bar to scaleX(0) and train to translateX(0%) when no train is arriving', () => {
      const station = STATIONS[0];
      const card = new StationCardComponent(station, false, false, {
        onTogglePin: () => {},
      });

      const el = card.getElement();
      const trackWrap = el.querySelector('.station-approach-track-wrap') as HTMLElement;
      const bar = trackWrap.querySelector('.station-approach-bar') as HTMLElement;
      const train = trackWrap.querySelector('.station-approach-train') as HTMLElement;

      const now = 1700000000000;
      const arrivalsData: StationArrivals = {
        station,
        lastUpdated: now,
        direction1: {
          platform: station.platforms.northbound!,
          arrivals: [
            {
              tripId: 'trip_far',
              routeName: '1 Line',
              destination: 'Lynnwood City Center',
              direction: 'Northbound',
              scheduledDepartureTime: now + 15 * 60 * 1000, // 15 min away (> 5 min)
              predictedDepartureTime: now + 15 * 60 * 1000,
              delaySeconds: 0,
              isRealtime: true,
              statusText: 'Scheduled',
              statusType: 'scheduled',
            },
          ],
        },
        direction2: {
          platform: station.platforms.southbound!,
          arrivals: [],
        },
      };

      card.updateArrivals(arrivalsData);

      expect(trackWrap.classList.contains('active')).toBe(false);
      expect(bar.style.transform).toBe('scaleX(0)');
      expect(train.style.transform).toBe('translateX(0%)');

      // Subsequent 1-second ticks while inactive should not re-mutate transform styles
      const barStyleSpy = vi.spyOn(bar.style, 'transform', 'set');
      card.tickCountdowns();
      expect(barStyleSpy).not.toHaveBeenCalled();
    });

    it('handles missing or undefined arrivals arrays defensively without throwing', () => {
      const station = STATIONS[0];
      const card = new StationCardComponent(station, false, false, {
        onTogglePin: () => {},
      });

      const malformedData = {
        station,
        lastUpdated: Date.now(),
        direction1: {
          platform: station.platforms.northbound!,
          arrivals: undefined as unknown as [],
        },
        direction2: {
          platform: station.platforms.southbound!,
          arrivals: undefined as unknown as [],
        },
      };

      expect(() => card.updateArrivals(malformedData as unknown as StationArrivals)).not.toThrow();
      expect(() => card.tickCountdowns()).not.toThrow();
    });

    it('uses live Date.now() instead of stale lastUpdated when updating approach track on direction filter toggle', () => {
      const station = STATIONS[0];
      const card = new StationCardComponent(station, false, false, {
        onTogglePin: () => {},
      });

      const base = 1700000000000;
      let fakeNow = base;
      const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

      card.updateArrivals({
        station,
        lastUpdated: base,
        direction1: {
          platform: station.platforms.northbound!,
          arrivals: [
            {
              tripId: 'trip_live_dir1',
              routeName: '1 Line',
              destination: 'Lynnwood City Center',
              direction: 'Northbound',
              scheduledDepartureTime: base + 5 * 60 * 1000, // 0% progress at base
              predictedDepartureTime: base + 5 * 60 * 1000,
              delaySeconds: 0,
              isRealtime: true,
              statusText: 'On Time',
              statusType: 'ontime',
            },
          ],
        },
        direction2: {
          platform: station.platforms.southbound!,
          arrivals: [],
        },
      });

      const bar = card.getElement().querySelector('.station-approach-bar') as HTMLElement;
      expect(bar.style.transform).toBe('scaleX(0)');

      // Advance 2.5 minutes (50% progress) and click the dir1 filter button without polling
      fakeNow = base + 2.5 * 60 * 1000;
      const dirBtns = card.getElement().querySelectorAll<HTMLButtonElement>('.direction-segment-btn');
      dirBtns[1].click();

      expect(bar.style.transform).toBe('scaleX(0.5)');
      nowSpy.mockRestore();
    });
  });

  describe('Fix 3: Mobile Backdrop-Filter & CSS Compositing Rules', () => {
    it('disables backdrop-filter on .station-card below 768px in board.css', () => {
      const cssPath = process.cwd() + '/src/styles/board.css';
      const cssContent = readFileSync(cssPath, 'utf-8');

      // Check for 768px media query specifically targeting .station-card backdrop-filter
      expect(cssContent).toMatch(/@media\s*\(\s*max-width:\s*768px\s*\)/);
      expect(cssContent).toContain('backdrop-filter: none');
      expect(cssContent).toContain('-webkit-backdrop-filter: none');
    });

    it('configures .station-approach-bar for hardware transform compositing', () => {
      const cssPath = process.cwd() + '/src/styles/board.css';
      const cssContent = readFileSync(cssPath, 'utf-8');

      expect(cssContent).toContain('transform-origin: left center');
      expect(cssContent).toContain('transform: scaleX(0)');
      expect(cssContent).toContain('transition: transform 0.9s linear');
    });

    it('never animates layout or paint-heavy properties in infinite keyframes', () => {
      const cssContent = readFileSync(process.cwd() + '/src/styles/board.css', 'utf-8');
      const keyframes = cssContent.match(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g) ?? [];
      expect(keyframes.length).toBeGreaterThan(0);
      for (const block of keyframes) {
        expect(block).not.toMatch(/box-shadow|background-position|\bleft\s*:|\bwidth\s*:/);
      }
      // The train dot must not transition `left`
      expect(cssContent).not.toMatch(/transition:\s*left/);
    });
  });

  describe('Fix 6: Abort-Safe Line Switching & Modal Dialog Accessibility', () => {
    it('does not flash a false Network connection interrupted banner when switching lines mid-fetch', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn((_url: string, init?: RequestInit) => {
          return new Promise((resolve, reject) => {
            if (init?.signal?.aborted) {
              reject(new DOMException('The operation was aborted', 'AbortError'));
              return;
            }
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('The operation was aborted', 'AbortError'));
            });
            setTimeout(() => {
              resolve({
                ok: true,
                json: async () => ({ data: { entry: { arrivalsAndDepartures: [] } } }),
              });
            }, 30);
          });
        })
      );

      const { clearStorageCache } = await import('../src/services/storage');
      const { clearArrivalsCache } = await import('../src/services/oba-api');
      document.body.innerHTML = '<div id="app"></div>';
      localStorage.setItem('seattle_transit_pinned_stations', JSON.stringify(['westlake', 'bellevue-downtown']));
      clearStorageCache();
      clearArrivalsCache();

      const { TransitTrackerApp } = await import('../src/main');
      const app = new TransitTrackerApp();

      // Immediately switch to 2 Line while initial 1 Line fetch is still in flight
      const lineBtns = document.querySelectorAll<HTMLButtonElement>('.app-header .line-btn');
      lineBtns[1].click();

      await new Promise((r) => setTimeout(r, 80));

      const banner = document.querySelector('.status-banner') as HTMLElement;
      expect(banner.classList.contains('hidden')).toBe(true);

      app.destroy();
      vi.unstubAllGlobals();
    });

    it('provides dialog ARIA attributes, traps Tab focus, and restores focus on close across all modals', async () => {
      document.body.innerHTML = '';
      const opener = document.createElement('button');
      opener.textContent = 'Open Modal';
      document.body.appendChild(opener);
      opener.focus();

      const { StationPickerModal } = await import('../src/components/StationPickerModal');
      const { FaqModal } = await import('../src/components/FaqModal');
      const { SettingsModal } = await import('../src/components/SettingsModal');

      const picker = new StationPickerModal({
        onTogglePin: () => {},
        isStationPinned: () => false,
      });
      const faq = new FaqModal();
      const settings = new SettingsModal({
        onSettingsSaved: () => {},
      });

      const overlays = document.querySelectorAll<HTMLElement>('.modal-overlay');
      expect(overlays.length).toBe(3);
      overlays.forEach((overlay) => {
        expect(overlay.getAttribute('role')).toBe('dialog');
        expect(overlay.getAttribute('aria-modal')).toBe('true');
        expect(overlay.getAttribute('aria-label')).toBeTruthy();
      });

      // Open Settings modal from opener, trap Tab on last focusable, then close and verify focus restoration
      opener.focus();
      settings.open();
      const settingsOverlay = overlays[2];
      const focusables = settingsOverlay.querySelectorAll<HTMLElement>('button, input');
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      last.focus();

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      expect(document.activeElement).toBe(first);

      settings.close();
      expect(document.activeElement).toBe(opener);

      picker.close();
      faq.close();
    });
  });

  describe('Fix 7: Smooth My Stations <-> All Stations Switching', () => {
    it('skips full-stage startViewTransition whenever All Stations is an endpoint, cancels active transitions, and avoids fetching below-the-fold stations on switch', async () => {
      const { clearStorageCache } = await import('../src/services/storage');
      const { clearArrivalsCache } = await import('../src/services/oba-api');
      const { clearAlertsCache, ST_ALERTS_FEED_URL } = await import('../src/services/alerts-api');
      const { getStationsByLine } = await import('../src/data/stations');

      clearStorageCache();
      clearArrivalsCache();
      clearAlertsCache();
      document.body.innerHTML = '<div id="app"></div>';

      const fetchedUrls: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          const urlStr = String(url);
          fetchedUrls.push(urlStr);
          if (urlStr === ST_ALERTS_FEED_URL) {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: async () => ({ header: { timestamp: Math.floor(Date.now() / 1000) }, entity: [] }),
            });
          }
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              code: 200,
              data: { entry: { stopId: '40_1121', arrivalsAndDepartures: [] } },
            }),
          });
        })
      );

      const skipTransitionSpies: ReturnType<typeof vi.fn>[] = [];
      let resolveLastTransition: (() => void) | undefined;
      const startViewTransitionSpy = vi.fn((cb: () => void) => {
        cb();
        const skipTransition = vi.fn();
        skipTransitionSpies.push(skipTransition);
        const finished = new Promise<void>((resolve) => {
          resolveLastTransition = resolve;
        });
        return { finished, skipTransition };
      });
      const docWithTransition = document as Omit<Document, 'startViewTransition'> & {
        startViewTransition?: (cb: () => void) => {
          finished: Promise<void>;
          skipTransition: () => void;
        };
      };
      const originalStartViewTransition = docWithTransition.startViewTransition;
      docWithTransition.startViewTransition = startViewTransitionSpy;

      let app: InstanceType<(typeof import('../src/main'))['TransitTrackerApp']> | undefined;
      try {
        const { TransitTrackerApp } = await import('../src/main');
        app = new TransitTrackerApp();
        await new Promise((r) => setTimeout(r, 0));

        const viewButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.view-mode-btn'));
        const myBtn = viewButtons.find((b) => b.textContent?.includes('My Stations'))!;
        const allBtn = viewButtons.find((b) => b.textContent?.includes('All Stations'))!;
        const alertsBtn = viewButtons.find((b) => b.textContent?.includes('Alerts'))!;
        const lineBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.app-header .line-btn'));

        // Capture a surviving pinned card element (westlake is in DEFAULT_PINNED_STATIONS)
        const westlakeBefore = document.getElementById('station-westlake');
        expect(westlakeBefore).not.toBeNull();

        fetchedUrls.length = 0;
        startViewTransitionSpy.mockClear();

        // My Stations -> All Stations skips startViewTransition
        allBtn.click();
        expect(startViewTransitionSpy).not.toHaveBeenCalled();
        await new Promise((r) => setTimeout(r, 0));

        const line1Stations = getStationsByLine('line-1');
        const gridCards = Array.from(document.querySelectorAll<HTMLElement>('.stations-grid > .station-card'));
        expect(gridCards.length).toBe(line1Stations.length);

        // Surviving pinned card node is reused in-place at its exact North -> South route index
        const westlakeRouteIdx = line1Stations.findIndex((s) => s.id === 'westlake');
        expect(gridCards[westlakeRouteIdx]).toBe(westlakeBefore);

        // Off-screen stations below the first 4 (e.g., terminus at the end of Line 1) are NOT fetched on switch
        const lastLine1Station = line1Stations[line1Stations.length - 1];
        const lastStopId =
          lastLine1Station.platforms.northbound?.stopId ?? lastLine1Station.platforms.southbound?.stopId ?? '';
        expect(fetchedUrls.some((u) => u.includes(encodeURIComponent(lastStopId)) || u.includes(lastStopId))).toBe(false);

        // First above-the-fold station IS fetched immediately on switch
        const firstStopId = line1Stations[0].platforms.northbound?.stopId ?? '';
        expect(fetchedUrls.some((u) => u.includes(firstStopId))).toBe(true);

        // Line switch while in All Stations skips startViewTransition
        lineBtns[1].click();
        expect(startViewTransitionSpy).not.toHaveBeenCalled();

        // All Stations -> Alerts skips startViewTransition
        alertsBtn.click();
        expect(startViewTransitionSpy).not.toHaveBeenCalled();

        // Alerts -> All Stations skips startViewTransition
        allBtn.click();
        expect(startViewTransitionSpy).not.toHaveBeenCalled();

        // All Stations -> My Stations skips startViewTransition
        myBtn.click();
        expect(startViewTransitionSpy).not.toHaveBeenCalled();

        // Line switch while in My Stations DOES use startViewTransition
        lineBtns[0].click();
        expect(startViewTransitionSpy).toHaveBeenCalledTimes(1);
        resolveLastTransition?.();

        // My Stations -> Alerts DOES use startViewTransition
        alertsBtn.click();
        expect(startViewTransitionSpy).toHaveBeenCalledTimes(2);
        const alertsTransitionSkip = skipTransitionSpies[skipTransitionSpies.length - 1];

        // Rapidly switching Alerts -> All Stations mid-transition cancels the active transition without starting a new one
        allBtn.click();
        expect(alertsTransitionSkip).toHaveBeenCalledTimes(1);
        expect(startViewTransitionSpy).toHaveBeenCalledTimes(2);

        // Empty My Stations -> All Stations removes .empty-dashboard-card before indexing
        myBtn.click();
        // Unpin every station on Line 1 to trigger empty dashboard state
        for (const starBtn of Array.from(document.querySelectorAll<HTMLButtonElement>('.star-btn.pinned'))) {
          starBtn.click();
        }
        expect(document.querySelector('.empty-dashboard-card')).not.toBeNull();

        allBtn.click();
        expect(document.querySelector('.empty-dashboard-card')).toBeNull();
        const firstCardAfterEmpty = document.querySelector<HTMLElement>('.stations-grid > .station-card');
        expect(firstCardAfterEmpty?.id).toBe(`station-${line1Stations[0].id}`);
      } finally {
        app?.destroy();
        vi.unstubAllGlobals();
        clearStorageCache();
        clearArrivalsCache();
        clearAlertsCache();
        if (originalStartViewTransition === undefined) {
          delete docWithTransition.startViewTransition;
        } else {
          docWithTransition.startViewTransition = originalStartViewTransition;
        }
      }
    });

    it('clamps mobile body radial gradient height in theme.css so background does not stretch across All Stations', () => {
      const themeCss = readFileSync(process.cwd() + '/src/styles/theme.css', 'utf-8');
      const mobileBodyBlock =
        themeCss.match(/@media\s*\(max-width:\s*768px\)\s*,\s*\(max-height:\s*500px\)\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
      expect(mobileBodyBlock).toMatch(/\bbody\s*\{/);
      expect(mobileBodyBlock).toMatch(/background-repeat:\s*no-repeat/);
      expect(mobileBodyBlock).toMatch(/background-size:\s*100%\s+100svh/);
      expect(mobileBodyBlock).toMatch(/background-color:\s*var\(--bg-app\)/);
    });
  });

  describe('Fix 8: Configurable Refresh Interval & Departures Per Platform', () => {
    it('lets SettingsModal select, cancel without saving, and persist refreshIntervalSeconds and departuresPerPlatform', async () => {
      const { SettingsModal } = await import('../src/components/SettingsModal');
      const { clearStorageCache, getSettings } = await import('../src/services/storage');
      localStorage.clear();
      clearStorageCache();

      const onSettingsSaved = vi.fn();
      const modal = new SettingsModal({ onSettingsSaved });
      try {
        // Default active classes match aria-pressed even before open()
        const groups = Array.from(document.querySelectorAll<HTMLElement>('.settings-segmented'));
        expect(groups.length).toBe(2);
        const btn60s = Array.from(groups[0].querySelectorAll<HTMLButtonElement>('.settings-segment-btn')).find(
          (b) => b.textContent === '60s'
        )!;
        const btn4 = Array.from(groups[1].querySelectorAll<HTMLButtonElement>('.settings-segment-btn')).find(
          (b) => b.textContent === '4'
        )!;
        expect(btn60s.classList.contains('active')).toBe(true);
        expect(btn4.classList.contains('active')).toBe(true);

        modal.open();
        const btn30s = Array.from(groups[0].querySelectorAll<HTMLButtonElement>('.settings-segment-btn')).find(
          (b) => b.textContent === '30s'
        )!;
        const btn2 = Array.from(groups[1].querySelectorAll<HTMLButtonElement>('.settings-segment-btn')).find(
          (b) => b.textContent === '2'
        )!;

        // Change selections then close WITHOUT saving -> reopen restores persisted defaults
        btn30s.click();
        btn2.click();
        modal.close();
        expect(onSettingsSaved).not.toHaveBeenCalled();

        modal.open();
        expect(btn60s.classList.contains('active')).toBe(true);
        expect(btn60s.getAttribute('aria-pressed')).toBe('true');
        expect(btn4.classList.contains('active')).toBe(true);
        expect(btn4.getAttribute('aria-pressed')).toBe('true');

        // Now select and save
        btn30s.click();
        btn2.click();
        expect(btn30s.getAttribute('aria-pressed')).toBe('true');
        expect(btn2.getAttribute('aria-pressed')).toBe('true');

        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        expect(onSettingsSaved).toHaveBeenCalledWith({
          timeFormat24Hour: false,
          refreshIntervalSeconds: 30,
          departuresPerPlatform: 2,
        });
        expect(getSettings()).toEqual({
          timeFormat24Hour: false,
          refreshIntervalSeconds: 30,
          departuresPerPlatform: 2,
        });
      } finally {
        modal.close();
        document.querySelector('.settings-modal-overlay')?.remove();
        localStorage.clear();
        clearStorageCache();
      }
    });

    it('matches skeleton row count to departuresLimit and ignores unrendered arrivals in approach track', () => {
      const station = STATIONS[0];
      const card = new StationCardComponent(station, false, false, { onTogglePin: () => {} }, 'both', undefined, true, 2);
      try {
        expect(card.getElement().querySelectorAll('.platform-body')[0].querySelectorAll('.skeleton-row').length).toBe(2);

        // Changing limit while still loading updates skeleton row counts immediately
        card.setDeparturesLimit(3);
        expect(card.getElement().querySelectorAll('.platform-body')[0].querySelectorAll('.skeleton-row').length).toBe(3);
        card.setDeparturesLimit(2);
        expect(card.getElement().querySelectorAll('.platform-body')[1].querySelectorAll('.skeleton-row').length).toBe(2);

        const now = Date.now();
        const makeArrival = (id: string, offsetMs: number) => ({
          tripId: id,
          routeName: '1 Line',
          destination: 'Lynnwood City Center',
          direction: 'Northbound' as const,
          scheduledDepartureTime: now + offsetMs,
          predictedDepartureTime: now + offsetMs,
          isRealtime: true,
          delaySeconds: 0,
          statusText: 'On Time',
          statusType: 'ontime' as const,
        });

        // Partially loaded card: dir1 loaded, dir2 still unfetched skeleton -> changing limit updates dir2 skeletons too
        card.updateArrivals({
          station,
          lastUpdated: now,
          dir1Fetched: true,
          dir2Fetched: false,
          direction1: {
            platform: station.platforms.northbound!,
            arrivals: [
              makeArrival('t1', -30_000),
              makeArrival('t2', -26_000),
              makeArrival('t3', 60_000),
            ],
          },
          direction2: {
            platform: station.platforms.southbound!,
            arrivals: [],
          },
        });
        const wrap = card.getElement().querySelector('.station-approach-track-wrap')!;
        expect(wrap.classList.contains('active')).toBe(false);
        expect(card.getElement().querySelectorAll('.platform-body')[1].querySelectorAll('.skeleton-row').length).toBe(2);

        // Raising limit to 3 reveals #3 (activating approach track) AND updates dir2 skeletons to 3
        card.setDeparturesLimit(3);
        expect(wrap.classList.contains('active')).toBe(true);
        expect(card.getElement().querySelectorAll('.platform-body')[1].querySelectorAll('.skeleton-row').length).toBe(3);

        // Raising limit 3 -> 4 keeps dir1 trip keys unchanged (sameTrips === true) while still resizing dir2 skeletons to 4
        card.setDeparturesLimit(4);
        expect(card.getElement().querySelectorAll('.platform-body')[1].querySelectorAll('.skeleton-row').length).toBe(4);

        // Unavailable card preserves "Live data unavailable" and does not inject skeletons when limit changes
        card.setUnavailable();
        card.setDeparturesLimit(2);
        const bodies = card.getElement().querySelectorAll('.platform-body');
        expect(bodies[0].textContent).toContain('Live data unavailable');
        expect(bodies[1].textContent).toContain('Live data unavailable');
        expect(card.getElement().querySelectorAll('.skeleton-row').length).toBe(0);
      } finally {
        card.destroy();
      }
    });

    it('applies departuresPerPlatform live (including Alerts round-trip, offline 4->2->4, and in-flight fetch races) and updates refresh interval dynamically in TransitTrackerApp', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(Date.UTC(2026, 10, 21, 12, 0, 0)));

      const { clearStorageCache, togglePinnedStation, getPinnedStationIds } = await import('../src/services/storage');
      const { clearArrivalsCache } = await import('../src/services/oba-api');
      const { clearAlertsCache, ST_ALERTS_FEED_URL } = await import('../src/services/alerts-api');
      localStorage.clear();
      clearStorageCache();
      clearArrivalsCache();
      clearAlertsCache();

      // Keep only westlake pinned so we inspect a single deterministic card
      for (const id of getPinnedStationIds()) {
        if (id !== 'westlake') togglePinnedStation(id);
      }
      document.body.innerHTML = '<div id="app"></div>';

      const makeArrivalsPayload = (now: number, prefix: string) => ({
        code: 200,
        data: {
          entry: {
            stopId: '40_1121',
            arrivalsAndDepartures: [1, 2, 3, 4].map((n) => ({
              tripId: `${prefix}-trip-${n}`,
              routeId: '40_100479',
              routeShortName: '1 Line',
              tripHeadsign: 'Lynnwood City Center',
              scheduledDepartureTime: now + n * 4 * 60 * 1000,
              predictedDepartureTime: now + n * 4 * 60 * 1000,
              predicted: true,
            })),
          },
        },
      });

      let obaCallCount = 0;
      const heldObaResolvers: Array<() => void> = [];
      let holdNextOba = false;
      let failNextOba = false;

      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          const urlStr = String(url);
          if (urlStr === ST_ALERTS_FEED_URL) {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: async () => ({ header: { timestamp: Math.floor(Date.now() / 1000) }, entity: [] }),
            });
          }
          obaCallCount++;
          if (failNextOba) {
            return Promise.reject(new TypeError('Transient upstream failure'));
          }
          const payload = makeArrivalsPayload(Date.now(), `batch${obaCallCount}`);
          if (holdNextOba) {
            return new Promise((resolve) => {
              heldObaResolvers.push(() =>
                resolve({ ok: true, status: 200, json: async () => payload })
              );
            });
          }
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => payload,
          });
        })
      );

      const originalOnLineDesc = Object.getOwnPropertyDescriptor(navigator, 'onLine');
      const originalHiddenDesc = Object.getOwnPropertyDescriptor(document, 'hidden');
      const setOnline = (online: boolean) => {
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
        window.dispatchEvent(new Event(online ? 'online' : 'offline'));
      };

      let app: InstanceType<(typeof import('../src/main'))['TransitTrackerApp']> | undefined;
      try {
        const { TransitTrackerApp } = await import('../src/main');
        app = new TransitTrackerApp();
        await vi.advanceTimersByTimeAsync(25);

        const countPlatformRows = () =>
          Array.from(document.querySelectorAll('#station-westlake .platform-body')).map(
            (p) => p.querySelectorAll('.departure-row').length
          );

        // Default limit is 4 per platform
        expect(countPlatformRows()).toEqual([4, 4]);
        const callsAfterStart = obaCallCount;

        // Open SettingsModal, switch to 30s refresh & 2 departures, and save
        const settingsBtn = document.querySelector<HTMLButtonElement>('[aria-label="Settings & Preferences"]')!;
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);

        const groups = Array.from(document.querySelectorAll<HTMLElement>('.settings-segmented'));
        const clickSeg = (groupIdx: number, label: string) => {
          const btn = Array.from(groups[groupIdx].querySelectorAll<HTMLButtonElement>('.settings-segment-btn')).find(
            (b) => b.textContent === label
          )!;
          btn.click();
        };
        clickSeg(0, '30s');
        clickSeg(1, '2');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();

        // Card updates immediately to 2 per platform with ZERO network calls
        expect(countPlatformRows()).toEqual([2, 2]);
        expect(obaCallCount).toBe(callsAfterStart);

        // Switch to Alerts, raise limit 2 -> 4 while on Alerts, return to My Stations -> immediately shows 4 with ZERO extra fetch
        document.querySelector<HTMLButtonElement>('.alerts-tab-btn')!.click();
        await vi.advanceTimersByTimeAsync(25);
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(1, '4');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();

        const myBtn = Array.from(document.querySelectorAll<HTMLButtonElement>('.view-mode-btn')).find((b) =>
          b.textContent?.includes('My Stations')
        )!;
        myBtn.click();
        expect(countPlatformRows()).toEqual([4, 4]);
        expect(obaCallCount).toBe(callsAfterStart);

        // Offline 4 -> 2 -> 4 updates immediately with ZERO network fetches
        setOnline(false);
        const callsWhileOffline = obaCallCount;
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(1, '2');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        expect(countPlatformRows()).toEqual([2, 2]);
        expect(obaCallCount).toBe(callsWhileOffline);

        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(1, '4');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        expect(countPlatformRows()).toEqual([4, 4]);
        expect(obaCallCount).toBe(callsWhileOffline);

        // Reconnect with a slow (5.5s, < 6s timeout) OBA response so cache age is only ~24.5s (< 25s TTL)
        // at the next 30s tick — genuinely proving bypassCache=true on interval ticks!
        holdNextOba = true;
        setOnline(true);
        await vi.advanceTimersByTimeAsync(5_500);
        holdNextOba = false;
        expect(heldObaResolvers.length).toBeGreaterThan(0);
        heldObaResolvers.splice(0).forEach((resolve) => resolve());
        await vi.advanceTimersByTimeAsync(25);
        const callsAfterReconnect = obaCallCount;

        // Advance remaining 24.5s to hit the 30s tick while cache is still < 25s old; hold response to test in-flight race too
        holdNextOba = true;
        await vi.advanceTimersByTimeAsync(24_500);
        expect(obaCallCount).toBeGreaterThan(callsAfterReconnect);

        // While the 30s poll is in flight, decrease departuresPerPlatform 4 -> 2
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(1, '2');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        expect(countPlatformRows()).toEqual([2, 2]);

        // Settle the in-flight poll -> card MUST remain clamped at 2 (no snap-back race to 4)
        holdNextOba = false;
        expect(heldObaResolvers.length).toBeGreaterThan(0);
        heldObaResolvers.splice(0).forEach((resolve) => resolve());
        await vi.advanceTimersByTimeAsync(25);
        expect(countPlatformRows()).toEqual([2, 2]);

        // Interval tick with bypassCache=true must fire AND NOT clear/overwrite an active Alerts chunk-load error banner
        (app as unknown as { hasAlertsChunkErrorBanner: boolean }).hasAlertsChunkErrorBanner = true;
        const statusBanner = document.querySelector<HTMLElement>('.status-banner')!;
        statusBanner.textContent = 'Unable to load alerts';
        statusBanner.classList.remove('hidden');
        const callsBeforeBannerCheck = obaCallCount;
        await vi.advanceTimersByTimeAsync(30_000);
        expect(obaCallCount).toBeGreaterThan(callsBeforeBannerCheck);
        expect(statusBanner.classList.contains('hidden')).toBe(false);
        expect(statusBanner.textContent).toBe('Unable to load alerts');

        // Raising interval to 2m, then lowering back to 30s after 40s:
        // - While offline: must NOT trigger an immediate fetch
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(0, '2m');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        setOnline(false);
        await vi.advanceTimersByTimeAsync(40_000);
        const callsBeforeOfflineLower = obaCallCount;
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(0, '30s');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        expect(obaCallCount).toBe(callsBeforeOfflineLower);

        // Reconnect and verify 2m -> 30s while hidden does NOT trigger an immediate fetch
        setOnline(true);
        await vi.advanceTimersByTimeAsync(25);
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(0, '2m');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.advanceTimersByTimeAsync(40_000);
        const callsBeforeHiddenLower = obaCallCount;
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(0, '30s');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        expect(obaCallCount).toBe(callsBeforeHiddenLower);

        // Wake tab, raise to 2m, wait 40s while online & visible -> lowering 2m -> 30s triggers immediate refresh
        Object.defineProperty(document, 'hidden', { configurable: true, value: false });
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.advanceTimersByTimeAsync(25);
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(0, '2m');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        await vi.advanceTimersByTimeAsync(40_000);
        const callsBeforeOnlineLower = obaCallCount;
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(0, '30s');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        expect(obaCallCount).toBeGreaterThan(callsBeforeOnlineLower);
        await vi.advanceTimersByTimeAsync(25);

        // While a poll is actively in flight (after > 30s since last successful poll), lowering 2m -> 30s must NOT queue a duplicate fetch
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(0, '2m');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        holdNextOba = true;
        await vi.advanceTimersByTimeAsync(120_000);
        const callsDuringInFlight = obaCallCount;
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(0, '30s');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        holdNextOba = false;
        expect(heldObaResolvers.length).toBeGreaterThan(0);
        heldObaResolvers.splice(0).forEach((resolve) => resolve());
        await vi.advanceTimersByTimeAsync(25);
        expect(obaCallCount).toBe(callsDuringInFlight);

        // Total-failure poll must NOT stamp lastArrivalsPollAt, so lowering 2m -> 30s just 5s later triggers an immediate retry
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(0, '2m');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        const callsBeforeFailedPoll = obaCallCount;
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
          failNextOba = true;
          await vi.advanceTimersByTimeAsync(120_000);
          failNextOba = false;
          expect(obaCallCount).toBeGreaterThan(callsBeforeFailedPoll);
          expect(warnSpy).toHaveBeenCalledTimes(1);
          expect(statusBanner.classList.contains('hidden')).toBe(false);
        } finally {
          warnSpy.mockRestore();
        }
        await vi.advanceTimersByTimeAsync(5_000);
        const callsAfterFailedPoll = obaCallCount;
        settingsBtn.click();
        await vi.advanceTimersByTimeAsync(25);
        clickSeg(0, '30s');
        document.querySelector<HTMLButtonElement>('.settings-modal-overlay .btn-primary')!.click();
        expect(obaCallCount).toBeGreaterThan(callsAfterFailedPoll);
        // Flush the triggered retry fetch so its microtasks settle before clearArrivalsCache() in finally
        await vi.advanceTimersByTimeAsync(25);
        expect(statusBanner.classList.contains('hidden')).toBe(true);
      } finally {
        if (originalHiddenDesc) {
          Object.defineProperty(document, 'hidden', originalHiddenDesc);
        } else {
          delete (document as { hidden?: boolean }).hidden;
        }
        app?.destroy();
        if (originalOnLineDesc) {
          Object.defineProperty(navigator, 'onLine', originalOnLineDesc);
        } else {
          delete (navigator as { onLine?: boolean }).onLine;
        }
        document.body.innerHTML = '';
        vi.useRealTimers();
        vi.unstubAllGlobals();
        localStorage.clear();
        clearStorageCache();
        clearArrivalsCache();
        clearAlertsCache();
      }
    });
  });
});
