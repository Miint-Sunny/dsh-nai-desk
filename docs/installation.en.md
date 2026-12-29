# Install NAI Desk

[简体中文](installation.md) | English

## Install from the Plugins page

1. Open the version you want in [GitHub Releases](https://github.com/Miint-Sunny/dsh-nai-desk/releases) and copy the link to the plugin asset, such as `miint-sunny-dsh-nai-desk-0.3.0.tgz`.
2. In DSH, open **Plugins → Add plugin**. Paste the link in **Package name or address**, then click **Install**. You can also download the asset and enter its absolute path, for example `/absolute/path/miint-sunny-dsh-nai-desk-0.3.0.tgz`.
3. When installation finishes, click **Enable now** or turn on the plugin in the list. Check the component status on the Plugins page. The package includes the compiled files.

## Install from the command line

Open DSH Desktop once to initialize `desktop`, then fully quit the App. Use the App-bundled `dsh` with the asset URL or its absolute local path.

```sh
dsh plugin --profile desktop add "https://github.com/Miint-Sunny/dsh-nai-desk/releases/download/v0.3.0/miint-sunny-dsh-nai-desk-0.3.0.tgz"
dsh plugin --profile desktop add "/absolute/path/miint-sunny-dsh-nai-desk-0.3.0.tgz"
```

Reopen the App and check the installation on the Plugins page.

## Update

Uninstall the current version on the Plugins page, then use **Add plugin** with the `.tgz` asset URL from the new release.

## Uninstall

Open the plugin details on the Plugins page and select **Uninstall**. You can also fully quit the App and run `dsh plugin --profile desktop remove @miint-sunny/dsh-nai-desk`. Back up any drafts you want to keep before uninstalling.

## Migrate from the old package name

Back up the target profile before upgrading. GitHub releases up to 0.2.1 used the package name `dsh-nai5-prompting`. Remove that package before installing the new one. See [upgrading an older release](https://github.com/Miint-Sunny/dsh-nai-desk/blob/main/README.en.md#upgrading-from-an-older-version) for custom row settings.
