import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'Cadence — Circadian Daily Scheduler';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '72px',
          backgroundColor: '#0F1510',
          color: '#F5F5F5',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            marginBottom: '28px',
            color: '#10B981',
            fontSize: 28,
            fontWeight: 700,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
          }}
        >
          CADENCE
        </div>
        <div
          style={{
            fontSize: 64,
            fontWeight: 800,
            lineHeight: 1.12,
            marginBottom: '24px',
            maxWidth: '920px',
          }}
        >
          Schedule around your biological energy.
        </div>
        <div
          style={{
            fontSize: 28,
            color: '#A1A1AA',
            maxWidth: '820px',
            lineHeight: 1.4,
          }}
        >
          Circadian daily planning, focus peaks, afternoon dip protection &amp; adaptive replanning.
        </div>
      </div>
    ),
    { ...size }
  );
}
