# Issue #23 evidence checksum reconciliation

Both historical manifests remain byte-for-byte unchanged. Their SHA-256 digests still match the candidate records.
The staged evidence cleanup changes trailing whitespace and blank lines in 14 text logs. All nonblank lines match the original runner output in order after removing trailing whitespace.

| Candidate | Manifest SHA-256 | Staged input comparison |
| --- | --- | --- |
| [Phase 4](phase4/candidate.txt) | `cffbbf1b9a85e490ac8d1de93fd484324e5efff562238c75b991a75456b721e8` | 754 of 766 inputs are byte-identical. The other inputs are eight later Sprint 3 documentation edits and four clock-review source and test changes. All 12 original versions were verified against the isolated Phase 4 checkout. |
| [Clock review](clock-review/candidate.txt) | `96c4bc60516da6f0de342cb4fc670dbfbb9bb5a67916b535eef4989cbff89efa` | 783 of 790 inputs are byte-identical. The remaining seven are Phase 4 evidence logs listed below. Their original hashes match the clock-review manifest. |

The seven cleaned clock-review logs are outputs of that run and are outside its own manifest. No application, test, script or migration input differs from the 436-test candidate. The password compatibility fix remains deferred.

| Evidence log | Original SHA-256 | Cleaned staged SHA-256 |
| --- | --- | --- |
| [phase4/migration/fresh-migration.txt](phase4/migration/fresh-migration.txt) | `9014bdf6f1c7559d5748df0a1589b9d6bb0e209c5670f341c413bce2b7930ed2` | `46905928139134a4901919df1d254ab985969392138065fb8c30f87ea716c747` |
| [phase4/regression/client-ui.txt](phase4/regression/client-ui.txt) | `b8d0068bce414b89f732c59e5dae46c6cbea919fd18ff1ff7dd5c237de938e13` | `aeed11a7a835ab577347d0a8f4fd6bc5ee3c47ef5250c2d5c1431e4eb641d85a` |
| [phase4/regression/server-api.txt](phase4/regression/server-api.txt) | `cf4e797061c0358df411adc1e53805dba2168fcb449284d99f30fe60840e2c38` | `e44c2775380dc1e96c08448f1a5ff584c1a73ba0afd462473f9991604cfa7efe` |
| [phase4/regression/server-build.txt](phase4/regression/server-build.txt) | `c252d505c53c882dfd6618734f5ac80af898a5e99be33f639d990dde63641362` | `528ce20077b6e0d7942b6f2369e7b9c532036602e40661154f4e74c17d851998` |
| [phase4/regression/server-database.txt](phase4/regression/server-database.txt) | `6505d842d7ae7bffa7b6fa63dad107f6f4eefd2e5d63b27ce26c040721405759` | `8b650b708d74df3ec5a88bd25d66c7b34678227f6a3bd00bdee4ac1168afce94` |
| [phase4/regression/server-typecheck.txt](phase4/regression/server-typecheck.txt) | `c242951157640381246b8ec8881a7dd99ed580f1dd0b05044a0eb9d20ee715c8` | `e8e4c3697d75790746b6f45f78e3055ceef2c818cc3c1f045651995cfaf2f8e5` |
| [phase4/regression/server-unit.txt](phase4/regression/server-unit.txt) | `22d035150ce68090db3e54e0cbd326527780d19146724ae5012eb7ecd842bcad` | `56dc1f54ee3213f14407908f1527ba2b10f8d5385e34b5092d5e8929edfdbd14` |
| [clock-review/client-ui.txt](clock-review/client-ui.txt) | `b85ff1a742ad676e7811f5831f87352f1c88c0ebe44a66308921789b6ae1a22b` | `e02005a5ac335ee58fcbf093aa5a297276139d469463f897d173fc81585545a5` |
| [clock-review/clock-green-final.txt](clock-review/clock-green-final.txt) | `9f0982613084ed6bb7b2eb10b4ba7d331128ae7c7f50fde99ef9517d9e8aaf88` | `412be918258c7c453e451efa9c15c2204172f02a099048cf084a97bdf9862631` |
| [clock-review/server-api.txt](clock-review/server-api.txt) | `92bcb516dbad35c639bf4afbb8c7865471f20d3d65df24b5317e01437c197ccb` | `fb6528a9a2e29f4cf872eade0ffe0bcebd9bfe404b73dd5296596ab2fd192a83` |
| [clock-review/server-build.txt](clock-review/server-build.txt) | `c252d505c53c882dfd6618734f5ac80af898a5e99be33f639d990dde63641362` | `528ce20077b6e0d7942b6f2369e7b9c532036602e40661154f4e74c17d851998` |
| [clock-review/server-database.txt](clock-review/server-database.txt) | `4abcb64e9a82904418f973bc14338d48aa08a60a9c96bad5e080b7db16fd4049` | `edec57570e8d75664916a163e714175fe55607fe1b060c3da5be5e27b46df3c8` |
| [clock-review/server-typecheck.txt](clock-review/server-typecheck.txt) | `c242951157640381246b8ec8881a7dd99ed580f1dd0b05044a0eb9d20ee715c8` | `e8e4c3697d75790746b6f45f78e3055ceef2c818cc3c1f045651995cfaf2f8e5` |
| [clock-review/server-unit.txt](clock-review/server-unit.txt) | `44c960ded46bac72413f120c2a9ed9f7c51ec8e18020cfecab850a3be84a92ce` | `5df845d7ee664f7c44e6fc1ab70187af9d20b717a00b95cdb137b1ad36ad7477` |
