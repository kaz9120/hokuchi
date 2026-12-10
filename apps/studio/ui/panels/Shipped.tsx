// 出した後の面。出したものへの行き先、知らせる (予告編)、原案に戻す話、防ぎたいことの案、変更の記録
import { Check, ExternalLink, GitCommitHorizontal, MonitorPlay, Presentation, Upload } from 'lucide-react'
import { Button } from 'takibi-design-system'
import { Made } from './Made'
import { PreventForm } from './PreventForm'
import type { WorkCtx } from '../pages/Work'
import { Frame, Section, LinkButton } from './common'

export function Shipped({ ctx }: { ctx: WorkCtx }) {
  const w = ctx.view.work
  const { back = [], prevent } = ctx.view.proposals
  const files = ctx.view.uncommitted ?? []
  const what = w.kind === 'trailer' ? '流した予告編' : w.kind === 'note' ? '公開した記事' : w.decided.scope === 'public' ? 'サイトに出した発表' : '書き出した発表'
  return (
    <Frame ctx={ctx} title={ctx.view.chores.length ? '片付け' : '出した'} lead={`${what}（${(w.shipped?.at ?? '').slice(0, 10)}）`}>
      <div className="flex flex-wrap gap-2">
        {w.shipped?.by === 'posted' && w.shipped.ref && (
          <LinkButton variant="secondary" href={w.shipped.ref}>
            <ExternalLink aria-hidden />
            流した投稿を開く
          </LinkButton>
        )}
        {w.note?.url && (
          <LinkButton variant="secondary" href={w.note.url}>
            <ExternalLink aria-hidden />
            note で開く
          </LinkButton>
        )}
        {w.kind === 'talk' && ctx.view.talk?.slug && w.decided.scope === 'public' && (
          <LinkButton variant="secondary" href={`https://slides.y-kaz.com/${ctx.view.talk.slug}/`}>
            <ExternalLink aria-hidden />
            slides.y-kaz.com で開く
          </LinkButton>
        )}
        {/* 公開したあとも、同じ資料でまた話せるように。発表者ビューは、同じサイトで開いたスライドの窓とだけ連動する (BroadcastChannel)。
            slides.y-kaz.com の公開用の画面とは連動しないので、映すスライドも手元のサイトから開く */}
        {w.kind === 'talk' && ctx.view.talk?.stageUrl && (
          <>
            <LinkButton variant="secondary" href={ctx.view.talk.stageUrl}>
              <MonitorPlay aria-hidden />
              スライドを映す
            </LinkButton>
            <LinkButton variant="secondary" href={`${ctx.view.talk.stageUrl}?presenter`}>
              <Presentation aria-hidden />
              発表者ビュー
            </LinkButton>
          </>
        )}
        {w.kind === 'note' && (
          <Button variant="ghost" onClick={() => void ctx.press('revise')}>
            追記する
          </Button>
        )}
        {w.kind === 'talk' && (
          <Button variant="ghost" disabled={ctx.locked} onClick={() => void ctx.press('rework')}>
            スライドを手直しする
          </Button>
        )}
      </div>
      {w.kind === 'talk' && ctx.view.talk?.stageUrl && (
        <p className="text-sm text-fg-muted">「スライドを映す」の窓をプロジェクターに出して f で全画面にします。発表者ビューと送りが連動します (スライドの窓で p を押しても開けます)。</p>
      )}
      {w.kind === 'trailer' && w.decided.trailer && <p className="rounded-lg border border-line-subtle bg-surface-raised p-4 whitespace-pre-wrap text-fg">{w.decided.trailer.text}</p>}
      <Made ctx={ctx} />
      {back.length > 0 && (
        <Section title="原案に戻す話" hint="公開したものにあって、原案に無い話です。戻すと、次の記事や発表で使えます">
          <ul className="flex flex-col gap-2">
            {back.map((t, i) => (
              <li key={t} className="flex flex-wrap items-center gap-2 rounded-lg border border-line-subtle bg-surface-raised p-3">
                <p className="min-w-0 flex-1 basis-60 text-fg">{t}</p>
                <Button size="sm" variant="secondary" onClick={() => void ctx.press('take-back', { index: i })}>
                  原案に戻す
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void ctx.press('skip-back', { index: i })}>
                  戻さない
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {prevent?.prevent && (
        <Section title="防ぎたいことの案" hint="あなたの直しから見つけたものです。足すと、次からレビュー役が見つけます">
          <PreventForm value={prevent} submit="防ぎたいことに足す" onSave={(p) => ctx.press('add-prevent', p)} onCancel={() => void ctx.press('skip-prevent')} cancel="足さない" />
        </Section>
      )}
      {w.kind !== 'trailer' && <Section title="変更を記録する" hint="git のコミット。取り込みや公開で変わったファイルを 1 回で記録します">
        {files.length ? (
          <>
            <p className="text-sm text-fg">{summarize(files.map((f) => f.path))}</p>
            <details className="text-sm">
              <summary className="cursor-pointer text-fg-muted hover:text-fg">変わったファイル（{files.length}件）</summary>
              <ul className="mt-2 flex flex-col gap-1 rounded-md border border-line-subtle bg-surface-sunken p-3 font-mono text-xs">
                {files.map((f) => (
                  <li key={f.path} className="truncate text-fg">
                    {f.path}
                  </li>
                ))}
              </ul>
            </details>
            <div className="flex flex-wrap gap-2">
              <Button disabled={ctx.locked} onClick={() => void ctx.press('record')}>
                <GitCommitHorizontal aria-hidden />
                変更を記録する
              </Button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex items-center gap-1.5 text-sm text-success">
              <Check className="size-4" aria-hidden />
              {ctx.view.unpushed ? '記録しました' : w.recorded ? '記録して、GitHub に送ってあります' : '記録していない変更はありません'}
            </p>
            {!!ctx.view.unpushed && (
              <Button size="sm" variant="secondary" disabled={ctx.locked} onClick={() => void ctx.press('push')}>
                <Upload aria-hidden />
                GitHub に送る（{ctx.view.unpushed}件）
              </Button>
            )}
          </div>
        )}
      </Section>}
    </Frame>
  )
}

/** 変わったファイルを、話者の言葉でまとめる (「取り込んだ記事 1 本・発表のファイル 2 件」) */
function summarize(paths: string[]): string {
  const articles = new Set(paths.filter((p) => p.startsWith('articles/note/') && /\d{4}-\d{2}-\d{2}-/.test(p)).map((p) => p.split('/')[2])).size
  const talks = paths.filter((p) => p.startsWith('talks/')).length
  const parts = paths.filter((p) => p.startsWith('packages/') || p.startsWith('parts/')).length
  const out = [articles && `取り込んだ記事 ${articles}本`, talks && `発表のファイル ${talks}件`, parts && `部品 ${parts}件`].filter(Boolean)
  return out.length ? out.join('・') : `${paths.length}件のファイル`
}
