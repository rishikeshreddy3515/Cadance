import test from 'node:test';
import assert from 'node:assert/strict';
import { DaylightTheme, MoonlightTheme, type CadenceTheme } from '../theme/colors.ts';
import { TOUCH_TARGET, contrastRatio } from '../theme/tokens.ts';

function assertThemeContrast(name: string, theme: CadenceTheme) {
  const checks: [string, string, string][] = [
    ['text on background', theme.text, theme.background],
    ['text on primarySurface', theme.text, theme.primarySurface],
    ['text on secondarySurface', theme.text, theme.secondarySurface],
    ['secondaryText on background', theme.secondaryText, theme.background],
    ['secondaryText on primarySurface', theme.secondaryText, theme.primarySurface],
    ['secondaryText on secondarySurface', theme.secondaryText, theme.secondarySurface],
    ['primaryOlive text on background', theme.primaryOlive, theme.background],
    ['primaryOlive text on primarySurface', theme.primaryOlive, theme.primarySurface],
    ['onPrimaryOlive on primaryOlive', theme.onPrimaryOlive, theme.primaryOlive],
    ['error on background', theme.error, theme.background],
    ['error on primarySurface', theme.error, theme.primarySurface],
    ['oliveTint text on bg', theme.tints.oliveTint.text, theme.tints.oliveTint.bg],
    ['peachTint text on bg', theme.tints.peachTint.text, theme.tints.peachTint.bg],
    ['lavenderTint text on bg', theme.tints.lavenderTint.text, theme.tints.lavenderTint.bg],
    ['tealTint text on bg', theme.tints.tealTint.text, theme.tints.tealTint.bg],
  ];

  for (const [label, fg, bg] of checks) {
    const ratio = contrastRatio(fg, bg);
    assert.ok(
      ratio >= 4.5,
      `${name} "${label}" (${fg} on ${bg}) contrast ${ratio.toFixed(2)}:1 is below 4.5:1`
    );
  }
}

test('Phase 7: Moonlight and Daylight themes meet >= 4.5:1 WCAG AA contrast across all pairs', () => {
  assertThemeContrast('MoonlightTheme', MoonlightTheme);
  assertThemeContrast('DaylightTheme', DaylightTheme);
  assert.equal(TOUCH_TARGET.min, 48);
});
