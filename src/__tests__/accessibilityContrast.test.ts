import test from 'node:test';
import assert from 'node:assert/strict';
import { DaylightTheme, MoonlightTheme, type CadenceTheme } from '../theme/colors.ts';
import { TOUCH_TARGET, contrastRatio, blendHex, PHASE_GLOW_OPACITY } from '../theme/tokens.ts';

function assertThemeContrast(name: string, theme: CadenceTheme) {
  const checks: [string, string, string][] = [
    ['text on background', theme.text, theme.background],
    ['text on primarySurface', theme.text, theme.primarySurface],
    ['text on secondarySurface', theme.text, theme.secondarySurface],
    ['secondaryText on background', theme.secondaryText, theme.background],
    ['secondaryText on primarySurface', theme.secondaryText, theme.primarySurface],
    ['secondaryText on secondarySurface', theme.secondaryText, theme.secondarySurface],
    ['accent text on background', theme.accent, theme.background],
    ['accent text on primarySurface', theme.accent, theme.primarySurface],
    ['onAccent on accent', theme.onAccent, theme.accent],
    ['error on background', theme.error, theme.background],
    ['error on primarySurface', theme.error, theme.primarySurface],
    ['accentTint text on bg', theme.tints.accentTint.text, theme.tints.accentTint.bg],
    ['peachTint text on bg', theme.tints.peachTint.text, theme.tints.peachTint.bg],
    ['lavenderTint text on bg', theme.tints.lavenderTint.text, theme.tints.lavenderTint.bg],
    ['tealTint text on bg', theme.tints.tealTint.text, theme.tints.tealTint.bg],
    ['text on accentTint', theme.text, theme.tints.accentTint.bg],
    ['pastel peach text on bg', theme.pastel.peach.text, theme.pastel.peach.bg],
    ['pastel sky text on bg', theme.pastel.sky.text, theme.pastel.sky.bg],
    // Greeting text sits over the phase glow, drawn at PHASE_GLOW_OPACITY over the background.
    ...(Object.entries(theme.phaseGradients).map(([mood, stops]) => [
      `text on ${mood} glow`,
      theme.text,
      blendHex(stops[0], theme.background, PHASE_GLOW_OPACITY),
    ]) as [string, string, string][]),
  ];

  for (const [label, fg, bg] of checks) {
    const ratio = contrastRatio(fg, bg);
    assert.ok(
      ratio >= 4.5,
      `${name} "${label}" (${fg} on ${bg}) contrast ${ratio.toFixed(2)}:1 is below 4.5:1`
    );
  }

  // Icons on the gradient add button only need the 3:1 non-text contrast.
  for (const stop of theme.accentGradient) {
    const ratio = contrastRatio(theme.onAccent, stop);
    assert.ok(ratio >= 3, `${name} onAccent on gradient stop ${stop} is ${ratio.toFixed(2)}:1`);
  }
}

test('Phase 7: Moonlight and Daylight themes meet >= 4.5:1 WCAG AA contrast across all pairs', () => {
  assertThemeContrast('MoonlightTheme', MoonlightTheme);
  assertThemeContrast('DaylightTheme', DaylightTheme);
  assert.equal(TOUCH_TARGET.min, 48);
});
