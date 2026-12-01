/** [새 기능 공지] release_notes.payload — 매일 08:00 KST 에 전날 합쳐진 변경을 정리한 공지 */

/** 새 기능 1개 (비슷한 변경 여러 건은 하나로 합쳐짐) */
export interface ReleaseNoteFeature {
  /** 짧은 이름 (예: "급등 장대양봉 탭") */
  title: string;
  /** 무엇을 할 수 있게 됐는지 1~2문장 */
  text: string;
}

export interface ReleaseNote {
  /** 공지 날짜 (KST YYYY-MM-DD) */
  notice_date: string;
  features: ReleaseNoteFeature[];
  /** 자잘한 수정 (공지 맨 아래에 한데 모아 표시) */
  fixes: string[];
  /** false 면 Gemini 없이 커밋 제목으로 만든 기본 정리 */
  ai_generated: boolean;
}

/** GET /api/notices — 최근 7일 안의 새 기능 공지 (새 기능이 없던 날은 빠짐), 최신순 */
export interface ReleaseNotesResponse {
  notes: ReleaseNote[];
}
