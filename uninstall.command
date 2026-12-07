#!/bin/zsh
# Uses only tools included with macOS. No administrator privileges required.
package_dir="$(cd -- "$(dirname -- "$0")" && pwd)"
install_status=0
/usr/bin/osascript -l JavaScript "$package_dir/scripts/install-macos.js" uninstall "$package_dir" || install_status=$?
if [[ "$install_status" -ne 0 ]]; then
  printf '\n操作未完成，请保留上面的错误信息。\n'
fi
printf '\n按回车关闭此窗口…'
read -r
exit "$install_status"
