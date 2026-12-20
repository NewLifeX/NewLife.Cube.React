/**
 * 正式版发版门禁：上游 NewLife.* NuGet 与 @newlifex/cube 不得使用预发布版本。
 *
 * 测试版发布（publish-beta）不走此门禁；正式 tag 触发 publish 前运行本脚本。
 * 检查范围：仓库内所有 csproj 的直接 PackageReference + 前端 package.json。
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(import.meta.dirname, '..');
const skipped = new Set(['.git', 'node_modules', 'bin', 'obj', '.tmp', '.vs', 'wwwroot', 'dist']);
const files = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!skipped.has(entry.name)) walk(path.join(dir, entry.name));
    } else if (entry.isFile() && entry.name.endsWith('.csproj')) {
      files.push(path.join(dir, entry.name));
    }
  }
}

walk(root);

const issues = [];
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(/<PackageReference\s+Include="(NewLife\.[^"]+)"\s+Version="([^"]+)"/g)) {
    if (match[2].includes('-')) {
      issues.push(`${path.relative(root, file)}: ${match[1]} ${match[2]}`);
    }
  }
}

const webPackage = path.join(root, 'NewLife.Cube.React', 'web', 'package.json');
if (fs.existsSync(webPackage)) {
  const pkg = JSON.parse(fs.readFileSync(webPackage, 'utf8'));
  for (const [name, version] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (name.startsWith('@newlifex/') && String(version).includes('-')) {
      issues.push(`NewLife.Cube.React/web/package.json: ${name} ${version}`);
    }
  }
}

if (issues.length) {
  console.error('正式版门禁未通过：以下上游依赖仍为预发布版，请等待正式版后升级。');
  for (const issue of issues) console.error(`- ${issue}`);
  process.exit(1);
}

console.log(`正式版门禁通过：检查 ${files.length} 个 .csproj 与前端依赖，未发现预发布 NewLife 依赖。`);
