# For VV, always.

生日互动网页，纯静态 HTML、CSS 和 JavaScript，无需安装依赖或构建。

## 上传到 GitHub

将本目录内的 `index.html`、`assets/`、`README.md`、`.gitignore` 和 `.nojekyll` 上传到仓库根目录。若从压缩包开始，请先解压，再上传解压后的文件；保留完整目录结构。推荐使用 GitHub Desktop 或 Git 上传整个目录；GitHub 网页单次最多上传 100 个文件，需要分批。

```text
index.html
assets/
  images/          网页照片与换装素材
  fonts/           字体与许可文件
  ritual-assets/   蛋糕与童年合照素材
  booth-assets/    照相亭素材
  decorations/    装饰素材
  *.css
  *.js
  index.html
README.md
.gitignore
.nojekyll
```

## 路径约定

根目录 `index.html` 使用相对的 `<base href="./assets/">`。例如页面中的 `./images/甜甜底图.png` 会从 `./assets/images/甜甜底图.png` 加载。

图片、字体、样式和脚本均使用相对路径，可在站点根目录或 GitHub Pages 的仓库子目录运行。引用中的目录名、文件名及扩展名必须与实际文件大小写完全一致；已有照片 ID 和城市信息保留原值。

## 本地预览

在本目录运行：

```bash
python3 -m http.server 8000
```

然后在浏览器打开 `http://localhost:8000/`。照相亭需要浏览器摄像头权限，线上使用 HTTPS。

## GitHub Pages

在仓库的 Settings → Pages 中，选择 Deploy from a branch，选择存放这些文件的分支以及 `/ (root)`，保存后等待生成网站地址。`.nojekyll` 用于直接发布静态文件。

这个目录仅包含网页运行文件和字体许可；本地备份、原始回忆照片、处理脚本及旧压缩包保留在原项目中。
