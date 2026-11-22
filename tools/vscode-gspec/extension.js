// Lists, runs and debugs gspec specs in the Test Explorer. All work goes through
// res://spec/support/vscode_runner.tscn, which prints one JSON event per line.
//
// Debug runs the same way as Run, headless, but connected to the Redot editor's script debugger (--remote-debug),
// with the workspace's enabled .gd breakpoints passed on the command line (--breakpoints). Execution stops in the
// Redot editor, which shows the stack and variables and steps. Its debug server only listens while the editor plays
// a scene unless Debug > Keep Debug Server Open is checked, so Debug checks the port first. An engine paused at a
// breakpoint doesn't run its main loop, so it can't draw a window or handle SIGTERM: debug engines stay headless and
// are stopped with SIGKILL.
const vscode = require('vscode');
const cp = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

const MARKER = '@@GSPEC@@';
const RUNNER_SCENE = 'res://spec/support/vscode_runner.tscn';

function activate(context) {
  const folder = (vscode.workspace.workspaceFolders || []).find((f) =>
    fs.existsSync(path.join(f.uri.fsPath, 'project.godot')),
  );
  if (!folder) {
    return;
  }
  const root = folder.uri.fsPath;

  const controller = vscode.tests.createTestController('gspec', 'GSpec');
  context.subscriptions.push(controller);
  const log = vscode.window.createOutputChannel('GSpec');
  context.subscriptions.push(log);

  // Test item -> { file, filter } for running it: the spec file plus a description filter.
  const targets = new WeakMap();

  const toUri = (resPath) => vscode.Uri.file(path.join(root, resPath.replace(/^res:\/\//, '')));
  const config = () => vscode.workspace.getConfiguration('gspec');

  // Engines still running, killed when the extension shuts down so none outlive the window.
  const engines = new Set();
  const stops = new Map();
  context.subscriptions.push({ dispose: () => engines.forEach((engine) => stops.get(engine)()) });

  // Enabled breakpoints in this project's .gd files, as Redot's --breakpoints list (res://path:line, 1-based).
  function breakpointList() {
    return vscode.debug.breakpoints
      .filter((breakpoint) => breakpoint.enabled && breakpoint instanceof vscode.SourceBreakpoint)
      .map((breakpoint) => breakpoint.location)
      .filter((location) => location.uri.fsPath.startsWith(root + path.sep) && location.uri.fsPath.endsWith('.gd'))
      .map((location) => {
        const relative = path.relative(root, location.uri.fsPath).split(path.sep).join('/');
        return `res://${relative}:${location.range.start.line + 1}`;
      });
  }

  function isListening(port) {
    return new Promise((resolve) => {
      const socket = net.connect(port, '127.0.0.1');
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => resolve(false));
    });
  }

  // Runs the engine with the runner scene, calling onEvent per JSON event and onOutput per other line. A debug run
  // opens a window and connects to the editor's debugger; timeoutSeconds, when set, kills an engine that hangs.
  function runEngine(args, token, onEvent, onOutput, options = {}) {
    return new Promise((resolve) => {
      const redot = config().get('redotPath');
      const engineArgs = ['--headless', '--path', root];
      if (options.debug) {
        engineArgs.push('--remote-debug', `tcp://127.0.0.1:${config().get('debugPort')}`);
      }
      const stop = () => engine.kill(options.debug ? 'SIGKILL' : 'SIGTERM');
      const breakpoints = options.debug ? breakpointList() : [];
      if (breakpoints.length) {
        engineArgs.push('--breakpoints', breakpoints.join(','));
      }
      const engine = cp.spawn(redot, [...engineArgs, RUNNER_SCENE, '--', ...args], { cwd: root });
      engines.add(engine);
      stops.set(engine, stop);
      if (token) {
        token.onCancellationRequested(stop);
      }
      let timer;
      if (options.timeoutSeconds) {
        timer = setTimeout(() => {
          onOutput(`GSpec: the engine didn't finish within ${options.timeoutSeconds}s (setting gspec.discoveryTimeoutSeconds); stopped it.`);
          stop();
        }, options.timeoutSeconds * 1000);
      }

      const readLines = (stream) => {
        let pending = '';
        stream.on('data', (chunk) => {
          const lines = (pending + chunk.toString()).split('\n');
          pending = lines.pop();
          for (const line of lines) {
            const at = line.indexOf(MARKER);
            if (at < 0) {
              onOutput(line);
              continue;
            }
            try {
              onEvent(JSON.parse(line.slice(at + MARKER.length)));
            } catch {
              onOutput(line);
            }
          }
        });
      };
      readLines(engine.stdout);
      readLines(engine.stderr);

      const finish = () => {
        clearTimeout(timer);
        engines.delete(engine);
        stops.delete(engine);
        resolve();
      };
      engine.on('error', (error) => {
        onOutput(`Could not start Redot at "${redot}" (setting gspec.redotPath): ${error.message}`);
        finish();
      });
      engine.on('close', finish);
    });
  }

  // Zero-based line of a description in the spec source. Formatted descriptions
  // ("builds a walkable %s ...") only match by a prefix of their words.
  function lineOf(lines, description) {
    const words = description.split(' ');
    for (let count = words.length; count >= 2; count--) {
      const prefix = '"' + words.slice(0, count).join(' ');
      const index = lines.findIndex((line) => line.includes(prefix));
      if (index >= 0) {
        return index;
      }
    }
    return 0;
  }

  function createItem(id, label, uri, lines, target) {
    const item = controller.createTestItem(id, label, uri);
    item.range = new vscode.Range(lineOf(lines, label), 0, lineOf(lines, label), 0);
    targets.set(item, target);
    return item;
  }

  // Discovery runs one at a time; a request during a run starts one more pass afterwards.
  let discovering = null;
  let discoverAgain = false;
  function discover() {
    if (discovering) {
      discoverAgain = true;
      return discovering;
    }
    discovering = discoverOnce().finally(() => {
      discovering = null;
      if (discoverAgain) {
        discoverAgain = false;
        discover();
      }
    });
    return discovering;
  }

  async function discoverOnce() {
    const found = [];
    const output = [];
    await runEngine(['--list'], undefined, (event) => {
      if (event.event === 'test') {
        found.push(event);
      }
    }, (line) => output.push(line), { timeoutSeconds: config().get('discoveryTimeoutSeconds') });

    const files = new Map();
    for (const test of found) {
      const uri = toUri(test.file);
      const lines = fs.readFileSync(uri.fsPath, 'utf8').split('\n');

      let parent = files.get(test.file);
      if (!parent) {
        parent = controller.createTestItem(test.file, path.basename(uri.fsPath), uri);
        targets.set(parent, { file: test.file, filter: null });
        files.set(test.file, parent);
      }

      const groups = [];
      for (const group of test.groups) {
        groups.push(group);
        const id = `${test.file}::${groups.join(' > ')}`;
        let item = parent.children.get(id);
        if (!item) {
          item = createItem(id, group, uri, lines, { file: test.file, filter: groups.join(' > ') });
          parent.children.add(item);
        }
        parent = item;
      }

      const fullDescription = groups.length ? `${groups.join(' > ')} ${test.name}` : test.name;
      const item = createItem(test.id, test.name, uri, lines, { file: test.file, filter: fullDescription });
      parent.children.add(item);
    }
    controller.items.replace([...files.values()]);

    if (found.length === 0) {
      log.appendLine(output.join('\n'));
      vscode.window.showWarningMessage('GSpec found no specs; see the engine output in the GSpec output channel.');
    }
  }

  function leavesOf(item) {
    if (item.children.size === 0) {
      return [item];
    }
    const leaves = [];
    item.children.forEach((child) => leaves.push(...leavesOf(child)));
    return leaves;
  }

  async function runTests(request, token, debug = false) {
    if (debug) {
      const port = config().get('debugPort');
      if (!(await isListening(port))) {
        vscode.window.showErrorMessage(
          `GSpec Debug needs the Redot editor's debug server on port ${port}. Open the project in the Redot editor ` +
            'and check Debug > Keep Debug Server Open (or set gspec.debugPort to its network/debug/remote_port).',
        );
        return;
      }
    }
    const run = controller.createTestRun(request);
    const excluded = new Set(request.exclude || []);
    const requested = [];
    (request.include || controller.items).forEach((item) => requested.push(item));

    // One engine run per requested item: its spec file, filtered down to that item.
    for (const item of requested) {
      if (token.isCancellationRequested) {
        break;
      }
      const target = targets.get(item);
      if (!target) {
        continue;
      }

      const leaves = leavesOf(item).filter((leaf) => !excluded.has(leaf));
      const leavesById = new Map(leaves.map((leaf) => [leaf.id, leaf]));
      leaves.forEach((leaf) => run.started(leaf));

      const reported = new Set();
      const output = [];
      const args = target.filter ? ['--filter', target.filter, target.file] : [target.file];
      if (debug) {
        const breakpoints = breakpointList();
        run.appendOutput(`Debugging in the Redot editor with breakpoints: ${breakpoints.join(', ') || 'none'}\r\n`);
      }
      await runEngine(args, token, (event) => {
        if (event.event !== 'result') {
          return;
        }
        const test = leavesById.get(event.id);
        if (!test) {
          return;
        }
        reported.add(test);

        if (event.status === 'passed') {
          run.passed(test, event.duration_ms);
        } else if (event.status === 'pending') {
          run.skipped(test);
        } else {
          const messages = (event.failures.length ? event.failures : [event.status]).map((text) => {
            const message = new vscode.TestMessage(text);
            message.location = new vscode.Location(test.uri, test.range);
            return message;
          });
          run.failed(test, messages, event.duration_ms);
        }
      }, (line) => {
        output.push(line);
        run.appendOutput(line + '\r\n');
      }, { debug });

      for (const leaf of leaves) {
        if (!reported.has(leaf) && !token.isCancellationRequested) {
          run.errored(leaf, new vscode.TestMessage('The spec run reported no result. Last engine output:\n' + output.slice(-20).join('\n')));
        }
      }
    }
    run.end();
  }

  controller.refreshHandler = discover;
  controller.createRunProfile('Run', vscode.TestRunProfileKind.Run, (request, token) => runTests(request, token), true);
  controller.createRunProfile('Debug', vscode.TestRunProfileKind.Debug, (request, token) => runTests(request, token, true), true);

  let pendingDiscovery;
  const rediscover = () => {
    clearTimeout(pendingDiscovery);
    pendingDiscovery = setTimeout(discover, 500);
  };
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, 'spec/**/*.gd'));
  watcher.onDidChange(rediscover);
  watcher.onDidCreate(rediscover);
  watcher.onDidDelete(rediscover);
  context.subscriptions.push(watcher);

  discover();
}

function deactivate() {}

module.exports = { activate, deactivate };
