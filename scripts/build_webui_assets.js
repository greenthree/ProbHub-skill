const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const repoRoot = path.resolve(__dirname, '..');
const webuiRoot = path.join(repoRoot, 'scripts', 'webui');
const vendorRoot = path.join(webuiRoot, 'vendor');
const fontRoot = path.join(vendorRoot, 'fonts');
const licenseRoot = path.join(vendorRoot, 'licenses');
const manifestPath = path.join(webuiRoot, 'asset-manifest.json');
const textAssetExtensions = new Set(['.css', '.html', '.js', '.json', '.svg', '.txt']);

const vendorPackageVersions = {
  '@fontsource-variable/ibm-plex-sans': '5.3.0',
  '@fontsource-variable/jetbrains-mono': '5.3.0',
  '@fontsource-variable/noto-serif-sc': '5.3.0',
  '@tailwindcss/typography': '0.5.20',
  marked: '18.0.7',
  'mathjax-full': '3.2.2',
  tailwindcss: '3.4.19',
  react: '18.3.1',
  'react-dom': '18.3.1',
  scheduler: '0.23.2',
  zustand: '4.5.7',
  'lucide-react': '0.460.0',
  '@dnd-kit/core': '6.3.1',
  '@dnd-kit/sortable': '8.0.0',
  '@dnd-kit/utilities': '3.2.2',
};

const licenseTargets = [
  ['marked', 'LICENSE', 'marked.txt'],
  ['mathjax-full', 'LICENSE', 'mathjax-full.txt'],
  ['tailwindcss', 'LICENSE', 'tailwindcss.txt'],
  ['@tailwindcss/typography', 'LICENSE', 'tailwindcss-typography.txt'],
  ['@fontsource-variable/ibm-plex-sans', 'LICENSE', 'ibm-plex-sans.txt'],
  ['@fontsource-variable/jetbrains-mono', 'LICENSE', 'jetbrains-mono.txt'],
  ['@fontsource-variable/noto-serif-sc', 'LICENSE', 'noto-serif-sc.txt'],
  ['react', 'LICENSE', 'react.txt'],
  ['react-dom', 'LICENSE', 'react-dom.txt'],
  ['scheduler', 'LICENSE', 'scheduler.txt'],
  ['zustand', 'LICENSE', 'zustand.txt'],
  ['lucide-react', 'LICENSE', 'lucide-react.txt'],
  ['@dnd-kit/core', 'LICENSE', 'dnd-kit-core.txt'],
  ['@dnd-kit/sortable', 'LICENSE', 'dnd-kit-sortable.txt'],
  ['@dnd-kit/utilities', 'LICENSE', 'dnd-kit-utilities.txt'],
];

function packageRoot(name) {
  return path.join(repoRoot, 'node_modules', ...name.split('/'));
}

function verifyPackage(name) {
  const root = packageRoot(name);
  const metadata = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const expected = vendorPackageVersions[name];
  if (!expected || metadata.version !== expected) {
    throw new Error(`${name}: expected ${expected}, found ${metadata.version}`);
  }
  return root;
}

function copyPackageFile(name, source, destination) {
  const root = verifyPackage(name);
  fs.copyFileSync(path.join(root, source), path.join(vendorRoot, destination));
}

function copyLicense(name, source, destination) {
  const root = verifyPackage(name);
  fs.copyFileSync(path.join(root, source), path.join(licenseRoot, destination));
}

function listFiles(root, current = root) {
  const files = [];
  if (!fs.existsSync(current)) return files;
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    const absolute = path.join(current, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(root, absolute));
    else if (entry.isFile()) files.push(path.relative(root, absolute).replaceAll('\\', '/'));
  }
  return files;
}

