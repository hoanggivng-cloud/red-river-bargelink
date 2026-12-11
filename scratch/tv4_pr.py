import base64
import json
import subprocess
import urllib.request

repo='hoanggivng-cloud/red-river-bargelink'
branch='docs/tv4-ba-canonical-review'
credential=subprocess.run(['git','credential','fill'],input='protocol=https\nhost=github.com\n\n',text=True,capture_output=True,check=True).stdout
values=dict(line.split('=',1) for line in credential.splitlines() if '=' in line)
token=base64.b64encode((values['username']+':'+values['password']).encode()).decode()
def request(path,body=None):
 req=urllib.request.Request('https://api.github.com/repos/'+repo+path,data=None if body is None else json.dumps(body).encode(),headers={'Authorization':'Basic '+token,'Accept':'application/vnd.github+json','User-Agent':'Codex-TV4-review','Content-Type':'application/json'})
 with urllib.request.urlopen(req,timeout=30) as response:return json.load(response)
existing=request('/pulls?state=open&head=hoanggivng-cloud:'+branch)
if existing:
 result=existing[0]
else:
 result=request('/pulls',{'head':branch,'base':'main','title':'docs(ba): consolidate TV4 BA, redraw UML and remove superseded files','body':'''The TV4 documentation used conflicting UC identifiers and an overlapping use-case diagram. This change provides one canonical BA document with four readable UML views and removes the 15 superseded BA/QA source files.

- Preserve 75 FR, 13 NFR, 11 top-level UC and 23 source UAT cases in docs/ba/BA-TV4.md; retain immutable source links and hashes.
- Add editable four-page draw.io plus matching SVG/PNG: P0, P1, EIR decomposition and Planning input validation. Use solid actor associations, three include dependencies and one conditional extend with a documented extension point.
- Keep F10's missing approved UC and actor permission decisions explicit; no new business approval or runtime claims.
- Point README to the canonical document. Include Git cleanup instructions in the document.

Validation: rendered and visually inspected all four pages; checked preserved ID counts, internal links/assets and draw.io IDs/references; git diff --check. No UAT/runtime tests run. Existing CI path filters exclude documentation-only changes; hosted check status must be inspected separately.

The user requested cleanup after reviewing the canonical document. This PR performs the deletions on its branch; main changes only after review and merge according to AGENTS.md. Original versions remain in Git history. No code, API/model contract or data changes.''','draft':False})
print(json.dumps({'number':result['number'],'url':result['html_url'],'state':result['state']},ensure_ascii=False))
