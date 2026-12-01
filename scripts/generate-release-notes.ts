/**
 * [새 기능 공지] 매일 08:00 KST 에 전날 main 에 합쳐진 변경을 모아 공지로 저장 (GitHub Actions, 로컬 수동 실행 가능).
 *
 *   npm run notes:generate                # git 기록 → 종류 나누기 → Gemini 문장 → Supabase release_notes upsert
 *   npm run notes:generate -- --dry-run   # DB 에 쓰지 않고 결과만 출력 (Supabase 값이 있으면 지난 공지 시각은 읽음)
 *
 * 1) 모으는 기간: 지난 공지 기록의 until_at ~ 오늘 08:00 KST (기록이 없으면 24시간, 최대 7일)
 * 2) git log --first-parent 로 그 사이 main 에 들어간 커밋을 읽고, 제목 접두어로 나눔
 *    feat → 새 기능 / fix·perf → 자잘한 수정 / refactor·ci·docs 등 → 뺌  (src/lib/releaseNotes/commits.ts)
 * 3) 새 기능이 있으면 Gemini 가 사용자용 짧은 문장으로 다듬음. 실패하면 커밋 제목 그대로 저장
 * 4) 새 기능이 없어도 기록은 남김(has_features=false) → 다음 날 시작 시각으로 씀. 화면에는 공지가 뜨지 않음
 *    예약 실행(schedule)은 오늘 기록이 이미 있으면 건너뜀 (외부 예약이 이미 돌았을 때 중복 방지)
 *
 * 필요한 환경 변수: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY(없으면 기본 정리)
 * git 전체 기록이 필요하므로 Actions 에서는 checkout fetch-depth: 0 으로 받습니다.
 */
import { execFileSync } from "node:child_process";
import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";

loadEnvConfig(process.cwd());

const DRY_RUN = process.argv.includes("--dry-run");
const IN_ACTIONS = process.env.GITHUB_ACTIONS === "true";

function warn(msg: string) {
  console.warn(IN_ACTIONS ? `::warning::${msg}` : `⚠️  ${msg}`);
}
function fail(msg: string): never {
  console.error(IN_ACTIONS ? `::error::${msg}` : `❌ ${msg}`);
  process.exit(1);
}
function envValue(name: string): string {
  const v = (process.env[name] ?? "").trim();
  return v && !v.includes("your-") ? v : "";
}

