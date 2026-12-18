# hokuchi studio

話したことを原案にまとめ、記事・発表・予告編を Claude と作るローカルの制作アプリです。何を作り、どう届けるかは `design/README.md` にあります。始めるのも、話すのも、決めるのも studio の中で行います。ターミナルが要ったら、studio の機能不足として扱います。

```sh
bun run studio                    # http://localhost:5300/
bun run test:studio               # 状態 × イベントの表と、Claude に渡す権限のテスト (偽物の claude で動く)
apps/studio/scripts/install-launchd.sh   # ログイン時に常駐させる。--uninstall で外す
```

同じプロセスの中で、サイト全体の開発サーバ (http://localhost:5280/) も立てます。`bun run dev` と同じポートを使うので、両方は立てられません。

| 環境変数 | 既定 | 中身 |
|---|---|---|
| `HOKUCHI_PRIVATE` | `~/Hobby/hokuchi-private` | 作品・ネタ・記事の原稿・社内の発表の置き場 (公開リポジトリの外) |
| `HOKUCHI_STUDIO_PORT` | 5300 | studio の画面 |
| `HOKUCHI_SITE_PORT` | 5280 | 中で立てるサイト全体の開発サーバ |
| `HOKUCHI_STUDIO_MODEL` | opus | 作品の会話と、照らし合わせ・事情を知らない AI で動かす Claude のモデル |
| `HOKUCHI_STUDIO_FABLE` | claude-fable-5-2 | 崩しにいくレビュー役のモデル |
| `HOKUCHI_AGY_BIN` | `~/.local/bin/agy` | Gemini を呼ぶコマンド |
| `HOKUCHI_STUDIO_GEMINI_WORDS` / `_THINK` | gemini-4-hydrogen-medium / gemini-4-neon-medium | 日本語を見るモデルと、原案の抜けを見るモデル。一覧は `agy models` |

## 流れ

1. ホームの「話して始める」に、音声入力の書き起こしや画像を貼って送ります。記事か発表かは決めず、いつも原案から始まります
2. 見方が合っているかを読み、「この原案で決める」を押します
3. 原案から「記事にする」「発表にする」を押し、誰にどの問いで届けるかを選びます
4. 出したら、予告編を作るかを選び、変わったファイルを記録します (git のコミット)

| 作品 | 元 | ステップ | 出した |
|---|---|---|---|
| 原案 | 話したこと | 原案 | (決まったら、記事と発表の元になる) |
| 記事 | 原案 | プロット → 原稿 → 公開 | note のアーカイブに、その作品の note_key がある |
| 発表 | 原案 | プロット → 絵コンテ → スライド → 公開 (社内なら書き出し) | 公開: サイトに出して URL が開けた。社内: HTML と PDF に書き出せた。発表したかは問わない (登壇の前に出し、出したあとも何度でも話すため) |
| 予告編 | 記事か発表 | 予告編 → 流す | 流した投稿の URL を貼った |

1 つのステップが 1 つのワークフローで、中の動きはどれも同じ表 (`shared/flow.ts`) です。つくっている → 読んで答える → (見てもらう) 確かめている → 指摘を選ぶ → 決まった。表に無い動きはサーバが断り、断る文も表にあります。テストが、話者の起こすイベントを全部のマスで起こして確かめます。

## 考え方

- 作品ごとに Claude との会話を 1 本持つ。Claude はリポジトリのスキル (shaping-ideas・writing-note・crafting-presentation) で動き、作品のファイルを直す。スキルの手順は段ごとのファイル (`steps/`) に分けてあり、studio はいまの段のファイルだけを読ませる。1 つの段で読む規則が多いほど、出てくるものが規則の挿絵になるため
- 誰の番かを、いつも 1 つに決める。Claude が動いている間は Claude の番、返事を終えたら話者の番。話者の番の作品だけが「やること」に並ぶ。番は保存せず、実行の記録と作品の記録から導く
- 決めるのは話者。確定した値 (`work.yaml`) は話者が押したときだけサーバが書く。Claude は候補 (`proposals.yaml`) を書き、確定した値は権限で書けない
- 話者の言葉は原文のまま残す。話したこと・貼ったものは `material.md` に溜める
- 渡すものを、作るものごとに変える。記事の書き手にはプロットだけを渡し (声と気持ちはプロットの `voice` で届ける)、話した記録と原案は権限で読ませない。絵コンテには全部渡す (`server/claude/context.ts` の `inputs` と `readDenyOf`)
- 1 回の判断を小さくする。記事の原稿の段は、まず骨組み (段落ごとの 1 行と字数) だけを書いて止まり、話者が切り口・長さ・流れを数秒で確かめてから本文を書く。全文への「いまいち」は、何を直せばよいかが分からないため
- 工程を変えたら、前後で手間を比べる。`node --experimental-strip-types apps/studio/scripts/metrics.ts` が作品ごとに、書く段の回数・原稿の段での話者の発言数・「いまいち」の数・初稿 (`first.md`) の文が公開版に残った割合を出す
- 記事と発表は、始めたときの原案の写しを持つ。あとで原案が変わっても、作りかけのものは変わらない
- レビューは話者が頼んだときだけ、1 人ずつ。点数は付けさせず、指摘は話者が選ぶ。採った指摘は新しいセッションで直す (`server/flow/review.ts`)
- 定義と防ぎたいことは `design/` の YAML が正で、画面・書き手・レビュー役が同じものを読む
- 外に出すのは話者の手。note への投稿は話者が貼る。デプロイ・コミット・push は、話者が押したときだけサーバが行う
- 失敗を黙らない。Claude の失敗・時間切れ・studio の再起動で止まった実行は、理由を会話に出して話者の番に戻す
- 見た目は takibi-design-system に乗る。1 画面の主ボタンは 1 つ (右の面の進むボタン)

## Claude の動かし方

`claude -p` をリポジトリを作業場所にして起こし、stream-json で文字と道具の使用を受け取ります (`server/claude/runner.ts`)。

- 話者のユーザー設定 (包括 allow) と `.claude/settings.local.json` は読ませません (`--setting-sources project`)。許したもの以外は拒みます (`--permission-mode dontAsk`)。この設定でも、話者の CLAUDE.md とリポジトリのスキルは読み込まれます
- 書けるのはその作品の置き場だけです。`proposals.yaml`、記事の原稿のフォルダ、発表のフォルダ、見出し画像の下地のフォルダ。Bash は lint・check・wave・eyecatch・typecheck の決まった形だけを許します
- 権限は事故を防ぐ仕組みで、隔離ではありません。デプロイと GitHub の認証情報は、Claude の実行の環境変数から外します
- セッションはステップごとに 1 本。同じステップの中は `--resume` で続けます。毎回の頭に、作品の文脈 (確定した値・候補の書き方・材料の全文・話者が直した所) をファイルに書いて `--append-system-prompt-file` で渡します (`server/claude/context.ts`)。頼みは標準入力で渡します。引数で渡すと、長い材料で引数の上限を超えるためです
- 作品ごとに 1 本、全体で同時に 2 本まで。1 回の実行は 60 分まで、出力が 15 分途切れたら止まったとみなします。絵コンテとスライドは、時間切れなら同じセッションで 3 回まで続けます
- 実行の前に作品の YAML の写しを取り、YAML として読めなくなったファイルは写しに戻します

## 置き場

`hokuchi-private/works/<id>/` が作品の正です。

| ファイル | 書き手 | 中身 |
|---|---|---|
| `work.yaml` | サーバ | 種類・題・ステップ・確定した値・元の作品 (`from`)・原稿とトークの置き場・note_key・出した記録・片付け |
| `proposals.yaml` | Claude | 候補と、話者に求めること (`ask`)。形は `server/claude/context.ts` |
| `material.md` | サーバ | 話者が話したことと添付の原文 |
| `genan.md` | サーバ | 始めたときに写した、原案の話した記録 (予告編では本編の中身) |
| `review.yaml` / `reviews.jsonl` | サーバ | 選んでいない指摘 / 選び終えた指摘と、採ったもの |
| `plots.yaml` | サーバ | 選ばなかったものも含む、プロットの案 |
| `chat.jsonl` | サーバ | 会話の表示用の記録 |
| `runs.jsonl` | サーバ | 実行の始まりと終わり。番と失敗を導く |
| `files/` | サーバ | 話者が貼った画像。原稿やトークの `assets/` にも写す |
| `made/` | サーバ | 公開した記事の原稿のフォルダ (制作の記録。正はアーカイブ) |

記事の原稿は `notes/<名前>/`、発表は社内なら `hokuchi-private/talks/`、公開なら `talks/` に置きます。記事とアーカイブは note_key で結び、名前 (slug) では結びません。シリーズは `hokuchi-private/series.yaml`、ネタは `hokuchi-private/neta/*.md` です。

## 画面の言葉

設計の言葉 (番・ステップ・状態・確定した値・候補) は画面に出しません。原案・プロット・問いなどの言葉は、`design/words.yaml` の定義のまま使います。

| 指すもの | 画面の言葉 |
|---|---|
| 話者の番 / Claude の番 | あなたの番 / Claude が作業中 |
| 場所を指す | ここについて話す |
| 出した | 公開した / サイトに出した / 書き出した |
| コミット | 変更を記録する |
| レビュー役に頼む | 見てもらう |

## しくみ

```
server/
  main.ts      起動。画面 (5300)・サイト全体の開発サーバ (5280)・撮影に使うブラウザ
  flow/        ステップの並び (steps.ts)・話者の操作 (service.ts)・実行を回す (conductor.ts)・レビュー役 (review.ts)
  claude/      claude -p の起こし方と権限 (runner.ts)・作品の文脈 (context.ts)
  media/       記事 (notes.ts) と発表 (talks.ts) の中身
  store/       作品の置き場・定義と防ぎたいこと・シリーズ・アーカイブ
  http/        API・作品を開いている間の見張りと撮影 (sessions.ts)
shared/        状態 × イベントの表 (flow.ts) と、画面とサーバで共有する型
ui/            画面 (React + takibi-design-system)。pages/ が画面、panels/ が右の面
test/          状態 × イベントの表と権限のテスト。fake-claude.mjs が偽物の claude
```

動きを変えるときは、まず `shared/flow.ts` の表を直します。ステップを足すときは `shared/types.ts` の `STEPS` と `server/flow/steps.ts` を直します。
