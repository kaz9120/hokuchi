---
name: making-short-video
description: 決まった予告編を、X などに流す縦型 15 秒前後の動画に仕上げる。HyperFrames（HTML を MP4 に書き出す道具）を使う。「動画を作って」「ショート動画」「縦型の動画」「X に流す動画」「記事の予告動画」「告知動画」「モーショングラフィックス」「MP4 にして」などの依頼に使う。HyperFrames という名前が出なくても使う。何を見せて何を本編に残すかがまだ決まっていないときは、先に shaping-ideas の予告編の段で決める。発表資料そのもの（slides.y-kaz.com）は crafting-presentation を使い、このスキルは使わない。
---

# 予告編を動画に仕上げる

動画は、まだ読んでいない人を本編へ連れていくための予告編です。見てきれいでも、見た人が本編を開かなければ目的を果たしていません。何を見せるかは `shaping-ideas` の予告編の段 (`../shaping-ideas/steps/trailer.md`) で決め、このスキルは、決まったことを画面と音にします。

道具は HyperFrames です。HTML・CSS・GSAP で画面を書き、1 コマずつ止めて撮って MP4 にします。作るのは Claude で、決めるのは話者です。話者は HyperFrames の使い方を覚えていない前提で、Claude が段取りを引っ張ります。

作るたびに、書き出しで分かったことを `references/lessons.md` に足してください。

## 道具の準備（2026-11 時点で済んでいる）

- HyperFrames の公式スキル 4 つ（`hyperframes`、`hyperframes-cli`、`hyperframes-registry`、`media-use`）が `~/.claude/skills/` に入っている。作業の前に `hyperframes` スキルを読み込む。書き方の決まりと検査の手順はそちらが正本
- HeyGen に無料アカウントでサインイン済み（`npx hyperframes auth status` で確かめる）。BGM のカタログはこれで使える
- BGM の取得には `heygen` CLI が要る。`~/.local/bin/heygen` にあるが PATH に入っていないことがあるので、`export PATH="$HOME/.local/bin:$PATH"` を付けて実行する
- 使い方の全体像は、案内図のページにまとめてある: https://claude.ai/artifact/29SGyUeQZ9yTVFoffHTkKQ

## 置き場所

動画のプロジェクトは公開リポジトリの外の `~/Hobby/hokuchi-private/videos/<YYYY-MM-DD-slug>/` に置きます。日付と slug は元になる記事や登壇に揃えます。BGM や効果音の利用条件を確かめる前のものを、公開リポジトリに入れないためです。

見本は `~/Hobby/hokuchi-private/videos/2026-11-25-mosh-teaser/` です。MOSH Tech Meetup #6 の登壇の告知で、5 シーン・17.5 秒、効果音と BGM 入り。takibi のトークン・書体・曲線と、火の粉の背景の移し方は、この `index.html` を写してください。KomeKaigi の予告（`2026-11-08-komekaigi-teaser/`）はデザインシステムに沿っていないので、見本にしません。

## デザインシステムに沿う（鉄則）

デザインシステムに沿っていない動画は出しません。直すまで投稿を勧めません。デザインシステムは takibi-design-system（`~/Hobby/takibi-design-system`）で、発信物にも使うと `content/communication/index.md` に書いてあります。書く前に `content/basics/` の color・typography・motion を読みます。

- 色は `packages/takibi/dist/tokens.css` をプロジェクトの `assets/takibi/` に写して読み込み、役割のトークン（`--color-surface`、`--color-fg-*`、`--color-line*`、`--color-brand` など）だけを使う。値を直に書かない
- ブランドカラー（`--color-brand`）は CTA だけに使う。強調したい語は、色ではなく文字の大きさと `fg-strong` / `fg-muted` の差で強調する。温度の色（`--color-heat-*`）は光と火の粉だけに使う
- 書体は Inter と LINE Seed JP。LINE Seed JP の woff2 は `apps/slides/dist/<トーク>/fonts/` にあるので `assets/fonts/` に写し、`@font-face` で読む。太さは 700 まで（見出しは 600 か 700）
- 文字と角丸の段は画面の px なので、動画では 2.5 倍して使う（幅 432px の画面を 2.5 倍で映したものとみなす）
- 動きの長さと曲線は `--duration-*` と `--ease-*` を JS で読んで使う。文字の送りは `ease-ignite`（500ms）、消える要素は `ease-rise` で 10px 上がって 1.03 倍。ぼかし（`filter: blur`）と、takibi にない場面転換（シェーダー）は使わない
- 火の粉の背景は `packages/takibi/src/embers.js` の式を写し、seed 付きの乱数で全編を先に計算して、`hf-seek` で時刻のコマを描く。自分で丸を浮かせない

