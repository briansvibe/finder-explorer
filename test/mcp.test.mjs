import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawn, execFileSync } from 'node:child_process';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const SERVER_PATH = path.join(REPO_ROOT, 'server', 'index.mjs');
const LAUNCHER_PATH = path.join(REPO_ROOT, 'bin', 'finder-server');
const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'finder-explorer-test-'));
const testDataDir = path.join(tmpBase, 'data');
const testWorkDir = path.join(tmpBase, 'work');
const testFile = path.join(testWorkDir, '测试 空格 文件.txt');
fs.mkdirSync(testDataDir, { recursive: true });
fs.mkdirSync(testWorkDir, { recursive: true });
fs.writeFileSync(testFile, 'hello finder-explorer cross-platform\n', 'utf8');
fs.writeFileSync(path.join(testWorkDir, '.hidden-dot'), 'hidden\n', 'utf8');
if (IS_WIN) {
  fs.writeFileSync(path.join(testWorkDir, 'desktop.ini'), 'win-sys\n', 'utf8');
  fs.writeFileSync(path.join(testWorkDir, '~$temp.docx'), 'office-lock\n', 'utf8');
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function validateInlineScripts(html, label) {
  const matches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert(matches.length === 1, `${label}: expected 1 script block, got ${matches.length}`);
  new vm.Script(matches[0][1], { filename: label });
}

function startServer(command, args) {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  let stderrBuf = '';
  child.stderr.on('data', (d) => { stderrBuf += d.toString(); });

  const rl = readline.createInterface({ input: child.stdout });
  const pending = new Map();
  let nextId = 1;

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const msg = JSON.parse(trimmed);
    const p = pending.get(msg.id);
    if (p) {
      pending.delete(msg.id);
      p.resolve(msg);
    }
  });

  function rpc(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout waiting for ${method}. stderr=${stderrBuf}`));
      }, 10000);
      pending.set(id, {
        resolve: (m) => { clearTimeout(t); resolve(m); },
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  return {
    rpc,
    getStderr: () => stderrBuf,
    close: () => {
      rl.close();
      child.kill();
    },
  };
}

async function runCoreSuite(server) {
  // 1. initialize & ping
  const init = await server.rpc('initialize', { protocolVersion: '2025-03-26' });
  assert(init.result?.capabilities?.tools && init.result?.capabilities?.resources, 'initialize capabilities');
  const ping = await server.rpc('ping');
  assert(ping.result && typeof ping.result === 'object', 'ping');

  // 2. tools/list & resources/list
  const tools = await server.rpc('tools/list');
  const toolNames = tools.result.tools.map((t) => t.name);
  for (const required of [
    'open_finder_browser',
    'show_files_inline',
    'list_directory',
    'get_recent_artifacts',
    'reveal_in_finder',
    'open_in_system',
    'copy_to_clipboard',
    'update_browser_prefs',
  ]) {
    assert(toolNames.includes(required), `missing tool: ${required}`);
  }

  const resList = await server.rpc('resources/list');
  assert(resList.result.resources.length === 2, 'resources list count');

  // 3. resources/read + script syntax validation
  const appRes = await server.rpc('resources/read', { uri: 'ui://finder-explorer/app.html' });
  assert(appRes.result.contents[0].mimeType === 'text/html;profile=mcp-app', 'app mime');
  validateInlineScripts(appRes.result.contents[0].text, 'app.html');

  const inlineRes = await server.rpc('resources/read', { uri: 'ui://finder-explorer/inline.html' });
  assert(inlineRes.result.contents[0].mimeType === 'text/html;profile=mcp-app', 'inline mime');
  validateInlineScripts(inlineRes.result.contents[0].text, 'inline.html');

  // 4. open_finder_browser
  const browser = await server.rpc('tools/call', {
    name: 'open_finder_browser',
    arguments: { path: testWorkDir },
  });
  const bsc = browser.result.structuredContent;
  assert(bsc.platform === process.platform, `platform mismatch: ${bsc.platform}`);
  assert(bsc.listing.breadcrumbs.length >= 1 && bsc.listing.breadcrumbs[0].isRoot === true, 'root breadcrumb');
  if (IS_WIN) {
    assert(bsc.fileManagerName === '资源管理器', 'win fileManagerName');
    assert(bsc.roots.some((r) => r.category === 'drive'), 'windows drives detected');
    assert(/^[A-Z]:\\$/i.test(bsc.listing.breadcrumbs[0].name), 'win drive root name');
  } else if (IS_MAC) {
    assert(bsc.fileManagerName === '访达', 'mac fileManagerName');
    assert(bsc.listing.breadcrumbs[0].name === '/', 'mac root name');
  }

  // 5. list_directory hidden filtering
  const hiddenOff = await server.rpc('tools/call', {
    name: 'list_directory',
    arguments: { path: testWorkDir, showHidden: false },
  });
  const namesOff = hiddenOff.result.structuredContent.listing.entries.map((e) => e.name);
  assert(namesOff.includes('测试 空格 文件.txt'), 'visible test file listed');
  assert(!namesOff.includes('.hidden-dot'), 'dotfile hidden');
  if (IS_WIN) {
    assert(!namesOff.includes('desktop.ini'), 'desktop.ini hidden on Windows');
    assert(!namesOff.includes('~$temp.docx'), 'Office temp file hidden on Windows');
  }

  const hiddenOn = await server.rpc('tools/call', {
    name: 'list_directory',
    arguments: { path: testWorkDir, showHidden: true },
  });
  const namesOn = hiddenOn.result.structuredContent.listing.entries.map((e) => e.name);
  assert(namesOn.includes('.hidden-dot'), 'dotfile shown when showHidden=true');

  // Windows drive root check
  if (IS_WIN) {
    const driveList = await server.rpc('tools/call', {
      name: 'list_directory',
      arguments: { path: 'C:', showHidden: false },
    });
    assert(driveList.result.structuredContent.listing.currentPath === 'C:\\', 'C: resolves to C:\\');
    assert(driveList.result.structuredContent.listing.parentPath === null, 'C:\\ has no parent');
  }

  // 6. show_files_inline with file:// URI + quoted path
  const fileUri = pathToFileURL(testFile).href;
  const inlineCall = await server.rpc('tools/call', {
    name: 'show_files_inline',
    arguments: {
      title: '测试卡片',
      paths: [fileUri, `"${testFile}"`],
    },
  });
  const isc = inlineCall.result.structuredContent;
  assert(isc.items.length === 2, 'inline items count');
  assert(isc.items[0].exists && isc.items[0].name === '测试 空格 文件.txt', 'file:// URI resolved');
  assert(isc.items[1].exists && isc.items[1].name === '测试 空格 文件.txt', 'quoted path resolved');

  // 7. update_browser_prefs pin/unpin (including case-insensitivity on Windows)
  await server.rpc('tools/call', { name: 'update_browser_prefs', arguments: { pinPath: testWorkDir } });
  const pinDupTarget = IS_WIN ? testWorkDir.toLowerCase() : testWorkDir;
  const pin2 = await server.rpc('tools/call', { name: 'update_browser_prefs', arguments: { pinPath: pinDupTarget } });
  assert(pin2.result.structuredContent.prefs.pinnedPaths.length === 1, 'pin dedup');
  const unpinTarget = IS_WIN ? testWorkDir.toUpperCase() : testWorkDir;
  const unpin = await server.rpc('tools/call', { name: 'update_browser_prefs', arguments: { unpinPath: unpinTarget } });
  assert(unpin.result.structuredContent.prefs.pinnedPaths.length === 0, 'unpin');

  // 8. get_recent_artifacts
  const artifacts = await server.rpc('tools/call', { name: 'get_recent_artifacts', arguments: {} });
  assert(Array.isArray(artifacts.result.structuredContent.artifacts.items), 'artifacts list');

  // 9. reveal_in_finder & open_in_system on nonexistent path return isError
  const missingReveal = await server.rpc('tools/call', {
    name: 'reveal_in_finder',
    arguments: { path: path.join(testWorkDir, 'does-not-exist-99999.txt') },
  });
  assert(missingReveal.result.isError === true, 'missing reveal returns isError');

  const missingOpen = await server.rpc('tools/call', {
    name: 'open_in_system',
    arguments: { path: path.join(testWorkDir, 'does-not-exist-99999.txt') },
  });
  assert(missingOpen.result.isError === true, 'missing open returns isError');

  // 10. copy_to_clipboard (verify roundtrip on Windows and macOS)
  const clipPayload = `finder-explorer 测试 ${testFile}`;
  const clipRes = await server.rpc('tools/call', {
    name: 'copy_to_clipboard',
    arguments: { text: clipPayload },
  });
  if (IS_WIN) {
    assert(!clipRes.result.isError, `Windows clipboard failed: ${JSON.stringify(clipRes.result)}`);
    const readBack = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-Clipboard'],
      { encoding: 'utf8' },
    ).trim();
    assert(readBack === clipPayload, `Windows clipboard mismatch: got "${readBack}"`);
  } else if (IS_MAC) {
    assert(!clipRes.result.isError, `macOS pbcopy failed: ${JSON.stringify(clipRes.result)}`);
    const readBack = execFileSync('pbpaste', [], { encoding: 'utf8' }).trim();
    assert(readBack === clipPayload, `macOS clipboard mismatch: got "${readBack}"`);
  }

  // 11. Manifest & config JSON validity
  const pJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'plugin.json'), 'utf8'));
  const mJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'mcp_config.json'), 'utf8'));
  assert(pJson.name === 'finder-explorer', 'plugin.json name');
  assert(mJson.mcpServers?.finder?.command, 'mcp_config command');

  return {
    platform: process.platform,
    toolsCount: toolNames.length,
    stderr: server.getStderr(),
  };
}

try {
  // Run main test via direct node invocation
  const directServer = startServer('node', [SERVER_PATH, `--data_dir=${testDataDir}`]);
  let summary;
  try {
    summary = await runCoreSuite(directServer);
  } finally {
    directServer.close();
  }

  // On macOS / Linux, also verify bin/finder-server launcher script works end-to-end
  let launcherVerified = false;
  if (!IS_WIN) {
    fs.chmodSync(LAUNCHER_PATH, 0o755);
    const bashServer = startServer('bash', [LAUNCHER_PATH, `--data_dir=${testDataDir}`]);
    try {
      const init = await bashServer.rpc('initialize', { protocolVersion: '2025-03-26' });
      assert(init.result?.serverInfo?.name === 'finder-explorer', 'bin/finder-server initialize');
      const tools = await bashServer.rpc('tools/list');
      assert(tools.result?.tools?.length >= 8, 'bin/finder-server tools/list');
      launcherVerified = true;
    } finally {
      bashServer.close();
    }
  }

  console.log(JSON.stringify({ ok: true, ...summary, launcherVerified }, null, 2));
} finally {
  fs.rmSync(tmpBase, { recursive: true, force: true });
}
