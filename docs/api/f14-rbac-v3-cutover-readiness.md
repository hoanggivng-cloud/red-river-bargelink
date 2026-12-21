# RBAC v3 — Công cụ chuẩn bị cutover, không phải cho phép cutover

Baseline main: `489d6d5c80b92be51175be0f6b0f0261f4de47c2` (PR #102).
Ba business role và BA permission matrix giữ nguyên. Single-role là quyết định implementer MVP; không phải chứng cứ owner duyệt mapping từng user.

## Ranh giới

- `auth:migrate-roles` và `assertMigrationDatabase` giữ nguyên giới hạn disposable; không bỏ deny port55449.
- Entrypoint **riêng** `auth:deploy-roles` chỉ forward-map, không có `--rollback`. Không dùng feature flag để bypass authorization.
- Không có default acceptance permit. Không đọc credential file/demo URL ngầm. Chỉ nhận `RBAC_ACCEPTANCE_DATABASE_URL` riêng; không import dotenv trong entrypoint.
- Không chạy migration, bootstrap, import, Git checkout hoặc restart từ deployment CLI. Mọi việc này cần release approval riêng.
- JSON approval là hồ sơ operator đối chiếu bằng chứng, **không phải chữ ký hay chứng thực owner**. Không được tự viết APPROVED cho tài khoản thật khi thiếu consent/reference.

## Deployment permit v1

Hai private regular files, owner hiện tại, mode0600 (hoặc0400), không symlink. CLI mở `O_NOFOLLOW` và kiểm `fstat`. Manifest vẫn theo `rbac-v3-mapping.v1`; mọi entry cần expected roles/active/authVersion/rbacVersion và approval owner/reference/date thật.

Permit `rbac-v3-deployment.v1` gồm:

| Field | Điều kiện |
|---|---|
| purpose | `acceptance-5196` hoặc `disposable-rehearsal` |
| sourceSha | Full Git HEAD của checkout clean đã review |
| manifestDigest | SHA-256 của `JSON.stringify(parsedManifest)`, không phải hash raw file; chuẩn hóa bằng đúng implementation |
| target.host/port/database | Acceptance chỉ `127.0.0.1:55449/bargelink_tv2_live_main_latest_test`; rehearsal phải là DB loopback disposable riêng, không prefix `bargelink_tv2_live_` |
| target.databaseOid | `pg_database.oid::text` của DB đã xác minh |
| target.systemIdentifier | `pg_control_system().system_identifier::text` của cluster đã xác minh |
| target.serverAddress/serverPort/serverMajor | Địa chỉ nội bộ thực của kết nối PG, internal port5432 và major version; không nhầm published host port với internal port |
| approval | statusAPPROVED, owner/reference, approvedAt không ở tương lai, expiresAt còn hiệu lực, cửa sổ tối đa24giờ |
| backup | reference, restoreEvidence, restoredAt không ở tương lai; operator phải kiểm bằng chứng restore có thật |
| accounts | Một approval APPROVED cho mỗi UUID manifest, đúng owner/reference/date, không trùng/thiếu |

Không đặt password, token hoặc username vào permit. Pin cluster/database identity từ nguồn DBA/Docker đã kiểm độc lập; không tự chấp nhận identity vừa thấy như approval. Docker mapping có thể đổi serverAddress sau recreation: phải kiểm lại và lấy permit mới, không bỏ identity check.

DB deployment identity cần quyền đọc `pg_control_system()` và quan sát client connections. Không cấp quyền deployment này cho web application role. Nếu thiếu quyền: STOP; không giả identity. Tool tự kiểm identity trên cùng connection/transaction, trước mutation. Một client khác còn kết nối DB thì từ chối. Advisory lock dùng cùng auth admission; operator vẫn phải dừng/drain và chặn client mới suốt maintenance. Check `pg_stat_activity` chỉ là phát hiện cạnh tranh, không phải firewall chặn mọi kết nối tương lai.

Host/port/DB của URL phải khớp permit; URL query overrides bị từ chối. ID cluster/DB OID/internal endpoint/version phải khớp thực tế. Mapping giữ transaction hiện hữu: preconditions, toàn bộ activev2 được map/quarantine tường minh, authVersion tăng, revoke sessions, journal và VALIDATE constraint cùng commit; audit failure rollback mọi thay đổi. Không đổi business/EIR/audit history.

### Lệnh tương lai — chỉ sau approval riêng

```sh
# Nạp URL bằng private environment loader; không gõ secret vào history/log.
# Không dùng permit/manifest synthetic rehearsal trên acceptance.
export AUTH_ROLE_MIGRATION_MAINTENANCE=CONFIRMED_APPS_STOPPED
export AUTH_ROLE_DEPLOYMENT_CONFIRMATION=EXECUTE_SEPARATELY_APPROVED_5196_CUTOVER
npm run auth:deploy-roles -- /secure/approved-manifest.json /secure/reviewed-target-permit.json
# Sau khi owner kiểm digest/identity/dry-run và cho phép apply:
npm run auth:deploy-roles -- /secure/approved-manifest.json /secure/reviewed-target-permit.json --apply
```

Rehearsal dùng confirmation `DISPOSABLE_REHEARSAL_ONLY`, purpose disposable và DB mới riêng. Không đổi port để lách guard. Source phải clean tại commit chứa tooling đã review; không dùng SHA của main cũ để chứng thực code mới chưa commit.

## Rollback: không cam kết an toàn khi trở về v2

CHECK NOT VALID vẫn kiểm mọi row được INSERT/UPDATE. Rollback cũ khôi phục active/policyv2 và thêm lại CHECKv3 NOTVALID. Rehearsal bằng `AuthService` v2 tại b9ba601 xác nhận: login/read session v2 có thể thành công, nhưng ADMIN revoke sửa AuthUser bị constraint23514, API service trả503. Không phải rollback runtime an toàn.

Không sửa schema/constraint tự động để hỗ trợ v2. Acceptance entrypoint cố ý không cung cấp rollback. **Recovery được hỗ trợ là forward**:

1. Dừng/drain FE/BE, giữ DB và dữ liệu/audit; giữ binary v3 đã biết hoặc forward-fix đã review.
2. Chụp trạng thái hiện tại; nếu mapping transaction chưa commit thì atomic rollback đã giữ preconditions cũ.
3. Nếu đã commit/đã chạy rollback cũ, không dùng manifest cũ để ghi đè drift. Owner duyệt manifest MỚI theo role/policy/authVersion thực, permit/digest/source/backup mới.
4. Áp lại policyv3 qua reviewed entrypoint, authVersion tăng tiếp, revoke mọi phiên liên quan kể cả phiên được tạo sau thất bại. Rehearsal:1→2→3→4; không giảm version hoặc un-revoke token.
5. Kiểm business/original/audit hashes, exact permissions/login/negative authorization và EIR self-review. Dữ liệu phát sinh sau cutover cần reconcile, không blind restore fullDB.

Quay lại binaryv2 chỉ được xem xét trong thay đổi compatibility khác đã review/rehearse đủ, không nằm trong tooling này. Backup chỉ restore vào isolated recovery trước khi có quyết định disaster recovery riêng; không phục hồi session cũ.

## Application-only controller

`scripts/ops/rbac-app-control.py` không có Git mutation, DB hoặc Docker command. Chỉ frontend/backend trong private config `rbac-app-control.v1`:

- repo, sourceSha, approvalReference, purpose, environmentFile và artifacts (`relative/path`: SHA256).
- apps.frontend/backend: argv tuyệt đối, cwd, port, healthPath và environment overrides cần thiết.
- Acceptance chỉ FE5196/BE3357, cần env `RBAC_APP_CONTROL_CONFIRMATION=SEPARATELY_APPROVED_5196_APP_MAINTENANCE` riêng.
- Rehearsal từ chối các port bảo vệ5195/3355/5196/3357/5197/3358/55449/55451/18591/18592.
- `status` chỉ quan sát. `capture --apply` ghi PID/command/cwd/start time vào state0600 cho FE/BE đang chạy sau khi khớp cấu hình. Không sửa processes.json cũ.
- `stop --apply` kiểm cả hai identity/listener trước khi gửi SIGTERM; không broad kill/SIGKILL, không stop OCR/optimizer/PG. Identity drift → không signal process nào.
- `start --apply`: clean source đúng SHA, artifact hashes khớp, ports rảnh; start hai child process, kiểm PID/cwd/command/listener và health. Failure chỉ terminate children của lần start đó. Không dùng stack.py restart vì stop/start của script cũ bao gồm OCR/optimizer và sourcepin cũ.

```sh
python3 scripts/ops/rbac-app-control.py /secure/5196-apps.json status
# Các lệnh tiếp theo đều cần maintenance approval riêng; KHÔNG chạy khi chuẩn bị.
python3 scripts/ops/rbac-app-control.py /secure/5196-apps.json capture --apply
python3 scripts/ops/rbac-app-control.py /secure/5196-apps.json stop --apply
# Chỉ sau khi ports đóng/drain xong: source update/build/migrate/mapping đã duyệt.
# Tạo config mới pin source/artifact SHA và giữ private env/flags đúng môi trường.
python3 scripts/ops/rbac-app-control.py /secure/5196-apps.json start --apply
```

Controller không tự update Git, không làm process supervisor, không ngăn operator sửa source sau startup và không chứng thực toàn bộ dependency tree bằng một dist hash. Review private config phải pin entry artifacts, argv, cwd, Origin/API URL và loopback; không đặt secret trong argv. Mọi source update chỉ thực hiện khi app đã dừng. Duy trì OCR/optimizer hiện tại chỉ nếu source/runtime compatibility đã xác minh; thay đổi Python sau baseline cần kế hoạch riêng.

## Rehearsal và release gates

`scripts/rehearse-rbac-cutover.ts`: exact archived v2 source, DB mới có14 migrations và0users; tạo7 syntheticusers, realArgon2/login/session, EIR PDF fixture/original/reviewaudit; apply15, verify NOTVALID, target drift/peer rejection, incomplete manifest/digest, injected auditfailure rollback, fullmapping/replay, exact v3permissions/oldtoken rejection, actualv2rollbackfailure và forward recovery. Không đọc hay clone acceptance data/secrets.

Các biến: RBAC_REHEARSAL_DATABASE_URL (dedicated `rbac_cutover_rehearsal_*_test`), RBAC_V2_SOURCE_DIR (archive apps/backend từ b9ba601), RBAC_REHEARSAL_REPORT (ngoàirepo). Archive v2 cần generated client theo schema v2; không dùng client v3 để giả lập runtimev2. Cài14 migrations bằng Prisma của archive trước khi chạy; script không reset DB và từ chối có users.

```sh
npm test -- --runTestsByPath src/auth/acceptance-role-deployment.spec.ts src/auth/role-migration.spec.ts
npx tsx scripts/rehearse-rbac-cutover.ts
# Tại repo root:
python3 -m unittest discover -s scripts/ops/tests -v
```

Trước cutover thật vẫn cần: independent source/tool review; merge/deploy approval riêng; approved mapping TỪNG account; backup có restore test; maintenance/network admission fence; permit identity/digest đúng; process config đã review; post-cutover role/RBAC/EIR/F1/F2/F5/F6/F10 acceptance. Không suy test synthetic thành approval tài khoản thật, không claim production readiness. STOP BEFORE REAL5196 CUTOVER.
