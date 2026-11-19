#!/usr/bin/env python3
"""Formats this project's GDScript: GDQuest's gdscript-formatter for layout, then the declaration order from
CONTRIBUTING.md ("File layout"), the same order tools/lint/lint.py checks.

Pipeline for each file:
  1. gdscript-formatter (if found), at lint.py's line length. It can't parse Redot-only syntax, so `T?` types,
     `uses` lines and `trait_name` are swapped for placeholders it accepts and swapped back afterwards, and it
     moves trailing `# lint-ignore:` comments, so those are lifted off and put back. It runs with 4-space indents
     (turned back into tabs) so it measures lines the way lint.py does. Files it still can't parse (struct files,
     syntax errors) skip this step.
  2. Reorder top-level declarations by lint.ORDER (engine callbacks in lint.ENGINE_CALLBACKS order; otherwise the
     original order is kept) and regenerate the blank lines between them: none inside a group, one between groups,
     two before functions and inner classes. Comments and standalone annotations directly above a declaration move
     with it. Files with #region markers or top-level code this can't classify are left in their original order.

Usage:
  python3 tools/lint/gdformat.py FILE.gd ...          format files in place
  python3 tools/lint/gdformat.py --check FILE.gd ...  exit 1 and list the files that would change
  python3 tools/lint/gdformat.py --stdin [--path P]   format stdin to stdout (P only labels errors)
  python3 tools/lint/gdformat.py --no-formatter ...    only reorder declarations

The formatter binary is found through --formatter, the GDSCRIPT_FORMATTER environment variable, PATH, or the
godot-format editor extension in ~/.cursor or ~/.vscode.
"""

import argparse
import glob
import os
import pathlib
import re
import shutil
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import lint  # noqa: E402

# gdscript-formatter lets a line run one column past --max-line-length, so ask for one less than lint.py allows.
FORMATTER_LINE_LENGTH = lint.MAX_LINE_LENGTH - 1
FUNCTION_KINDS = set(lint.ORDER[lint.ORDER.index("static init"):])
HEADER_KINDS = set(lint.ORDER[:lint.ORDER.index("uses") + 1])
EXTENSION_GLOBS = [
    "~/.cursor/extensions/dohe.godot-format-*/binaries/gdscript-formatter",
    "~/.vscode/extensions/dohe.godot-format-*/binaries/gdscript-formatter",
]

LINT_IGNORE = re.compile(r"\s*#\s*lint-ignore:[^\n]*$")
NULLABLE_MARK = "__redot_nullable__"
USES_MARK = "#__redot_uses__ "
TRAIT_MARK = "  #__redot_trait__"
# A `?` right after a type: after `: Type`, `-> Type`, or a typed parameter.
NULLABLE_TYPE = re.compile(r"((?::|->)\s*[A-Za-z_][\w.]*)\?")


# --- gdscript-formatter ---------------------------------------------------------------------------------------

def find_formatter(explicit=None):
    candidates = [explicit, os.environ.get("GDSCRIPT_FORMATTER"), shutil.which("gdscript-formatter")]
    for pattern in EXTENSION_GLOBS:
        candidates += sorted(glob.glob(os.path.expanduser(pattern)), reverse=True)
    for candidate in candidates:
        if candidate and os.access(str(candidate), os.X_OK):
            return str(candidate)
    return None


def hide_redot_syntax(text):
    lines = []
    for line in text.split("\n"):
        if line.startswith("uses "):
            line = USES_MARK + line[len("uses "):]
        elif line.startswith("trait_name "):
            line = "class_name " + line[len("trait_name "):] + TRAIT_MARK
        lines.append(NULLABLE_TYPE.sub(r"\1" + NULLABLE_MARK, line))
    return "\n".join(lines)


def restore_redot_syntax(text):
    lines = []
    for line in text.split("\n"):
        if line.startswith(USES_MARK):
            line = "uses " + line[len(USES_MARK):]
        elif line.startswith("class_name ") and line.endswith(TRAIT_MARK.strip()):
            line = "trait_name " + line[len("class_name "):].replace(TRAIT_MARK.strip(), "").rstrip()
        lines.append(line.replace(NULLABLE_MARK, "?"))
    return "\n".join(lines)


def lift_lint_ignores(text):
    """Takes trailing `# lint-ignore: ...` comments off their lines, since the formatter moves them onto a line of
    their own when it rewraps a statement, and lint.py only reads them on the statement's first line. Returns the
    text and (statement start, comment) pairs for put_back_lint_ignores()."""
    lines, lifted = [], []
    for line in text.split("\n"):
        match = LINT_IGNORE.search(line)
        if match and line[:match.start()].strip():
            lifted.append((statement_key(line[:match.start()]), match.group(0).strip()))
            line = line[:match.start()]
        lines.append(line)
    return "\n".join(lines), lifted


def statement_key(code):
    """What identifies a statement across rewrapping: its first line up to the first bracket, without spacing."""
    return re.split(r"[([{]", code.strip(), maxsplit=1)[0].replace(" ", "")


def put_back_lint_ignores(text, lifted):
    lines = text.split("\n")
    for key, comment in lifted:
        for index, line in enumerate(lines):
            if key and statement_key(line) == key and "lint-ignore" not in line:
                lines[index] = f"{line.rstrip()}  {comment}"
                break
    return "\n".join(lines)


