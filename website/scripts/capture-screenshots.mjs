import puppeteer from 'puppeteer-core';
import path from 'path';

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const artifactDir = 'C:\\Users\\rishi\\.gemini\\antigravity\\brain\\325ece9f-ef80-46eb-8b20-e42b5df6a006';

const breakpoints = [
  { name: 'mobile', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 900 },
];

async function run() {
  console.log('Launching browser...');
  const browser = await puppeteer.launch({
    executablePath: edgePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();

  for (const bp of breakpoints) {
    console.log(`Setting viewport for ${bp.name} (${bp.width}x${bp.height})...`);
    await page.setViewport({ width: bp.width, height: bp.height });

    // 1. Moonlight (Dark theme)
    await page.goto('http://localhost:3000/', { waitUntil: 'networkidle0' });
    await page.evaluate(() => {
      document.documentElement.classList.add('dark');
      localStorage.setItem('cadence-theme', 'moonlight');
    });
    // Wait for subtle transitions
    await new Promise((r) => setTimeout(r, 600));

    const darkPath = path.join(artifactDir, `cadence_${bp.name}_moonlight.png`);
    await page.screenshot({ path: darkPath, fullPage: false });
    console.log(`Captured: ${darkPath}`);

    // 2. Daylight (Light theme)
    await page.evaluate(() => {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('cadence-theme', 'daylight');
    });
    await new Promise((r) => setTimeout(r, 600));

    const lightPath = path.join(artifactDir, `cadence_${bp.name}_daylight.png`);
    await page.screenshot({ path: lightPath, fullPage: false });
    console.log(`Captured: ${lightPath}`);
  }

  await browser.close();
  console.log('All screenshots completed successfully!');
}

run().catch((err) => {
  console.error('Screenshot capture failed:', err);
  process.exit(1);
});

