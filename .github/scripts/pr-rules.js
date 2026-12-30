// PR 브랜치 이름 검사 (.claude/rules/git-commit-convention.md "브랜치와 PR")

const TYPES = ['feat', 'fix', 'refactor', 'perf', 'test', 'docs', 'style', 'build', 'ci', 'chore', 'revert']
const BRANCH_RE = new RegExp(`^(?:${TYPES.join('|')})/[a-z0-9]+(?:-[a-z0-9]+)*$`)

function isValidBranch(name) {
  return name === 'dev' || BRANCH_RE.test(name)
}

module.exports = async ({ context, core }) => {
  const name = context.payload.pull_request.head.ref
  if (!isValidBranch(name)) {
    core.setFailed(`브랜치 이름 '${name}'이 규칙에 맞지 않습니다. <타입>/<짧은-설명> 형식으로 지어 주세요 (예: fix/unlink-record-purge).`)
  }
}

module.exports.isValidBranch = isValidBranch
