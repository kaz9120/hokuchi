// 置き場・ポート・Claude の設定。環境変数で変えられる (README の表)
import { homedir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'

export const studioDir = resolve(import.meta.dirname, '../..')
export const repoRoot = resolve(studioDir, '../..')

/** 公開リポジトリの外の置き場。tools/notes/src/drafts.mjs と同じ既定 */
export const PRIVATE = process.env.HOKUCHI_PRIVATE ?? join(homedir(), 'Hobby', 'hokuchi-private')
export const PORT = Number(process.env.HOKUCHI_STUDIO_PORT ?? 5300)
export const SITE_PORT = Number(process.env.HOKUCHI_SITE_PORT ?? 5280)
/** 作品の会話で動かす Claude のモデル。claude -p の --model にそのまま渡す */
export const MODEL = process.env.HOKUCHI_STUDIO_MODEL ?? 'opus'
/** 記録 (git) を行うリポジトリ。テストでは使い捨てのリポジトリに差し替える */
export const gitRoot = process.env.HOKUCHI_GIT_ROOT ?? repoRoot
/** サイトを組み立てるスクリプト (リポジトリからの相対か絶対パス)。テストでは偽物に差し替える */
export const SITE_BUILD = process.env.HOKUCHI_SITE_BUILD ?? 'apps/slides/build.mjs'
/** サイトを公開するコマンド。試すときは偽物に差し替え、本物の公開をしない */
export const WRANGLER = process.env.HOKUCHI_WRANGLER ? [process.env.HOKUCHI_WRANGLER] : ['bunx', 'wrangler']
/** 公開したサイトの URL。出せたかを確かめるのに開く。テストでは手元の偽物に差し替える */
export const SLIDES_URL = process.env.HOKUCHI_SLIDES_URL ?? 'https://slides.y-kaz.com'
/** note の CLI (sync)。テストでは偽物に差し替える */
export const NOTES_CLI = process.env.HOKUCHI_NOTES_CLI ?? 'tools/notes/cli.mjs'
/** claude の実行ファイル。テストでは偽物に差し替える */
export const CLAUDE_BIN = process.env.HOKUCHI_CLAUDE_BIN ?? 'claude'
/** 中身を崩すレビュー役のモデル */
export const FABLE = process.env.HOKUCHI_STUDIO_FABLE ?? 'claude-fable-5-2'
/** Gemini を呼ぶコマンド (Antigravity の CLI)。launchd は PATH を引き継がないので絶対パスで持つ */
export const AGY_BIN = process.env.HOKUCHI_AGY_BIN ?? join(homedir(), '.local/bin/agy')
/** 日本語を見てもらうモデルと、中身の抜けを見てもらうモデル。名前は入れ替わる (2026-12 に argon が無くなっていた)。一覧は agy models */
export const GEMINI_WORDS = process.env.HOKUCHI_STUDIO_GEMINI_WORDS ?? 'gemini-4-hydrogen-medium'
export const GEMINI_THINK = process.env.HOKUCHI_STUDIO_GEMINI_THINK ?? 'gemini-4-neon-medium'

export const places = {
  works: join(PRIVATE, 'works'),
  neta: join(PRIVATE, 'neta'),
  notes: join(PRIVATE, 'notes'),
  privateTalks: join(PRIVATE, 'talks'),
  trash: join(PRIVATE, 'trash'),
  talks: process.env.HOKUCHI_TALKS ?? join(repoRoot, 'talks'),
  archive: process.env.HOKUCHI_ARCHIVE ?? join(repoRoot, 'articles/note'),
  /** 言葉の定義と防ぎたいこと。git の記録の対象なので、記録するリポジトリの側に置く */
  design: process.env.HOKUCHI_DESIGN ?? join(repoRoot, 'design'),
  series: join(PRIVATE, 'series.yaml'),
  /** どの段でも Claude に読ませない場所 (: 区切り)。公開済みの記事を作り直して確かめるときに、公開した版を読ませないために使う */
  hidden: (process.env.HOKUCHI_HIDE ?? '').split(':').filter(Boolean),
}

/** 画面と Claude への文に出す場所。リポジトリの中は相対パス、外は絶対パス */
export const shownDir = (dir: string) => (dir.startsWith(repoRoot + sep) ? relative(repoRoot, dir) : dir)
