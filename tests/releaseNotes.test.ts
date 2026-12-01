import { describe, expect, it } from "vitest";
import {
  classifyCommit,
  classifyCommits,
  fallbackNoteText,
  noticeWindow,
  parseGitLog,
  parseStoredNote,
  type RawCommit,
} from "@/lib/releaseNotes/commits";

const commit = (subject: string, body = "", at = "2026-12-02T00:00:00+09:00"): RawCommit => ({
  sha: Math.random().toString(16).slice(2, 10),
  committed_at: at,
  subject,
  body,
});

describe("parseGitLog", () => {
  it("구분자로 나눈 git log 출력을 커밋 목록으로 바꾼다", () => {
    const text =
      "aaa\x1f2026-12-02T01:16:15+09:00\x1ffix(급등): 이유 수정 (#19)\x1f본문 한 줄\n\nCo-Authored-By: x\x1e\n" +
      "bbb\x1f2026-12-02T00:38:12+09:00\x1ffeat(급등): 새 탭 (#15)\x1f\x1e\n";
    const list = parseGitLog(text);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ sha: "aaa", subject: "fix(급등): 이유 수정 (#19)" });
    expect(list[1].body).toBe("");
  });
});

describe("classifyCommit", () => {
  it("feat 는 새 기능, 범위·PR 번호를 뗀다", () => {
    expect(classifyCommit(commit("feat(급등 장대양봉): 새 탭 — 전날 10%↑ 종목 (#15)"))).toMatchObject({
      kind: "feature",
      scope: "급등 장대양봉",
      summary: "새 탭 — 전날 10%↑ 종목",
      pr: 15,
    });
  });

  it("fix·perf 는 자잘한 수정, 접두어 없는 커밋도 수정으로", () => {
    expect(classifyCommit(commit("fix: 공시 금액 오류 (#6)"))?.kind).toBe("fix");
    expect(classifyCommit(commit("perf: 로딩 속도 개선"))?.kind).toBe("fix");
    expect(classifyCommit(commit("아침 브리핑 문구 손봄"))).toMatchObject({ kind: "fix", scope: null });
  });

  it("refactor·ci·docs·merge 는 공지에서 뺀다", () => {
    expect(classifyCommit(commit("refactor: 공용 조각으로 합침 (#12)"))).toBeNull();
    expect(classifyCommit(commit("ci: 워크플로 수정"))).toBeNull();
    expect(classifyCommit(commit("docs(readme): 설명 추가"))).toBeNull();
    expect(classifyCommit(commit("Merge pull request #3 from x/y"))).toBeNull();
  });

  it("본문에서 꼬리말·링크를 뺀다", () => {
    const r = classifyCommit(
      commit("feat: 새 기능", "화면에 버튼 추가\n\nCo-Authored-By: Someone <a@b.c>\nClaude-Session: https://example.com/x"),
    );
    expect(r?.body).toBe("화면에 버튼 추가");
  });
});

describe("classifyCommits", () => {
  it("먼저 들어온 커밋부터(오래된 순) 나눈다", () => {
    const { features, fixes } = classifyCommits([
      commit("feat: 나중 기능 (#16)"),
      commit("fix: 수정 (#14)"),
      commit("feat: 먼저 기능 (#15)"),
    ]);
    expect(features.map((f) => f.pr)).toEqual([15, 16]);
    expect(fixes.map((f) => f.pr)).toEqual([14]);
  });
});

describe("noticeWindow", () => {
  it("08:00 KST 뒤에 돌면 지난 공지 끝 ~ 오늘 08:00", () => {
    const now = new Date("2026-12-02T08:03:00+09:00");
    const prev = new Date("2026-12-01T08:00:00+09:00");
    const w = noticeWindow(now, prev);
    expect(w.noticeDate).toBe("2026-12-02");
    expect(w.since.toISOString()).toBe(prev.toISOString());
    expect(w.until.toISOString()).toBe(new Date("2026-12-02T08:00:00+09:00").toISOString());
  });

  it("지난 기록이 없으면 24시간, 너무 오래됐으면 7일까지만", () => {
    const now = new Date("2026-12-02T09:00:00+09:00");
    expect(noticeWindow(now, null).since.toISOString()).toBe(new Date("2026-12-01T08:00:00+09:00").toISOString());
    expect(noticeWindow(now, new Date("2026-11-01T08:00:00+09:00")).since.toISOString()).toBe(
      new Date("2026-11-25T08:00:00+09:00").toISOString(),
    );
  });

  it("08:00 전에 손으로 돌리면 지금까지만 모은다 (UTC 자정 전후도 KST 날짜로)", () => {
    const now = new Date("2026-12-02T01:30:00+09:00"); // UTC 로는 12월 1일
    const w = noticeWindow(now, null);
    expect(w.noticeDate).toBe("2026-12-02");
    expect(w.until.toISOString()).toBe(now.toISOString());
  });
});

describe("fallbackNoteText", () => {
  it("Gemini 없이 제목으로 정리하고, 수정은 5줄 넘으면 묶는다", () => {
    const { features, fixes } = classifyCommits([
      ...Array.from({ length: 7 }, (_, i) => commit(`fix(레이더): 수정 ${i}`)),
      commit("feat(차트 분석): 보조지표 추가 (#13)"),
    ]);
    const text = fallbackNoteText(features, fixes);
    expect(text.features).toEqual([{ title: "차트 분석", text: "보조지표 추가" }]);
    expect(text.fixes).toHaveLength(6);
    expect(text.fixes[5]).toBe("그 밖에 2건을 고쳤어요.");
  });
});

describe("parseStoredNote", () => {
  it("새 기능이 없거나 형식이 틀리면 null", () => {
    expect(parseStoredNote({ features: [], fixes: ["x"] }, "2026-12-02")).toBeNull();
    expect(parseStoredNote(null, "2026-12-02")).toBeNull();
  });

  it("저장된 공지를 화면 형식으로", () => {
    expect(
      parseStoredNote({ features: [{ title: "급등 탭", text: "새로 생겼어요" }], fixes: ["오류 수정"], ai_generated: true }, "2026-12-02"),
    ).toEqual({
      notice_date: "2026-12-02",
      features: [{ title: "급등 탭", text: "새로 생겼어요" }],
      fixes: ["오류 수정"],
      ai_generated: true,
    });
  });
});
