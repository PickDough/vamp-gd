// Formats GDScript through tools/lint/gdformat.py and shows tools/lint/lint.py findings as diagnostics.
// Both scripts live in the project, so the editor always applies the same rules as the CLI and the git hook.
const vscode = require('vscode');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const FINDING = /^(.+?):(\d+):(\d+): ([\w-]+): (.*)$/;

function activate(context) {
  const folder = (vscode.workspace.workspaceFolders || []).find((f) =>
    fs.existsSync(path.join(f.uri.fsPath, 'project.godot')),
  );
  if (!folder) {
    return;
  }
  const root = folder.uri.fsPath;
  const output = vscode.window.createOutputChannel('Vamp GDScript Tools');
  // A name of its own: godot-format already uses 'gdscript-lint', and collections that share a name share one owner,
  // so its clears would wipe these findings.
  const diagnostics = vscode.languages.createDiagnosticCollection('vamp-gdscript-lint');
  const log = (message) => output.appendLine(`[${new Date().toLocaleTimeString()}] ${message}`);
  context.subscriptions.push(output, diagnostics);

  const config = () => vscode.workspace.getConfiguration('vampGdscript');
  const script = (name) => path.join(root, 'tools', 'lint', name);

  function run(args, input) {
    return new Promise((resolve) => {
      const child = cp.spawn(config().get('python'), args, { cwd: root });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => (stdout += chunk));
      child.stderr.on('data', (chunk) => (stderr += chunk));
      child.on('error', (error) => resolve({ code: -1, stdout, stderr: String(error) }));
      child.on('close', (code) => resolve({ code, stdout, stderr }));
      if (input !== undefined) {
        child.stdin.end(input);
      }
    });
  }

  function formatterArgs() {
    const formatter = config().get('formatterPath');
    return formatter ? ['--formatter', formatter] : [];
  }

  context.subscriptions.push(
    vscode.languages.registerDocumentFormattingEditProvider('gdscript', {
      async provideDocumentFormattingEdits(document) {
        const original = document.getText();
        const result = await run(
          [script('gdformat.py'), '--stdin', '--path', document.fileName, ...formatterArgs()],
          original,
        );
        const name = path.relative(root, document.fileName);
        if (result.code !== 0) {
          log(`format failed for ${name}:\n${result.stderr}`);
          vscode.window.showWarningMessage(`GDScript format failed for ${name}; see the Vamp GDScript Tools output.`);
          return [];
        }
        if (result.stdout === original) {
          log(`format ${name}: already formatted`);
          return [];
        }
        log(`format ${name}: reformatted`);
        const whole = new vscode.Range(document.positionAt(0), document.positionAt(original.length));
        return [vscode.TextEdit.replace(whole, result.stdout)];
      },
    }),
  );

  function publish(stdout, onlyFiles) {
    const byFile = new Map();
    for (const file of onlyFiles || []) {
      byFile.set(file, []);
    }
    for (const line of stdout.split('\n')) {
      const match = FINDING.exec(line.trim());
      if (!match) {
        continue;
      }
      const [, file, lineNumber, column, rule, message] = match;
      const position = new vscode.Position(Number(lineNumber) - 1, Math.max(0, Number(column) - 1));
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(position, position.translate(0, 1)),
        message,
        rule === 'engine' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning,
      );
      diagnostic.source = 'lint.py';
      diagnostic.code = rule;
      const absolute = path.join(root, file);
      if (!byFile.has(absolute)) {
        byFile.set(absolute, []);
      }
      byFile.get(absolute).push(diagnostic);
    }
    if (!onlyFiles) {
      diagnostics.clear();
    }
    for (const [file, list] of byFile) {
      diagnostics.set(vscode.Uri.file(file), list);
    }
  }

  async function lintDocument(document) {
    if (document.languageId !== 'gdscript' || !config().get('lintOnSave')) {
      return;
    }
    if (!document.fileName.startsWith(root + path.sep)) {
      return;
    }
    const result = await run([script('lint.py'), '--no-engine', document.fileName]);
    publish(result.stdout, [document.fileName]);
    const count = result.stdout.split('\n').filter((line) => FINDING.test(line.trim())).length;
    log(`lint ${path.relative(root, document.fileName)}: ${count} finding(s)${result.code < 0 ? ` (${result.stderr})` : ''}`);
  }

  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(lintDocument),
    vscode.workspace.onDidOpenTextDocument(lintDocument),
    vscode.commands.registerCommand('vampGdscript.lintProject', () =>
      vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Linting GDScript (with Redot engine pass)' },
        async () => {
          const result = await run([script('lint.py')]);
          publish(result.stdout);
          log(`lint project: ${result.stderr.trim() || 'no findings'}`);
        },
      ),
    ),
    vscode.commands.registerCommand('vampGdscript.formatProject', async () => {
      const files = await vscode.workspace.findFiles('**/*.gd', '{addons,.addons,.godot}/**');
      const result = await run([script('gdformat.py'), ...formatterArgs(), ...files.map((f) => f.fsPath)]);
      log(result.stdout.trim() || 'format project: nothing to format');
      output.show(true);
    }),
  );
  log(`active in ${root}`);
  vscode.workspace.textDocuments.forEach(lintDocument);
}

function deactivate() {}

module.exports = { activate, deactivate };
