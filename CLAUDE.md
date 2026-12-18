# hokuchi（火口）

山本一将の発信のためのリポジトリです。何を作り、どう届け、誰が決めるかは `design/README.md`（発信の設計図）にあります。機能・画面・文章で迷ったら、まずここに照らしてください。何のために発信するかと目標の数は `GOALS.md` にあります。ブランド定義は `BRAND.md` にあります（ビジュアルの一次ソースです）。デザインシステムは takibi-design-system（`~/Hobby/takibi-design-system`）で、発信物もこれに沿わせます。沿っていないものは出しません。

## 文書の置き場

設計の正はコードとテストです。設計判断の経緯は残しません。必要になったら、その時点で `GOALS.md` に照らして考え直します。

- 発信の設計図は `design/README.md`、言葉の定義は `design/words.yaml`、防ぎたいことは `design/prevent.yaml` に書きます。画面・書き手・レビュー役が同じファイルを読むので、ほかに写しません
- 目的と成功の基準は `GOALS.md` に書きます。照らして決められないときは、話者と相談して書き換えます
- ツールの考え方（コードを読んでも分からない原則）・用語・使い方は、各ディレクトリの `README.md` に書きます
- 数値や挙動の理由は、それを定義しているコードのコメントに書きます
- ADR・経緯の記録や、設計図のほかの設計書を新しく作りません

## ディレクトリ

主役は発信物（コンテンツ）で、ツールは脇役です。

```
design/            発信の設計図。言葉の定義と、防ぎたいこと
talks/             発表資料（主役。公開する発表だけを置く）
  <YYYY_MM_DD_タグ_演題>/   命名は過去資料と同じ。URL は日付とタグから作る（/2026-09-29-devsgarden/）
    storyboard.md  絵コンテ。話者と合意する設計図で、話すこと（ノート）の正本
    feedback.yaml・readers.yaml・reads/  2026-12 に外した聴衆役の記録。新しくは作らない
    talk.tsx       トークの定義（テーマ・公開の可否・シーンの並び）
    scenes/        シーン（1 ファイル 1 シーン。React + Motion）
    assets/        実画像など
    out/           作業出力（git 管理外）
parts/             トークをまたいで使い回す中身（自己紹介・会社紹介・写真）
articles/note/     note.com の記事アーカイブ（原本 + Markdown の 2 層）
packages/stage/    発表のフレームワーク。再生機・部品・テーマ・トーク単位の CLI
apps/
  slides/          slides.y-kaz.com。全トークを最新のフレームワークでビルドして組み立てる
  studio/          ローカルの制作アプリ。話したことから、記事・発表・予告編を Claude と作る（常駐。考え方は apps/studio/README.md）
archive/talks/     旧方式（意図宣言型 YAML）の deck.yaml と写真。作り直すときの素材で、ビルドしない
tools/
  notes/           note の CLI（sync / build / verify / lint / paste / index）
  eyecatch/        note の見出し画像の下地を作る CLI
.claude/skills/
  shaping-ideas/          話したことから発表のプロットと、予告編を作る skill
  writing-note/           話者に聞いて集めた材料から note の記事を書く skill
  crafting-presentation/  決まったプロットから発表資料を作る skill（段ごとのファイルは steps/）
  making-short-video/     決まった予告編を、HyperFrames で短い動画に仕上げる skill
```

studio の作品（`works/<id>/`。記事・発表・予告編と、前に作った原案）、シリーズ（`series.yaml`）、ネタ帳（`neta/`）、記事の原稿（`notes/<slug>/`）、短い動画のプロジェクト（`videos/<slug>/`）、社内向けの発表は、公開リポジトリの外の `~/Hobby/hokuchi-private` に置きます。

依存はルートの bun ワークスペース（`packages/*`・`apps/*`・`tools/eyecatch`、hoisted）で管理します。`bun install` はルートで実行します。`tools/notes` は対象外です。

## note の記事

