# 安装 NAI Desk

简体中文 | [English](installation.en.md)

## 在插件页安装

1. 在 [GitHub Releases](https://github.com/Miint-Sunny/dsh-nai-desk/releases) 打开目标版本，复制 `miint-sunny-dsh-nai-desk-0.3.0.tgz` 这类插件附件的链接。
2. 在 DSH 打开「插件 → 添加插件」，把链接粘贴到「包名或地址」，点「安装」。也可以先下载附件，再填入本机文件的绝对路径，例如 `/absolute/path/miint-sunny-dsh-nai-desk-0.3.0.tgz`。
3. 安装成功后点「立即启用」，或在插件列表打开对应开关。在「插件」页核对组件状态。安装包已包含编译产物。

## 用命令行安装

先打开过 DSH 桌面端以初始化 `desktop`，然后完全退出 App。用 App 自带的 `dsh` 执行下列命令，选择附件网址或本机绝对路径。

```sh
dsh plugin --profile desktop add "https://github.com/Miint-Sunny/dsh-nai-desk/releases/download/v0.3.0/miint-sunny-dsh-nai-desk-0.3.0.tgz"
dsh plugin --profile desktop add "/absolute/path/miint-sunny-dsh-nai-desk-0.3.0.tgz"
```

安装后重新打开 App，在「插件」页核对状态。

## 更新

在「插件」页卸载已安装的版本，再通过「添加插件」粘贴新版 Release 的 `.tgz` 附件网址。

## 卸载

在「插件」页打开插件详情，点「卸载」。也可以完全退出 App 后运行 `dsh plugin --profile desktop remove @miint-sunny/dsh-nai-desk`。卸载前请备份需要保留的稿纸。

## 旧包迁移

升级前备份目标 profile。GitHub 上发布的 0.2.1 及更早版本使用旧包名 `dsh-nai5-prompting`；卸载旧包后，再安装新版。自定义行的迁移见[旧版本升级](https://github.com/Miint-Sunny/dsh-nai-desk/blob/main/README.md#从旧版本升级)。
