#!/bin/zsh
# Uses only macOS system components; records both stdout and stderr.
package_dir="$(cd -- "$(dirname -- "$0")" && pwd)" || exit 1
log_file="$package_dir/reinstall.log"
if ! ( : > "$log_file" ) 2>/dev/null; then
  log_file="$(/usr/bin/mktemp "${TMPDIR:-/tmp/}wps-font-audit-reinstall.XXXXXX")" || exit 1
fi
{
  printf 'WPS 字体审计 · reinstall\n'
  /usr/bin/sw_vers
  /usr/bin/uname -m
  printf '安装包目录：%s\n' "$package_dir"
} >> "$log_file" 2>&1
install_status=0
if [[ ! -f "$package_dir/scripts/install-macos.js" || ! -f "$package_dir/package.json" ]]; then
  printf '安装包不完整：请完整解压 ZIP，不要单独移动 .command 文件。\n' >> "$log_file"
  install_status=2
else
  printf '请先保存文档并完全退出 WPS。重装不会撤销文档中的格式修改。\n' >> "$log_file"
  for step in check uninstall install; do
    printf '\n执行阶段：%s\n' "$step" >> "$log_file"
    /usr/bin/osascript -l JavaScript "$package_dir/scripts/install-macos.js" "$step" "$package_dir" >> "$log_file" 2>&1 || install_status=$?
    if [[ "$install_status" -ne 0 ]]; then
      printf '重装已停止，失败阶段：%s。旧运行文件与备份保留；可修正问题后重新安装。\n' "$step" >> "$log_file"
      break
    fi
  done
fi
if [[ "$install_status" -ne 0 ]]; then
  {
    printf '\n操作失败，退出码：%s\n' "$install_status"
    printf '请将本日志发给维护者。若上方没有具体错误，说明脚本进程异常退出，原因仍需诊断。\n'
    printf '若包含 Operation not permitted、Permission denied 或“不允许”：请检查系统对终端访问相应文件夹的提示与权限。\n'
    printf '若包含缺少插件文件：请重新完整解压最新安装包。\n'
  } >> "$log_file"
fi
/bin/cat "$log_file"
printf '\n完整日志：%s\n' "$log_file"
printf '\n按回车关闭此窗口…'
read -r
exit "$install_status"