記事は writing-note skill で作ります。原案は挟みません。話者に 1 問ずつ聞いて材料を集め (インタビュー)、守ること 5 つと何の記事かを話者が選んでから書きます。書き手には、集めた材料と話した記録の原文を渡します (材料を縮めたプロットのカードだけから書くと、中身を落としました)。ふだんは studio のホームで話して始め、作品の会話で進めます。原稿は公開リポジトリの外の `~/Hobby/hokuchi-private/notes/<slug>/` に置きます。文体は `hokuchi-note lint <slug>` で検査します。lint は数えられる形だけを見ます。文の長さは記事の型でぶれる (2026-12 に測り直して中央値 20〜46 字) ので、知らせるだけにしています。

公開済みの記事に手を入れるのは、追記だけです。過去の記事を新しい本編の元にしたり、書き直したりしません。

公開済みの記事は `hokuchi-note sync` で取り込みます。`index.md` は生成物なので、手では直しません。直したいときは変換規則を直して、`build` を回します。取り込みの欠落は `verify` が検査するので、記事を足したら必ず通してください。

`hokuchi-note` が PATH に無いときは、リポジトリのルートから `node tools/notes/cli.mjs <サブコマンド>` で同じように動きます。

見出し画像の下地は `bun run eyecatch` で作ります。モチーフと置き場所の決め方は writing-note skill の `references/eyecatch.md` にあります。

## スライド

発表も原案は挟みません。話した記録からプロットを shaping-ideas skill で決めてから、crafting-presentation skill に従ってください。ふだんは studio のホームで「発表」を選んで話して始めます。絵コンテ `storyboard.md` で話者と合意してから、シーンを `packages/stage` の React コードで実装します。フレームワークの考え方は `packages/stage/README.md` にあります。

テーマは登壇の立場で選びます。個人としては `hokuchi`（明るい会場なら `hokuchi-light`）、MOSH としては `mosh` です。

よく使うコマンドは次のとおりです。`<talk>` は `talks/` の中の名前の先頭だけでも指定できます（例: `2026_09_29`）。

```sh
bun run studio                 # 制作アプリ（http://localhost:5300/）。常駐させるなら apps/studio/scripts/install-launchd.sh。中でサイト全体（5280）も立てる
bun run test:studio            # studio の状態 × イベントの表と、Claude に渡す権限のテスト（偽物の claude で動く）
bun run dev                    # サイト全体の開発サーバだけ（http://localhost:5280/）。studio を使わずに見るとき
bun run dev <talk>             # トーク 1 本の作業用サーバ。いずれも長く動くので、話者に別ターミナルで立ててもらう
bun run check <talk> --motion  # 全状態の静止画・検査・絵コンテとの照合・遷移のコマ撮り
bun run look <talk>            # いまの見た目を、話者が認めた見た目にする (studio の「この見た目を認める」と同じ)。以後の check が変化を出す
bun run single <talk>          # 1 つの HTML と PDF に書き出す (公開用の画面。--present で発表用)。社内向けの発表をファイルで共有するとき
bun run typecheck
bun run site                   # slides.y-kaz.com を apps/slides/dist に組み立てる
bun run deploy                 # 組み立てて公開する（話者の確認を取ってから。手順は apps/slides/README.md）
```

発表資料は `https://slides.y-kaz.com/<日付-タグ>/` で公開します。PDF と docswell は使いません。凍結はしません。公開のたびに全トークを最新のフレームワークでビルドし、前回と見た目が変わった状態があれば止まります。サイトに載るのは `public: true` のトークだけです。このリポジトリは GitHub で公開されているので、社内向けの発表はリポジトリの外に置きます。デプロイは話者の確認を取ってから行います。

## コミット

コミットメッセージは日本語で書きます。1 行目には「〜を追加」「〜を修正」のように、変更内容を書いてください。

コミットと push は、話者に確かめずに進めます。区切りのよい所でコミットし、そのまま push してください。話者が止めることはほとんどありません。デプロイ (`bun run deploy`) だけは、これまでどおり話者の確認を取ってから行います。
