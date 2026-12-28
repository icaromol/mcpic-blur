# Changelog

## 0.13.0 (2026-12-28)

### ⚠ BREAKING CHANGES

* the MCP tool `blur_apply` is now `blur`, with no alias

## 0.12.0 (2026-12-28)

### Features

* **react:** add the React editor, exported as `@mcpic/blur/react` (react and react-dom are optional peer dependencies)

### Bug Fixes

* apply the PNG eXIf orientation before blurring, and fail instead of reporting success when it cannot be read safely

## [0.11.0](https://github.com/icaromol/blur-my-image-online-and-free/compare/v0.10.0...v0.11.0) (2026-12-08)


### Features

* **ui:** let the brush and eraser size reach the full screen width ([#74](https://github.com/icaromol/blur-my-image-online-and-free/issues/74)) ([f12bd0a](https://github.com/icaromol/blur-my-image-online-and-free/commit/f12bd0aa04233ccf57c2145de0743322e0666109))

## [0.10.0](https://github.com/icaromol/blur-my-image-online-and-free/compare/v0.9.0...v0.10.0) (2026-12-07)


### Features

* **ui:** add the real Pincel brush with speed-based strength and taper ([#72](https://github.com/icaromol/blur-my-image-online-and-free/issues/72)) ([d00bb34](https://github.com/icaromol/blur-my-image-online-and-free/commit/d00bb34bb820c3adbfc44f749d99b941d1ba685f))
* **ui:** link the redaction section to shotmask ([#69](https://github.com/icaromol/blur-my-image-online-and-free/issues/69)) ([255cece](https://github.com/icaromol/blur-my-image-online-and-free/commit/255cece0a7aef758daa408297a20c45d54a18b11))

## [0.9.0](https://github.com/icaromol/blur-my-image-online-and-free/compare/v0.8.0...v0.9.0) (2026-12-05)


### Features

* **privacy:** add the privacy policy page and honest privacy copy in en and pt-BR ([#62](https://github.com/icaromol/blur-my-image-online-and-free/issues/62)) ([3ff2da6](https://github.com/icaromol/blur-my-image-online-and-free/commit/3ff2da6cb367befbf04c0067b9ef736264e56d49))


### Bug Fixes

* **ui:** link the privacy check from every page footer and load pt-BR copy on the home ([#65](https://github.com/icaromol/blur-my-image-online-and-free/issues/65)) ([cf2e439](https://github.com/icaromol/blur-my-image-online-and-free/commit/cf2e4392e7737ea2e5578eb9d4b0e6f4364a19f9))

## [0.8.0](https://github.com/icaromol/blur-my-image-online-and-free/compare/v0.7.0...v0.8.0) (2026-12-02)


### Features

* **ui:** center the editor controls under the image ([f7c1e3a](https://github.com/icaromol/blur-my-image-online-and-free/commit/f7c1e3a1e471d96041dc30c2b391b16a226d9603))
* **ui:** confirm before leaving the editor with unsaved work ([#60](https://github.com/icaromol/blur-my-image-online-and-free/issues/60)) ([e1695a1](https://github.com/icaromol/blur-my-image-online-and-free/commit/e1695a1a627fbd96ec9388d1e11f6b8eaf3de60b))
* **ui:** link the topbar logo to the home page ([1f9b173](https://github.com/icaromol/blur-my-image-online-and-free/commit/1f9b1738e6c5c76842cce1cd02e8e95a8c4b6dd8))
* **ui:** reorganize the editor menu with Blur/Eraser tools and applicators ([#55](https://github.com/icaromol/blur-my-image-online-and-free/issues/55)) ([9aae234](https://github.com/icaromol/blur-my-image-online-and-free/commit/9aae23467c5a9f4321180efdee7ff82794b67029))

## [0.7.0](https://github.com/icaromol/blur-my-image-online-and-free/compare/v0.6.0...v0.7.0) (2026-12-02)


### Features

* **ui:** add the privacy-check page and shorten the home privacy section ([#53](https://github.com/icaromol/blur-my-image-online-and-free/issues/53)) ([43e06eb](https://github.com/icaromol/blur-my-image-online-and-free/commit/43e06eb0a87a6dc0921e887e7a784371c929e70e))
* **ui:** add thumbnails to the what-people-hide links ([#52](https://github.com/icaromol/blur-my-image-online-and-free/issues/52)) ([0970e90](https://github.com/icaromol/blur-my-image-online-and-free/commit/0970e90b21cd0af79641cab132a338c7ef34a459))
* **ui:** add zoom to the editor with fit, 100% and Space-drag pan ([#54](https://github.com/icaromol/blur-my-image-online-and-free/issues/54)) ([9f60f03](https://github.com/icaromol/blur-my-image-online-and-free/commit/9f60f033f61c678a270c3c51628b274918eb477e))


### Bug Fixes

* **ui:** restore the brand style on the 404 page ([#47](https://github.com/icaromol/blur-my-image-online-and-free/issues/47)) ([0edc7c4](https://github.com/icaromol/blur-my-image-online-and-free/commit/0edc7c48fa640b2bec4c4a200b4e33cafcf459c0))
* **ui:** use h3 for the how-it-works step titles ([#48](https://github.com/icaromol/blur-my-image-online-and-free/issues/48)) ([519a2d3](https://github.com/icaromol/blur-my-image-online-and-free/commit/519a2d32000385c479e30779953a87a74f96fe3e))

## [0.6.0](https://github.com/icaromol/blur-my-image-online-and-free/compare/v0.5.0...v0.6.0) (2026-11-30)


### Features

* **ui:** add the spray tool with a soft radial-gradient mask ([958c8b4](https://github.com/icaromol/blur-my-image-online-and-free/commit/958c8b4c6ff27d092dd958246f28c9900d5f92c1))
* **ui:** open each how-it-works step in place with a Read more disclosure ([#42](https://github.com/icaromol/blur-my-image-online-and-free/issues/42)) ([3ae780d](https://github.com/icaromol/blur-my-image-online-and-free/commit/3ae780dfe8ed2770e1ca570f1328ff95a4b22b8c))
* **ui:** put the logo, theme, language and GitHub in a header above the home hero ([#41](https://github.com/icaromol/blur-my-image-online-and-free/issues/41)) ([c11fd83](https://github.com/icaromol/blur-my-image-online-and-free/commit/c11fd83c88fbd2f5d620e1a64bcfaaa30c480bda))

## [0.5.0](https://github.com/icaromol/blur-my-image-online-and-free/compare/v0.4.0...v0.5.0) (2026-11-29)


### Features

* add vercel web analytics ([#35](https://github.com/icaromol/blur-my-image-online-and-free/issues/35)) ([eea1e5c](https://github.com/icaromol/blur-my-image-online-and-free/commit/eea1e5c7424314cd7cca2fe5181cc00c819c8984))
* **ui:** add the three use-case pages with the editor, robots.txt and a real 404 ([#31](https://github.com/icaromol/blur-my-image-online-and-free/issues/31)) ([f629021](https://github.com/icaromol/blur-my-image-online-and-free/commit/f6290218d6b8bb98c8d6a0891b1d4d7c85afb6ef))
* **ui:** drop the blur and link notices and shorten the export hint ([#36](https://github.com/icaromol/blur-my-image-online-and-free/issues/36)) ([9bb14c9](https://github.com/icaromol/blur-my-image-online-and-free/commit/9bb14c91d8018cbb30c9d629b3a864fdf6aaad8d))


### Bug Fixes

* **hosting:** redirect only the page folders to their trailing-slash form, not /api/image ([#34](https://github.com/icaromol/blur-my-image-online-and-free/issues/34)) ([cbb9fa4](https://github.com/icaromol/blur-my-image-online-and-free/commit/cbb9fa443c1679d660921e9a057a654eda5d3d14))

## [0.4.0](https://github.com/icaromol/blur-my-image-online-and-free/compare/v0.3.0...v0.4.0) (2026-11-24)


### Features

* **brand:** rebuild the mark from the reference, add the home and editor design direction ([#28](https://github.com/icaromol/blur-my-image-online-and-free/issues/28)) ([8eff44d](https://github.com/icaromol/blur-my-image-online-and-free/commit/8eff44dd92ba6255f58e264bbf7afaf74d331503))
* **ui:** add the home's static copy, the stepper and the use-it-your-way cards ([#27](https://github.com/icaromol/blur-my-image-online-and-free/issues/27)) ([6c4968c](https://github.com/icaromol/blur-my-image-online-and-free/commit/6c4968cf9776198c7d6076de9ff1c7a549d2630b))

## [0.3.0](https://github.com/icaromol/blur-my-image-online-and-free/compare/v0.2.0...v0.3.0) (2026-11-24)


### Features

* **ui:** add the brand favicon, apple-touch icon and new OG image ([#25](https://github.com/icaromol/blur-my-image-online-and-free/issues/25)) ([1dddcd2](https://github.com/icaromol/blur-my-image-online-and-free/commit/1dddcd274fb1a3358e8c3d0d8513349ab1395fcd))
* **ui:** use the brand kit palette in the light and dark themes ([#22](https://github.com/icaromol/blur-my-image-online-and-free/issues/22)) ([a548bcd](https://github.com/icaromol/blur-my-image-online-and-free/commit/a548bcd7b4f4789dd915307ce22ea9d022bc8235))

## [0.2.0](https://github.com/icaromol/blur-my-image-online-and-free/compare/v0.1.0...v0.2.0) (2026-11-24)


### Features

* **ui:** add a light, dark and system theme selector ([#18](https://github.com/icaromol/blur-my-image-online-and-free/issues/18)) ([98870a4](https://github.com/icaromol/blur-my-image-online-and-free/commit/98870a4a36ba3c68264741e436c4e294b45cc22b))

## 0.1.0 (2026-11-23)


### Features

* add the v1 editor, SSRF-safe image proxy, i18n and project standards ([081fa59](https://github.com/icaromol/blur-my-image-online-and-free/commit/081fa598db5726ad768fdddec1bb21a1c25053f9))
* **brand:** add the vector logo set, favicon kit and design tokens ([#6](https://github.com/icaromol/blur-my-image-online-and-free/issues/6)) ([41a3fb9](https://github.com/icaromol/blur-my-image-online-and-free/commit/41a3fb96e1136c8ee50710ce91f9f46d9c0c4317))


### Bug Fixes

* **engine:** keep the edits and refuse to export when the browser drops WebGL ([#11](https://github.com/icaromol/blur-my-image-online-and-free/issues/11)) ([6f53c6f](https://github.com/icaromol/blur-my-image-online-and-free/commit/6f53c6f9213d1b4235abfe7a2410c1dbf6bbbdca))
* **engine:** refuse to render without WebGL instead of skipping every filter ([#7](https://github.com/icaromol/blur-my-image-online-and-free/issues/7)) ([715e381](https://github.com/icaromol/blur-my-image-online-and-free/commit/715e381dbf11662cedb292cf7337323bebb80921))
* **input:** tell the user when a proxied download is cut off ([#4](https://github.com/icaromol/blur-my-image-online-and-free/issues/4)) ([dc12cbb](https://github.com/icaromol/blur-my-image-online-and-free/commit/dc12cbb8c5a95f6406a04e5fbeb2baf08b7c134e))
