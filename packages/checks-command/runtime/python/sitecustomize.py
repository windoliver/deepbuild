# The command check kind's read tracer for Python (#30), as check.kind@1's tracer.mjs is for Node (#314): on the
# run's PYTHONPATH, every Python process of the run loads it at startup, and an audit hook records every file the
# process opens for reading (its imports too) in the file DEEP_CHECK_READS names, and every program it starts in
# the file DEEP_CHECK_SPAWNS names, with whether the child's environment still loads the run's tracers (Python's and
# Node's), so the runner judges a Python's child as it judges a Node's. Each file ends in
# a trailer counting this process's lines. A Python started with -I, -S or -E never loads it: the runner never
# counts a run that starts one.
import atexit
import json
import os
import sys

_files = {'reads': os.environ.get('DEEP_CHECK_READS'), 'spawns': os.environ.get('DEEP_CHECK_SPAWNS')}
_counts = {'reads': 0, 'spawns': 0}
_fds = {}
for _name, _path in _files.items():
    if _path:
        try:
            _fds[_name] = os.open(_path, os.O_WRONLY | os.O_APPEND | os.O_CREAT | getattr(os, 'O_BINARY', 0), 0o600)
        except OSError:
            pass  # the runner's file; no trace is no count


def _write(name, line):
    fd = _fds.get(name)
    if fd is None:
        return
    try:
        os.write(fd, (line + '\n').encode('utf-8', 'surrogateescape'))
        _counts[name] += 1
    except OSError:
        pass  # the runner's file; a failed write loses one line


def _text(value):
    if isinstance(value, bytes):
        return os.fsdecode(value)
    return str(value)


def _read(path):
    if isinstance(path, int) or path is None:
        return
    try:
        path = os.path.abspath(_text(os.fspath(path)))
    except (TypeError, ValueError):
        return
    if '\n' in path:
        return
    _write('reads', path)
    # A read through a symbolic link is a read of the file it points to as well.
    try:
        real = os.path.realpath(path)
    except (OSError, ValueError):
        return
    if real != path:
        _write('reads', real)


_ACCMODE = getattr(os, 'O_ACCMODE', os.O_RDONLY | os.O_WRONLY | os.O_RDWR)
_HERE = os.path.dirname(os.path.abspath(__file__))
_NODE_OPTIONS = os.environ.get('NODE_OPTIONS')


def _loads_tracer(env):
    """Whether a child given this environment (None: this process's) loads this tracer and writes where this one does."""
    env = os.environ if env is None else env

    def value(name):
        for key in (name, os.fsencode(name)):
            try:
                return _text(env[key])
            except (KeyError, TypeError):
                continue
        return None

    try:
        paths = (value('PYTHONPATH') or '').split(os.pathsep)
        same = all(value(k) == _files[n] for n, k in (('reads', 'DEEP_CHECK_READS'), ('spawns', 'DEEP_CHECK_SPAWNS')))
        # The run's Node loaders too: a Node child given other options runs without the tracer.
        return paths[0] == _HERE and value('PYTHONHOME') is None and same and _NODE_OPTIONS is not None and value('NODE_OPTIONS') == _NODE_OPTIONS
    except Exception:
        return False


_BACKSLASH = chr(92)


def _words(line):
    words, word, quoted, at = [], None, False, 0
    while at < len(line):
        char = line[at]
        if char == _BACKSLASH:
            run = 0
            while at < len(line) and line[at] == _BACKSLASH:
                run, at = run + 1, at + 1
            before_quote = at < len(line) and line[at] == '"'
            word = (word or '') + _BACKSLASH * (run // 2 if before_quote else run)
            if before_quote and run % 2:
                word, at = word + '"', at + 1
            continue
        if char == '"':
            quoted, word = not quoted, word or ''
        elif char in ' \t' and not quoted:
            if word is not None:
                words.append(word)
            word = None
        else:
            word = (word or '') + char
        at += 1
    return words if word is None else words + [word]


def _spawn(file, args, shell, env):
    try:
        argv = [_text(a) for a in args] if isinstance(args, (list, tuple)) else ([_text(args)] if args is not None else [])
        _write('spawns', json.dumps({'file': _text(file), 'args': argv, 'shell': shell, 'detached': False, 'traced': _loads_tracer(env)}, separators=(',', ':')))
    except (TypeError, ValueError):
        pass


def _hook(event, args):
    if event == 'open':
        path, mode, flags = args
        reading = ('r' in mode or '+' in mode) if isinstance(mode, str) else (flags & _ACCMODE) in (os.O_RDONLY, os.O_RDWR)
        if reading:
            _read(path)
    elif event == 'subprocess.Popen':
        executable, argv, env = args[0], args[1], args[3]
        argv = (_words(_text(argv)) if os.name == 'nt' else [argv]) if isinstance(argv, (str, bytes)) else list(argv or [])
        _spawn(executable or (argv[0] if argv else ''), argv[1:], False, env)
    elif event == 'os.system':
        _spawn('/bin/sh', ['-c', args[0]], False, None)
    elif event in ('os.posix_spawn', 'os.exec', 'os.spawn'):
        path, argv, env = (args[1], args[2], args[3]) if event == 'os.spawn' else (args[0], args[1], args[2])
        _spawn(path, list(argv or [])[1:], False, env)
        # The program that takes this process's place writes trailers of its own: this one closes its lines now.
        if event == 'os.exec':
            _close()


def _close():
    for name, fd in _fds.items():
        try:
            os.write(fd, (json.dumps({'deep': 'end', 'lines': _counts[name]}, separators=(',', ':')) + '\n').encode())
        except OSError:
            pass
        _counts[name] = 0


def _forked():
    # A forked child counts only the lines it writes itself: its parent's trailer counts the rest.
    for name in _counts:
        _counts[name] = 0


if _fds:
    atexit.register(_close)
    if hasattr(os, 'register_at_fork'):
        os.register_at_fork(after_in_child=_forked)
    sys.addaudithook(_hook)
