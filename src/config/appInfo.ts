export const FEEDBACK_EMAIL = 'cadence.app.feedback@gmail.com';
export const FALLBACK_APP_VERSION = '1.0.0';

export function buildFeedbackMailtoUrl(appVersion: string, platformOs: string): string {
  const subject = encodeURIComponent(`Cadence v${appVersion} feedback (${platformOs})`);
  const body = encodeURIComponent(
    `App version: ${appVersion}\nPlatform: ${platformOs}\n\nWhat worked well or felt confusing?\n`
  );
  return `mailto:${FEEDBACK_EMAIL}?subject=${subject}&body=${body}`;
}
