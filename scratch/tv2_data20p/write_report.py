import json
from pathlib import Path

folder=Path(__file__).resolve().parent
audit=json.loads((folder/'committed-audit.json').read_text(encoding='utf-8'))
assert audit['verdict']=='PASS'
lines=[
'TV2-DATA-20P — LOCAL COMMIT VERIFICATION',
'Verdict: READY_FOR_PUSH_AND_PR (technical verification only; distribution HOLD remains open)',
'Worktree: '+str(audit.get('worktree','E:/DATTSM/.cache/worktrees/tv2-data20a')),
'Branch: feature/tv2-data20a-emissions',
'Commit: '+audit['head'],
'Message: feat(data): add DATA-20A CO2e emission factor candidate package',
'Committed files: 24, all additions under data/research/emission-factors-v1-2026-12-08/',
'Git status after commit: clean (git status --short produced no output)',
'Post-commit tests: 45/45 PASS, no skipped tests (1.562 s).',
'Test command: python -I data/research/emission-factors-v1-2026-12-08/test_emission_parameters.py',
'The first sandboxed pre-commit test run had four Windows temp-directory permission errors; the unrestricted rerun and post-commit run both passed 45/45. No code changes were needed.',
'Post-commit builder --check: PASS, rows=38; read-only.',
'Builder command: python -I data/research/emission-factors-v1-2026-12-08/build_emission_parameters.py --check',
'git diff --cached --check before commit and git show --check after commit: PASS.',
'Manifest inputs/outputs: 25/25 match both working-file bytes and committed Git blobs.',
'Archived evidence committed: 13/13 match manifest SHA256 and original pre-stage bytes.',
'All 24 committed file blobs match the pre-stage SHA256; Git did not rewrite evidence.',
'Evidence attributes from Git index: binary=set, text=unset, diff=unset, merge=unset; no filter or working-tree-encoding.',
'World Bank local-only PDF + pdftotext: both excluded from index/commit, ignored, local hashes verified.',
'Caches, pyc and outside-scope files: none in commit.',
f'Protected existing files: {audit["protected_files_unchanged"]}/1135 unchanged in filesystem SHA256 and HEAD tree blob ID, including DATA-13/18/19, BASE, Optimizer and Backend.',
'approved=false; activated_on_backend=false; tv1_emission_contract.approved=false.',
'No push, PR, rebase, merge, reset, clean or stash operations were performed.',
'',
'OPEN DISTRIBUTION CONDITIONS — resolve before any push or PR sharing:',
'1. Crosswalk PDF: redistribution rights not independently verified. Include its text derivative when resolving scope.',
'2. SFC news bulletin: redistribution rights not independently verified. Include its archived HTML/text extracts when resolving scope.',
'3. Shared publisher does not establish a shared licence; do not infer permissions from the GLEC framework licence.',
'4. World Bank PDF/text remain local-only. This audit does not grant redistribution permission or authorize any remote operation.',
'',
'EXACT 24 COMMITTED FILES:',
*audit['files'],
'',
'VERIFIED MANIFEST SHA256 (working bytes and Git blobs):',
*[f'{h}  {p}' for p,h in audit['verified_sha256'].items()],
]
target=folder/'DATA-20P-result.txt'
target.write_text('\n'.join(lines)+'\n',encoding='utf-8')
print(target)
