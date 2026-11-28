import { expect } from '@playwright/test';
import { asUser, shot, watch } from './qa';

/** Responsive layout in Google Chrome at desktop, tablet and mobile widths (signed-in member and public pages). */
const test = asUser('amara');

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'mobile', width: 390, height: 844 },
] as const;
const PAGES = ['/dashboard', '/cycle', '/symptoms', '/timeline', '/insights', '/settings', '/privacy'];

for (const vp of VIEWPORTS) {
  test(`${vp.name} (${vp.width}px): member pages fit the screen, navigation is reachable, no errors`, async ({ page }) => {
    const problems = watch(page);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} horizontal overflow at ${vp.width}px`).toBeLessThanOrEqual(1);
      // Some form of navigation is always reachable: sidebar links on wide screens, bottom bar or menu on narrow ones.
      const navLinks = page.getByRole('navigation').getByRole('link');
      expect(await navLinks.count(), `${path} navigation at ${vp.width}px`).toBeGreaterThan(0);
    }
    // Quick log stays one tap away at every width.
    await page.goto('/dashboard');
    await expect(page.getByRole('button', { name: /Quick log/i }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('Recent entries')).toBeVisible();
    await shot(page, `responsive-${vp.name}-dashboard`);
    expect(problems).toEqual([]);
  });
}
