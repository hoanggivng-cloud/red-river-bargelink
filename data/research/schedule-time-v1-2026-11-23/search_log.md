# Public-source search — 23/11/2026

Scope: official carrier/terminal/operator material about Que Vo–HICT export service and time. No interviews, logins, contact messages or fabricated bookings.

Web queries included:

- `site:cma-cgm.com "Que Vo" "2026" "barge"`
- `site:saigonnewport.com.vn "Quế Võ" "HICT" "2026" "sà lan"`
- `site:hict.net.vn "Quế Võ"`; `site:hict.net.vn "Lịch tàu"`
- `"ICD Quế Võ" "lịch" "sà lan" "2026"`
- `site:namduongjsc.com.vn "Quế Võ" "lịch"`
- `"Quế Võ" "HICT" "cut-off"`
- `site:hict.net.vn "tiếp nhận" "7 ngày"`
- `site:hict.net.vn "cut off" "2026"`
- `site:eport.hict.net.vn/Ships "Closing"`

Acquisition: fetch_sources.py checks robots before downloads. Raw HTML/PDF success and actual access UTC in acquisition.json. ePort robots404 caused conservative direct-download stop, then read public Home via web tool. Ships direct web opens timed out; search extract is separately labeled, not live voyage data. No robots bypass or Bac Ninh government crawler.

CMA campaign retrieved through web extraction; hash belongs to saved JSON extract, not original PDF. Failed Ships payload retained as failed evidence only, no accessed_at. HHIT PDF is another terminal's training guide; rendered page8 shows historical booking example and was rejected as current HICT schedule/cutoff. Historical SNP2022 retained only as context. Current source evidence does not produce a dated direct Que Vo–HICT sailing. This is a bounded search result, not proof that the service is absent.
