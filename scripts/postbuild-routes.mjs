import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');

if (!fs.existsSync(indexHtmlPath)) {
  console.error('dist/index.html not found. Run vite build first.');
  process.exit(1);
}

const indexHtml = fs.readFileSync(indexHtmlPath, 'utf-8');

const staticRoutes = [
  'admin',
  'about',
  'services',
  'projects',
  'contact',
];

// Extract project IDs from src/data/projects.ts so deep links work statically too
try {
  const projectsSource = fs.readFileSync(
    path.join(rootDir, 'src', 'data', 'projects.ts'),
    'utf-8'
  );
  const matches = projectsSource.matchAll(/id:\s*['"]([^'"]+)['"]/g);
  for (const match of matches) {
    const id = match[1];
    if (id && id !== 'all') {
      staticRoutes.push(`projects/${id}`);
    }
  }
} catch {
  // Ignore if projects.ts cannot be read
}

for (const route of staticRoutes) {
  const routeDir = path.join(distDir, route);
  fs.mkdirSync(routeDir, { recursive: true });
  fs.writeFileSync(path.join(routeDir, 'index.html'), indexHtml, 'utf-8');
  fs.writeFileSync(path.join(distDir, `${route}.html`), indexHtml, 'utf-8');
}

// Write 404.html fallback for static hosts
fs.writeFileSync(path.join(distDir, '404.html'), indexHtml, 'utf-8');

console.log(`Generated static route entry points for ${staticRoutes.length} routes (including /admin).`);