## 流れ

1. 予告編の 4 つ (連れていく先・次にしてほしいこと・見せる事実・残す問い) を確かめる。studio で作った予告編なら、作品のフォルダ (`~/Hobby/hokuchi-private/works/<id>/work.yaml`) の `decided.trailer` にある。1 つでも無ければ、動画を作り始めずに `shaping-ideas` の予告編の段で決める。尺と画面の形は、聞かずに既定値（下記）で進める
2. 見せる事実の証拠になる素材を、本編から探す。写真・画面・図。記事なら `articles/note/<slug>/assets/`、発表なら絵コンテと静止画にある。動画のために話や数字を作らない。証拠になる素材が無ければ、話者に聞く
3. 絵コンテを文で出し、話者と合意する。場面ごとに秒数・画面の文言・使う素材・動き・音を 1 行ずつ。合意するまで作らない。場面は次の順に置く
   1. 見せる事実。0 秒のコマから全部見えている (X で止まって見えるのは、このコマだけ)
   2. 証拠。本編の実物を見せる
   3. 残す問い。答えは見せない
   4. 連れていく先と、次にしてほしいこと。1 つだけ
4. `npx hyperframes init <dir> --example blank --resolution portrait --skip-skills --non-interactive` でプロジェクトを作る
5. `hyperframes` スキルの決まりに従って書く。部品は先に `npx hyperframes catalog --query "<英語>" --json` で探す
6. `npx hyperframes check` を通す。エラーは全部直し、警告は読んで判断する
7. `npx hyperframes render` で書き出し、**MP4 から** `ffmpeg -ss <秒> -i <mp4> -frames:v 1` で要所のコマを切り出して見る。プレビューの静止画だけで済ませない（`references/lessons.md` の 1）
8. 音の素材の利用条件を確かめる。効果音は `.media/manifest.jsonl` の `license` を見て、CC BY なら投稿文に入れるクレジットを話者に渡す。BGM の X での利用条件は未確認なので、投稿の前に HeyGen の規約を読む
9. 伝わったかを確かめる。要所のコマを時間の順に並べて、会話の文脈を引き継がない新しいサブエージェントに渡し、「何が起きた話か」「何が気になったか」「次に何をすればいいか」を答えてもらう。予告編の 4 つと合わなければ、見た目を足す前に場面の言葉を直す
10. 動画を `open` で開いて話者に見せる。耳での確認は話者に頼む

## hokuchi の既定値

- 画面: 縦 1080×1920（9:16）、30fps、15〜18 秒、4〜6 シーン（1 シーン 2.5 秒が目安）。X のデスクトップでは左右に余白が出るが、スマホの縦型の再生を優先して 9:16 にする（`references/lessons.md` の 10）
- 文字を置くのは上端 168px から 1330px までの帯。下と右は X の操作部品に隠れる
- 最後は、連れていく先の名前と、次にしてほしいことで終える。記事なら見出し画像・タイトル・「note で読む →」、登壇なら日付・場所・「申し込む →」

## 動画を地味にしないために

2 本を作って効いたことです。

どれもデザインシステムの範囲の中で行います。

- 登場した文字はそこで止め、動き続けるのは背景にする。見本では火の粉が全編で昇り続ける
- 効果音を、画面で何かが起きる瞬間に当てる。BGM は盛り上がる拍を山場に合わせる（`npx hyperframes beats <曲> --json` で拍を出し、`data-start` をずらして揃える）

## やらないこと

- 発表資料を HyperFrames で作り直さない。発表は `packages/stage` と crafting-presentation の領分
- 利用条件を確かめていない BGM や効果音のまま、公開を勧めない
- 話者の確認なしに、`publish` やクラウド書き出しなど外部に上げる操作をしない