def run_formatter(text, formatter):
    """The formatter's output, or the input unchanged when it is missing or can't parse the file."""
    if not formatter or re.search(r"^struct_name\b", text, re.MULTILINE):
        return text
    lifted_text, lifted = lift_lint_ignores(text)
    measure_in_spaces = '"""' not in text and "'''" not in text
    command = [formatter, "--stdout", f"--max-line-length={FORMATTER_LINE_LENGTH}"]
    if measure_in_spaces:
        command += ["--use-spaces", f"--indent-size={lint.TAB_WIDTH}"]
    result = subprocess.run(command, input=hide_redot_syntax(lifted_text), capture_output=True, text=True)
    if result.returncode != 0 or not result.stdout.strip() or "Skipped formatting" in result.stdout:
        return text
    formatted = restore_redot_syntax(result.stdout)
    if measure_in_spaces:
        formatted = spaces_to_tabs(formatted)
    return put_back_lint_ignores(formatted, lifted)


def spaces_to_tabs(text):
    """Turns the leading spaces of each line back into tabs. The formatter runs with spaces so it measures a tab as
    lint.TAB_WIDTH columns, the way lint.py and the Redot editor do; with tabs it counts them narrower."""
    lines = []
    for line in text.split("\n"):
        stripped = line.lstrip(" ")
        indent = len(line) - len(stripped)
        lines.append("\t" * (indent // lint.TAB_WIDTH) + " " * (indent % lint.TAB_WIDTH) + stripped)
    return "\n".join(lines)


# --- declaration order ----------------------------------------------------------------------------------------

def bracket_depth_change(code):
    return sum(code.count(c) for c in "([{") - sum(code.count(c) for c in ")]}")


def split_units(lines):
    """The header (class name, extends, uses, the script's doc comment) and the top-level declarations after it,
    each as [kind, name, lines, blank lines before it], or None when the file has something this can't safely
    move."""
    parsed = lint.split_code_and_comment(lines)
    header, units, pending = [], [], []
    current = None
    depth = 0
    blank_run = 0
    blank_before_pending = 0
    for raw, (code, _comment) in zip(lines, parsed):
        if raw.strip().startswith(("#region", "#endregion")):
            return None
        is_top_level = depth == 0 and raw[:1] not in (" ", "\t")
        if is_top_level and code.strip():
            kind, name = lint.classify(code.strip())
            if kind is None and not raw.startswith("@"):
                return None
            if kind is None:
                blank_before_pending = blank_run if not pending else blank_before_pending
                pending.append(raw)
            elif kind in HEADER_KINDS and not units:
                header += pending + [raw]
                pending, current = [], None
            else:
                blank_before = blank_before_pending if pending else blank_run
                current = [kind, name, pending + [raw], blank_before]
                units.append(current)
                pending = []
        elif depth == 0 and not raw.strip():
            if current is None and pending:
                header += pending
                pending = []
            if current is not None:
                current[2].append(raw)
            elif header:
                header.append(raw)
            blank_run += 1
            depth = max(0, depth + bracket_depth_change(code))
            continue
        elif is_top_level and raw.startswith("#"):
            blank_before_pending = blank_run if not pending else blank_before_pending
            pending.append(raw)
        elif current is not None:
            current[2].append(raw)
        else:
            header.append(raw)
        blank_run = 0
        depth = max(0, depth + bracket_depth_change(code))
    if pending:
        if units:
            units[-1][2].extend(pending)
        else:
            header += pending
    return header, units


def sort_key(position, unit):
    kind, name, _lines, _blank_before = unit
    callback = lint.ENGINE_CALLBACKS.index(name) if kind == "engine callback" else 0
    return (lint.ORDER.index(kind), callback, position)


def strip_blank_edges(lines):
    while lines and not lines[-1].strip():
        lines = lines[:-1]
    return lines


def blank_lines_between(previous_kind, kind, blank_before):
    """Two around functions and inner classes, one between groups, and inside a group the author's spacing (at
    most one blank line), so topic groups of exports stay apart."""
    if kind in FUNCTION_KINDS or previous_kind in FUNCTION_KINDS:
        return 2
    if previous_kind is None or kind != previous_kind:
        return 1
    return min(1, blank_before)


def reorder(text):
    lines = text.rstrip("\n").split("\n")
    split = split_units(lines)
    if split is None:
        return text
    header, units = split
    if not units:
        return text.rstrip("\n") + "\n"
    ordered = [unit for _position, unit in sorted(enumerate(units), key=lambda item: sort_key(*item))]
    output = strip_blank_edges(header)
    previous_kind = None
    for kind, _name, unit_lines, blank_before in ordered:
        if output:
            output += [""] * blank_lines_between(previous_kind, kind, blank_before)
        output += strip_blank_edges(unit_lines)
        previous_kind = kind
    return "\n".join(output) + "\n"


def format_text(text, formatter):
    return reorder(run_formatter(text, formatter))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("files", nargs="*", help=".gd files to format in place")
    parser.add_argument("--check", action="store_true", help="only report files that would change")
    parser.add_argument("--stdin", action="store_true", help="format stdin to stdout")
    parser.add_argument("--path", help="the file stdin came from (for messages only)")
    parser.add_argument("--formatter", help="path to the gdscript-formatter binary")
    parser.add_argument("--no-formatter", action="store_true", help="only reorder declarations")
    args = parser.parse_args()
    formatter = None if args.no_formatter else find_formatter(args.formatter)

    if args.stdin:
        sys.stdout.write(format_text(sys.stdin.read(), formatter))
        return 0

    changed = []
    for file in args.files:
        path = pathlib.Path(file)
        original = path.read_text()
        formatted = format_text(original, formatter)
        if formatted != original:
            changed.append(file)
            if not args.check:
                path.write_text(formatted)
    for file in changed:
        print(f"{file}: {'would be reformatted' if args.check else 'reformatted'}")
    return 1 if args.check and changed else 0


if __name__ == "__main__":
    sys.exit(main())
