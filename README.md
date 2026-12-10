# REST Billiard Score

お店で共有するビリヤードのスコアアプリ。GitHub Pages で公開し、記録は Firebase（プロジェクト rest-billiards）に保存します。

- `docs/index.html` … アプリ本体（GitHub Pages はこのフォルダを公開）
- `docs/3c.html` … スリークッションのスコアボード（お店の5台のタブレット用。記録は Firebase の tcGames / tcPlayers に保存）
- `firestore.rules` … Firebase の保存ルール（Firebase の画面の「ルール」に貼る内容）

管理者：billiards.rest@gmail.com（アプリの「ルール」画面の一番下からログイン）

## REST POS（docs/pos）

お店のレジ・台管理アプリ。`https://billiards-rest.github.io/rest-billiard-score/pos/` で開く。

- データは Firebase（rest-billiards）の posConfig / posLive / posSales / posPunches / posImages に保存し、お店の端末どうしで共有する
- 共有に入るには、Firebase の Authentication に作った `rest.rejipos@gmail.com` のパスワードでログインする
- ログインしない（またはつながらない）ときは、その端末の中だけに保存して使える
