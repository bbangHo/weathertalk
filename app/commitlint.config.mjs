// 저장소 전체 커밋과 PR 제목에 적용한다. 규칙은 ../.claude/rules/git-commit-convention.md와 같다.
const config = {
  extends: ['@commitlint/config-conventional'],
}

export default config