async function main() {
  const { GIT_LOG_FORMAT, parseGitLog, classifyCommits, noticeWindow, fallbackNoteText } = await import(
    "../src/lib/releaseNotes/commits"
  );
  const { kstTime } = await import("../src/lib/time/kst");

  const now = new Date();
  const supabaseUrl = envValue("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = envValue("SUPABASE_SERVICE_ROLE_KEY");
  const hasDb = !!(supabaseUrl && serviceKey);
  if (!DRY_RUN && !hasDb) {
    fail("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 없어 저장할 수 없어요. (--dry-run 으로는 확인 가능)");
  }
  const db = hasDb
    ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;

  const today = noticeWindow(now, null).noticeDate;
  console.log(`📢 새 기능 공지 — ${today} (KST ${kstTime(now)})${DRY_RUN ? " [dry-run]" : ""}`);

  // 1) 지난 공지 기록 (오늘 것 제외 → 같은 날 다시 돌려도 같은 기간)
  let prevUntil: Date | null = null;
  if (db) {
    if (!DRY_RUN && process.env.GITHUB_EVENT_NAME === "schedule") {
      const { data: existing, error } = await db.from("release_notes").select("notice_date").eq("notice_date", today).maybeSingle();
      if (error) fail(`release_notes 조회 실패: ${error.message} (007_release_notes.sql 을 실행했는지 확인해 주세요)`);
      if (existing) {
        console.log(`⏭️  오늘(${today}) 공지 기록이 이미 있어 예약 실행은 건너뛰어요.`);
        return;
      }
    }
    const { data, error } = await db
      .from("release_notes")
      .select("until_at")
      .lt("notice_date", today)
      .order("notice_date", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) fail(`release_notes 조회 실패: ${error.message} (007_release_notes.sql 을 실행했는지 확인해 주세요)`);
    if (data?.until_at) prevUntil = new Date(String(data.until_at));
  }
  const win = noticeWindow(now, prevUntil);
  console.log(`  기간: ${win.since.toISOString()} ~ ${win.until.toISOString()}`);

  // 2) git 기록
  let log: string;
  try {
    log = execFileSync(
      "git",
      ["log", "HEAD", "--first-parent", `--since=${win.since.toISOString()}`, `--until=${win.until.toISOString()}`, `--format=${GIT_LOG_FORMAT}`],
      { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 },
    );
  } catch (err) {
    fail(`git log 실패: ${err instanceof Error ? err.message : String(err)}`);
  }
  // --since/--until 은 커밋 시각 기준이지만, 경계에 걸친 것을 한 번 더 정확히 거름
  const commits = parseGitLog(log).filter((c) => {
    const t = new Date(c.committed_at);
    return t > win.since && t <= win.until;
  });
  const { features, fixes } = classifyCommits(commits);
  console.log(`  커밋 ${commits.length}건 → 새 기능 ${features.length}건, 자잘한 수정 ${fixes.length}건`);
  for (const f of features) console.log(`   ✨ ${f.scope ? `[${f.scope}] ` : ""}${f.summary}`);
  for (const f of fixes) console.log(`   🔧 ${f.scope ? `[${f.scope}] ` : ""}${f.summary}`);

  // 3) 문장 만들기 (새 기능이 있을 때만)
  let text = { features: [] as { title: string; text: string }[], fixes: [] as string[] };
  let aiGenerated = false;
  if (features.length) {
    text = fallbackNoteText(features, fixes);
    if (!envValue("GEMINI_API_KEY")) {
      warn("GEMINI_API_KEY 가 없어 커밋 제목으로 기본 정리를 만들어요.");
    } else {
      try {
        const { summarizeReleaseNotes } = await import("../src/lib/adapters/gemini");
        text = await summarizeReleaseNotes({ features, fixes });
        aiGenerated = true;
      } catch (err) {
        warn(`Gemini 정리 실패: ${err instanceof Error ? err.message : String(err)} → 커밋 제목으로 기본 정리`);
      }
    }
  } else {
    console.log("  새 기능이 없어 오늘은 공지가 뜨지 않아요.");
  }

  const payload = {
    features: text.features,
    fixes: text.fixes,
    ai_generated: aiGenerated,
    commits: commits.map((c) => ({ sha: c.sha.slice(0, 7), subject: c.subject })),
  };

  if (DRY_RUN || !db) {
    console.log(JSON.stringify(payload, null, 2));
    console.log("✅ dry-run: DB 에는 저장하지 않았어요.");
    return;
  }

  // 4) 저장 (새 기능이 없어도 기간 기록용으로 남김)
  const { error } = await db.from("release_notes").upsert(
    {
      notice_date: win.noticeDate,
      since_at: win.since.toISOString(),
      until_at: win.until.toISOString(),
      has_features: features.length > 0,
      payload,
      created_at: now.toISOString(),
    },
    { onConflict: "notice_date" },
  );
  if (error) fail(`Supabase 저장 실패: ${error.message}`);
  for (const f of text.features) console.log(`  · ${f.title} — ${f.text}`);
  for (const f of text.fixes) console.log(`  · (수정) ${f}`);
  console.log(`✅ release_notes(${win.noticeDate}) 저장 완료${features.length ? (aiGenerated ? "" : " — AI 없이 기본 정리") : " — 공지 없음"}`);
}

main().catch((err) => fail(err instanceof Error ? (err.stack ?? err.message) : String(err)));
