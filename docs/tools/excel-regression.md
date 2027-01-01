# Excel 工具维护与回归

测试脚本和 XLS 小样本均为合成数据，不能代替所有现实 Excel/WPS 文件。测试不读真实浏览器配置、客户文档或凭据。使用已有合法、可开启浏览器沙盒的 Chromium 或 Edge，Python 需要 playwright、openpyxl，旧 BIFF 回读附加 xlrd；已验证环境为云端 Chromium 158。各测试用程序内路由替代站点所有网络响应，显式离线上下文；不要通过关闭 Chromium 沙盒来解决启动问题。真实手机和本地原生 Excel/WPS 尚未全覆盖。

从仓库根执行 `node verify-vendor.cjs`，核对固定组件，再运行下列命令（用实际存在的浏览器路径替代示例），输出目录应是单独临时目录：

```sh
python tests/excel-merge/verify_merge.py --html "tools/EXCEL合并.html" --xlsx-js vendor/sheetjs-0.20.3/xlsx.full.min.js --browser "/path/to/chromium" --out "/tmp/merge-390" --width 390 --mapping --duplicate-csv --source-name --dependency-compat --legacy-fixture tests/excel-merge/legacy-noneng.xls --sheetjs-version 0.20.3 --temporal --csv-fidelity
python tests/excel-data-tools/cartesian_e2e.py --html "tools/EXCEL笛卡尔积工具.html" --xlsx vendor/sheetjs-0.20.3/xlsx.full.min.js --chromium "/path/to/chromium" --width 390
python tests/excel-data-tools/template_boundaries.py --html "tools/EXCEL模板数据填充工具.html" --xlsx vendor/sheetjs-0.20.3/xlsx.full.min.js --chromium "/path/to/chromium" --width 390 --json "/tmp/template-390.json"
python tests/excel-data-tools/template_edgecases.py --html "tools/EXCEL模板数据填充工具.html" --xlsx vendor/sheetjs-0.20.3/xlsx.full.min.js --chromium "/path/to/chromium" --width 390 --json "/tmp/template-edges-390.json"
```

同样用1280宽度复验。CSV 默认原样文本、不同编码与分隔符、1900/1904 日期纪元、负数及命名空字段等一起验收；合并工具当前预计 149 项/视口。合并工具可附加 `--timezone UTC` 检查时区边界。工具核心行为通过真实上传、交互、下载、openpyxl独立读回，不能只看静态检查或界面效果。验收时查源文件类型、0/负数、前导零、日期、映射冲突、CSV公式文本安全、已有非目标页/批注/公式/合并/样式、旧格式明确提示、依赖加载失败。任何必要路径失败、误操作或未知外网请求均停止正式发布；只修实际问题并保留原始失败证据。

生产部署后，确认三个原链接仍正常，固定库由同源提供，使用合成文件实际重测，不允许重新回退到存在已知漏洞的旧解析库。出现严重回归应优先采用不复活漏洞或退役功能的安全修复或停用措施。
