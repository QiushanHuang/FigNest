"""Human-facing CLI help and diagnostics. Commands, options and JSON field names are stable."""
import argparse
import json
import locale
from pathlib import Path
import re
import sys

LANGUAGES = ('system', 'zh-CN', 'en')


def selected_language(argv):
    """Resolve help text before argparse handles --help, including subcommands."""
    value = 'en'  # Preserve existing diagnostic text for script callers by default.
    for pos, arg in enumerate(argv):
        if arg == '--':
            break
        if arg == '--language' and pos + 1 < len(argv):
            value = argv[pos+1]
        elif arg.startswith('--language='):
            value = arg.partition('=')[2]
    if value == 'system':
        value = 'zh-CN' if (locale.getlocale()[0] or '').lower().startswith('zh') else 'en'
    return value


class Parser(argparse.ArgumentParser):
    def __init__(self, *args, **kwargs):
        self.chinese = selected_language(sys.argv[1:]) == 'zh-CN'
        super().__init__(*args, add_help=False, **kwargs)
        if self.chinese:
            self._positionals.title = '命令'
            self._optionals.title = '选项'
        self.add_argument('-h', '--help', action='help', help=self.text('显示帮助并退出', 'show this help message and exit'))
        self.add_argument('--language', choices=LANGUAGES, default=argparse.SUPPRESS,
                          help=self.text('帮助与错误提示的语言。导出时也指定新快照的初始语言。',
                                         'Language for help, errors and new snapshots on export.'))

    def text(self, zh, en):
        return zh if self.chinese else en

    def format_usage(self):
        value = super().format_usage()
        return value.replace('usage: ', '用法: ', 1) if self.chinese else value

    def format_help(self):
        value = super().format_help()
        return value.replace('usage: ', '用法: ', 1) if self.chinese else value

    def error(self, message):
        if not self.chinese:
            return super().error(message)
        self.print_usage(sys.stderr)
        detail = message
        if 'invalid choice:' in message:
            detail = '选项值无效，请检查用法中的可选值。'
        elif message.startswith('the following arguments are required:'):
            detail = '缺少必填参数：' + message.partition(':')[2].strip()
        elif message.startswith('one of the arguments '):
            detail = '请选择其中一项：' + ' '.join(re.findall(r'--[a-z-]+', message))
        elif message.startswith('unrecognized arguments:'):
            detail = '无法识别的参数：' + message.partition(':')[2].strip()
        elif message.startswith('argument '):
            detail = '无效的参数：' + message.partition(':')[0].removeprefix('argument ')
        self.exit(2, f'{self.prog}：{detail}\n')

    def diagnostic(self, exc):
        key = str(exc)
        if not self.chinese:
            return f'ERROR: {key}'
        directory = Path(getattr(sys, '_MEIPASS', Path(__file__).resolve().parents[1]))
        table = json.loads((directory/'assets/messages.json').read_text())
        prefix, _, suffix = key.partition(': ')
        if key in table:
            text = table[key][0]
        elif prefix in table:
            text = table[prefix][0] + '：' + suffix
        elif 'expected text, at most' in key:
            text = '文本长度超出上限。' + key.partition(':')[0]
        elif re.fullmatch(r'unknown (?:libraries|images|folders|attachments) id', key):
            text = '找不到指定项目。'
        elif 'is in the library trash' in key:
            text = '该项目在回收区中。'
        elif isinstance(exc, json.JSONDecodeError):
            text = f'JSON 格式无效，第 {exc.lineno} 行，第 {exc.colno} 列。'
        elif isinstance(exc, OSError):
            text = f'文件或系统操作失败，错误码 {exc.errno}。' + (str(exc.filename) if exc.filename else '')
        else:
            text = key
        return '错误：' + text