function writeManifest() {
  const runtimeFiles = listFiles(webuiRoot)
    .filter((relative) => relative !== 'asset-manifest.json')
    .sort();
  if (!runtimeFiles.includes('markdown-sanitizer.js')) {
    throw new Error('scripts/webui/markdown-sanitizer.js is missing');
  }
  const files = {};
  for (const relative of runtimeFiles) {
    if (path.extname(relative).toLowerCase() === '.cjs') {
      throw new Error(`unexpected legacy source file in scripts/webui: ${relative}`);
    }
    const absolute = path.resolve(webuiRoot, relative);
    if (!absolute.startsWith(path.resolve(webuiRoot) + path.sep)) {
      throw new Error(`manifest path escaped scripts/webui: ${relative}`);
    }
    let data = fs.readFileSync(absolute);
    let algorithm = 'sha256';
    if (textAssetExtensions.has(path.extname(relative).toLowerCase())) {
      data = Buffer.from(data.toString('utf8').replace(/\r\n?/g, '\n'), 'utf8');
      algorithm = 'sha256-text-lf';
    }
    files[relative] = `${algorithm}:${crypto.createHash('sha256').update(data).digest('hex')}`;
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify({ schema_version: 1, files }, null, 2)}\n`, 'utf8');
}

if (process.argv.slice(2).includes('--manifest')) {
  writeManifest();
  process.exit(0);
}

const resolvedWebui = path.resolve(webuiRoot);
const resolvedVendor = path.resolve(vendorRoot);
if (!resolvedVendor.startsWith(resolvedWebui + path.sep)) {
  throw new Error('vendor output escaped scripts/webui');
}

// Clean generated WebUI outputs while preserving tracked static scripts
// (theme.js, mathjax-config.js, markdown-sanitizer.js).
for (const generatedRel of ['vendor', 'chunks', 'assets', 'app.js', 'app.css', 'index.html', 'logo.svg', 'asset-manifest.json']) {
  fs.rmSync(path.join(webuiRoot, generatedRel), { recursive: true, force: true });
}
fs.mkdirSync(fontRoot, { recursive: true });
fs.mkdirSync(licenseRoot, { recursive: true });

const rootLogoPath = path.join(repoRoot, 'logo.svg');
if (!fs.existsSync(rootLogoPath)) {
  throw new Error(`missing unified project logo: ${rootLogoPath}`);
}
fs.copyFileSync(rootLogoPath, path.join(webuiRoot, 'logo.svg'));

copyPackageFile('marked', 'lib/marked.umd.js', 'marked.js');
copyPackageFile('mathjax-full', 'es5/tex-svg.js', 'mathjax-tex-svg.js');

const fontPackages = [
  ['@fontsource-variable/ibm-plex-sans', 'IBM Plex Sans Variable', 'IBM Plex Sans'],
  ['@fontsource-variable/jetbrains-mono', 'JetBrains Mono Variable', 'JetBrains Mono'],
  ['@fontsource-variable/noto-serif-sc', 'Noto Serif SC Variable', 'Noto Serif SC'],
];
const fontCss = [];
for (const [name, sourceFamily, targetFamily] of fontPackages) {
  const root = verifyPackage(name);
  let css = fs.readFileSync(path.join(root, 'wght.css'), 'utf8');
  const files = [...css.matchAll(/url\(([^)]+)\)/g)].map((match) =>
    match[1].replace(/^['"]|['"]$/g, '')
  );
  for (const relative of new Set(files)) {
    const source = path.resolve(root, relative);
    const filesRoot = path.resolve(root, 'files') + path.sep;
    if (!source.startsWith(filesRoot) || path.extname(source) !== '.woff2') {
      throw new Error(`${name}: unsafe font reference ${relative}`);
    }
    fs.copyFileSync(source, path.join(fontRoot, path.basename(source)));
  }
  css = css
    .replaceAll(`font-family: '${sourceFamily}'`, `font-family: '${targetFamily}'`)
    .replaceAll('url(./files/', 'url(./fonts/');
  fontCss.push(`/* ${name}@${vendorPackageVersions[name]} */\n${css.trim()}`);
}
fs.writeFileSync(path.join(vendorRoot, 'fonts.css'), `${fontCss.join('\n\n')}\n`, 'utf8');

for (const [name, source, destination] of licenseTargets) {
  copyLicense(name, source, destination);
}

const notices = Object.entries(vendorPackageVersions)
  .map(([name, version]) => `${name}@${version}`)
  .join('\n');
fs.writeFileSync(
  path.join(vendorRoot, 'THIRD_PARTY_NOTICES.txt'),
  `ProbHub WebUI bundled offline dependencies\n\n${notices}\n\nReact, ReactDOM, Scheduler, Zustand, Lucide, and dnd-kit are bundled into app.js via Vite.\nFull license texts are in ./licenses/.\n`,
  'utf8'
);
