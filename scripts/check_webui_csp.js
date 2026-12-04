const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const webuiOutputDir = path.join(root, 'scripts', 'webui');
const webuiSrcDir = path.join(root, 'webui', 'src');
const htmlPath = path.join(webuiOutputDir, 'index.html');

function lineAt(text, offset) {
  return text.slice(0, offset).split('\n').length;
}

function listFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...listFiles(full));
    else if (entry.isFile()) results.push(full);
  }
  return results;
}

function checkBuiltHtml(errors) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  if (!html.includes('<meta name="probhub-csrf-token" content="{{ csrf_token }}"')) {
    errors.push(`${htmlPath}: missing CSRF meta token placeholder`);
  }
  const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/gi)];
  for (const m of inlineScripts) {
    errors.push(`${htmlPath}:${lineAt(html, m.index)} inline <script> tag is forbidden`);
  }
  const styleTags = [...html.matchAll(/<style\b[^>]*>/gi)];
  for (const m of styleTags) {
    errors.push(`${htmlPath}:${lineAt(html, m.index)} inline <style> tag is forbidden`);
  }
  const inlineHandlers = [...html.matchAll(/\son[a-z]+\s*=/gi)];
  for (const m of inlineHandlers) {
    errors.push(`${htmlPath}:${lineAt(html, m.index)} inline event handler attribute is forbidden`);
  }
  const crossOrigins = [...html.matchAll(/\bcrossorigin\b/gi)];
  for (const m of crossOrigins) {
    errors.push(`${htmlPath}:${lineAt(html, m.index)} crossorigin attribute is disallowed`);
  }
  const externalUrls = [...html.matchAll(/(?:src|href)\s*=\s*['"]\s*https?:\/\//gi)];
  for (const m of externalUrls) {
    errors.push(`${htmlPath}:${lineAt(html, m.index)} external URL reference is forbidden`);
  }
  const requiredEntries = [
    '/webui/assets/theme.js',
    '/webui/assets/vendor/fonts.css',
    '/webui/assets/vendor/marked.js',
    '/webui/assets/markdown-sanitizer.js',
    '/webui/assets/mathjax-config.js',
    '/webui/assets/vendor/mathjax-tex-svg.js',
    '/webui/assets/app.js',
    '/webui/assets/app.css',
  ];
  for (const asset of requiredEntries) {
    if (!html.includes(asset)) {
      errors.push(`${htmlPath}: missing required entry asset ${asset}`);
    }
  }
}

function checkBuiltScripts(errors) {
  const cdnMarkers = ['cdn.', 'fonts.googleapis.com', 'unpkg.com', 'jsdelivr.net'];
  for (const rel of ['app.js', 'markdown-sanitizer.js']) {
    const target = path.join(webuiOutputDir, rel);
    const content = fs.readFileSync(target, 'utf8');
    for (const marker of cdnMarkers) {
      if (content.includes(marker)) {
        errors.push(`${target}: contains disallowed external CDN marker "${marker}"`);
      }
    }
  }
}

function checkSourceFiles(errors) {
  const files = listFiles(webuiSrcDir).filter((f) => /\.(ts|tsx)$/.test(f));
  if (files.length === 0) {
    errors.push(`${webuiSrcDir}: no TypeScript source files found`);
    return 0;
  }
  const forbiddenPatterns = [
    { name: 'dangerouslySetInnerHTML', regex: /dangerouslySetInnerHTML/g },
    { name: 'innerHTML assignment', regex: /\.innerHTML\s*=/g },
    { name: 'eval()', regex: /\beval\s*\(/g },
    { name: 'new Function()', regex: /new\s+Function\s*\(/g },
  ];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    for (const rule of forbiddenPatterns) {
      let match;
      while ((match = rule.regex.exec(content)) !== null) {
        errors.push(`${file}:${lineAt(content, match.index)} forbidden ${rule.name}`);
      }
    }
  }
  return files.length;
}

function main() {
  const errors = [];
  checkBuiltHtml(errors);
  checkBuiltScripts(errors);
  const srcCount = checkSourceFiles(errors);
  if (errors.length) {
    throw new Error(`WebUI CSP check failed:\n${errors.join('\n')}`);
  }
  process.stdout.write(`WebUI CSP check passed: html + scripts + ${srcCount} TS/TSX source files\n`);
}

try {
  main();
} catch (error) {
  console.error(error.message || error);
  process.exitCode = 1;
}
